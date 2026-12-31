// (1.390.430, affichage au téléphone et à la tablette, constats 4, 5 et 17) Les pièces se saisissent au doigt.
//
// À la tablette, le nom d'un article tenait dans une case de 69 points sur une facture et de 97 sur un achat, la date se coupait à
// « 25/12/20 », et la dernière colonne sortait du cadre : une ligne prend désormais deux rangées, le nom sur toute la largeur, les chiffres
// dessous. À la souris, rien ne bouge (l'écran de saisie garde ses cases et leur ordre).
//
// Au téléphone, une ligne d'achat empilait huit petites cases : elle se touche, et sa feuille monte du bas, comme celle d'une facture.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jouerLots } from './jouer-guides.ts';
import { boite, IPHONE, jour, monterTelephone, net, photo, taper, touchable, type Artisan, type Ecran } from './outils-telephone.ts';

const TABLETTES: Array<[number, number]> = [[768, 1024], [820, 1180], [844, 390], [1024, 768], [1180, 820], [1280, 800], [1366, 1024]];
const PETIT: Ecran = { largeur: 320, hauteur: 568, doigt: true };

// Ce qui se lit mal sur la page ouverte : une case trop étroite, une valeur coupée, une case hors de son cadre.
const malRange = (lignes: string) => {
  const dit: string[] = [], cadre = document.querySelector<HTMLElement>('.lignes-cadre');
  if (!cadre) return ['pas de lignes'];
  const c = cadre.getBoundingClientRect(), zoom = c.width / (cadre.offsetWidth || 1);
  for (const x of document.querySelectorAll<HTMLInputElement>(`${lignes} [data-k=label]`)) if (x.offsetWidth < 200) dit.push(`la désignation fait ${x.offsetWidth} points`);
  for (const x of document.querySelectorAll<HTMLElement>(`${lignes} :is(input, select, button, td)`)) {
    const r = x.getBoundingClientRect();
    if (r.width && (r.right > c.right + zoom || r.left < c.left - zoom)) dit.push(`« ${x.dataset.k ?? x.className} » sort du cadre de ${Math.round(Math.max(r.right - c.right, c.left - r.left))}`);
  }
  // Ce que porte la colonne de gauche tient dans la sienne : plus large, celle de droite le recouvre (la rangée de boutons d'une commande, le 31/12/2026).
  const gauche = document.querySelector<HTMLElement>('#view .editor > .ed-gauche');
  if (gauche?.offsetWidth) for (const x of gauche.children) {
    const trop = Math.round(x.getBoundingClientRect().right - gauche.getBoundingClientRect().right);
    if (trop > 1) dit.push(`« ${x.id || x.className} » passe de ${trop} points sous la colonne de droite`);
  }
  // Et les boutons qui ajoutent une ligne tiennent dans leur carte : sans passer à la ligne, le dernier en sortait.
  for (const b of document.querySelectorAll<HTMLElement>('#view .editor .catalog-pick > *')) {
    const trop = Math.round(b.getBoundingClientRect().right - (b.closest('.panel') ?? b).getBoundingClientRect().right);
    if (b.offsetWidth && trop > 1) dit.push(`« ${b.id || b.className} » sort de sa carte de ${trop} points`);
  }
  // Un nombre plus long que sa case se coupe sans le dire, et un total écrit d'un trait passe sur le bouton d'à côté.
  for (const x of document.querySelectorAll<HTMLElement>(`${lignes} td.total`)) if (x.scrollWidth > x.clientWidth + 1) dit.push(`le total « ${x.innerText} » déborde (${x.scrollWidth} pour ${x.clientWidth})`);
  for (const x of document.querySelectorAll<HTMLElement>('#view .editor .pay-grid > *')) if (x.scrollWidth > x.clientWidth + 1) dit.push(`le règlement « ${x.innerText.replace(/\s+/g, ' ')} » déborde (${x.scrollWidth} pour ${x.clientWidth})`);
  for (const x of document.querySelectorAll<HTMLInputElement>(`${lignes} input[data-montant], #view .editor .d-txt`)) if (x.offsetWidth && x.scrollWidth > x.clientWidth + 1) dit.push(`« ${x.value} » est coupé (${x.scrollWidth} pour ${x.clientWidth})`);
  // Une date prend 95 points avec la police d'ici, et un peu plus avec une autre : sa case en garde cent. La place du texte se calcule,
  // marges retirées : `clientWidth` les compte dans Chromium 141, et ne les compte plus dans le 158.
  for (const x of document.querySelectorAll<HTMLInputElement>('#view .editor .d-txt')) {
    const s = getComputedStyle(x), place = Math.round(x.offsetWidth - [s.paddingLeft, s.paddingRight, s.borderLeftWidth, s.borderRightWidth].reduce((n, v) => n + Number(v.replace('px', '')), 0));
    if (x.offsetWidth && place < 100) dit.push(`la date « ${x.value} » n'a que ${place} points`);
  }
  return [...new Set(dit)];
};

describe('les pièces au doigt', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>; let a: Artisan;
  const L = [{ label: 'Ciment gris 50 kg haute résistance pour ouvrages', itemId: 'ciment', qty: 1200, unit: 'sac', unitPrice: 1180.25, vatRate: 19 }, { label: 'Livraison sur chantier et déchargement', qty: 1, unit: 'forfait', unitPrice: 180, vatRate: 19 }];
  beforeAll(async () => {
    t = await monterTelephone('pieces-430');
    a = await t.artisan([['clients', { id: 'c1', name: 'Société Méditerranéenne de Matériaux' }], ['suppliers', { id: 's1', name: 'Ciments de Bizerte' }],
      ['catalog', { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 1250, vatRate: 19, tracked: true, initialQty: 1000 }],
      ['catalog', { id: 'lait', label: 'Lait demi-écrémé 1 L', unit: 'boîte', unitPrice: 2, costPrice: 1.4, vatRate: 7, tracked: true, parLot: true, initialQty: 10 }],
      ['catalog', { id: 'peinture', label: 'Peinture blanche 25 kg', unit: 'pot', unitPrice: 90, vatRate: 19, tracked: true }],
      ['documents', { id: 'f-1', type: 'facture', number: '', status: 'brouillon', date: jour(), clientId: 'c1', createdAt: 5, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: L }],
      ['supplierOrders', { id: 'cf-1', number: 'BC-F-2026-001', status: 'brouillon', supplierId: 's1', date: jour(), createdAt: 2, currency: 'DT', lines: L.map((l, i) => ({ ...l, id: `l${i}` })) }],
      ['purchases', { id: 'p-1', kind: 'facture', number: 'CIM-004571', supplierId: 's1', date: jour(), createdAt: 1, payments: [], lines: [{ ...L[0], destination: 'stock' }, { label: 'Transport', qty: 1, unitPrice: 85, vatRate: 19, destination: 'charge' }] }]]);
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });
  const enregistrer = (p: Page) => p.getByRole('button', { name: 'Enregistrer l\'achat' }).filter({ visible: true }).first();
  const sansRappel = (p: Page) => p.evaluate(() => { document.querySelectorAll('.guide-appel').forEach((e) => { e.remove(); }); });

  it('à la tablette, une facture, un achat et une commande : le nom de l\'article se lit, la date est entière, rien ne sort du cadre', async () => {
    const trouve: string[] = [];
    for (const [ou, titre, lignes] of [['doc/f-1', 'facture', '#lines'], ['achat/p-1/modifier', 'achat', '#b-lines'], ['commandef/cf-1', 'commande', '#cf-lines']] as const) {
      const { cx, p, erreurs } = await t.ouvrir(a, `#/${ou}`, { largeur: 1366, hauteur: 1024, doigt: true });
      await p.locator(`${lignes} [data-k=label]`).first().waitFor();
      for (const [w, h] of TABLETTES) {
        await p.setViewportSize({ width: w, height: h }); await p.waitForTimeout(300);
        trouve.push(...(await p.evaluate(malRange, lignes)).map((x) => `${titre} à ${w} × ${h} : ${x}`));
        if (w === 820) { await sansRappel(p); await p.locator('.lignes-cadre').scrollIntoViewIfNeeded(); await photo(p, `430-${titre}-820`); }
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(trouve).toEqual([]);
  }, 180_000);

  it('à la souris, l\'écran de saisie ne bouge pas : une ligne, une rangée, même dans une fenêtre étroite', async () => {
    for (const [ou, lignes] of [['doc/f-1', '#lines'], ['achat/p-1/modifier', '#b-lines']] as const) {
      const { cx, p } = await t.ouvrir(a, `#/${ou}`, { largeur: 1440, hauteur: 900, doigt: false });
      await p.locator(`${lignes} [data-k=label]`).first().waitFor();
      for (const w of [1440, 1280, 1024]) {
        await p.setViewportSize({ width: w, height: 900 }); await p.waitForTimeout(250);
        const haut = (k: string) => p.locator(`${lignes} tr:first-child [data-k=${k}]`).evaluate((e) => { const r = e.getBoundingClientRect(); return Math.round(r.top + r.height / 2); });
        expect(Math.abs(await haut('label') - await haut('qty')), `${ou} à ${w}`).toBeLessThan(14);
      }
      expect(await p.locator('.t-feuille').count()).toBe(0);
      await cx.close();
    }
  }, 120_000);

  it('au plus petit téléphone, un achat s\'écrit au doigt : la ligne, sa feuille, « Valider » toujours à l\'écran, et l\'achat est enregistré', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/new', PETIT);
    await p.locator('#ac-main').tap();
    await sansRappel(p);
    const premiere = p.locator('#ac-tel-l [data-ac-l="0"]');
    expect(net(await premiere.innerText())).toContain('Ce que tu as acheté');
    expect(await p.locator('#b-lines').isVisible()).toBe(false);
    // « + Ligne libre » ouvre la ligne qui attend, sans en ajouter une seconde.
    await p.locator('#add-line').tap();
    const feuille = p.locator('.t-feuille');
    await feuille.waitFor();
    expect(await p.locator('#ac-tel-l .t-l').count()).toBe(1);
    const valider = feuille.locator('[data-tf-ok]');
    expect((await boite(valider)).bas).toBeLessThanOrEqual(PETIT.hauteur);
    expect(await touchable(valider)).toBe(true);
    // Sans désignation, « Valider » dit ce qui manque et garde la feuille.
    await valider.tap();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('Écris ce que tu as acheté');
    // Le catalogue se propose, dans l'écran.
    await taper(feuille.locator('[data-tf-nom]'), 'lait');
    const liste = feuille.locator('.sugg-pop');
    await liste.locator('.sugg-it').first().waitFor();
    const l = await boite(liste);
    expect([l.gauche >= 0, l.droite <= PETIT.largeur]).toEqual([true, true]);
    await photo(p, '430-tel-propose');
    await liste.locator('.sugg-it').first().tap();
    await expect.poll(() => feuille.locator('[data-tf-nom]').inputValue()).toBe('Lait demi-écrémé 1 L');
    expect(await feuille.locator('[data-tf-dest="stock"]').getAttribute('class')).toContain('on');
    expect(await feuille.locator('[data-tva="7"]').getAttribute('class')).toContain('on');
    await feuille.locator('[data-tf="qty"]').fill('24');
    await feuille.locator('[data-tf="unitPrice"]').fill('1,350');
    // Suivi par lot : son numéro se tape ici.
    await feuille.locator('[data-tf-lot]').fill('L-2612');
    await expect.poll(async () => net(await feuille.locator('.tf-tot').innerText())).toBe('Total de la ligne 32,400 HT soit 34,668 TTC');
    await valider.tap();
    expect(await feuille.count()).toBe(0);
    expect(net(await premiere.innerText())).toContain('24 boîtes × 1,350 · TVA 7 % · Stock');
    // Une seconde ligne, sans TVA à récupérer ; puis une troisième, retirée depuis sa feuille.
    await p.locator('#add-line').tap();
    await taper(feuille.locator('[data-tf-nom]'), 'Transport');
    await feuille.locator('[data-tf="unitPrice"]').fill('10');
    await feuille.locator('[data-tf-ded="0"]').tap();
    await valider.tap();
    await p.locator('#add-line').tap();
    await feuille.locator('[data-tf-suppr]').tap();
    await expect.poll(() => p.locator('#ac-tel-l .t-l').count()).toBe(2);
    expect(net(await p.locator('#ac-tel-l [data-ac-l="1"]').innerText())).toContain('TVA non déductible');
    await p.locator('#ac-tel-l').scrollIntoViewIfNeeded();
    await photo(p, '430-tel-lignes');
    await p.locator('[data-combo=supplierId] .combo-btn').tap();
    await p.locator('[data-combo=supplierId] .combo-item, [data-combo=supplierId] [role=option]').filter({ hasText: 'Ciments de Bizerte' }).first().tap();
    await p.locator('#view input[name=number]').fill('FR-88');
    await p.locator('#view input[name=number]').blur();   // le pied de la pièce revient quand le clavier se range
    await enregistrer(p).tap();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toMatch(/^#\/achat\/(?!new)/);
    const lignes = await p.evaluate(() => (window as unknown as { __data: { purchases: Array<{ number: string; lines: Array<Record<string, unknown>> }> } }).__data.purchases.find((x) => x.number === 'FR-88')?.lines);
    expect(lignes?.map((x) => [x.label, Number(x.qty), Number(x.unitPrice), Number(x.vatRate), x.destination, x.deductible !== false, x.lot ?? ''])).toEqual([
      ['Lait demi-écrémé 1 L', 24, 1.35, 7, 'stock', true, 'L-2612'], ['Transport', 1, 10, 19, 'charge', false, '']]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('une feuille ouverte puis validée sans rien changer ne fait pas une pièce modifiée, et un refus ouvre la ligne sur la case qui manque', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/achat/p-1/modifier', IPHONE);
    await sansRappel(p);
    const ligne = p.locator('#ac-tel-l [data-ac-l="0"]'), feuille = p.locator('.t-feuille');
    await ligne.tap();
    // Un nombre à quatre chiffres se lit en entier entre « − » et « + ».
    expect(await feuille.locator('[data-tf="qty"]').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await feuille.locator('[data-tf-ok]').tap();
    await p.evaluate(() => { location.hash = '#/achats'; });
    await p.locator('#view h1').filter({ hasText: 'Achats' }).waitFor({ timeout: 10_000 });
    expect(await p.locator('.modal').count()).toBe(0);
    // Une ligne ajoutée sur une pièce enregistrée, puis un article sans prix : le refus rouvre sa feuille, sur le prix.
    await t.aller(p, '#/achat/new', /^Nouvelle facture d'achat/);
    await p.locator('#ac-main').tap();
    await p.locator('#ac-tel-l [data-ac-l="0"]').tap();
    await taper(feuille.locator('[data-tf-nom]'), 'peinture');
    await feuille.locator('.sugg-it').first().tap();
    await feuille.locator('[data-tf-ok]').tap();
    expect(net(await ligne.innerText())).toContain('prix à saisir');
    await p.locator('[data-combo=supplierId] .combo-btn').tap();
    await p.locator('[data-combo=supplierId] .combo-item, [data-combo=supplierId] [role=option]').filter({ hasText: 'Ciments de Bizerte' }).first().tap();
    await p.locator('#view input[name=number]').fill('FR-89');
    await p.locator('#view input[name=number]').blur();
    await enregistrer(p).tap();
    await feuille.waitFor();
    expect(await feuille.locator('[data-tf="unitPrice"]').getAttribute('class')).toContain('champ-faute');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le guide « Saisir une facture d\'achat » se suit au doigt : la ligne, sa feuille, son prix, puis l\'enregistrement', async () => {
    expect(await jouerLots(t, [['achat']], '430-guide')).toEqual([]);
  }, 180_000);
});
