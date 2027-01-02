// « Importer mon catalogue » et les fichiers d'une usine, joués à la souris (1.390.492 ; constats 167 à 169, 162, 163 et 166 de la session des vidéos). La facture
// d'un fournisseur ouverte ici donnait « 125 nouveaux articles », la quantité pour prix de vente ; les dollars entraient en dinars. Fichiers inventés.
import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { classeurDe } from '../classeur.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const XLS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fichier = (name: string, rangees: (string | number | null)[][]) => ({ name, mimeType: XLS, buffer: classeurDe([['Feuille', rangees]]) });
const L = Array.from({ length: 14 }, (_, i) => ({ ref: `LT-${204 + i}`, nom: i < 12 ? 'Lantern' : 'Copper tray', qty: 24 + i * 6, prix: [3.5, 4.25, 12][i % 3] ?? 0 }));
const TOTAL = Math.round(L.reduce((s, l) => s + l.qty * l.prix, 0) * 100) / 100;
const FACTURE = fichier('SR-88.xlsx', [['NINGBO SUNRISE LIGHTING'], ['COMMERCIAL INVOICE', null, 'SR-88'], [], ['Item No.', 'Description of goods', 'QTY', 'U/Price(USD)', 'Amount(USD)'],
  ...L.map((l) => [l.ref, l.nom, l.qty, l.prix, l.qty * l.prix]), ['TOTAL', null, null, null, TOTAL]]);
const TARIF = fichier('price-list.xlsx', [['Item No.', 'Description', 'Color', 'MOQ', 'Price (USD)'], ...Array.from({ length: 6 }, (_, i) => [`LT-${300 + i}`, 'Lantern', i % 2 ? 'Black' : 'Gold', 500, 2 + i / 4])]);

describe('1.390.492 : le catalogue et les fichiers d\'une usine', () => {
  const a = atelier('import-usine-492');
  const donner = async (p: Page, f: { name: string; mimeType: string; buffer: Buffer }) => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#imp-fichier').click()]); await choix.setFiles(f); };
  const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const catalogue = (p: Page) => p.evaluate(() => (window as unknown as { __data: { catalog: Obj[] } }).__data.catalog.map((c) => [c.label, c.code, c.unitPrice, c.unitCost, !!c.tracked]));
  const monter = async (qui: string, objets: [string, Obj][] = []) => {
    const { jeton } = await a.personne(qui);
    const e = await a.entreprise(jeton, { societe: { name: 'Import du Cap', activity: 'commerce' }, objets: [['suppliers', { id: 'cn', name: 'Ningbo Sunrise', country: 'Chine' }], ...objets] });
    const v = await a.ouvrir(jeton, e.ent, '#/catalogue');
    const ouvrir = async () => { await v.p.locator('#imp-catalogue').first().click(); await v.p.locator('#imp-fichier').waitFor(); };
    return { ...e, ...v, jeton, ouvrir };
  };

  it('une facture se reconnaît et propose sa place ; ses articles seuls entrent sans quantité, leur prix en dollars converti au cours donné', async () => {
    const { p, erreurs, ouvrir, photo, cx } = await monter('hedi');
    await ouvrir();
    await donner(p, FACTURE);
    await p.locator('#imp-facture').waitFor({ timeout: 20_000 });
    expect(await lu(p, '#imp-facture')).toMatch(new RegExp(`^C'est une facture de 14 lignes, ${TOTAL.toLocaleString('fr-FR', { minimumFractionDigits: 2 }).replace(/\s/g, ' ')} USD hors taxes\\. Dans Achats, elle entre avec ses quantités et ses prix, et les articles qui manquent se créent d'un coup\\. Ici, seuls ses articles entrent\\.`));
    // Rien d'autre à lire que ce choix, et un seul bouton vert.
    expect([await p.locator('#imp-ok').isDisabled(), await p.locator('#imp-entete').count(), await p.locator('.imp-table').count(), await p.locator('#imp-apercu .btn-primary').allInnerTexts()]).toEqual([true, 0, 0, ['Ouvrir l\'achat avec ses lignes']]);
    await photo('facture');
    await p.locator('#imp-articles').click();
    expect(await lu(p, '.imp-bilan')).toBe('14 nouveaux articles');
    expect(await lu(p, '#imp-monnaie')).toMatch(/^Les prix de ce fichier sont en dollars américains, ton catalogue est en dinars : les articles entrent sans prix\. 1 dollar américain = DT Donne le cours/);
    expect(await lu(p, '#imp-totaux')).toBe('La ligne « TOTAL » est laissée de côté : ce n\'est pas un article.');
    expect(await p.locator('#imp-suivre').isChecked()).toBe(true);
    await p.locator('#imp-cours').fill('3,1');
    await expect.poll(() => lu(p, '#imp-converti')).toBe('3,50 devient 10,850 DT de coût, sans le transport ni la douane.');
    await p.locator('#imp-cours').press('Tab');
    await expect.poll(() => lu(p, '#imp-monnaie')).toContain('ils entrent convertis.');
    await photo('cours');
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await catalogue(p)).length).toBe(14);
    expect((await catalogue(p)).slice(0, 2)).toEqual([['Lantern LT-204', 'LT-204', 0, 10.85, true], ['Lantern LT-205', 'LT-205', 0, 13.175, true]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« Ouvrir l\'achat avec ses lignes » : le fichier ouvert, ou le tableau collé, passe dans Achats avec ses quantités', async () => {
    const { p, erreurs, ouvrir, cx } = await monter('leila');
    await ouvrir();
    await donner(p, FACTURE);
    await p.locator('#imp-achat').click({ timeout: 20_000 });
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/new');
    await expect.poll(() => lu(p, '#la-lu'), { timeout: 20_000 }).toContain('Lu dans « SR-88.xlsx »');
    expect(await lu(p, '#la-apercu')).toMatch(/^14 lignes · /);
    await p.keyboard.press('Escape');
    await p.locator('#la-import').waitFor({ state: 'detached' });
    await p.evaluate(() => { location.hash = '#/catalogue'; });
    await p.locator('#imp-catalogue').first().waitFor({ timeout: 15_000 });
    await ouvrir();
    await p.locator('#imp-texte').fill([['Désignation', 'Quantité', 'Prix unitaire HT', 'Montant HT'], ['Lanterne', '10', '5,000', '50,000'], ['Plateau', '4', '12,500', '50,000'], ['Miroir', '3', '7,000', '21,000']].map((r) => r.join('\t')).join('\n'));
    await expect.poll(() => p.locator('#imp-facture').count()).toBe(1);
    await p.locator('#imp-achat').click();
    await expect.poll(() => lu(p, '#la-apercu'), { timeout: 20_000 }).toMatch(/^3 lignes · 121,000 DT hors taxes/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la même facture déjà enregistrée se dit avant d\'en faire un deuxième achat', async () => {
    const { p, erreurs, ouvrir, cx } = await monter('samia', [['purchases', { id: 'a1', kind: 'facture', nature: 'marchandise', number: 'SR-88', date: jourDe(-8), dueDate: jourDe(20), supplierId: 'cn', currency: 'USD', exchangeRate: 3.1, fees: 0, withholdingRate: 0, payments: [], attachments: [],
      lines: [{ label: 'Facture SR-88', qty: 1, unitPrice: TOTAL, vatRate: 0, destination: 'charge', deductible: true }] }]]);
    await ouvrir();
    await donner(p, FACTURE);
    await p.locator('#imp-achat').click({ timeout: 20_000 });
    await expect.poll(() => lu(p, '#fx-dit'), { timeout: 20_000 }).toMatch(/^Elle est déjà dans tes achats : SR-88, Ningbo Sunrise/);
    await p.locator('#fx-completer').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/achat/a1/modifier');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un tarif en dollars : « Item No. » distingue les articles ; « Les prendre tels quels » et le choix d\'une colonne de prix se suivent', async () => {
    const { p, erreurs, ouvrir, cx } = await monter('karim');
    await ouvrir();
    await donner(p, TARIF);
    await p.locator('#imp-monnaie').waitFor({ timeout: 20_000 });
    expect([await lu(p, '.imp-bilan'), await lu(p, '#imp-ignorees')]).toEqual(['6 nouveaux articles', 'Colonne laissée de côté : « MOQ ». Choisis ce qu\'elle contient si tu en as besoin.']);
    // Mettre la colonne en « Prix unitaire HT » demande son cours : le curseur y va.
    await p.locator('[data-col="4"]').selectOption('unitPrice');
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('imp-cours');
    await p.locator('#imp-cours').fill('abc'); await p.locator('#imp-cours').press('Tab');
    await expect.poll(async () => net(await p.locator('#imp-apercu').innerText())).toContain('« abc » n\'est pas un cours');
    // Rien n'entre avec un cours faux : « Importer » y ramène.
    await p.locator('#imp-ok').click();
    expect([await p.evaluate(() => document.activeElement?.id), await p.locator('#imp-cours').getAttribute('aria-invalid'), (await catalogue(p)).length]).toEqual(['imp-cours', 'true', 0]);
    await p.locator('#imp-cours').fill('3'); await p.locator('#imp-cours').press('Tab');
    await expect.poll(() => lu(p, '#imp-converti')).toBe('2,00 devient 6,000 DT de prix de vente.');
    await p.locator('#imp-en-base').click();
    await expect.poll(() => p.locator('#imp-monnaie').count()).toBe(0);
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await catalogue(p)).length).toBe(6);
    expect((await catalogue(p))[1]).toEqual(['Lantern Black LT-301', 'LT-301', 2.25, 0, false]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('dans la Paie aussi, la fenêtre d\'import a toute sa largeur, et le nom du fichier lu y tient', async () => {
    const { jeton, ent, cx: grand } = await monter('nour');
    await grand.close();
    const { p, erreurs, cx } = await a.ouvrir(jeton, ent, '#/paie', { viewport: { width: 1440, height: 810 } });
    await p.waitForFunction(() => [...document.styleSheets].some((f) => /paie-maquette/.test(f.href ?? '')), undefined, { timeout: 20_000 });
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('Importer mes salariés');
    await p.locator('#pal-res .res[data-i]').filter({ hasText: 'Importer mes salariés depuis un tableur' }).first().click();
    await donner(p, fichier('salaries.xlsx', [['Nom', 'Téléphone'], ['Karim Belhaj', '71 000 111'], ['Ines Gharbi', '71 000 222']]));
    await expect.poll(() => lu(p, '#imp-lu')).toBe('Lu dans « salaries.xlsx »');
    // (constat 166) Plus étroite dans la Paie, elle laissait sortir « Lu dans « salaries.xlsx » ».
    const place = () => p.evaluate(() => { const m = document.querySelector('#modal-root .modal') as HTMLElement, l = document.querySelector('#imp-lu') as HTMLElement; const f = m.getBoundingClientRect(), b = l.getBoundingClientRect(); return [f.width > 700, b.right <= f.right - 16, m.scrollWidth <= m.clientWidth + 1]; });
    expect(await place()).toEqual([true, true, true]);
    await p.setViewportSize({ width: 560, height: 810 });
    await expect.poll(async () => (await place()).slice(1)).toEqual([true, true]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone, le choix et le cours tiennent dans la fenêtre, à la taille d\'un doigt', async () => {
    const { jeton, ent, cx: bureau } = await monter('rym');
    await bureau.close();
    const { p, erreurs, cx } = await a.ouvrir(jeton, ent, '#/catalogue', { viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
    await p.locator('#imp-catalogue:visible').first().click();
    await donner(p, FACTURE);
    await p.locator('#imp-facture').waitFor({ timeout: 20_000 });
    const tient = async (sel: string) => p.locator(sel).evaluateAll((l) => l.filter((x) => (x as HTMLElement).offsetParent).map((x) => { const r = x.getBoundingClientRect(); return [x.id, r.left >= 0 && r.right <= document.documentElement.clientWidth, r.height >= 40]; }));
    expect(await tient('#imp-facture .btn')).toEqual([['imp-achat', true, true], ['imp-articles', true, true]]);
    await p.locator('#imp-articles').click();
    expect(await tient('#imp-cours')).toEqual([['imp-cours', true, true]]);
    expect(await p.locator('#modal-root .modal').evaluate((m) => m.scrollWidth <= m.clientWidth + 1)).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
