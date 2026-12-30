// La liste d'arrivage d'un importateur, donnée à SkanFact à la souris (1.390.492 ; docs/achats.md, docs/catalogue.md). Ses titres sont tapés vite (« REFERANCE », « Qut »), ses
// articles ne portent que leur type, sa commande se répète sur chaque ligne, et rien ne dit la monnaie. Tout entrait à l'unité, sans référence, au prix de l'usine pour prix
// de vente. Fichiers inventés.

import type { Page } from 'playwright-core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { AppelImport } from '../../serveur/achats/import-ia.ts';
import type { AppelIA } from '../../serveur/achats/lecture-ia.ts';
import { classeurDe } from '../classeur.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const XLS = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
const fichier = (name: string, rangees: (string | number | null)[][]) => ({ name, mimeType: XLS, buffer: classeurDe([['Feuil1', rangees]]) });
// Vingt-deux articles de deux types, puis un nom plus long que sa case.
const L = Array.from({ length: 23 }, (_, i) => ({ code: `00${18_100 + i}`, nom: i < 12 ? 'Lanterne' : i < 22 ? 'Miroir' : 'Lanterne marocaine en laiton ciselé', ref: `LT-${200 + i}`, prix: i % 3 ? 3.75 : 1.5, qty: 12 * (1 + (i % 4)) }));
const TOTAL = L.reduce((s, l) => s + l.prix * l.qty, 0), PIECES = L.reduce((s, l) => s + l.qty, 0);
const ARRIVAGE = fichier('arrivage-60-colis.xlsx', [['CODE ARTICLE', 'DESIGNATION ', 'REFERANCE', 'PRIX', 'Qut', 'N COMMANDE'], ...L.map((l) => [l.code, l.nom, l.ref, l.prix, l.qty, 'C2207'])]);
const fr = (n: number, dec: number) => n.toLocaleString('fr-FR', { minimumFractionDigits: dec }).replace(/\s/g, ' ');

describe('1.390.492 : la liste d\'arrivage d\'un importateur', () => {
  let appels = 0;
  const importIA: AppelImport = () => { appels += 1; return Promise.reject(new Error('L\'IA ne devait pas être appelée')); };
  const ia: AppelIA = () => { appels += 1; return Promise.reject(new Error('L\'IA ne devait pas être appelée')); };
  const a = atelier('arrivage-importe-492', null, { ia, importIA });
  beforeEach(() => { appels = 0; });
  const lu = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const donner = async (p: Page, bouton: string, f: typeof ARRIVAGE) => { const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator(bouton).first().click()]); await choix.setFiles(f); };
  const catalogue = (p: Page) => p.evaluate(() => (window as unknown as { __data: { catalog: Obj[] } }).__data.catalog.map((c) => [c.label, c.code, c.famille ?? '', c.unitPrice, c.unitCost, !!c.tracked]));
  const monter = async (qui: string, page: string, objets: [string, Obj][] = []) => {
    const { jeton } = await a.personne(qui);
    const e = await a.entreprise(jeton, { societe: { name: 'Import du Cap', activity: 'commerce' }, objets: [['suppliers', { id: 'cn', name: 'Ningbo Sunrise', country: 'Chine' }], ...objets] });
    return { ...e, ...await a.ouvrir(jeton, e.ent, page, { viewport: { width: 1280, height: 860 } }) };
  };

  it('depuis Achats : c\'est un achat, sa monnaie se choisit, et il entre avec ses quantités, ses références et sa commande', async () => {
    const { p, erreurs, photo, cx } = await monter('hedi', '#/achats');
    await donner(p, '#import-ia', ARRIVAGE);
    await expect.poll(() => lu(p, '#modal-root .modal h2'), { timeout: 20_000 }).toBe('C\'est un achat de 23 lignes');
    expect(await lu(p, '#modal-root .modal .pj-carte small')).toBe(`Commande C2207 · ${fr(TOTAL, 2)} hors taxes, lus sur cet ordinateur`);
    expect(await lu(p, '#fx-dit')).toBe('Ouvre-le dans tes achats : ses lignes entrent avec leur quantité et leur prix, et les articles qui manquent se créent d\'un coup dans ton catalogue. Ce fichier ne dit pas sa monnaie : tu la choisis juste après.');
    expect(await lu(p, '#fx-ia')).toBe('Ce n\'est pas un achat : lire ce fichier avec l\'IA');
    await p.locator('#fx-achat').click();
    await expect.poll(() => lu(p, '#la-bilan'), { timeout: 20_000 }).toBe(`23 lignes · ${PIECES} pièces · ${fr(TOTAL, 3)} DT hors taxes`);
    expect(await p.locator('.imp-table [data-col]').evaluateAll((xs) => xs.map((x) => (x as HTMLSelectElement).value))).toEqual(['code', 'label', 'ref', 'prix', 'qty', '']);
    // Les six colonnes tiennent dans la fenêtre : un intitulé trop long repoussait le prix et la quantité hors de vue.
    expect(await p.locator('#la-import .imp-cadre').evaluate((x) => x.scrollWidth - x.clientWidth)).toBeLessThanOrEqual(1);
    expect(await lu(p, '#la-commande')).toBe('« Commande C2207 » devient l\'objet de l\'achat.');
    await p.locator('#la-monnaie').selectOption('USD');
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('la-taux');
    await p.locator('#la-taux').fill('3,1');
    expect(await lu(p, '#la-bilan')).toBe(`23 lignes · ${PIECES} pièces · ${fr(TOTAL, 2)} USD hors taxes`);
    await photo('fenetre');
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 15_000 }).toBe(23);
    expect([await p.locator('#b-subject').inputValue(), await p.locator('#b-head [name=currency]').inputValue(), await p.locator('#b-head [name=exchangeRate]').inputValue()]).toEqual(['Commande C2207', 'USD', '3,1']);
    const cat = await catalogue(p);
    expect([cat.length, cat[1], cat[22]]).toEqual([23, ['Lanterne LT-201', '0018101', 'Lanterne', 0, 11.625, true], ['Lanterne marocaine en laiton ciselé LT-222', '0018122', 'Lanterne marocaine en laiton ciselé', 0, 11.625, true]]);
    expect(await p.locator('#b-lines tr[data-i="1"] [data-k=qty]').inputValue()).toBe('24');
    await photo('achat');
    // « Annuler » rend l'achat d'avant, son objet compris.
    await p.locator('#toast .toast-undo, .toast button').first().click();
    await expect.poll(() => p.locator('#b-subject').inputValue()).toBe('');
    expect(await catalogue(p)).toEqual([]);
    expect([appels, erreurs]).toEqual([0, []]);
    await cx.close();
  }, 180_000);

  it('sur un ordinateur étroit, chaque ligne dit sa référence : dans sa case, ou en entier dessous ; la frappe n\'y ajoute rien', async () => {
    const { p, erreurs, cx } = await monter('leila', '#/achat/new/cn');
    await p.locator('#b-importer-lignes').click();
    await donner(p, '#la-fichier', ARRIVAGE);
    await p.locator('#la-ok:not([disabled])').click({ timeout: 20_000 });
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 15_000 }).toBe(23);
    const lignes = await p.locator('#b-lines tr[data-i]').evaluateAll((xs) => xs.map((tr) => { const c = tr.querySelector('[data-k=label]') as HTMLInputElement; return [c.value, c.scrollWidth <= c.clientWidth + 1, tr.querySelector('[data-nom]')?.textContent ?? '']; }));
    expect(lignes.filter(([, entier, redit]) => !entier && !redit)).toEqual([]);
    expect([lignes[1], lignes[22]]).toEqual([['Lanterne LT-201', true, ''], ['Lanterne marocaine en laiton ciselé LT-222', false, 'Lanterne marocaine en laiton ciselé LT-222']]);
    // Les autres colonnes se serrent sans rien couper : « 19% » et le prix restent entiers.
    expect(await p.locator('#b-lines tr[data-i="1"]').evaluate((tr) => { const l = (k: string) => tr.querySelector(`[data-k=${k}]`) as HTMLElement; return [l('vatRate').offsetWidth >= 60, l('unitPrice').scrollWidth <= l('unitPrice').clientWidth + 1, l('qty').scrollWidth <= l('qty').clientWidth + 1]; })).toEqual([true, true, true]);
    // Le repère sous un nom entier garde sa place : rien d'invisible ne le décale.
    const gauche = (i: number) => p.locator(`#b-lines [data-stk="${i}"]`).evaluate((x) => Math.round(x.getBoundingClientRect().left));
    expect(await gauche(1)).toBe(await gauche(22));
    // Un nom qu'on allonge ne fait rien descendre sous le curseur.
    const nom = p.locator('#b-lines tr[data-i="1"] [data-k=label]'), haut = () => p.locator('#b-lines tr[data-i="2"]').evaluate((x) => Math.round(x.getBoundingClientRect().top)), avant = await haut();
    await nom.fill('Lanterne LT-201 bien plus longue que sa case, tapée à la main');
    expect([await haut(), await p.locator('[data-nom="1"]').textContent()]).toEqual([avant, '']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('dans le catalogue : l\'achat se propose, ses articles seuls entrent par famille, sans prix tant que rien ne dit sa monnaie', async () => {
    const { p, erreurs, photo, cx } = await monter('samia', '#/catalogue');
    await p.locator('#imp-catalogue').first().click();
    await donner(p, '#imp-fichier', ARRIVAGE);
    await expect.poll(() => lu(p, '#imp-facture').catch(() => ''), { timeout: 20_000 }).toBe(`C'est un achat de 23 lignes (Commande C2207), ${fr(TOTAL, 2)} hors taxes. Dans Achats, il entre avec ses quantités et ses prix, et les articles qui manquent se créent d'un coup. Ici, seuls ses articles entrent. Ouvrir l'achat avec ses lignes Seulement ses articles Ce n'est pas un achat ? Lire la liste telle quelle`);
    await p.locator('#imp-articles').click();
    expect(await lu(p, '#imp-monnaie')).toMatch(/^Ce fichier ne dit pas sa monnaie : les articles entrent sans prix\. 1 unité = DT Donne le cours/);
    expect(await lu(p, '#imp-distincts')).toBe('22 articles portent le nom d\'un autre (« Lanterne »…) : ajouter leur référence au nom, « Lanterne LT-200 », et ranger chaque type dans sa famille');
    await photo('catalogue');
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await catalogue(p)).length).toBe(23);
    expect((await catalogue(p)).slice(0, 2)).toEqual([['Lanterne LT-200', '0018100', 'Lanterne', 0, 0, true], ['Lanterne LT-201', '0018101', 'Lanterne', 0, 0, true]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une référence choisie à la main s\'ajoute à tous les noms ; des prix supposés en dinars se disent, et se corrigent', async () => {
    const { p, erreurs, cx } = await monter('kais', '#/catalogue');
    await p.locator('#imp-catalogue').first().click();
    await p.locator('#imp-texte').fill([['Code article', 'Désignation', 'Référence', 'Quantité', 'Prix', 'Montant'], ['Q1', 'Poulie', 'DJ-16', '10', '5', '50'], ['Q2', 'Courroie', 'DJ-17', '4', '12,500', '50'], ['Q3', 'Tendeur', 'DJ-18', '3', '7', '21']].map((r) => r.join('\t')).join('\n'));
    await p.locator('#imp-articles').click({ timeout: 15_000 });
    expect(await lu(p, '#imp-supposee')).toBe('Ce fichier ne dit pas sa monnaie : ses prix entrent en dinars, comme coût d\'achat. Ils sont dans une autre monnaie');
    await p.locator('[data-col="2"]').selectOption('ref');
    await p.locator('#imp-autre-monnaie').click();
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('imp-cours');
    await p.locator('#imp-cours').fill('3,1'); await p.locator('#imp-cours').press('Tab');
    await expect.poll(() => lu(p, '#imp-monnaie')).toContain('ils entrent convertis.');
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await catalogue(p)).map((c) => [c[0], c[4]])).toEqual([['Poulie DJ-16', 15.5], ['Courroie DJ-17', 38.75], ['Tendeur DJ-18', 21.7]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('déjà enregistré par son seul total, il ne fait pas un deuxième achat', async () => {
    const { p, erreurs, cx } = await monter('nadia', '#/achats', [['purchases', { id: 'a1', kind: 'facture', nature: 'marchandise', number: 'NS-7', date: jourDe(-8), dueDate: jourDe(20), supplierId: 'cn', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, payments: [],
      lines: [{ label: 'Arrivage', qty: 1, unitPrice: TOTAL, vatRate: 0, destination: 'charge', deductible: true }] }]]);
    await donner(p, '#import-ia', ARRIVAGE);
    await expect.poll(() => lu(p, '#fx-dit').catch(() => ''), { timeout: 20_000 }).toMatch(/^Il est déjà dans tes achats : NS-7, Ningbo Sunrise, du .*, en une seule ligne\. Mets-y ses lignes/);
    expect(await lu(p, '#fx-achat')).toBe('Ce n\'est pas le même : en faire un nouvel achat');
    expect([appels, erreurs]).toEqual([0, []]);
    await cx.close();
  }, 120_000);
});
