// Importer les lignes d'une facture d'achat (1.390.442 ; docs/achats.md), joué à la souris : le classeur d'un fournisseur chinois (la liste de
// colisage devant, la facture derrière, en dollars), le tableau collé, ce qui se corrige dans la fenêtre, « Annuler », et les articles d'un coup.

import type { Page } from 'playwright-core';
import { describe, expect, it } from 'vitest';
import { classeurDe } from '../classeur.ts';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const nombre = (v: unknown) => Number(v && typeof v === 'object' ? (v as Obj)['~n'] : v);
type Rangee = (string | number | null)[];
const CENT_VINGT = Array.from({ length: 120 }, (_, k) => { const i = k + 1, qty = (i % 7 + 1) * 24, prix = [0.35, 1.2, 12.5, 0.0125][i % 4] ?? 0; return { i, qty, prix, montant: Math.round(qty * prix * 100) / 100 }; });
const TOTAL = Math.round(CENT_VINGT.reduce((s, l) => s + l.montant, 0) * 100) / 100;
const ENTETE: Rangee[] = [['NINGBO SUNRISE AUTO PARTS'], ['COMMERCIAL INVOICE', null, null, 'NB-2026-118'], []];
const CLASSEUR = classeurDe([
  ['Packing list', [['No.', 'Item No.', 'Description', 'CTNS', 'QTY', 'G.W.(KGS)'], ...CENT_VINGT.map((l): Rangee => [l.i, `SR-${1000 + l.i}`, `Brake pad ${l.i}`, 1, l.qty, 12.4])]],
  ['Invoice', [...ENTETE, ['No.', 'Item No.', 'Description of goods', 'QTY', 'U/Price(USD)', 'Amount(USD)'],
    ...CENT_VINGT.map((l): Rangee => [l.i, `SR-${1000 + l.i}`, `Brake pad ${l.i}`, l.qty, l.prix, l.montant]), ['TOTAL', null, null, null, null, TOTAL]]],
]);
const XLSX = { name: 'NB-2026-118.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', buffer: CLASSEUR };

describe('1.390.442 : les lignes d\'une facture d\'achat depuis un tableur', () => {
  const a = atelier('lignes-achat-1390-442');
  const COMMERCE = { activity: 'commerce' };
  const fournisseurs: [string, Obj][] = [['suppliers', { id: 'cn', name: 'Ningbo Sunrise', country: 'Chine' }], ['suppliers', { id: 'tn', name: 'Câbles de Sfax' }]];
  const plaquette: Obj = { id: 'plaq', label: 'Plaquette de frein avant', code: 'SR-1001', unit: 'jeu', unitPrice: 30, unitCost: 4, vatRate: 19, tracked: true };
  const fenetre = (p: Page) => p.locator('#la-import');
  const texte = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const lignes = (p: Page) => p.evaluate(() => Array.from(document.querySelectorAll('#b-lines tr[data-i]')).map((tr) => { const v = (k: string) => (tr.querySelector(`[data-k=${k}]`) as HTMLInputElement).value.replace(/\s/g, ''); return [v('label'), v('qty'), v('unitPrice'), v('vatRate'), v('destination')]; }));
  const catalogue = (p: Page) => p.evaluate(() => (window as unknown as { __data: { catalog: Obj[] } }).__data.catalog.length);

  it('le classeur du fournisseur : la feuille des prix s\'ouvre, la facture passe en dollars, 120 lignes et 119 articles entrent d\'un clic', async () => {
    const { jeton } = await a.personne('hedi');
    const { ent, lire } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', plaquette]] });
    const { p, erreurs, photo, toast } = await a.ouvrir(jeton, ent, '#/achat/new/cn');
    await p.locator('#b-importer-lignes').click();
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#la-fichier').click()]);
    await choix.setFiles(XLSX);
    await expect.poll(() => texte(p, '#la-lu'), { timeout: 20_000 }).toContain('Lu dans « NB-2026-118.xlsx »');
    // « Packing list » est devant : c'est la feuille des prix qui se lit.
    expect(await p.locator('#la-feuille').inputValue()).toBe('1');
    expect(await p.locator('#la-feuille option').allInnerTexts()).toEqual(['Packing list', 'Invoice']);
    expect(await texte(p, '#la-bilan')).toMatch(/^120 lignes · /);
    expect(await texte(p, '#la-bilan')).toContain('comme le total écrit dans le tableau');
    expect(await texte(p, '#la-devise')).toContain('Ce fichier est en dollars américains (USD), ta facture en dinars (DT).');
    await photo('fenetre-haut');
    await p.locator('#la-passer').click();
    await expect.poll(() => p.locator('#la-devise').count()).toBe(0);
    await p.locator('#la-taux').fill('3,1');
    expect(await texte(p, '#la-creer-z')).toContain('119 articles ne sont pas dans ton catalogue (1 y est déjà)');
    expect(await p.locator('#la-creer').inputValue()).toBe('stock');
    await photo('fenetre-devise');
    await p.locator('#la-ok').click();
    await expect.poll(() => fenetre(p).count()).toBe(0);
    expect(await toast()).toContain('120 lignes ajoutées · 119 articles créés');
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count()).toBe(120);
    expect(await p.locator('[name=currency]').first().inputValue()).toBe('USD');
    expect(await p.locator('[name=exchangeRate]').first().inputValue()).toMatch(/^3,1(00)?$/);
    expect(await texte(p, '#ac-avant')).toContain('Fournisseur à l\'étranger : pas de matricule tunisien');
    // L'article reconnu à sa référence garde son nom ; un prix de 0,0125 $ reste entier ; un achat à l'étranger n'a pas de TVA.
    const l = await lignes(p);
    expect(l[0]).toEqual(['Plaquettedefreinavant', '48', '1,20', '0', 'stock']);
    expect(l[2]).toEqual(['Brakepad3', '96', '0,0125', '0', 'stock']);
    expect(await catalogue(p)).toBe(120);
    await photo('facture-remplie');
    // Une frappe récrit sa ligne, pas les 119 autres : la grille entière se remettait en page à chaque chiffre.
    const ecrites = (v: string) => p.evaluate(async (valeur) => {
      const b = document.querySelector('#b-lines') as HTMLElement, c = b.querySelector('tr[data-i="7"] [data-k=qty]') as HTMLInputElement; let n = 0;
      const o = new MutationObserver((r) => { n += r.length; }); o.observe(b, { childList: true, characterData: true, subtree: true });
      // `labels` parcourt toute la page : lu pour chaque case à chaque frappe, il coûtait une seconde sur trois cents lignes.
      const d = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'labels') as PropertyDescriptor; let lues = 0;
      Object.defineProperty(HTMLInputElement.prototype, 'labels', { configurable: true, get(this: HTMLInputElement) { lues++; return d.get?.call(this) as unknown; } });
      c.value = valeur; c.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 120)); o.disconnect(); Object.defineProperty(HTMLInputElement.prototype, 'labels', d);
      return [n, (b.querySelector('[data-stk="7"]') as HTMLElement).textContent, lues < 120];
    }, v);
    expect(await ecrites('70')).toEqual([2, 'en stock : 0 → 70', true]);
    // (1.390.441) À partir de mille, l'espace des milliers, comme partout.
    expect(net(String((await ecrites('1200'))[1]))).toBe('en stock : 0 → 1 200');
    expect(await ecrites('48')).toEqual([2, 'en stock : 0 → 48', true]);
    await p.locator('[name=number]').first().fill('NB-2026-118');
    await p.locator('#save').click();
    await expect.poll(async () => (await lire()).filter((x) => x.collection === 'purchases').length, { timeout: 30_000 }).toBe(1);
    const objets = await lire(), trouve = (f: (x: (typeof objets)[number]) => boolean) => (objets.find(f) ?? { contenu: {} as Obj }).contenu, achat = trouve((x) => x.collection === 'purchases'), neuf = trouve((x) => x.collection === 'catalog' && x.contenu.code === 'SR-1002');
    expect([achat.lines.length, achat.currency, nombre(achat.exchangeRate)]).toEqual([120, 'USD', 3.1]);
    expect([neuf.label, neuf.tracked, nombre(neuf.unitCost), nombre(neuf.vatRate), nombre(neuf.unitPrice)]).toEqual(['Brake pad 2', true, 38.75, 19, 0]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un tableau collé : ce qui n\'entre pas dit pourquoi, les colonnes se corrigent, et « Annuler » reprend les lignes et les articles', async () => {
    const { jeton } = await a.personne('mouna');
    const { ent } = await a.entreprise(jeton, { objets: [...fournisseurs, ['catalog', plaquette]] });
    const { p, erreurs, photo, toast } = await a.ouvrir(jeton, ent, '#/achat/new/tn');
    await p.locator('#b-lines input[data-k=label]').first().fill('Palette');
    await p.locator('#b-lines input[data-k=unitPrice]').first().fill('15');
    await p.locator('#b-importer-lignes').click();
    const colle = [['Réf', 'Désignation', 'Qté', 'P.U. HT', 'Montant HT', 'TVA %', 'Observation'], ['C-1', 'Câble 2,5 mm', '10', '45,500', '455,000', '19', 'rouge'], ['C-2', 'Gaine ICTA', '3', '12,250', '36,750', '19', ''],
      ['', 'Accessoires', '', '', '', '', ''], ['', 'Remise', '1', '-20,000', '-20,000', '19', ''], ['', 'Transport', '1', '30,000', '30,000', '19', ''], ['', 'TOTAL HT', '', '', '521,750', '', '']].map((r) => r.join('\t')).join('\n');
    await p.locator('#la-texte').fill(colle);
    await expect.poll(() => texte(p, '#la-bilan')).toBe('3 lignes · 521,750 DT hors taxes, comme le total écrit dans le tableau');
    expect(await texte(p, '#la-refus')).toContain('Ligne 5 (Remise) : son montant est négatif (une remise, un retour).');
    // (1.390.499) Le transport du tableau se répartit dans le coût des articles, sauf si on décoche.
    expect(await texte(p, '#la-fret-z')).toBe('« Transport » (30,000 DT) : le répartir dans le coût des articles. Sans ça, il reste une charge à part.');
    expect(await texte(p, '#la-notes')).toContain('1 rangée sans quantité ni prix : « Accessoires ».');
    expect(await texte(p, '#la-ignorees')).toContain('« Observation »');
    // La colonne changée à la main : l'observation rejoint la désignation.
    await p.locator('.imp-table [data-col="6"]').selectOption('label');
    await expect.poll(() => texte(p, '#la-neufs')).toContain('Articles créés : « Câble 2,5 mm rouge », « Gaine ICTA ».');
    expect(await p.locator('#la-deja option').allInnerTexts()).toEqual(['La garder, et ajouter à la suite', 'La remplacer']);
    await photo('fenetre-collee');
    await p.locator('#la-ok').click();
    await expect.poll(async () => (await lignes(p)).map((l) => [l[0], l[4]])).toEqual([['Palette', 'charge'], ['Câble2,5mmrouge', 'stock'], ['GaineICTA', 'stock'], ['Transport', 'approche']]);
    expect(await catalogue(p)).toBe(3);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await lignes(p)).map((l) => l[0])).toEqual(['Palette']);
    expect(await catalogue(p)).toBe(1);
    expect(await toast()).toContain('Import annulé');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la facture entière déposée sur « Comment arrive cette pièce ? », et le fichier qui n\'est pas un tableau', async () => {
    const { jeton } = await a.personne('slim');
    const { ent } = await a.entreprise(jeton, { societe: COMMERCE, objets: fournisseurs });
    const { p, erreurs, photo, toast } = await a.ouvrir(jeton, ent, '#/achat/new');
    const deposer = async () => {
      const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#ac-zone').click()]);
      await choix.setFiles(XLSX);
      await expect.poll(() => texte(p, '#la-bilan'), { timeout: 20_000 }).toMatch(/^120 lignes · /);
    };
    await deposer();
    await photo('fenetre-depot');
    // Un PDF choisi dans la fenêtre : elle le dit, et le geste qui marche.
    // Un fichier seulement lu se ferme sans question ; une colonne corrigée à la main se garde.
    await p.locator('#modal-root .modal [data-close]').click();
    await expect.poll(() => fenetre(p).count()).toBe(0);
    await deposer();
    await p.locator('.imp-table [data-col="0"]').selectOption('code');
    await p.locator('#modal-root .modal [data-close]').click();
    await expect.poll(() => texte(p, '#modal-root')).toContain('Les lignes lues dans cette fenêtre n\'entreront pas dans la facture.');
    await p.getByRole('button', { name: 'Continuer la saisie' }).click();
    const [autre] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#la-fichier').click()]);
    await autre.setFiles({ name: 'facture.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4 essai') });
    await expect.poll(() => texte(p, '#la-illisible')).toContain('« facture.pdf » est une image ou un PDF, pas un tableau.');
    expect(await p.locator('#la-ok').isDisabled()).toBe(true);
    await p.locator('#modal-root .modal [data-close]').click();
    expect(await p.locator('#ac-arrivee').count()).toBe(1);
    // Les lignes seules, puis leurs articles d'un coup : le geste est en haut de l'écran, pas sous la cent vingtième ligne.
    await deposer();
    await p.locator('#la-creer').selectOption('non');
    expect(await p.locator('#la-neufs').count()).toBe(0);
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count()).toBe(120);
    expect([await catalogue(p), (await lignes(p)).every((l) => l[4] === 'charge')]).toEqual([0, true]);
    expect(await texte(p, '#ac-avant')).toContain('120 lignes hors du catalogue : elles n\'entrent pas en stock');
    // Chaque ligne garde sa référence, devant son nom : l'article créé d'un clic la prend pour code.
    expect((await lignes(p))[0]?.[0]).toBe('SR-1001Brakepad1');
    await p.locator('#ac-avant [data-avant=articles]').click();
    await expect.poll(toast).toContain('120 articles créés, suivis en stock');
    expect([await catalogue(p), (await lignes(p)).every((l) => l[4] === 'stock')]).toEqual([120, true]);
    expect(await p.evaluate(() => { const c = (window as unknown as { __data: { catalog: Obj[] } }).__data.catalog[1]; return [c?.code, c?.label]; })).toEqual(['SR-1002', 'Brake pad 2']);
    expect(await texte(p, '#ac-avant')).not.toContain('hors du catalogue');
    await p.locator('#toast-undo').click();
    await expect.poll(() => catalogue(p)).toBe(0);
    expect((await lignes(p)).every((l) => l[4] === 'charge')).toBe(true);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('le comptable interne saisit les achats sans tenir le catalogue : ses lignes entrent, et la fenêtre dit qui y ajoutera les articles', async () => {
    const patron = await a.personne('nadia'), ines = await a.personne('ines-compta');
    const { ent } = await a.entreprise(patron.jeton, { societe: COMMERCE, objets: [...fournisseurs, ['catalog', plaquette]] });
    const inv = await a.api('POST', `/entreprises/${ent}/invitations`, patron.jeton, { email: ines.email, roles: ['comptabilite_interne'] });
    expect((await a.api('POST', '/invitations/accepter', ines.jeton, { jeton: inv.corps.jeton })).statut).toBe(200);
    const { p, erreurs, photo } = await a.ouvrir(ines.jeton, ent, '#/achat/new/tn');
    await p.locator('#b-importer-lignes').click();
    await p.locator('#la-texte').fill('Réf\tDésignation\tQté\tPU HT\nSR-1001\tPlaquette\t10\t4,500\nSR-7\tDisque\t2\t30,000\nSR-8\tÉtrier\t1\t80,000');
    await expect.poll(() => texte(p, '#la-ferme')).toBe('2 articles de cette facture ne sont pas au catalogue. Ton rôle ne te laisse pas compléter le catalogue : ces lignes entrent sans article. Le propriétaire ou un administrateur peut les y ajouter.');
    expect(await p.locator('#la-creer').count()).toBe(0);
    await photo('role-sans-catalogue');
    await p.locator('#la-ok').click();
    await expect.poll(async () => (await lignes(p)).map((l) => [l[0], l[4]])).toEqual([['Plaquettedefreinavant', 'stock'], ['SR-7Disque', 'charge'], ['SR-8Étrier', 'charge']]);
    expect(await catalogue(p)).toBe(1);
    expect(await p.locator('[data-creer-tout], [data-avant=articles]').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : la même facture, d\'un fichier reçu, sans que rien ne dépasse', async () => {
    const { jeton } = await a.personne('omar');
    const { ent } = await a.entreprise(jeton, { societe: COMMERCE, objets: fournisseurs });
    const { p, erreurs, photo } = await a.ouvrir(jeton, ent, '#/achat/new/cn', { viewport: { width: 390, height: 664 }, isMobile: true, hasTouch: true });
    await p.locator('#b-importer-lignes').tap();
    await photo('tel-vide');
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#la-fichier').tap()]);
    await choix.setFiles(XLSX);
    await expect.poll(() => texte(p, '#la-bilan'), { timeout: 20_000 }).toMatch(/^120 lignes · /);
    await photo('tel-lu');
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    await p.locator('#la-passer').tap();
    await p.locator('#la-taux').fill('3,1');
    await p.locator('#la-ok').tap();
    await expect.poll(() => fenetre(p).count()).toBe(0);
    await expect.poll(() => p.locator('#ac-tel-l [data-ac-l]').count(), { timeout: 20_000 }).toBe(120);
    await photo('tel-facture');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('des lignes sans article : leurs fiches se créent d\'un coup, et les frais se lisent en tableau', async () => {
    const { jeton } = await a.personne('ines');
    const l = (k: number): Obj => ({ label: `Lampe modèle ${k}`, qty: 10 * k, unit: 'pièce', unitPrice: 2 + k / 10, vatRate: 0, destination: 'charge', deductible: true });
    const achat = (id: string, number: string, supplierId: string, lines: Obj[], plus: Obj = {}): Obj => ({ id, kind: 'facture', number, date: jourDe(-3), dueDate: '', supplierId, currency: 'DT', exchangeRate: 1, category: '', fees: 0, withholdingRate: 0, tvaRecuperable: true,
      createdAt: Date.now(), payments: [], attachments: [], notes: '', lines, ...plus });
    const { ent, lire } = await a.entreprise(jeton, { societe: COMMERCE, objets: [...fournisseurs, ['purchases', achat('p1', 'F-9', 'tn', Array.from({ length: 9 }, (_, k) => l(k + 1)), { category: 'Achats de marchandises' })],
      ['purchases', achat('b1', 'B-1', 'tn', [1, 2, 3, 4].map(l), { category: 'Petit équipement' })],
      ['purchases', achat('t1', 'TR-1', 'cn', [{ label: 'Transit', qty: 1, unit: '', unitPrice: 90, vatRate: 19, destination: 'charge', deductible: true }], { approchePour: 'p1' })]] });
    const { p, erreurs, photo, toast, aller } = await a.ouvrir(jeton, ent, '#/achat/p1/modifier');
    await expect.poll(() => texte(p, '#b-sans-article'), { timeout: 20_000 }).toContain('9 lignes ne sont pas dans ton catalogue : elles entrent en charge, pas en stock.');
    await photo('sans-article');
    // Les mêmes lignes rangées en petit équipement sont une charge : rien n'est proposé.
    await aller('#/achat/b1/modifier');
    await expect.poll(() => p.locator('#b-lines tr[data-i]').count(), { timeout: 20_000 }).toBe(4);
    expect(await p.locator('#b-sans-article').count()).toBe(0);
    await aller('#/achat/p1/modifier');
    await p.locator('#b-sans-article [data-creer-tout]').click();
    await expect.poll(toast).toContain('9 articles créés, suivis en stock');
    expect((await lignes(p)).every((x) => x[4] === 'stock')).toBe(true);
    expect(await p.locator('#b-sans-article').count()).toBe(0);
    await p.locator('#save').click();
    await expect.poll(async () => (await lire()).filter((x) => x.collection === 'catalog').length, { timeout: 20_000 }).toBe(9);
    await aller('#/clients');
    await aller('#/achat/p1');
    await expect.poll(() => p.locator('#ac-revient tbody tr').count(), { timeout: 20_000 }).toBe(9);
    expect(net(await p.locator('#ac-revient tbody tr').first().innerText())).toBe('Lampe modèle 1 2,100 DT + 0,160 DT 2,260 DT');
    await photo('revient-tableau');
    expect(erreurs).toEqual([]);
  }, 120_000);
});
