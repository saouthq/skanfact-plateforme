// Le stock vraiment disponible, à l'écran (1.390.407 ; docs/livraisons.md, C-407). Quarante sacs au rayon, trente-cinq promis à deux
// clients, soixante attendus. Ce que l'essai vérifie :
//   - la page Stock, sa colonne « Arrive », ses alertes et la fiche de l'article disent les mêmes cinq sacs, et à qui vont les autres ;
//   - une facture le dit sous sa ligne, dans sa recherche, en tête et avant d'émettre, sans jamais refuser ;
//   - pile au seuil, sans commande en cours, l'onglet des alertes s'ouvre ;
//   - le magasinier lit les mêmes chiffres, sans les clients ni les commandes aux fournisseurs, et un scan les lui dit ;
//   - au téléphone, rien ne dépasse.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Page } from 'playwright-core';
import { scannette } from './atelier-ventes.ts';
import { boite, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, type Artisan } from './outils-telephone.ts';
import { jourVu } from './outils-annee.ts';

const dejour = (iso: string) => iso.split('-').reverse().join('/');

describe('le stock vraiment disponible, à l\'écran', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>, a: Artisan;
  const an = jour(-12).slice(0, 4);
  const sac = (qty: number) => ({ itemId: 'sac', label: 'Ciment gris 50 kg', description: '', qty, unit: 'sac', unitPrice: 21, vatRate: 19 });
  const cde = (n: number, qty: number, dueDate: string, clientId: string) => ['documents', { id: `bc${n}`, type: 'commande', status: 'reçue', number: `BC-${an}-00${n}`, date: jour(-12), dueDate, clientId, createdAt: 10 + n, subject: '', discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], lines: [sac(qty)] }] as [string, Record<string, unknown>];
  const article = (id: string, label: string, unit: string, plus: Record<string, unknown> = {}) => ['catalog', { id, label, unit, unitPrice: 21, vatRate: 19, tracked: true, code: id.toUpperCase(), ...plus }] as [string, Record<string, unknown>];
  const entree = (itemId: string, qty: number, plus: Record<string, unknown> = {}) => ['stockAdjustments', { id: `e-${itemId}-${qty}`, itemId, qty, date: jour(-20), unitCost: 15, note: '', source: 'manuel', createdAt: 1, ...plus }] as [string, Record<string, unknown>];
  const cf = (n: number, qty: number, dueDate: string) => ['supplierOrders', { id: `cf${n}`, number: `BCF-${an}-00${n}`, status: 'envoyée', supplierId: 'biz', date: jour(-5), dueDate, currency: 'DT', lines: [{ itemId: 'sac', label: 'Ciment gris 50 kg', qty, unit: 'sac', unitPrice: 15, vatRate: 19 }] }] as [string, Record<string, unknown>];
  const brouillon = (id: string, qty: number) => ['documents', { id, type: 'facture', status: 'brouillon', number: '', date: jour(0), dueDate: jour(30), clientId: 'mou', createdAt: 30, subject: '', discountRate: 0, withholdingRate: 0, applyStamp: true, currency: 'DT', payments: [], lines: [sac(qty)] }] as [string, Record<string, unknown>];
  const dossier: [string, Record<string, unknown>][] = [['clients', { id: 'cap', name: 'Matériaux du Cap', address: 'Nabeul' }], ['clients', { id: 'zar', name: 'Quincaillerie Zarrouk', address: 'Nabeul' }], ['clients', { id: 'mou', name: 'Entreprise Mourad', address: 'Korba' }],
    ['suppliers', { id: 'biz', name: 'Ciments de Bizerte' }], article('sac', 'Ciment gris 50 kg', 'sac', { minStock: 10, stockCible: 30, code: '6194100001111' }), article('fer', 'Fer à béton de 12', 'barre', { minStock: 10 }), article('pla', 'Plâtre 25 kg', 'sac', { parLot: true }), article('col', 'Colle carrelage', 'sac', { minStock: 10, stockCible: 30 }),
    entree('sac', 40), entree('fer', 10), entree('col', 4), entree('pla', 8, { lot: 'L1', peremption: jour(-3) }), entree('pla', 12, { lot: 'L2', peremption: jour(200) }),
    cde(1, 15, jour(6), 'zar'), cde(2, 20, jour(4), 'cap'), cf(1, 60, jour(17)), cf(2, 10, ''), brouillon('f1', 5), brouillon('f2', 20), brouillon('f3', 45)];
  beforeAll(async () => { t = await monterTelephone('disponible'); a = await t.artisan(dossier); }, 120_000);
  afterAll(async () => { await t?.fermer(); });

  const deborde = (p: Page) => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const rangees = (p: Page, sel: string) => p.locator(sel).evaluateAll((l) => l.map((tr) => [...tr.children].map((c) => (c as HTMLElement).innerText.replace(/\s+/g, ' ').trim())));
  const texte = async (p: Page, sel: string) => net(await p.locator(sel).innerText());
  // Une personne de l'équipe, avec son seul rôle.
  const membre = async (role: string): Promise<Artisan> => {
    const email = `dispo-${role}-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
    await t.api('POST', '/inscription', undefined, { email, nom: `Hela ${role}`, motDePasse });
    const jeton = String((await t.api('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    const inv = String((await t.api('POST', `/entreprises/${a.ent}/invitations`, a.jeton, { email, roles: [role] })).jeton);
    await t.api('POST', '/invitations/accepter', jeton, { jeton: inv });
    return { jeton, ent: a.ent };
  };
  const arrivee = `70 sacs dont 60 le ${jourVu(jour(17))}`;

  it('la page Stock et ses alertes : cinq sacs à vendre, soixante qui arrivent', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', ORDINATEUR);
    await p.locator('#st-body table').waitFor();
    const titres = (await rangees(p, '#st-body thead tr'))[0]?.map((x) => x.replace(/[⇅↑↓i\s]+$/, '').trim());
    expect(titres).toEqual(['Article', 'Emplacement', 'En stock', 'Disponible', 'Arrive', 'Seuil', 'Coût moyen', 'Valeur', 'Prix de vente']);
    const lignes = await rangees(p, '#st-body tbody tr');
    expect(lignes.slice(0, 4).map((l) => l.slice(0, 6))).toEqual([
      ['Ciment gris 50 kg sous le seuil d\'alerte avec ce qui est promis', '—', '40 sacs', '5 sacs 35 promis', arrivee, '10'],
      ['Colle carrelage sous le seuil d\'alerte', '—', '4 sacs', '4 sacs', '—', '10'],
      ['Fer à béton de 12 sous le seuil d\'alerte', '—', '10 barres', '10 barres', '—', '10'],
      ['Plâtre 25 kg', '—', '20 sacs', '12 sacs 8 périmés', '—', '—']]);
    // Deux colonnes de plus : le total reste sous « Valeur ».
    const bord = async (sel: string) => Math.round((await boite(p.locator(sel))).droite);
    expect(await bord('#st-body .total-row td:nth-child(2)')).toBe(await bord('#st-body tbody tr:first-child td:nth-child(8)'));
    await photo(p, 'dispo-1-stock');
    // Pile au seuil et rien en commande : l'onglet s'ouvre, et ne propose rien à commander.
    await p.locator('#st-tabs button[data-tab=alertes]').click();
    await expect.poll(async () => (await rangees(p, '#st-body tbody tr')).slice(0, 3)).toEqual([
      ['Colle carrelage', 'Sous le seuil d\'alerte.', '4 sacs', '10', '26', 'Commander…'],
      ['Fer à béton de 12', 'Pile au seuil d\'alerte.', '10 barres', '10', '0', '—'],
      ['Ciment gris 50 kg', `40 en stock, dont 35 promis à des clients : il en reste 5 à vendre, sous ton seuil. Déjà en commande : 60 — BCF-${an}-001, attendus le ${jourVu(jour(17))}, 10 — BCF-${an}-002`, '40 sacs', '10', '0', 'Voir la commande']]);
    await photo(p, 'dispo-2-alertes');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la fiche de l\'article dit à qui il est promis, et ce qui arrive', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/article/sac', ORDINATEUR);
    expect(await texte(p, '#art-libre')).toBe('Disponible à la vente i 5 sacs · 40 en stock, moins 35 promis');
    expect(await texte(p, '#art-arrive')).toBe(`Ce qui arrive 60 sacs attendus le ${jourVu(jour(17))} · BCF-${an}-001 10 sacs en commande, sans date · BCF-${an}-002`);
    // Dans l'ordre où l'on sert : le jour promis le plus proche d'abord.
    expect(await rangees(p, '#art-promis tbody tr')).toEqual([
      ['Matériaux du Cap', `BC-${an}-002`, dejour(jour(4)), '20 sacs'], ['Quincaillerie Zarrouk', `BC-${an}-001`, dejour(jour(6)), '15 sacs']]);
    await photo(p, 'dispo-3-article');
    // Rien de promis, huit sacs périmés : ils ne se vendent pas.
    await t.aller(p, '#/article/pla', /Plâtre/);
    expect(await texte(p, '#art-libre')).toBe('Disponible à la vente i 12 sacs · 20 en stock, moins 8 périmés');
    expect(await p.locator('#art-promis table').count()).toBe(0);
    // Rien à dire : pas de carte.
    await t.aller(p, '#/article/fer', /Fer/);
    expect(await p.locator('#art-dispo').count()).toBe(0);
    await t.aller(p, '#/catalogue', /Catalogue/);
    // (1.390.468) L'écran du catalogue se charge à sa première ouverture : son titre est là avant ses lignes.
    await expect.poll(async () => (await p.locator('#list-wrap [data-dispo]').allInnerTexts()).map(net), { timeout: 15_000 }).toEqual(['5 disponibles', '12 disponibles']);
    await photo(p, 'dispo-4-catalogue');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la facture prévient avant de prendre à un autre client, sans refuser', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1', ORDINATEUR);
    const ouvrir = async (id: string, dit: string) => {
      await p.evaluate((x) => { location.hash = `#/doc/${x}`; }, id);
      await expect.poll(() => texte(p, '#lines .ligne-reperes')).toContain(dit);
      await photo(p, `dispo-5-facture-${id}`);
      return { bandeaux: (await p.locator('.bandeau').allInnerTexts()).map(net).join(' | '), avant: await texte(p, '.ed-avant'), attendu: await p.locator('#lines [data-attendu]').allInnerTexts() };
    };
    // Cinq : il en reste cinq, rien à dire.
    const f1 = await ouvrir('f1', 'en stock : 40 · 5 disponibles (35 promis)');
    expect([f1.bandeaux, f1.avant].join(' ')).not.toMatch(/promis|stock/i);
    expect(f1.attendu).toEqual([]);
    // Vingt : elle en prend quinze aux autres. La ligne, l'annonce et la liste d'avant l'émission disent le même chiffre.
    const f2 = await ouvrir('f2', '40 en stock, dont 35 promis : il en manquerait 15');
    expect(f2.bandeaux).toContain('« Ciment gris 50 kg » est déjà promis à des clients 40 en stock, dont 35 promis. Si cette facture en sort 20, il en manquera 15 pour les livrer. Tu peux émettre quand même.');
    expect(f2.avant).toContain('Stock : « Ciment gris 50 kg » est promis à des clients, il en manquerait 15 (tu peux émettre quand même)');
    expect(f2.attendu.map(net)).toEqual([`70 en commande, dont 60 attendus le ${jourVu(jour(17))}`]);
    // Au moment d'émettre, une dernière fois ; et l'on peut servir le client qui est là.
    await p.getByRole('button', { name: 'Émettre la facture' }).first().click();
    const demande = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await demande.innerText().catch(() => ''))).toContain('« Ciment gris 50 kg » : 40 en stock, dont 35 promis à des clients. Si 20 partent ici, il en manquera 15 pour les livrer.');
    await photo(p, 'dispo-5-emettre');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    // Quarante-cinq : il n'y en a pas assez au rayon, et cela seul se dit.
    const f3 = await ouvrir('f3', 'stock : 40, il en manque 5');
    expect(f3.bandeaux).toContain('Stock insuffisant sur « Ciment gris 50 kg »');
    expect(f3.bandeaux + f3.avant).not.toContain('promis à des clients');
    // La recherche d'un article le dit avant même de l'ajouter.
    await p.locator('#ed-ajout').click();
    await p.locator('#ed-ajout').pressSequentially('ci', { delay: 90 });
    await p.locator('.aj-pop .aj-o').first().waitFor();
    expect(net(await p.locator('.aj-pop .aj-o').first().innerText())).toContain('5 disponibles sur 40');
    await photo(p, 'dispo-6-recherche');
    // « Voir à qui » mène à la fiche de l'article.
    await t.aller(p, '#/doc/f2', /facture/i);
    await p.getByRole('button', { name: 'Voir à qui' }).click();
    await p.locator('#art-promis tbody tr').first().waitFor();
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('le magasinier lit les mêmes chiffres, sans les clients ni les commandes', async () => {
    const hela = await membre('magasinier');
    const { cx, p, erreurs } = await t.ouvrir(hela, '#/stock', ORDINATEUR);
    await p.locator('#st-body table').waitFor();
    expect((await rangees(p, '#st-body tbody tr'))[0]?.slice(0, 6)).toEqual(['Ciment gris 50 kg sous le seuil d\'alerte avec ce qui est promis', '—', '40 sacs', '5 sacs 35 promis', arrivee, '10']);
    await p.locator('#st-tabs button[data-tab=alertes]').click();
    await expect.poll(async () => (await rangees(p, '#st-body tbody tr'))[2]?.[1]).toBe('40 en stock, dont 35 promis à des clients : il en reste 5 à vendre, sous ton seuil. ' + `Déjà en commande : 60 attendus le ${jourVu(jour(17))}, 10 sans date`);
    // La quantité à commander se lit ; commander n'est pas son geste.
    expect((await rangees(p, '#st-body tbody tr'))[0]).toEqual(['Colle carrelage', 'Sous le seuil d\'alerte.', '4 sacs', '10', '26', '—']);
    expect(await p.locator('#st-body').getByRole('button', { name: /Commander|Voir la commande/ }).count()).toBe(0);
    await photo(p, 'dispo-10-magasinier');
    await t.aller(p, '#/article/sac', /Ciment/);
    expect(await texte(p, '#art-libre')).toBe('Disponible à la vente i 5 sacs · 40 en stock, moins 35 promis sur 2 commandes');
    expect(await texte(p, '#art-arrive')).toBe(`Ce qui arrive 60 sacs attendus le ${jourVu(jour(17))} 10 sacs en commande, sans date`);
    expect(await p.locator('#art-promis table').count()).toBe(0);
    expect(await p.locator('#art-dispo a').count()).toBe(0);
    await photo(p, 'dispo-11-magasinier-article');
    expect(await texte(p, '#view')).not.toMatch(/Zarrouk|Matériaux du Cap|BCF?-20/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('un scan le dit aussi, à la gérante comme au magasinier', async () => {
    for (const [qui, plus] of [[a, ` (BCF-${an}-001, BCF-${an}-002)`], [await membre('magasinier'), '']] as const) {
      const { cx, p, erreurs } = await t.ouvrir(qui, '#/stock', ORDINATEUR);
      await p.locator('#st-body table').waitFor();
      const fiche = async (sel: string) => net(await p.locator(`#modal-root .scan-fiche ${sel}`).first().innerText().catch(() => ''));
      await (await scannette(cx, p))('6194100001111');
      await expect.poll(() => fiche('h2'), { timeout: 10_000 }).toBe('Ciment gris 50 kg');
      expect(await fiche('.sf-chiffres')).toContain('En stock 40 sacs 5 disponibles (35 promis)');
      expect(await fiche('.sf-lignes')).toContain(plus ? `Attendu 70 sacs en commande${plus} · dont 60 attendus le ${jourVu(jour(17))}` : `Attendu 70 en commande, dont 60 attendus le ${jourVu(jour(17))}`);
      await photo(p, `dispo-12-scan${plus ? '' : '-magasinier'}`);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 120_000);

  it('au téléphone, les mêmes chiffres, et rien ne dépasse', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/stock', IPHONE);
    const carte = p.locator('#st-body tbody tr').first();
    await carte.waitFor();
    await carte.scrollIntoViewIfNeeded();
    expect(net(await carte.locator('[data-dispo]').innerText())).toContain('5 sacs 35 promis');
    expect(await deborde(p)).toBe(0);
    await carte.evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    await photo(p, 'dispo-7-tel-stock');
    await t.aller(p, '#/article/sac', /Ciment/);
    expect(await deborde(p)).toBe(0);
    await p.locator('#art-dispo').evaluate((e) => { e.scrollIntoView({ block: 'start' }); window.scrollBy(0, -90); });
    await photo(p, 'dispo-8-tel-article');
    await p.evaluate(() => { location.hash = '#/doc/f2'; });
    const reperes = p.locator('#lines .ligne-reperes').first();
    await expect.poll(async () => net(await reperes.innerText())).toContain('il en manquerait 15');
    expect(await deborde(p)).toBe(0);
    await reperes.evaluate((e) => { e.scrollIntoView({ block: 'center' }); window.scrollBy(0, 120); });
    await photo(p, 'dispo-9-tel-facture');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
