// Le transport écrit sur la facture de l'usine (1.390.499, manque n° 5 des vidéos ; docs/achats.md), joué à la souris et au pouce : où ça se propose, où ça se choisit, où ça se
// défait. Le calcul se prouve à part (tests/moteur/fret-facture-1390-499.test.ts). Chiffres et noms inventés.
import { describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { atelier, jourDe, net, type Obj } from './atelier-ventes.ts';

const a = atelier('fret-facture-1390-499');
const article = (itemId: string, label: string, qty: number, prix: number): Obj => ({ itemId, label, qty, unit: 'pièce', unitPrice: prix, vatRate: 0, destination: 'stock', deductible: true });
const frais = (label: string, prix: number, plus: Obj = {}): Obj => ({ label, qty: 1, unit: '', unitPrice: prix, vatRate: 0, destination: 'charge', deductible: true, ...plus });
const FICHES: [string, Obj][] = [['suppliers', { id: 'yiwu', name: 'Yiwu Trade', country: 'Chine', currency: 'USD' }],
  ...[['lan', 'LN-1', 'Lanterne'], ['pla', 'PL-2', 'Plateau cuivre']].map(([id, code, label]) => ['catalog', { id, code, label, unit: 'pièce', unitPrice: 0, vatRate: 19, tracked: true }] as [string, Obj])];
// 1 040 $ et 416 $ : cinq septièmes et deux septièmes. 200 $ de fret et 36 $ d'assurance, à 3,150 : 743,400 DT, soit 5,310 DT la lanterne et 4,248 DT le plateau.
const facture = (plus: Obj = {}, lines: Obj[] = [article('lan', 'Lanterne', 100, 10.4), article('pla', 'Plateau cuivre', 50, 8.32), frais('Ocean freight', 200), frais('Insurance', 36)]): [string, Obj] =>
  ['purchases', { id: 'p1', kind: 'facture', number: 'YT-88', date: jourDe(-3), dueDate: jourDe(27), supplierId: 'yiwu', currency: 'USD', exchangeRate: 3.15, fees: 0, withholdingRate: 0, tvaRecuperable: true, category: 'Achats de marchandises', payments: [], attachments: [], lines, ...plus }];
const chez = async (qui: string, hash: string, objets: [string, Obj][] = [...FICHES, facture()], opts: Obj = {}) => {
  const { jeton } = await a.personne(qui), e = await a.entreprise(jeton, { objets, societe: { activity: 'gros' } }), o = await a.ouvrir(jeton, e.ent, hash, opts);
  // Ce que le serveur garde de la facture : où va chaque ligne.
  const garde = async () => (((await e.objet('purchases', 'p1')) as Obj | undefined)?.contenu.lines as Obj[]).map((l) => (l.approche ? 'dans le coût' : String(l.destination)));
  return { ...o, ...e, jeton, garde, annuler: () => o.p.locator('#toast button', { hasText: 'Annuler' }).click(), dit: () => o.toast().then(net) };
};
const texte = (p: Page, sel: string) => p.locator(sel).innerText({ timeout: 500 }).then(net).catch(() => '');
const choix = (p: Page, i: number) => p.locator(`#b-lines tr[data-i="${i}"] select[data-k=destination]`);
const destinations = (p: Page) => p.locator('#b-lines select[data-k=destination]').evaluateAll((xs) => xs.map((x) => (x as HTMLSelectElement).value));
const deborde = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
const TEL = { viewport: { width: 390, height: 1500 }, isMobile: true, hasTouch: true };

describe('le transport écrit sur la facture de l\'usine, à l\'écran (1.390.499)', () => {
  it('à l\'ordinateur : la facture cite ses frais, un bouton les compte, « Annuler » les rend, et la page relue dit le nouveau coût', async () => {
    const v = await chez('hedi', '#/achat/p1/modifier', [...FICHES, facture()], { viewport: { width: 1440, height: 1100 } }), { p } = v;
    await expect.poll(() => texte(p, '#b-fret'), { timeout: 20_000 }).toBe('« Ocean freight », « Insurance » (236,00 USD) restent en charge : le coût de tes articles ne les compte pas. Les compter dans leur coût');
    await v.photo('invite');
    await p.locator('#b-fret-compter').click();
    await expect.poll(v.dit).toContain('2 lignes comptent dans le coût des articles');
    expect(await destinations(p)).toEqual(['stock', 'stock', 'approche', 'approche']);
    expect(await p.locator('#b-fret').count()).toBe(0);
    await v.annuler();
    await expect.poll(() => destinations(p)).toEqual(['stock', 'stock', 'charge', 'charge']);
    // Une seule à la fois, depuis la liste de la ligne : l'invite ne cite plus que l'autre.
    await choix(p, 3).selectOption({ label: 'Dans le coût' });
    await expect.poll(() => texte(p, '#b-fret')).toBe('« Ocean freight » (200,00 USD) reste en charge : le coût de tes articles ne le compte pas. Le compter dans leur coût');
    await p.locator('#b-fret-compter').click();
    await expect.poll(v.dit).toContain('« Ocean freight » compte dans le coût des articles');
    await p.locator('#save').click();
    await expect.poll(v.garde, { timeout: 20_000 }).toEqual(['stock', 'stock', 'dans le coût', 'dans le coût']);
    await v.aller('#/achat/p1');
    await expect.poll(() => texte(p, '#ac-approche-recue'), { timeout: 20_000 }).toContain('Frais d\'approche : 743,400 DT, écrits sur cette facture. Ils entrent');
    expect(await texte(p, '#ac-approche-recue')).toMatch(/Lanterne : 32,760 DT → 38,070 DT l'unité.*Plateau cuivre : 26,208 DT → 30,456 DT l'unité/);
    expect(await texte(p, '#b-dest')).toBe('Ce que chaque destination coûte : Stock 1 456,00 USD · Dans le coût 236,00 USD.');
    await v.photo('page-relue');
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('« Dans le coût » s\'offre dès qu\'une ligne entre en stock, sans perdre la case où l\'on est', async () => {
    const { p, erreurs } = await chez('mouna', '#/achat/p1/modifier', [...FICHES, facture({ exchangeRate: 1, currency: 'DT' }, [frais('Vase', 10), frais('Transport', 5)])]);
    const options = async (i: number) => (await choix(p, i).locator('option').allInnerTexts()).map((x) => x.trim());
    await choix(p, 1).waitFor({ timeout: 20_000 });
    expect(await options(1)).toEqual(['Charge', 'Stock', 'Immobilisation']);
    await choix(p, 0).focus();
    await choix(p, 0).selectOption('stock');
    await expect.poll(() => options(1)).toEqual(['Charge', 'Stock', 'Immobilisation', 'Dans le coût']);
    expect(await p.evaluate(() => [document.activeElement?.closest('tr')?.getAttribute('data-i'), (document.activeElement as HTMLElement).dataset.k])).toEqual(['0', 'destination']);
    // Ce vase n'a pas d'article suivi : le transport se choisit, il ne se propose pas.
    expect(await p.locator('#b-fret').count()).toBe(0);
    await choix(p, 0).selectOption('charge');
    await expect.poll(() => options(1)).toEqual(['Charge', 'Stock', 'Immobilisation']);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('au téléphone : la feuille de la ligne a la même réponse, la dit en clair, et rien ne dépasse', async () => {
    const { jeton } = await a.personne('omar'), e = await a.entreprise(jeton, { objets: [...FICHES, facture()], societe: { activity: 'gros' } });
    for (const width of [320, 390]) {
      const { p, cx, erreurs, photo } = await a.ouvrir(jeton, e.ent, '#/achat/p1/modifier', { ...TEL, viewport: { width, height: 1500 } });
      // La devise et son cours tiennent dans la page : le cours se lisait une lettre par ligne, et à 320 points toute la page sortait de l'écran.
      await p.locator('#ac-puce-dev').waitFor({ timeout: 20_000 });
      expect([await deborde(p), await p.locator('.b-rate-lbl').evaluate((x) => x.getBoundingClientRect().height < 30)], String(width)).toEqual([0, true]);
      await p.locator('#ac-tel-l [data-ac-l="2"]').tap();
      const feuille = p.locator('.t-feuille');
      expect(await feuille.locator('[data-tf-dest]').allInnerTexts()).toEqual(['Charge', 'Stock', 'Immobilisation', 'Dans le coût']);
      await feuille.locator('[data-tf-dest="approche"]').tap();
      await expect.poll(() => texte(p, '[data-tf-dest-dit]')).toBe('Transport, assurance ou emballage écrit sur cette facture : réparti dans le coût de ses articles en stock');
      // Aucun mot coupé, aucun bouton hors de la feuille.
      const coupes = await feuille.locator('[data-tf-dest]').evaluateAll((xs) => xs.filter((x) => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > document.documentElement.clientWidth).map((x) => x.textContent));
      expect(coupes, String(width)).toEqual([]);
      await photo(`tel-feuille-${width}`);
      await feuille.locator('[data-tf-ok]').tap();
      await expect.poll(() => texte(p, '#ac-tel-l [data-ac-l="2"]')).toContain('Dans le coût');
      expect(await deborde(p)).toBeLessThanOrEqual(0);
      await photo(`tel-lignes-${width}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('sur « Coût de revient » : un bouton les compte, un autre en rend un, et ce qu\'on a déjà tapé reste', async () => {
    const v = await chez('leila', '#/arrivage/p1', [...FICHES, facture()], { viewport: { width: 1440, height: 1000 } }), { p } = v, coef = () => texte(p, '.arr-coef strong');
    await expect.poll(() => texte(p, '#arr-ailleurs'), { timeout: 20_000 }).toBe('Cette facture porte aussi « Ocean freight », « Insurance » (236,00 $), en charge : ce coût ne les compte pas. Les compter dans le coût');
    expect(await coef()).toBe('3,150');
    await p.locator('[name=declaration]').fill('IM4 · 2026/0042');
    await v.photo('arrivage-avant');
    await p.locator('#arr-compter').click();
    await expect.poll(v.garde, { timeout: 20_000 }).toEqual(['stock', 'stock', 'dans le coût', 'dans le coût']);
    // (1 456 $ + 236 $) × 3,150 ÷ 1 456 $.
    await expect.poll(coef).toBe('3,661');
    expect(await p.locator('tr[data-ligne]').evaluateAll((xs) => xs.map((x) => [x.querySelector('th')?.innerText, x.querySelector('[data-ligne-dt]')?.textContent?.replace(/\s/g, ' ')]))).toEqual([['Ocean freight', '630,000'], ['Insurance', '113,400']]);
    expect([await p.locator('#arr-ailleurs').count(), await p.locator('[name=declaration]').inputValue()]).toEqual([0, 'IM4 · 2026/0042']);
    await v.photo('arrivage-apres');
    await p.locator('[data-oter="3"]').click();
    await expect.poll(v.dit).toContain('« Insurance » reste en charge');
    await expect.poll(coef).toBe('3,583');
    expect(await texte(p, '#arr-ailleurs')).toContain('« Insurance » (36,00 $), en charge : ce coût ne le compte pas.');
    await v.annuler();
    await expect.poll(v.garde, { timeout: 20_000 }).toEqual(['stock', 'stock', 'dans le coût', 'dans le coût']);
    await expect.poll(coef).toBe('3,661');
    expect(v.erreurs).toEqual([]);
  }, 120_000);

  it('sur un portable, les noms des cases de la marchandise ne se marchent pas dessus', async () => {
    const { p, erreurs, photo } = await chez('salma', '#/arrivage/p1');
    await p.locator('#arr').waitFor({ timeout: 20_000 });
    // De combien chaque nom dépasse de sa case (douze points la séparent de la suivante), et sur quelle rangée elle est.
    const cases = () => p.locator('#arr-1 .arr-champs > .field').evaluateAll((l) => l.map((x) => {
      const r = document.createRange(), b = x.getBoundingClientRect(); r.selectNodeContents(x.querySelector('.fl, label') ?? x);
      return { depasse: r.getBoundingClientRect().right - b.right, haut: b.top };
    }));
    const rangees = async () => { const h = (await cases()).map((c) => c.haut); return Math.max(...h) - Math.min(...h) < 10 ? 1 : 2; };
    // Les portables les plus courants (1280, 1366), et de part et d'autre de chaque bascule de la page.
    for (const [largeur, combien] of [[901, 2], [960, 1], [1120, 1], [1121, 2], [1280, 2], [1366, 2], [1430, 2], [1440, 1], [1920, 1]] as const) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await expect.poll(rangees, { message: `à ${largeur}` }).toBe(combien);
      expect((await cases()).filter((c) => c.depasse > 6), `à ${largeur}`).toEqual([]);
      if (largeur === 1280) await photo('portable');
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('un mois clôturé ne bouge plus : la facture ne propose rien, et la page du coût dit pourquoi', async () => {
    const { jeton } = await a.personne('sami'), e = await a.entreprise(jeton, { objets: [...FICHES, facture({ date: jourDe(-40), dueDate: jourDe(-10) })], societe: { activity: 'gros' } });
    expect((await a.api('POST', `/entreprises/${e.ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: jourDe(-39) }] })).statut).toBe(200);
    const { p, erreurs } = await a.ouvrir(jeton, e.ent, '#/arrivage/p1');
    await expect.poll(() => texte(p, '#arr-ailleurs'), { timeout: 20_000 }).toContain('Le mois de cette facture est clôturé : son coût ne change plus.');
    expect(await p.locator('#arr-compter').count()).toBe(0);
    await p.evaluate(() => { location.hash = '#/achat/p1/modifier'; });
    await p.locator('#b-lines').waitFor({ timeout: 20_000 });
    expect(await p.locator('#b-fret').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('une longue facture : l\'invite est sous l\'écran, « Avant d\'enregistrer » la dit aussi', async () => {
    const { p, erreurs } = await chez('karim', '#/achat/new/yiwu', FICHES);
    await p.locator('#b-importer-lignes').click({ timeout: 20_000 });
    await p.locator('#la-texte').fill([['Item', 'Description', 'Qty', 'Unit price'], ...Array.from({ length: 8 }, (_, i) => ['LN-1', 'Lanterne', String(10 + i), '10.40']), ['', 'Ocean freight', '1', '200.00']].map((r) => r.join('\t')).join('\n'));
    await p.locator('#la-fret').uncheck();
    await p.locator('#la-taux').fill('3,15');
    await p.locator('#la-ok').click();
    await expect.poll(() => p.locator('li:has([data-avant=fret])').innerText({ timeout: 500 }).then(net).catch(() => ''), { timeout: 20_000 }).toBe('« Ocean freight » (200,00 USD) : en charge, pas dans le coût des articles Le compter');
    await p.locator('[data-avant=fret]').click();
    await expect.poll(async () => (await destinations(p))[8]).toBe('approche');
    expect(await p.locator('[data-avant=fret]').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('dans le fichier de l\'usine : une case, cochée d\'avance, répartit le fret ; décochée, il reste une charge', async () => {
    const colle = [['Item', 'Description', 'Qty', 'Unit price', 'Amount'], ['LN-1', 'Lanterne', '100', '10.40', '1040.00'], ['PL-2', 'Plateau cuivre', '50', '8.32', '416.00'], ['', 'Ocean freight', '1', '200.00', '200.00'], ['', 'TOTAL', '', '', '1656.00']].map((r) => r.join('\t')).join('\n');
    const { p, erreurs, photo } = await chez('ines', '#/achat/new/yiwu', FICHES);
    for (const coche of [true, false]) {
      await p.locator('#b-importer-lignes').click({ timeout: 20_000 });
      await p.locator('#la-texte').fill(colle);
      await expect.poll(() => texte(p, '#la-fret-z')).toBe('« Ocean freight » (200,00 USD) : le répartir dans le coût des articles. Sans ça, il reste une charge à part.');
      expect(await p.locator('#la-fret').isChecked()).toBe(true);
      expect(await texte(p, '#la-notes')).not.toContain('Des frais entrent en charge');
      // La ligne du tableau dit la même chose que la case, et la case garde la main.
      const etats = () => p.locator('#la-apercu tbody .badge').allInnerTexts();
      expect(await etats()).toEqual(['article connu', 'article connu', 'dans le coût', 'total']);
      if (coche) await photo('fenetre');
      else {
        await p.locator('#la-fret').uncheck();
        await expect.poll(etats).toEqual(['article connu', 'article connu', 'en charge', 'total']);
        expect(await p.evaluate(() => document.activeElement?.id)).toBe('la-fret');
      }
      if (await p.locator('#la-deja').count()) await p.locator('#la-deja').selectOption({ label: 'La remplacer' }).catch(() => p.locator('#la-deja').selectOption({ index: 1 }));
      if (await p.locator('#la-passer').count()) await p.locator('#la-passer').click();
      if (await p.locator('#la-taux').count()) await p.locator('#la-taux').fill('3,15');
      await p.locator('#la-ok').click();
      await expect.poll(() => destinations(p), { message: coche ? 'cochée' : 'décochée' }).toEqual(['stock', 'stock', coche ? 'approche' : 'charge']);
    }
    expect(erreurs).toEqual([]);
  }, 120_000);
});
