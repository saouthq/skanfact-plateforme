// « À livrer », à l'écran (1.390.406 ; docs/livraisons.md, B-406). L'exemple du plan : 40 sacs au rayon, promis 20 à l'un, 15 à
// l'autre, 10 au dernier, qui n'en reçoit que 5. Ce que l'essai vérifie :
//   - la tuile ouvre les commandes rangées par ce que le stock permet, dans l'ordre des dates promises, et compte les mêmes ;
//   - les prêtes sont cochées d'office ; un clic prépare leurs bons en brouillon, le stock ne bouge pas, et « Annuler » les retire ;
//   - une fois préparées, elles attendent leur émission et ne se proposent plus ; ce qui manque se livre en partie si on le coche ;
//   - rien de coché, le geste le dit ; avec deux dépôts, on choisit d'où l'on part ;
//   - au téléphone, une carte par commande, le geste en bas, rien ne dépasse.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';

type Objet = { collection: string; cle: string; contenu: Record<string, unknown> };
const fr = (iso: string) => iso.split('-').reverse().join('/');

describe('« À livrer », à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan, b: Artisan;
  const an = jour(-12).slice(0, 4), BC = (n: number) => `BC-${an}-00${n}`;
  const sac = (qty: number) => ({ itemId: 'sac', label: 'Ciment gris 50 kg', description: '', qty, unit: 'sac', unitPrice: 21, vatRate: 19 });
  const barre = (qty: number) => ({ itemId: 'fer', label: 'Fer à béton de 12', description: '', qty, unit: 'barre', unitPrice: 14, vatRate: 19 });
  const pose = { label: 'Pose du portail', description: '', qty: 1, unit: 'forfait', unitPrice: 300, vatRate: 19 };
  const cde = (n: number, dueDate: string, lines: object[], clientId = 'cap') => ({ id: `bc${n}`, type: 'commande', status: 'reçue', number: BC(n), date: jour(-12), dueDate, clientId, createdAt: 10 + n, subject: '', discountRate: 0, withholdingRate: 0, payments: [], lines });
  const article = (id: string, label: string, unit: string, unitPrice: number) => ['catalog', { id, label, unit, unitPrice, vatRate: 19, tracked: true, code: id.toUpperCase() }] as [string, Record<string, unknown>];
  const entree = (itemId: string, qty: number, depotId = '') => ['stockAdjustments', { id: `e-${itemId}-${qty}`, itemId, qty, date: jour(-20), unitCost: 15, note: '', source: 'manuel', createdAt: 1, ...(depotId ? { depotId } : {}) }] as [string, Record<string, unknown>];
  const clients: [string, Record<string, unknown>][] = [['clients', { id: 'cap', name: 'Matériaux du Cap', address: 'Nabeul' }], ['clients', { id: 'zar', name: 'Quincaillerie Zarrouk', address: 'Nabeul' }], ['clients', { id: 'mou', name: 'Bâtiment Mourouj', address: 'Tunis' }]];
  const objets = async (x: Artisan) => (await t.api('GET', `/entreprises/${x.ent}/dossier-v10`, x.jeton)).objets as Objet[];
  const bons = async (x: Artisan) => (await objets(x)).filter((o) => o.collection === 'documents' && o.contenu.type === 'livraison').map((o) => o.contenu);
  beforeAll(async () => {
    t = await monterTelephone('a-livrer');
    a = await t.artisan([...clients, article('sac', 'Ciment gris 50 kg', 'sac', 21), article('fer', 'Fer à béton de 12', 'barre', 14), entree('sac', 40),
      ['documents', cde(1, jour(12), [sac(10)], 'mou')], ['documents', cde(2, jour(-2), [sac(20)])], ['documents', cde(3, jour(3), [sac(15)], 'zar')], ['documents', cde(4, jour(1), [barre(6)], 'zar')], ['documents', cde(5, '', [pose], 'mou')]]);
    b = await t.artisan([...clients, article('sac', 'Ciment gris 50 kg', 'sac', 21), ['depots', { id: 'sfax', nom: 'Dépôt de Sfax' }], entree('sac', 7, 'sfax'), entree('sac', 40), ['documents', cde(1, jour(3), [sac(10)])]]);
  }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  // Chaque groupe et ses commandes : cochée ou non, le numéro, ce qu'elle reçoit.
  const vue = (p: Page) => p.locator('#list-wrap').evaluate((w) => [...w.querySelectorAll<HTMLElement>('[data-al]')].map((g) => [
    (g.querySelector('h2')?.innerText ?? '').replace(/\s+/g, ' ').trim(),
    ...[...g.querySelectorAll('tbody tr')].map((tr) => { const c = tr.querySelector<HTMLInputElement>('[data-al-x]'); return `${c ? (c.checked ? '[x] ' : '[ ] ') : ''}${tr.querySelector('strong')?.textContent ?? ''} : ${(tr.querySelector<HTMLElement>('.al-d')?.innerText ?? '').replace(/\s+/g, ' ').trim()}`; })
  ]));
  const deborde = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const toast = async (p: Page) => net(await p.locator('#toast .toast-txt').innerText().catch(() => ''));

  it('le stock se partage par date promise, un clic prépare les bons, « Annuler » les retire', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/autres/commande', ORDINATEUR);
    const tuile = p.locator('#a-resume [data-aller="a-livrer"]');
    expect(net(await tuile.innerText())).toBe('À livrer 5 dont 1 en retard — voir lesquelles');
    await tuile.click();
    await p.locator('#al-ok').waitFor();
    const depart = [
      ['Prêtes à partir 3', `[x] ${BC(2)} : Ciment gris 50 kg 20 sacs`, `[x] ${BC(3)} : Ciment gris 50 kg 15 sacs`, `[x] ${BC(5)} : Pose du portail 1 forfait`],
      ['En partie 1', `[ ] ${BC(1)} : Ciment gris 50 kg 5 sur 10 sacs il en manque 5`],
      ['En attente de stock 1', `${BC(4)} : Fer à béton de 12 6 barres rien de disponible`]];
    expect(await vue(p)).toEqual(depart);
    expect(net(await p.locator('[data-al="pret"] tr[data-id="bc2"]').innerText())).toContain(`${fr(jour(-2))} en retard de 2 jours`);
    expect(net(await p.locator('.al-geste').innerText())).toBe('Préparer les 3 bons En brouillon : le stock ne bouge qu\'à leur émission.');
    // Un seul bouton principal : préparer, pas « Nouveau bon de commande ».
    expect(await p.locator('#view .btn-primary').evaluateAll((l) => l.map((x) => x.id))).toEqual(['al-ok']);
    await photo(p, 'livrer-1-ordinateur');

    // La recherche ne prépare que ce qu'elle montre.
    await p.locator('#q').fill('Zarrouk');
    await expect.poll(() => vue(p)).toEqual([['Prêtes à partir 1', `[x] ${BC(3)} : Ciment gris 50 kg 15 sacs`], ['En attente de stock 1', `${BC(4)} : Fer à béton de 12 6 barres rien de disponible`]]);
    expect(net(await p.locator('#al-ok').innerText())).toBe('Préparer le bon');
    await p.locator('#q').fill('');
    await expect.poll(() => vue(p)).toEqual(depart);

    // Rien de coché : le geste dit quoi faire. La case ne quitte pas la page ; la ligne, elle, ouvre la commande.
    await p.locator('[data-al-tout]').click();
    expect(net(await p.locator('.al-geste').innerText())).toBe('Préparer les bons Coche les commandes dont tu veux préparer le bon.');
    expect(await p.locator('#view .btn-primary').count()).toBe(0);
    await p.locator('#al-ok').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toContain('Coche au moins une commande : SkanFact prépare le bon de chacune.');
    await p.locator('[data-al-x="bc3"]').click();
    expect(net(await p.locator('#al-ok').innerText())).toBe('Préparer le bon');
    await p.locator('[data-al-x="bc1"]').click();
    await p.locator('#al-ok').click();
    await expect.poll(() => toast(p)).toBe('2 bons préparés, en brouillon');
    expect(await vue(p)).toEqual([
      ['Prêtes à partir 2', `[x] ${BC(2)} : Ciment gris 50 kg 20 sacs`, `[x] ${BC(5)} : Pose du portail 1 forfait`],
      ['En attente de stock 2', `${BC(4)} : Fer à béton de 12 6 barres rien de disponible`, `${BC(1)} : Ciment gris 50 kg 5 sacs rien de disponible Déjà en préparation : le bon en brouillon`],
      ['Bons préparés, à émettre 1', `${BC(3)} : À relire et à émettre : le bon en brouillon`]]);
    await photo(p, 'livrer-2-prepares');
    await expect.poll(async () => (await bons(a)).map((x) => [x.fromDocId, x.status, x.number, (x.lines as { qty: number }[]).map((l) => l.qty)]).sort(), { timeout: 10_000 }).toEqual([['bc1', 'brouillon', '', [5]], ['bc3', 'brouillon', '', [15]]]);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await bons(a)).length, { timeout: 10_000 }).toBe(0);
    expect(await vue(p)).toEqual(depart);

    // Le bon préparé s'ouvre d'ici, avec ce que le stock permettait.
    await p.locator('#al-ok').click();
    await expect.poll(() => toast(p)).toBe('3 bons préparés, en brouillon');
    await p.locator('[data-al="prepare"] tr[data-id="bc2"] .al-d a').click();
    await p.locator('#view .ed-h1').waitFor();
    expect(net(await p.locator('#view').innerText())).toContain('Bon de livraison');
    expect(await p.locator('#lines input[data-k=qty]').first().inputValue()).toBe('20');
    await photo(p, 'livrer-3-bon');
    // « Annuler » sous les yeux : ce bon-là s'en va aussi, et on revient aux commandes.
    await p.locator('#toast-undo').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/autres/commande');
    expect(await vue(p)).toEqual(depart);
    await expect.poll(async () => (await bons(a)).length, { timeout: 10_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('deux dépôts : on choisit d\'où l\'on part, et le bon le garde', async () => {
    const { cx, p, erreurs } = await t.ouvrir(b, '#/autres/commande', ORDINATEUR);
    await p.locator('#st').selectOption('a-livrer');
    await p.locator('#al-ok').waitFor();
    expect(await vue(p)).toEqual([['Prêtes à partir 1', `[x] ${BC(1)} : Ciment gris 50 kg 10 sacs`]]);
    await p.locator('#al-depot').selectOption('sfax');
    expect(await vue(p)).toEqual([['En partie 1', `[ ] ${BC(1)} : Ciment gris 50 kg 7 sur 10 sacs il en manque 3`]]);
    await photo(p, 'livrer-4-depots');
    await p.locator('[data-al-x="bc1"]').click();
    await p.locator('#al-ok').click();
    await expect.poll(async () => (await bons(b)).map((x) => [x.depotId, (x.lines as { qty: number }[])[0]?.qty]), { timeout: 10_000 }).toEqual([['sfax', 7]]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone : une carte par commande, le geste en bas, rien ne dépasse', async () => {
    const c = await t.artisan([...clients, article('sac', 'Ciment gris 50 kg', 'sac', 21), article('fer', 'Fer à béton de 12', 'barre', 14), entree('sac', 40),
      ['documents', cde(1, jour(12), [sac(10), barre(4)], 'mou')], ['documents', cde(2, jour(-2), [sac(20)])], ['documents', cde(3, jour(3), [sac(15)], 'zar')]]);
    const { cx, p, erreurs } = await t.ouvrir(c, '#/autres/commande', IPHONE);
    await p.locator('#a-resume [data-aller="a-livrer"]').tap();
    await p.locator('#al-ok').waitFor();
    await p.waitForTimeout(900);
    expect(await deborde(p)).toBeLessThanOrEqual(0);
    // La tuile amène aux commandes : sur un petit écran, elles étaient sous la page.
    expect(await p.locator('[data-al="pret"] h2').evaluate((x) => x.getBoundingClientRect().top < (document.querySelector('.al-geste')?.getBoundingClientRect().top ?? 0))).toBe(true);
    await photo(p, 'livrer-5-telephone');
    const cartes = await p.locator('#list-wrap tbody tr').evaluateAll((l) => l.map((x) => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.right)]; }));
    expect(cartes.length).toBe(3);
    expect(cartes.every(([g = 0, d = 999]) => g >= 0 && d <= 390)).toBe(true);
    // La case se tient à côté du numéro qu'elle coche.
    expect(await p.locator('[data-al] tbody tr').evaluateAll((l) => l.map((tr) => { const c = tr.querySelector('[data-al-x]')?.getBoundingClientRect(), n = tr.querySelector('strong')?.getBoundingClientRect(); return !!c && !!n && c.right < n.left && n.left - c.right < 24 && Math.abs((c.top + c.bottom) / 2 - (n.top + n.bottom) / 2) < 6; }))).toEqual([true, true, true]);
    // Le geste reste sous le pouce, et la dernière carte passe au-dessus de lui.
    await p.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await p.waitForTimeout(300);
    const [bas, haut] = await p.evaluate(() => [[...document.querySelectorAll('#list-wrap tbody tr')].pop()?.getBoundingClientRect().bottom ?? 0, document.querySelector('.al-geste')?.getBoundingClientRect().top ?? 0]);
    expect(bas).toBeLessThanOrEqual(haut);
    await photo(p, 'livrer-6-telephone-bas');
    await p.locator('#al-ok').tap();
    await expect.poll(() => toast(p)).toBe('2 bons préparés, en brouillon');
    // Plus rien de coché : le grand bouton s'en va, la phrase dit quoi faire.
    expect(net(await p.locator('.al-geste').innerText())).toBe('Coche les commandes dont tu veux préparer le bon.');
    await photo(p, 'livrer-7-telephone-prepare');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
