// Commander à temps, à l'écran (1.390.408 ; docs/livraisons.md, D-408). Trente-six sacs qui partent par deux chaque jour, un
// fournisseur qui livre en quarante-cinq jours, et le dépôt de Sfax qui se vide pendant que le principal déborde. Ce que l'essai vérifie :
//   - l'accueil, la page Stock, ses alertes et la fiche de l'article disent les mêmes jours et la même quantité ;
//   - un dépôt sous son minimum se remplit depuis l'autre, en trois clics ; si aucun n'en a en trop, l'article se commande ;
//   - le minimum d'un dépôt se tape sur la fiche de l'article, seulement quand on a deux dépôts ;
//   - le magasinier lit les jours et les dépôts, pas le délai des fournisseurs ; un scan le dit aussi ;
//   - au téléphone, rien ne dépasse.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { scannette } from './atelier-ventes.ts';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Piece = [string, Record<string, unknown>];

describe('commander à temps, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const nom: Record<string, string> = { sac: 'Ciment gris 50 kg', col: 'Colle carrelage', pla: 'Plâtre 25 kg', fer: 'Fer à béton de 12', car: 'Carreau blanc 20 × 20' };
  const article = (id: string, unit: string, plus: Record<string, unknown> = {}): Piece => ['catalog', { id, label: nom[id], unit, unitPrice: 21, vatRate: 19, tracked: true, code: id.toUpperCase(), ...plus }];
  const bouge = (itemId: string, qty: number, j: number, plus: Record<string, unknown> = {}): Piece => ['stockAdjustments', { id: `m-${itemId}-${qty}-${j}-${String(plus.depotId ?? '')}`, itemId, qty, date: jour(j), unitCost: 15, note: '', source: 'manuel', createdAt: 1, ...plus }];
  const part = (itemId: string, qty: number): Piece[] => [-80, -40, -10].map((j) => bouge(itemId, -qty, j, { source: 'consommation' }));
  const ligne = (itemId: string, qty: number) => ({ itemId, label: nom[itemId], qty, unit: 'sac', unitPrice: 15, vatRate: 19 });
  // Trois commandes reçues en 40, 45 et 90 jours : 45 au milieu.
  const livraison = (n: number, depuis: number, delai: number, lignes: ReturnType<typeof ligne>[]): Piece[] => [
    ['supplierOrders', { id: `cf${n}`, number: `BCF-${n}`, status: 'envoyée', supplierId: 'biz', date: jour(depuis), dueDate: '', currency: 'DT', createdAt: n, lines: lignes }],
    ['receptions', { id: `br${n}`, number: `BR-${n}`, status: 'validée', supplierId: 'biz', orderId: `cf${n}`, orderNumber: `BCF-${n}`, date: jour(depuis + delai), currency: 'DT', notes: '', createdAt: n, validatedTs: n, lines: lignes.map((l, i) => ({ ...l, ligneCommande: i })) }]];
  const dossier: Piece[] = [['suppliers', { id: 'biz', name: 'Ciments de Bizerte' }], ['depots', { id: 'sfax', nom: 'Dépôt de Sfax' }],
    article('sac', 'sac', { code: '6194100001111' }), article('col', 'sac', { minStock: 10, stockCible: 30 }), article('pla', 'sac'), article('fer', 'barre', { seuilsDepots: { sfax: 10 } }), article('car', 'carton', { seuilsDepots: { sfax: 10 } }),
    bouge('sac', 186, -200), ...part('sac', 60), bouge('col', 89, -200), ...part('col', 30), bouge('pla', 285, -200), ...part('pla', 30),
    bouge('fer', 80, -20), bouge('fer', 3, -20, { depotId: 'sfax' }), bouge('car', 3, -20, { depotId: 'sfax' }),
    ...livraison(1, -400, 40, [ligne('sac', 10)]), ...livraison(2, -350, 45, [ligne('sac', 10)]), ...livraison(3, -300, 90, [ligne('sac', 10), ligne('col', 5), ligne('pla', 5)])];
  beforeAll(async () => { t = await monterTelephone('temps'); a = await t.artisan(dossier); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const deborde = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const rangees = (p: Page, sel: string) => p.locator(sel).evaluateAll((l) => l.map((tr) => [...tr.children].map((c) => (c as HTMLElement).innerText.replace(/\s+/g, ' ').trim())));
  const texte = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  const alertes = async (p: Page) => { await p.locator('#st-tabs button[data-tab=alertes]').click(); await p.locator('#st-body h2').first().waitFor(); };
  const membre = async (role: string): Promise<Artisan> => {
    const email = `temps-${role}-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: `Hela ${role}`, motDePasse });
    const jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    const inv = String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: [role] })).jeton);
    await t.api('POST', '/invitations/accepter', jeton, { jeton: inv });
    return { jeton, ent: a.ent };
  };
  const RYTHME = 'au rythme des trois derniers mois', DELAI = 'ton fournisseur livre en 45 jours environ.';

  it('les alertes disent les jours qu\'il reste, le délai et combien commander', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ORDINATEUR);
    await p.locator('#st-body table').waitFor();
    expect(net(await p.locator('#st-resume [data-stat=low]').innerText())).toBe('À recommander i 3 dont 2 articles dans un seul dépôt — voir lesquels');
    expect((await rangees(p, '#st-body tbody tr')).map((l) => l[0]).slice(0, 5)).toEqual([
      'Carreau blanc 20 × 20 Dépôt de Sfax : 3 pour un minimum de 10', 'Ciment gris 50 kg', 'Colle carrelage sous le seuil d\'alerte', 'Fer à béton de 12 Dépôt de Sfax : 3 pour un minimum de 10', 'Plâtre 25 kg']);
    await photo(p, 'temps-1-stock');
    await alertes(p);
    await expect.poll(() => rangees(p, '#st-body .panel:first-child tbody tr')).toEqual([
      ['Colle carrelage', `Sous le seuil d'alerte. Il t'en reste pour 4 jours ${RYTHME} ; ${DELAI} Commande maintenant.`, '4 sacs', '10', '45 ce qui part en 45 jours', 'Commander…'],
      ['Carreau blanc 20 × 20', 'Dépôt de Sfax : 3 pour un minimum de 10. Aucun autre dépôt n\'en a en trop.', '3 cartons', '—', '7', 'Commander…'],
      ['Fer à béton de 12', 'Dépôt de Sfax : 3 pour un minimum de 10. Dépôt principal peut lui en donner 7.', '83 barres', '—', '—', 'Transférer…']]);
    // Aucun seuil ne l'annonçait : trente-six sacs, deux par jour, quarante-cinq jours pour être livré.
    expect(await rangees(p, '#st-bientot tbody tr')).toEqual([
      ['Ciment gris 50 kg', `Il t'en reste pour 18 jours ${RYTHME} ; ${DELAI} Commande maintenant.`, '36 sacs', '90 ce qui part en 45 jours', 'Commander…']]);
    await photo(p, 'temps-2-alertes');
    // Le bon s'ouvre avec le fournisseur et la quantité annoncée.
    await p.locator('#st-bientot [data-commander]').click();
    await p.waitForURL(/#\/commandef\//);
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain('Ciments de Bizerte');
    await expect.poll(() => p.locator('#view input').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toContain('90');
    await photo(p, 'temps-3-bon');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('l\'accueil annonce les deux, et mène aux alertes', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    await expect.poll(async () => net(await p.locator('#view').innerText())).toContain('Ciment gris 50 kg : il en reste pour 18 jours, et une livraison prend 45 jours environ.');
    expect(net(await p.locator('#view').innerText())).toContain('Fer à béton de 12 (Dépôt de Sfax : 3 pour un minimum de 10)');
    await photo(p, 'temps-4-accueil');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la fiche de l\'article le dit une fois, au bon endroit', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/article/sac', ORDINATEUR);
    expect(await texte(p, '#art-temps')).toBe(`Il t'en reste pour 18 jours ${RYTHME} ; ${DELAI} Commande maintenant. i`);
    expect(await p.locator('.page-head .btn-primary').innerText()).toBe('Commander…');
    expect(await p.locator('#art-delai, #art-jours').count()).toBe(0);
    await photo(p, 'temps-5-article');
    // Deux cents jours devant soi : rien à commander, les deux faits à leur place.
    await t.aller(p, '#/article/pla', /Plâtre/);
    expect(await p.locator('.banner').count()).toBe(0);
    expect(await texte(p, '#art-delai')).toBe('Ce fournisseur livre en 45 jours environ. i');
    expect(await texte(p, '#art-jours')).toBe(`Il t'en reste pour 200 jours ${RYTHME}. i`);
    await photo(p, 'temps-6-article-tranquille');
    // Le dépôt qui se vide : le bouton principal le remplit, tout est déjà rempli.
    await t.aller(p, '#/article/fer', /Fer/);
    expect(await texte(p, '#art-depot-bas')).toBe('Dépôt de Sfax : 3 pour un minimum de 10. Dépôt principal peut lui en donner 7.');
    expect(await texte(p, '#art-depots')).toBe('Par dépôt i : Dépôt principal 80 barres · Dépôt de Sfax 3 barres (minimum 10)');
    await photo(p, 'temps-7-article-depot');
    await p.locator('.page-head .btn-primary').click();
    const f = p.locator('#tr-form');
    expect(await f.evaluate((e) => { const v = (n: string) => (e.querySelector(`[name=${n}]`) as HTMLInputElement).value; return [v('de'), v('vers'), v('qty')]; })).toEqual(['principal', 'sfax', '7']);
    await photo(p, 'temps-8-transfert');
    await p.locator('#tr-ok').click();
    await expect.poll(() => texte(p, '#art-depots')).toBe('Par dépôt i : Dépôt principal 73 barres · Dépôt de Sfax 10 barres');
    expect(await p.locator('#art-depot-bas').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le minimum d\'un dépôt se tape sur la fiche, et s\'efface en la vidant', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/article/pla', ORDINATEUR);
    const champ = (id: string) => p.locator(`#cat-depots [data-seuil-depot="${id}"]`);
    const ouvrir = async () => { await p.locator('#edit-item').click(); await champ('sfax').scrollIntoViewIfNeeded(); };
    const garder = async () => { await p.locator('#modal-root .modal-actions .btn-primary').last().click(); await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0); };
    await ouvrir();
    await champ('sfax').fill('25');
    await photo(p, 'temps-9-fiche');
    await garder();
    await expect.poll(() => texte(p, '#art-depot-bas')).toBe('Dépôt de Sfax : 0 pour un minimum de 25. Dépôt principal peut lui en donner 25.');
    await ouvrir();
    expect([await champ('principal').inputValue(), await champ('sfax').inputValue()]).toEqual(['', '25']);
    // (1.390.418) Un minimum à virgule (des mètres, des kilos) s'écrit et se relit en français.
    await champ('sfax').fill('2,5');
    await garder();
    await expect.poll(() => texte(p, '#art-depot-bas')).toContain('pour un minimum de 2,5');
    await ouvrir();
    expect(await champ('sfax').inputValue()).toBe('2,5');
    await champ('sfax').fill('');
    await garder();
    await expect.poll(() => p.locator('#art-depot-bas').count()).toBe(0);
    // Un seul dépôt : la question ne se pose pas.
    const seul = await t.artisan([['catalog', { id: 'x', label: 'Truelle', unit: 'pièce', unitPrice: 9, vatRate: 19, tracked: true }]]);
    const autre = await t.ouvrir(seul, '#/article/x', ORDINATEUR);
    await autre.p.locator('#edit-item').click();
    await autre.p.locator('#modal-root [name=stockCible]').waitFor();
    expect(await autre.p.locator('#cat-depots').count()).toBe(0);
    expect([...erreurs, ...autre.erreurs]).toEqual([]);
    await cx.close(); await autre.cx.close();
  }, 120_000);

  it('le magasinier lit les jours et les dépôts, pas le délai ; un scan aussi', async () => {
    const hela = await membre('magasinier');
    const { cx, p, erreurs } = await t.ouvrir(hela, '#/stock', ORDINATEUR);
    await p.locator('#st-body table').waitFor();
    await alertes(p);
    await expect.poll(async () => (await rangees(p, '#st-body tbody tr'))[0]).toEqual(['Colle carrelage', `Sous le seuil d'alerte. Il t'en reste pour 4 jours ${RYTHME}.`, '4 sacs', '10', '26', '—']);
    expect(await p.locator('#st-bientot').count()).toBe(0);
    expect(await texte(p, '#view')).not.toContain('fournisseur');
    await photo(p, 'temps-10-magasinier');
    expect(erreurs).toEqual([]);
    await cx.close();
    for (const [qui, dit] of [[a, `Reste pour 18 jours · ${DELAI.replace('.', '')}`], [hela, 'Reste pour 18 jours']] as const) {
      const s = await t.ouvrir(qui, '#/stock', ORDINATEUR);
      await s.p.locator('#st-body table').waitFor();
      const fiche = async (sel: string) => net(await s.p.locator(`#modal-root .scan-fiche ${sel}`).first().innerText().catch(() => ''));
      await (await scannette(s.cx, s.p))('6194100001111');
      await expect.poll(() => fiche('h2'), { timeout: 10_000 }).toBe('Ciment gris 50 kg');
      expect(await fiche('.sf-lignes')).toContain(dit);
      if (qui === a) expect(await fiche('.sf-lignes')).toContain('À commander 90 sacs, pour en avoir 126 (36 en stock)');
      else expect(await fiche('.sf-lignes')).not.toMatch(/fournisseur|commander/i);
      await photo(s.p, `temps-11-scan${qui === a ? '' : '-magasinier'}`);
      expect(s.erreurs).toEqual([]);
      await s.cx.close();
    }
  }, 120_000);

  it('au téléphone, rien ne dépasse', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', IPHONE);
    await p.locator('#st-body tbody tr').first().waitFor();
    await alertes(p);
    await p.locator('#st-bientot tbody tr').first().waitFor();
    expect(await deborde(p)).toBe(0);
    // Une phrase prend toute la carte, pas une demi-colonne.
    const large = (sel: string) => p.locator(sel).first().evaluate((e) => (e.getBoundingClientRect().width / (e.parentElement as HTMLElement).getBoundingClientRect().width));
    expect(await large('#st-bientot [data-tel-phrase]')).toBeGreaterThan(0.85);
    expect(await large('#st-body [data-tel-phrase]')).toBeGreaterThan(0.85);
    await p.locator('#st-body').evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -70); });
    await photo(p, 'temps-12-tel-alertes');
    await p.locator('#st-bientot').evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    await photo(p, 'temps-13-tel-bientot');
    await t.aller(p, '#/article/sac', /Ciment/);
    expect(await deborde(p)).toBe(0);
    await photo(p, 'temps-14-tel-article');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
