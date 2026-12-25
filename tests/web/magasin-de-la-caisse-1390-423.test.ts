// (1.390.423 ; docs/caisse.md, « La caisse vend depuis son magasin ») Une maison, deux magasins : la caisse de Sfax montre et vend le stock
// de Sfax. Vu à la souris au comptoir, et au doigt sur un téléphone.
import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerPool } from '../../serveur/base.ts';
import { IPHONE, ORDINATEUR, boite, jour, monterTelephone, net, photo, type Artisan } from './outils-telephone.ts';

let t: Awaited<ReturnType<typeof monterTelephone>>;
const admin = creerPool(inject('pgAdmin'));
beforeAll(async () => { t = await monterTelephone('magasin-caisse'); }, 180_000);
afterAll(async () => { await t.fermer(); await admin.end(); });

const compte = (id: string, name: string, kind: string) => ({ id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: kind === 'banque', statementBalance: '', notes: '' });
const article = (id: string, label: string, unitPrice: number, initialQty: number, plus: Record<string, unknown> = {}) => ({ id, label, unit: '', unitPrice, vatRate: 0, tracked: true, initialQty, initialCost: 10, ...plus });
const transfert = (id: string, itemId: string, vers: string, qty: number) => [
  ['stockAdjustments', { id: `${id}-sortie`, date: jour(), itemId, qty: -qty, unitCost: '', depotId: 'principal', source: 'transfert', transfertId: id, note: '', createdAt: 1 }],
  ['stockAdjustments', { id: `${id}-entree`, date: jour(), itemId, qty, unitCost: '', depotId: vers, source: 'transfert', transfertId: id, note: '', createdAt: 2 }],
] as Array<[string, Record<string, unknown>]>;
// Douze sandales : 8 à Tunis (le dépôt principal), 4 à Sfax. Les ceintures sont toutes à Tunis, plus deux dans le camion.
const DEUX_MAGASINS: Array<[string, Record<string, unknown>]> = [
  ['accounts', compte('k-caisse', 'Caisse', 'caisse')], ['accounts', compte('k-banque', 'Banque', 'banque')],
  ['depots', { id: 'sfax', nom: 'Magasin Sfax' }], ['depots', { id: 'cam', nom: 'Camion 1', vehicule: true, plaque: '123 TU 4567' }],
  ['catalog', article('sandale', 'Sandale Djerba', 45, 12)], ['catalog', article('ceinture', 'Ceinture cuir', 30, 7)], ['catalog', article('pose', 'Retouche', 8, 0, { tracked: false })],
  ...transfert('tr1', 'sandale', 'sfax', 4), ...transfert('tr2', 'ceinture', 'cam', 2),
];
const tuile = (p: Page, nom: string) => p.locator('#cs-articles .cs-art', { hasText: nom });
const lire = async (p: Page, sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
const dire = async (p: Page, nom: string) => net(await tuile(p, nom).innerText().catch(() => ''));
const tout = (p: Page) => p.locator('#cs-familles [data-famille=tout]').click();
const stocks = (p: Page, id: string) => p.evaluate((x) => { const w = window as unknown as { SkanCore: { stockParDepot(d: unknown, i: string): { depotId: string; qty: number }[] }; __data: unknown };
  return Object.fromEntries(w.SkanCore.stockParDepot(w.__data, x).map((d) => [d.depotId, d.qty])); }, id);
const encaisser = async (p: Page) => {
  await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
  await expect.poll(() => lire(p, '#cs-rendu-ecran'), { timeout: 15_000 }).toContain('TIC');
  await t.plusTard(p); await p.locator('#cs-nouvelle').click();
};
const cle = { jeton: '' };

describe('la caisse vend depuis son magasin, à l\'écran', () => {
  it('MCW1 · la patronne donne Sfax à la caisse : les tuiles disent le stock de Sfax, la vente ne touche pas Tunis', async () => {
    const a = await t.artisan(DEUX_MAGASINS), { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', ORDINATEUR);
    // Fermée, la carte dit quel stock elle vend : le principal, tant que personne n'a choisi.
    await expect.poll(() => lire(p, '#cs-magasin'), { timeout: 20_000 }).toContain('Elle vend le stock de Dépôt principal.');
    // La première caisse n'a jamais été ouverte : sa fenêtre s'ouvre quand même, d'un clic.
    await p.locator('#cs-magasin-changer').click();
    const choix = p.locator('#modal-root [name=depot]');
    await choix.waitFor({ timeout: 10_000 });
    expect(net(await p.locator('#modal-root h2').innerText())).toBe('Modifier « Caisse »');
    expect(await choix.locator('option').allInnerTexts()).toEqual(['Dépôt principal', 'Magasin Sfax', 'Camion 1']);
    expect(await lire(p, '#cs-magasin-suite')).toBe('');
    await choix.selectOption('sfax');
    expect(await lire(p, '#cs-magasin-suite')).toBe('À partir du prochain ticket. Ce qu\'elle a déjà vendu reste sorti de « Dépôt principal » : compte une fois les deux magasins (Stock, Inventaire) pour repartir juste.');
    await photo(p, 'magasin-1-choisir');
    await p.locator('#modal-root #cs-nom-ok').click();
    await expect.poll(() => p.locator('#modal-root #cs-nom-ok').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => lire(p, '#cs-magasin'), { timeout: 15_000 }).toContain('Elle vend le stock de Magasin Sfax.');
    await photo(p, 'magasin-2-carte');

    await p.locator('#cs-fond').fill('50'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire(p, '#cs-ouverte'), { timeout: 15_000 }).toContain('Ouverte');
    await tout(p);
    // Quatre sandales ici ; plus une ceinture : Tunis en a cinq, et les deux du camion ne se proposent pas.
    await expect.poll(() => dire(p, 'Sandale'), { timeout: 10_000 }).toContain('Stock 4');
    expect(await dire(p, 'Ceinture')).toMatch(/Rupture ici.*Dépôt principal : 5$/);
    expect(await dire(p, 'Retouche')).not.toMatch(/Stock|Rupture/);
    await photo(p, 'magasin-3-tuiles');
    // Cinq au panier : la ligne dit ce qui reste ici, et qui en a.
    for (let i = 0; i < 4; i++) await tuile(p, 'Sandale').click();
    expect(await p.locator('.ct-manque').count()).toBe(0);
    await tuile(p, 'Sandale').click();
    await expect.poll(() => lire(p, '.ct-manque'), { timeout: 10_000 }).toBe('Il en reste 4 ici · Dépôt principal : 8');
    await photo(p, 'magasin-4-panier');
    await p.locator('[data-moins]').first().click();
    await expect.poll(() => p.locator('.ct-manque').count(), { timeout: 10_000 }).toBe(0);
    await encaisser(p);
    expect(await stocks(p, 'sandale')).toEqual({ principal: 8, sfax: 0, cam: 0 });
    expect(await dire(p, 'Sandale')).toMatch(/Rupture ici.*Dépôt principal : 8$/);
    const ticket = (await admin.query(`select contenu->>'depotId' depot from socle.dossier_v10 where entreprise = $1 and collection = 'documents'`, [a.ent])).rows;
    expect(ticket).toEqual([{ depot: 'sfax' }]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('MCW2 · la vendeuse de Sfax voit l\'arrivage sans recharger ; la patronne qui change son magasin aussi', async () => {
    const a = await t.artisan(DEUX_MAGASINS);
    const email = `mouna-magasin-${Date.now()}@exemple.tn`, passe = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: 'Mouna', motDePasse: passe });
    cle.jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse: passe, appareil: { nom: 'Comptoir Sfax', type: 'navigateur' } })).jeton);
    const inv = String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: ['caissier'] })).jeton);
    await t.api('POST', '/invitations/accepter', cle.jeton, { jeton: inv });
    // La patronne ajoute la caisse de Sfax, son magasin choisi d'un coup.
    const bureau = await t.ouvrir(a, '#/caisse', ORDINATEUR);
    await expect.poll(() => bureau.p.locator('#cs-menu-bouton').count(), { timeout: 20_000 }).toBe(1);
    await bureau.p.locator('#cs-menu-bouton').click(); await bureau.p.locator('#cs-caisses-menu').click();
    await bureau.p.locator('#modal-root [name=nom]').fill('Sfax'); await bureau.p.locator('#modal-root #cs-ajout [name=depot]').selectOption('sfax');
    await bureau.p.locator('#modal-root #cs-ajouter').click();
    await expect.poll(() => lire(bureau.p, '#modal-root #cs-les-caisses'), { timeout: 15_000 }).toMatch(/Caisse .*vend le stock de « Dépôt principal ».*Sfax .*vend le stock de « Magasin Sfax »/);
    await photo(bureau.p, 'magasin-5-les-caisses');

    const mouna: Artisan = { jeton: cle.jeton, ent: a.ent };
    const { cx, p, erreurs } = await t.ouvrir(mouna, '#/caisse', ORDINATEUR);
    await p.locator('[data-caisse]').nth(1).click();
    await expect.poll(() => lire(p, '#cs-magasin'), { timeout: 20_000 }).toContain('Elle vend le stock de Magasin Sfax.');
    expect(await p.locator('#cs-magasin-changer').count()).toBe(0);
    await p.locator('#cs-fond').fill('20'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire(p, '#cs-ouverte'), { timeout: 15_000 }).toContain('Sfax');
    await tout(p);
    await expect.poll(() => dire(p, 'Ceinture'), { timeout: 10_000 }).toContain('Rupture ici');
    // Un carton de ceintures arrive de Tunis : la tuile le dit au prochain regard de la caisse (20 secondes), sans recharger.
    await t.ecrire(a, transfert('tr3', 'ceinture', 'sfax', 3));
    await expect.poll(() => dire(p, 'Ceinture'), { timeout: 40_000 }).toContain('Reste 3');
    // La patronne donne le camion à cette caisse, d'une foire : la tuile suit.
    await bureau.p.locator('#modal-root [data-renommer]').nth(1).click();
    await bureau.p.locator('#modal-root [name=depot]').last().selectOption('cam');
    await bureau.p.locator('#modal-root #cs-nom-ok').click();
    await expect.poll(() => dire(p, 'Ceinture'), { timeout: 40_000 }).toContain('Reste 2');
    expect(await dire(p, 'Sandale')).toMatch(/Rupture ici.*Dépôt principal : 8 · Magasin Sfax : 4$/);
    expect([...erreurs, ...bureau.erreurs]).toEqual([]);
    await cx.close(); await bureau.cx.close();
  }, 240_000);

  it('MCW3 · au téléphone, la carte et les tuiles tiennent dans l\'écran', async () => {
    const a = await t.artisan(DEUX_MAGASINS), { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', IPHONE);
    await expect.poll(() => lire(p, '#cs-magasin'), { timeout: 20_000 }).toContain('Elle vend le stock de Dépôt principal.');
    await p.locator('#cs-magasin').scrollIntoViewIfNeeded();
    await photo(p, 'magasin-6-carte-telephone');
    const b = await boite(p.locator('#cs-magasin-changer'));
    expect(b.droite).toBeLessThanOrEqual(390);
    expect(b.grand).toBeGreaterThanOrEqual(40);
    await p.locator('#cs-magasin-changer').tap();
    await p.locator('#modal-root [name=depot]').waitFor({ timeout: 10_000 });
    await p.locator('#modal-root [name=depot]').selectOption('sfax');
    await photo(p, 'magasin-7-choisir-telephone');
    await p.locator('#modal-root #cs-nom-ok').tap();
    await expect.poll(() => p.locator('#modal-root #cs-nom-ok').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => lire(p, '#cs-magasin'), { timeout: 15_000 }).toContain('Magasin Sfax');
    await p.locator('#cs-ouvrir').tap();
    await expect.poll(() => p.locator('#cs-fermee').count(), { timeout: 15_000 }).toBe(0);
    await tout(p);
    await expect.poll(() => dire(p, 'Ceinture'), { timeout: 10_000 }).toMatch(/Rupture ici.*Dépôt principal : 5/);
    // La ceinture se vend quand même (elle vient peut-être d'arriver) : le ticket, même replié, dit ce que SkanFact en sait.
    await tuile(p, 'Ceinture').tap();
    await expect.poll(() => p.locator('.ct-manque').isVisible(), { timeout: 10_000 }).toBe(true);
    expect(await lire(p, '.ct-manque')).toBe('Plus rien ici · Dépôt principal : 5');
    // (1.390.430) Replié, le ticket n'a qu'une ligne de haut : le nom de l'article et ce qui manque s'y lisent tous les deux, en entier.
    const coupes = await p.locator('#cs-zone').evaluate((z) => {
      const c = z.getBoundingClientRect();
      return [...z.querySelectorAll<HTMLElement>('.ct-ligne-nom b, .ct-manque')].filter((x) => { const r = x.getBoundingClientRect(); return r.top < c.top - 1 || r.bottom > c.bottom + 1 || x.scrollWidth > x.clientWidth + 1; }).map((x) => x.innerText);
    });
    expect(coupes).toEqual([]);
    await photo(p, 'magasin-8-tuiles-telephone');
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('MCW5 · le réseau tombe à Sfax : la page rouverte dit encore le stock de Sfax, et ses ventes en sortent', async () => {
    const a = await t.artisan(DEUX_MAGASINS), { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', ORDINATEUR, { garde: true });
    await expect.poll(() => p.locator('#cs-ouvrir').count(), { timeout: 20_000 }).toBe(1);
    const k = ((await t.api('GET', `/entreprises/${a.ent}/caisse/caisses`, a.jeton)).caisses as { id: string }[])[0]?.id;
    await t.api('PUT', `/entreprises/${a.ent}/caisse/caisses/${k}`, a.jeton, { depot: 'sfax' });
    await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire(p, '#cs-ouverte'), { timeout: 15_000 }).toContain('Ouverte');
    await tout(p);
    await expect.poll(() => dire(p, 'Sandale'), { timeout: 10_000 }).toContain('Stock 4');
    // Une première vente en ligne : le poste a sa copie et sa numérotation.
    await tuile(p, 'Sandale').click(); await encaisser(p);
    await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 15_000 }).toBe(true);
    await cx.setOffline(true);
    await p.reload();
    await expect.poll(() => p.locator('#cs-hors-ligne').count(), { timeout: 20_000 }).toBe(1);
    await tout(p);
    await expect.poll(() => dire(p, 'Sandale'), { timeout: 10_000 }).toContain('Reste 3');
    expect(await dire(p, 'Ceinture')).toMatch(/Rupture ici.*Dépôt principal : 5$/);
    await tuile(p, 'Sandale').click(); await encaisser(p);
    expect(await stocks(p, 'sandale')).toEqual({ principal: 8, sfax: 2, cam: 0 });
    await cx.setOffline(false);
    const depots = async () => (await admin.query(`select contenu->>'depotId' depot from socle.dossier_v10 where entreprise = $1 and collection = 'documents'`, [a.ent])).rows.map((x) => x.depot as string | null);
    await expect.poll(depots, { timeout: 45_000 }).toEqual(['sfax', 'sfax']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('MCW4 · un seul dépôt : la caisse n\'en parle jamais', async () => {
    const a = await t.artisan(DEUX_MAGASINS.filter(([c]) => c === 'accounts' || c === 'catalog')), { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', ORDINATEUR);
    await expect.poll(() => p.locator('#cs-ouvrir').count(), { timeout: 20_000 }).toBe(1);
    expect(await p.locator('#cs-magasin').count()).toBe(0);
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-caisses-menu').click();
    await expect.poll(() => lire(p, '#modal-root [data-renommer]'), { timeout: 10_000 }).toBe('Renommer');
    expect(await lire(p, '#modal-root')).not.toContain('vend le stock');
    expect(await p.locator('#modal-root [name=depot]').count()).toBe(0);
    await p.locator('#modal-root [data-close]').first().click();
    await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire(p, '#cs-ouverte'), { timeout: 15_000 }).toContain('Ouverte');
    await tout(p);
    await expect.poll(() => dire(p, 'Sandale'), { timeout: 10_000 }).toContain('Stock 12');
    expect(await dire(p, 'Ceinture')).toContain('Stock 7');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
