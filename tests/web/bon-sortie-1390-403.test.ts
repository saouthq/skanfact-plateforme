// 1.390.403 — Le bon de sortie du camion, à la souris (docs/depots.md, D8) :
//   - un dépôt se coche « véhicule » et garde sa plaque, même quand on en renomme un autre ;
//   - charger le véhicule demande la plaque, donne un numéro, et le papier porte ce numéro, la plaque et le chauffeur ;
//   - le bon se retrouve dans les mouvements et dans sa liste ; il ne se retire pas par morceaux, il s'annule ;
//   - déchargé en partie, il ne s'annule plus : l'écran propose de décharger le reste ;
//   - sans réseau, le papier part sans numéro ; dans un mois clos, le transfert se refuse et rend la date.

import path from 'node:path';
import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { PHOTOS, IPHONE, immobile, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan, type Ecran } from './outils-telephone.ts';

const TABLETTE: Ecran = { largeur: 820, hauteur: 1180, doigt: true };

describe('le bon de sortie du camion, à la souris', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { t = await monterTelephone('bon-sortie'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const an = jour().slice(0, 4);
  const jus = { id: 'jus', label: 'Carton de jus d\'orange', code: 'JUS-12', unit: 'carton', unitPrice: 18, tracked: true, initialQty: 100, initialCost: 11, initialDate: jour(-40) };
  const eau = { id: 'eau', label: 'Pack d\'eau 6 × 1,5 L', unit: 'pack', unitPrice: 4, tracked: true, initialQty: 80, initialCost: 2, initialDate: jour(-40) };
  const camion = { id: 'cam', nom: 'Camion 1', vehicule: true, plaque: '123 TU 4567', chauffeur: '' };
  const grossiste = (...plus: Array<[string, Record<string, unknown>]>): Promise<Artisan> => t.artisan([['catalog', jus], ['catalog', eau], ...plus]);
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const toast = (p: Page) => p.locator('#toast').innerText().then(net);
  const fermees = (p: Page) => expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
  const article = async (f: Locator, i: number, label: string, qte: string) => {
    await f.locator(`[data-combo=item${i}] .combo-btn`).click();
    await f.locator(`[data-combo=item${i}] .combo-it`).filter({ hasText: label }).first().click();
    await f.locator(`input[name=qty${i}]`).fill(qte);
  };
  // Le papier est ce que la page envoie au serveur pour en faire un PDF : on le relit comme le chauffeur, sur une feuille.
  const papier = async (p: Page, geste: () => Promise<void>, nomPhoto: string) => {
    const envoi = p.waitForRequest((q) => q.method() === 'POST' && new URL(q.url()).pathname.endsWith('/pdf'), { timeout: 30_000 });
    await geste();
    const { html, nom } = (await envoi).postDataJSON() as { html: string; nom: string };
    const feuille = await p.context().newPage();
    await feuille.setViewportSize({ width: 794, height: 1123 });
    await feuille.setContent(html);
    const dit = net(await feuille.locator('body').innerText());
    await feuille.screenshot({ path: path.join(PHOTOS, `bon-sortie-${nomPhoto}.png`) });
    await feuille.close();
    return { nom, dit };
  };
  const mouvements = async (p: Page) => { await t.aller(p, '#/stock', /^Stock/); await p.locator('#st-tabs button[data-tab="mouvements"]').click(); await p.locator('#st-mvts').waitFor(); };

  it('cocher « véhicule », charger, imprimer, retrouver le bon, l\'annuler', async () => {
    const a = await grossiste(), { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ORDINATEUR);
    // 1. Le camion est un dépôt : la case montre sa plaque, et la fiche la garde quand on renomme le principal.
    await p.locator('#st-depots').click();
    let f = fenetre(p);
    await f.locator('#dep-add').click();
    await f.locator('[data-dep="1"]').fill('Camion 1');
    expect(await f.locator('[data-dep-plaque="1"]').isVisible()).toBe(false);
    await f.locator('[data-dep-veh="1"]').click();
    await expect.poll(() => p.evaluate(() => document.activeElement?.outerHTML.slice(0, 80))).toContain('data-dep-plaque');
    await p.keyboard.type('123 TU 4567');
    await photo(p, 'bon-sortie-depots');
    await f.locator('#dep-ok').click();
    await fermees(p);
    await p.locator('#st-depots').click();
    f = fenetre(p);
    await f.locator('[data-dep="0"]').fill('Entrepôt');
    await f.locator('#dep-ok').click();
    await fermees(p);
    await p.locator('#st-depots').click();
    f = fenetre(p);
    expect([await f.locator('[data-dep-veh="1"]').isChecked(), await f.locator('[data-dep-plaque="1"]').inputValue()]).toEqual([true, '123 TU 4567']);
    await f.locator('[data-close]').first().click();
    await fermees(p);

    // 2. Charger : la plaque est proposée, vidée elle se redemande ; puis le bon naît sous son numéro.
    await p.locator('#st-transfert').click();
    f = fenetre(p);
    await article(f, 0, jus.label, '40');
    await f.locator('#tr-plus').click();
    await article(f, 1, 'Pack d\'eau', '12');
    expect(await f.locator('input[name=plaque]').inputValue()).toBe('123 TU 4567');
    await f.locator('input[name=plaque]').fill('');
    await f.locator('#tr-ok').click();
    await expect.poll(() => toast(p)).toBe('Écris la plaque du véhicule : elle s\'imprime sur le bon de sortie.');
    await f.locator('input[name=plaque]').fill('123 TU 4567');
    await f.locator('input[name=chauffeur]').fill('Hatem Jlassi');
    await immobile(f);
    await photo(p, 'bon-sortie-charger');
    await f.locator('#tr-ok').click();
    await expect.poll(() => toast(p)).toContain(`Bon de sortie BS-${an}-001 enregistré : 2 articles, d'Entrepôt vers Camion 1.`);
    const premier = await papier(p, () => p.locator('#toast button', { hasText: 'Bon à imprimer' }).click(), 'papier');
    expect(premier.nom).toBe(`bon-de-sortie-BS-${an}-001.pdf`);
    for (const mot of ['Bon de sortie', `BS-${an}-001`, 'Véhicule (immatriculation)', '123 TU 4567', 'Hatem Jlassi', 'JUS-12', jus.label, '40', 'Part de Entrepôt', 'Chargé dans Camion 1']) expect(premier.dit.toLowerCase()).toContain(mot.toLowerCase());
    expect(premier.dit).not.toMatch(/À VÉRIFIER|undefined|NaN/);

    // 3. Les mouvements disent le numéro du bon ; sa liste est dessous.
    await mouvements(p);
    await expect.poll(() => p.locator('#st-mvts tbody tr', { hasText: `BS-${an}-001` }).count()).toBe(4);
    const ligne = p.locator('#st-bons tbody tr');
    expect(net(await ligne.innerText())).toMatch(new RegExp(`^BS-${an}-001 .*Camion 1 123 TU 4567 · Hatem Jlassi Carton de jus d'orange · 40 cartons et 1 autre article Validé Imprimer Annuler le bon…$`));
    await p.locator('#st-mvq').fill(`BS-${an}-001`);
    await expect.poll(() => p.locator('#st-mvts tbody tr').count()).toBe(4);
    await p.locator('#st-bons').scrollIntoViewIfNeeded();
    await photo(p, 'bon-sortie-liste');

    // 4. Un mouvement du bon ne part pas seul : l'écran propose d'annuler le bon entier. On garde, puis on annule.
    await p.locator('#st-mvts [data-mv-rm]').first().click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toContain(`Ce mouvement vient du bon BS-${an}-001 : il ne se retire pas seul. Toute la marchandise du bon revient dans « Entrepôt ». Le numéro reste, marqué « annulé ».`);
    await photo(p, 'bon-sortie-annuler');
    await fenetre(p).getByRole('button', { name: 'Garder le bon' }).click();
    await fermees(p);
    expect(net(await ligne.innerText())).toContain('Validé');
    await ligne.getByRole('button', { name: 'Annuler le bon…' }).click();
    await fenetre(p).getByRole('button', { name: 'Annuler le bon', exact: true }).click();
    await expect.poll(() => toast(p)).toBe(`Bon BS-${an}-001 annulé : la marchandise est revenue dans « Entrepôt ».`);
    await expect.poll(() => ligne.innerText().then(net)).toMatch(/Annulé Imprimer$/);
    expect((await papier(p, () => ligne.getByRole('button', { name: 'Imprimer' }).click(), 'papier-annule')).dit).toContain('ANNULÉ');
    // Ce que le serveur garde : le bon annulé, sans mouvement, et le chauffeur sur la fiche du camion.
    const objets = async () => (await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Array<{ collection: string; contenu: Record<string, unknown> }>;
    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'bonsSortie').map((o) => o.contenu.status), { timeout: 15_000 }).toEqual(['annulé']);
    expect((await objets()).filter((o) => o.collection === 'stockAdjustments')).toEqual([]);
    expect((await objets()).find((o) => o.collection === 'depots')?.contenu).toMatchObject({ nom: 'Camion 1', vehicule: true, plaque: '123 TU 4567', chauffeur: 'Hatem Jlassi' });

    // 5. Le numéro annulé ne ressert pas.
    await p.locator('#st-transfert').click();
    f = fenetre(p);
    expect(await f.locator('input[name=chauffeur]').inputValue()).toBe('Hatem Jlassi');
    await article(f, 0, jus.label, '5');
    await f.locator('#tr-ok').click();
    await expect.poll(() => toast(p)).toContain(`Bon de sortie BS-${an}-002 enregistré : ${jus.label}, 5 cartons, d'Entrepôt vers Camion 1.`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('déchargé en partie, il ne s\'annule plus : « Décharger… » ramène le reste', async () => {
    const a = await grossiste(['depots', camion]), { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ORDINATEUR);
    const transferer = async (de: string, vers: string, qte: string) => {
      await p.locator('#st-transfert').click();
      const f = fenetre(p);
      await f.locator('select[name=de]').selectOption({ label: de });
      await f.locator('select[name=vers]').selectOption({ label: vers });
      expect(await f.locator('#tr-camion').isVisible()).toBe(vers === 'Camion 1');
      await article(f, 0, jus.label, qte);
      await f.locator('#tr-ok').click();
      await fermees(p);
    };
    await transferer('Dépôt principal', 'Camion 1', '40');
    await transferer('Camion 1', 'Dépôt principal', '31');
    expect(await toast(p)).toContain('Transfert enregistré');
    await mouvements(p);
    await p.locator('#st-bons').getByRole('button', { name: 'Annuler le bon…' }).click();
    const dit = net(await fenetre(p).innerText());
    expect(dit).toContain(`Camion 1 n'a plus que 9 des 40 cartons de « ${jus.label} » : le reste a été vendu ou déchargé. Ce bon a servi, il ne s'annule plus.`);
    await photo(p, 'bon-sortie-refus');
    await fenetre(p).getByRole('button', { name: 'Décharger…' }).click();
    const f = fenetre(p);
    await expect.poll(() => f.locator('h2').innerText().then(net)).toBe(`Transférer « ${jus.label} »`);
    expect(net(await f.locator('select[name=de] option:checked').innerText())).toBe('Camion 1');
    expect(await f.locator('input[name=qty]').inputValue()).toBe('9');
    await f.locator('#tr-ok').click();
    await fermees(p);
    expect(net(await p.locator('#st-bons').innerText())).toContain('Validé');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('sans réseau, le papier dit que le numéro viendra ; un mois clos se refuse et rend la date', async () => {
    // « Mon ordinateur » : le poste garde le dossier, et enregistre donc aussi pendant une coupure (04 § 4).
    const a = await grossiste(['depots', camion]), { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ORDINATEUR, { garde: true });
    await p.evaluate((fin) => { (window as unknown as { __data: { closedUntil: string } }).__data.closedUntil = fin; }, jour(-20));
    await p.locator('#st-transfert').click();
    let f = fenetre(p);
    await article(f, 0, jus.label, '4');
    const date = f.locator('.datefield .d-txt'), hier = date.inputValue(), [aa, mm, jj] = jour(-25).split('-');
    const bonne = await hier;
    await date.fill(`${jj}/${mm}/${aa}`);
    await date.press('Tab');
    await f.locator('#tr-ok').click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toContain('Ce transfert porte la date du');
    await fenetre(p).getByRole('button', { name: 'Changer la date' }).click();
    f = fenetre(p);
    await expect.poll(() => f.locator('.datefield .d-txt').evaluate((e) => e === document.activeElement)).toBe(true);
    await p.keyboard.type(bonne);
    await p.keyboard.press('Tab');
    await cx.setOffline(true);
    await f.locator('#tr-ok').click();
    await photo(p, 'bon-sortie-horsligne');
    await expect.poll(() => toast(p)).toContain(`Bon de sortie BS-${an}-001 enregistré`);
    const [feuille] = await Promise.all([p.waitForEvent('popup', { timeout: 20_000 }), p.locator('#toast button', { hasText: 'Bon à imprimer' }).click()]);
    await expect.poll(() => feuille.locator('body').innerText().then(net), { timeout: 10_000 }).toContain('Numéro donné au retour du réseau');
    expect(net(await feuille.locator('body').innerText())).not.toContain(`BS-${an}-001`);
    await feuille.close();
    // Le réseau revient, mais le premier envoi rate encore : imprimer renvoie le bon sans attendre la relance suivante (30 s),
    // et le papier porte son numéro.
    await p.evaluate(() => {
      const vrai = window.fetch.bind(window), w = window as unknown as { rates: number };
      w.rates = 0;
      window.fetch = (u, o) => (w.rates < 1 && o?.method === 'POST' && String(u).includes('/dossier-v10')
        ? (w.rates++, Promise.reject(new TypeError('Failed to fetch'))) : vrai(u, o));
    });
    await cx.setOffline(false);
    await mouvements(p);
    const avec = await papier(p, () => p.locator('#st-bons').getByRole('button', { name: 'Imprimer' }).click(), 'papier-retour');
    expect([avec.nom, await p.evaluate(() => (window as unknown as { rates: number }).rates)]).toEqual([`bon-de-sortie-BS-${an}-001.pdf`, 1]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au téléphone : charger au doigt, et la liste des bons en cartes', async () => {
    const a = await grossiste(['depots', { ...camion, chauffeur: 'Hatem Jlassi' }]), { cx, p, erreurs } = await t.ouvrir(a, '#/article/jus', IPHONE);
    const sansDebord = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await p.evaluate(() => { document.getElementById('transfert')?.click(); });
    const f = fenetre(p);
    await f.locator('input[name=qty]').tap();
    await p.keyboard.type('40');
    await f.locator('input[name=plaque]').scrollIntoViewIfNeeded();
    await immobile(f);
    await photo(p, 'bon-sortie-tel-charger');
    expect(await sansDebord()).toBe(0);
    await f.locator('#tr-ok').tap();
    await fermees(p);
    await mouvements(p);
    await p.locator('#st-bons').scrollIntoViewIfNeeded();
    await immobile(p.locator('#st-bons'));
    await photo(p, 'bon-sortie-tel-liste');
    expect(await sansDebord()).toBe(0);
    await p.locator('#st-bons').getByRole('button', { name: 'Annuler le bon…' }).tap();
    await immobile(fenetre(p));
    await photo(p, 'bon-sortie-tel-annuler');
    await fenetre(p).getByRole('button', { name: 'Garder le bon' }).tap();
    await fermees(p);
    await p.locator('#st-depots').evaluate((e) => (e as HTMLElement).click());
    await immobile(fenetre(p));
    await photo(p, 'bon-sortie-tel-depots');
    expect(await sansDebord()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();

    // Une tablette debout : la même fenêtre, et la liste en tableau, sans rien qui déborde.
    const tab = await t.ouvrir(a, '#/stock', TABLETTE), q = tab.p;
    await q.locator('#st-plus').tap();
    await q.locator('[data-geste-de="st-transfert"]').filter({ visible: true }).tap();
    await immobile(fenetre(q));
    await photo(q, 'bon-sortie-tablette-charger');
    await fenetre(q).locator('[data-close]').first().tap();
    await fermees(q);
    await q.locator('#st-tabs button[data-tab="mouvements"]').tap();
    await q.locator('#st-bons [data-bon-pdf]').waitFor();
    await photo(q, 'bon-sortie-tablette-liste');
    expect(await q.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect(await q.locator('#st-bons .scroll-x').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    expect(tab.erreurs).toEqual([]);
    await tab.cx.close();
  }, 120_000);
});
