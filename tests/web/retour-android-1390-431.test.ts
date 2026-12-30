// (1.390.431, affichage au téléphone et à la tablette, constat 3) Le bouton « Retour » du téléphone ferme ce qui est ouvert : une fenêtre,
// une feuille, un menu, une bulle. Il changeait la page SOUS la fenêtre restée ouverte : « Nouveau client » se retrouvait par-dessus la
// liste des factures, et ce qu'on y tapait avec.
//
// `goBack` est ici le bouton d'Android (le glissement du bord sur un iPhone). Chaque essai regarde deux choses : la page n'a pas bougé, et
// la pression suivante va bien à la page d'avant (aucune pression pour rien).

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { choisirClient, IPHONE, jour, ligneLibre, monterTelephone, net, ORDINATEUR, photo, taper, type Artisan, type Ecran } from './outils-telephone.ts';

const TABLETTE: Ecran = { largeur: 820, hauteur: 1180, doigt: true };

// Ce qui est posé par-dessus la page, sans demander à l'écran sa propre liste : tout ce qui flotte et porte un bouton, une case ou un lien.
const poses = () => [...document.querySelectorAll<HTMLElement>('body *')].filter((e) => {
  const s = getComputedStyle(e);
  return ['absolute', 'fixed'].includes(s.position) && Number(s.zIndex) >= 20 && !e.closest('#toast, .guide-appel, .sb-onglets, #barre') && (!!e.querySelector('button, input, a[href]') || /voile/.test(e.className))
    && e.checkVisibility({ opacityProperty: true, visibilityProperty: true });
}).map((e) => `${e.id}.${[...e.classList].sort().join('.')}`).sort();
const ici = (p: Page) => p.evaluate(() => location.hash);
// Un doigt n'appuie sur « Retour » qu'une fois la fenêtre dessinée : le cran de l'historique se pose à ce dessin-là, et une machine
// chargée le faisait attendre (l'essai quittait la page avant lui, 30/12/2026).
const dessine = (p: Page) => p.evaluate(() => new Promise<void>((r) => { requestAnimationFrame(() => requestAnimationFrame(() => r())); }));
const retour = async (p: Page) => { await dessine(p); await p.goBack({ waitUntil: 'commit' }); await p.waitForTimeout(200); };
const titre = async (p: Page) => net(await p.locator('#view h1').first().innerText().catch(() => ''));

describe('« Retour » sur un téléphone ferme ce qui est ouvert', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  let cab: { jeton: string; cabinet: string; code: string };
  const CLIENT = { id: 'c-1', name: 'Hôtel du Lac', address: 'Tunis' };
  beforeAll(async () => {
    t = await monterTelephone('retour-431');
    const compte = (id: string, name: string, kind: string, isDefault: boolean) => ['accounts', { id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault }] as [string, Record<string, unknown>];
    a = await t.artisan([compte('k-caisse', 'Caisse', 'caisse', false), compte('k-banque', 'BIAT', 'banque', true), ['clients', CLIENT], ['suppliers', { id: 's-1', name: 'Les Ciments de Bizerte' }],
      ['employees', { id: 'e-1', name: 'Sami Trabelsi', firstName: 'Sami', lastName: 'Trabelsi', grossSalary: 1200, hireDate: '2025-01-15' }],
      ['catalog', { id: 'savon', label: 'Savon vert', unit: 'unité', unitPrice: 2, vatRate: 19, tracked: true, initialQty: 100 }],
      ['purchases', { id: 'p-1', kind: 'facture', number: 'CB-0457', supplierId: 's-1', date: jour(), createdAt: 1, payments: [], lines: [{ label: 'Ciment', qty: 10, unitPrice: 18, vatRate: 19 }] }]]);
    await t.societe(a, { setupDone: true });
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(), clientId: 'c-1', withholdingRate: 0, applyStamp: false, lines: [{ label: 'Pose', qty: 1, unitPrice: 100, vatRate: 19 }] }, CLIENT, '119.000');
    cab = await t.comptable(a);
    expect((await t.api('POST', `/entreprises/${a.ent}/caisse/ouvrir`, a.jeton, { fond: '50' })).motif).toBeUndefined();
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  // Ouvre une chose, revient, et dit ce qui ne va pas. `t.ouvrir` a posé la page d'avant : « Retour » s'y rend à la fin, d'une seule pression.
  const essayer = async (p: Page, nom: string, ouvrir: () => Promise<unknown>): Promise<string[]> => {
    const page = await ici(p), avant = await p.evaluate(poses);
    await ouvrir();
    await p.waitForTimeout(350);
    const dessus = (await p.evaluate(poses)).filter((x) => !avant.includes(x));
    if (!dessus.length) return [`${nom} : rien ne s'est ouvert`];
    await retour(p);
    const reste = (await p.evaluate(poses)).filter((x) => !avant.includes(x));
    const mal: string[] = [];
    if (await ici(p) !== page) mal.push(`${nom} : « Retour » a changé la page (${page} → ${await ici(p)})`);
    if (reste.length) mal.push(`${nom} : reste ouvert (${reste.join(' ; ')})`);
    return mal;
  };

  it('une fenêtre, une feuille, un menu, une bulle : elle se ferme, la page reste, et la pression suivante va à la page d\'avant', async () => {
    const mal: string[] = [];
    for (const [nom, e] of Object.entries({ téléphone: IPHONE, tablette: TABLETTE })) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', e);
      const tel = nom === 'téléphone';
      await t.aller(p, '#/clients', /^Clients$/);
      mal.push(...await essayer(p, `${nom}, « Nouveau client »`, () => p.locator('#new').tap()));
      if (tel) {
        mal.push(...await essayer(p, 'téléphone, « Plus »', () => p.locator('.sb-onglets [data-tel=plus]').tap()));
        mal.push(...await essayer(p, 'téléphone, « Créer »', () => p.locator('.sb-onglets [data-tel=creer]').tap()));
      } else {
        mal.push(...await essayer(p, 'tablette, la barre dépliée', () => p.locator('.sb-rail [data-rail=plus]').tap()));
        mal.push(...await essayer(p, 'tablette, « Créer »', () => p.locator('.sb-rail [data-rail=creer]').tap()));
      }
      await retour(p);
      if (await ici(p) !== '#/factures' || await titre(p) !== 'Factures') mal.push(`${nom} : après la dernière fenêtre fermée, « Retour » donne ${await ici(p)} « ${await titre(p)} »`);
      // La fiche d'une facture : le menu de ses gestes, l'explication d'un champ, l'aperçu en grand.
      await p.evaluate(() => { location.hash = '#/doc/f-1'; });
      await p.locator('#more-btn').waitFor();
      await t.plusTard(p);
      mal.push(...await essayer(p, `${nom}, « ⋯ » d'une facture`, () => p.locator('#more-btn').tap()));
      mal.push(...await essayer(p, `${nom}, « Guide-moi »`, () => p.locator('#guide-moi').tap()));
      mal.push(...await essayer(p, `${nom}, l'aperçu`, () => p.locator('#ed-grand').tap()));
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 180_000);

  it('une saisie commencée se défend, même contre deux pressions de suite ; une fenêtre fermée par son bouton ne coûte rien', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE);
    await t.aller(p, '#/clients', /^Clients$/);
    await p.locator('#new').tap();
    const nom = p.locator('#modal-root [name=name]');
    await taper(nom, 'Café des Nattes');
    await retour(p);
    const question = p.locator('#modal-root .modal').filter({ hasText: 'Abandonner cette saisie ?' });
    await question.waitFor({ timeout: 5_000 });
    await photo(p, '431-question');
    // Une seconde pression ferme la question, pas la fenêtre ; Chrome, lui, saute deux entrées d'un coup quand on n'a rien touché entre les deux.
    await retour(p);
    expect(await question.count()).toBe(0);
    expect(await nom.inputValue()).toBe('Café des Nattes');
    await retour(p);
    await question.waitFor({ timeout: 5_000 });
    await p.evaluate(() => { history.go(-2); });
    await expect.poll(() => question.count(), { timeout: 5_000 }).toBe(0);
    await p.waitForTimeout(300);
    expect([await ici(p), await titre(p), await nom.inputValue()]).toEqual(['#/clients', 'Clients', 'Café des Nattes']);
    // Fermée par son bouton, la fenêtre laisse son cran derrière elle : « Retour » va quand même à la page d'avant, en une pression.
    await p.getByRole('button', { name: 'Annuler', exact: true }).last().tap();
    await p.getByRole('button', { name: 'Abandonner la saisie', exact: true }).tap();
    await expect.poll(() => p.locator('#modal-root > *').count()).toBe(0);
    await retour(p);
    expect([await ici(p), await titre(p)]).toEqual(['#/factures', 'Factures']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une facture écrite au doigt puis enregistrée : « Retour » va à la liste, jamais à une facture vierge', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE);
    await p.evaluate(() => { location.hash = '#/doc/new/facture'; });
    await p.locator('#ed-pq-q').waitFor();
    await t.plusTard(p);
    await choisirClient(p, 'Hôtel');
    // La feuille d'une ligne se ferme par « Retour » : la pièce reste, avec ce qu'elle portait.
    await ligneLibre(p, 'Pose du chauffe-eau');
    await retour(p);
    expect([await ici(p), await p.locator('.t-feuille').count(), await p.locator('#ed-tel-l .t-l').count()]).toEqual(['#/doc/new/facture', 0, 1]);
    await p.locator('#ed-tel-l .t-l').first().tap();
    await taper(p.locator('.t-feuille [data-tf="unitPrice"]'), '500');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await p.getByRole('button', { name: 'Garder le brouillon', exact: true }).filter({ visible: true }).first().tap();
    await expect.poll(() => ici(p), { timeout: 10_000 }).toMatch(/^#\/doc\/(?!new)/);
    const piece = await ici(p);
    await retour(p);
    expect([await ici(p), await titre(p)]).toEqual(['#/factures', 'Factures']);
    // Et la pièce se rouvre telle quelle.
    await p.evaluate((h) => { location.hash = h; }, piece);
    await expect.poll(async () => net(await p.locator('#ed-tel-l .t-l .m').first().innerText().catch(() => ''))).toBe('500,000');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('une fenêtre où rien n\'est tapé se ferme sans question : « Noter une demande… » d\'un salarié', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE);
    await p.evaluate(() => { location.hash = '#/paie'; });
    // Une petite équipe que personne ne pointe s'ouvre sur « Le mois » (1.390.437) : la journée est à côté.
    await p.locator('#p-tabs [data-tab="pointage"]').tap();
    await p.locator('#pj-demande').waitFor(); await t.plusTard(p);
    // La case est déjà cochée quand la fenêtre se dessine : cochée après coup, elle se prenait pour une saisie.
    expect(await essayer(p, '« Noter une demande… »', async () => {
      await p.locator('#pj-demande').tap();
      await p.locator('#modal-root #lf').waitFor();
      expect(await p.locator('#lf [name=demande]').isChecked()).toBe(true);
    })).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('la page garde sa place : ce qui s\'ouvre plus bas se ferme sans la ramener en haut', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE);
    await p.evaluate(() => { location.hash = '#/article/savon'; });
    const bulles = p.locator('#view .i').filter({ visible: true }), bulle = p.locator('#info-pop').filter({ visible: true });
    await bulles.first().waitFor(); await t.plusTard(p);
    // Une première bulle, fermée autrement : son cran reste, posé quand la page était en haut.
    await bulles.first().tap();
    await expect.poll(() => bulle.count()).toBe(1);
    await p.waitForTimeout(200);
    await p.keyboard.press('Escape');
    await expect.poll(() => bulle.count()).toBe(0);
    await bulles.last().scrollIntoViewIfNeeded();
    await bulles.last().tap();
    await expect.poll(() => bulle.count()).toBe(1);
    await p.waitForTimeout(200);
    const place = await p.evaluate(() => window.scrollY);
    expect(place).toBeGreaterThan(300);
    await retour(p);
    expect([await bulle.count(), await ici(p)]).toEqual([0, '#/article/savon']);
    expect(Math.abs(await p.evaluate(() => window.scrollY) - place)).toBeLessThan(4);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('à la caisse, « Retour » replie le ticket et revient du paiement, sans quitter la vente', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', IPHONE);
    await p.evaluate(() => { location.hash = '#/caisse'; });
    const savon = p.locator('.cs-art').filter({ hasText: 'Savon vert' });
    await savon.waitFor(); await t.plusTard(p);
    await savon.tap();
    await p.locator('#cs-ticket-tirer').tap();
    await expect.poll(() => p.locator('#cs-ticket.ouvert').count()).toBe(1);
    await p.waitForTimeout(200);
    await retour(p);
    expect([await ici(p), await p.locator('#cs-ticket.ouvert').count(), await p.locator('#cs-ticket').count()]).toEqual(['#/caisse', 0, 1]);
    await p.locator('#cs-menu-bouton').tap();
    await expect.poll(() => p.locator('#cs-menu').isVisible()).toBe(true);
    await p.waitForTimeout(200);
    await retour(p);
    expect([await ici(p), await p.locator('#cs-menu').isVisible()]).toEqual(['#/caisse', false]);
    await p.locator('#cs-encaisser').tap();
    await p.locator('#cs-paiement').waitFor();
    await p.waitForTimeout(200);
    await retour(p);
    expect([await ici(p), await p.locator('#cs-paiement').count(), net(await p.locator('#cs-ticket-tirer').innerText())]).toEqual(['#/caisse', 0, expect.stringContaining('1 article')]);
    await retour(p);
    expect(await ici(p)).toBe('#/factures');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('au Cabinet aussi : une fenêtre, le menu d\'un dossier, « Plus » ; et le classeur revient toujours sur ses pas', async () => {
    const mal: string[] = [];
    const cx = await t.navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossiers`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${a.ent}`);
    await expect.poll(() => p.locator('#view [aria-haspopup=menu], #view .more > .btn').filter({ visible: true }).count(), { timeout: 15_000 }).toBeGreaterThan(0);
    await t.plusTard(p);
    const menus = p.locator('#view [aria-haspopup=menu], #view .more > .btn').filter({ visible: true });
    for (let i = 0; i < Math.min(await menus.count(), 3); i++) mal.push(...await essayer(p, `Cabinet, menu ${i + 1} de la fiche`, () => menus.nth(i).tap()));
    mal.push(...await essayer(p, 'Cabinet, « Plus »', () => p.locator('.sb-onglets [data-tel=plus]').tap()));
    await retour(p);
    if (await ici(p) !== '#/dossiers') mal.push(`Cabinet : « Retour » donne ${await ici(p)}`);
    // Une feuille qui ouvre une fenêtre : la feuille est partie, une seule pression ferme la fenêtre.
    mal.push(...await essayer(p, 'Cabinet, « Créer », « Ajouter un client… »', async () => {
      await p.locator('.sb-onglets [data-tel=creer]').tap();
      await p.locator('.sb-feuille button').filter({ hasText: 'Ajouter un client…' }).tap();
      await p.locator('#modal-root .modal').waitFor();
    }));
    // Le classeur a ses propres étapes, à la même adresse : fermer une fenêtre n'en remonte aucune, puis « Retour » en remonte une.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${a.ent}/classeur`);
    const permanent = p.locator('#view button[data-cl-vue="permanent"]');
    await permanent.waitFor({ timeout: 15_000 });
    await permanent.tap();
    await expect.poll(() => permanent.getAttribute('aria-pressed')).toBe('true');
    mal.push(...await essayer(p, 'Cabinet, « Déposer » au classeur', async () => { await p.locator('#cl-deposer').tap(); await p.locator('#modal-root .modal').waitFor(); }));
    expect(await permanent.getAttribute('aria-pressed')).toBe('true');
    await retour(p);
    await expect.poll(() => permanent.getAttribute('aria-pressed')).toBe('false');
    expect(await ici(p)).toBe(`#/dossier/${a.ent}/classeur`);
    await retour(p);
    expect(await ici(p)).toBe('#/dossiers');
    expect(mal).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« Tous les dossiers » sans nom de page dans l\'adresse : ses menus se ferment ; « Pièces manquantes » sans personne se lit', async () => {
    const cx = await t.navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/`);
    await p.locator('#cd-menu-page').waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    const menu = p.locator('.cd-menu-p');
    await p.locator('#cd-menu-page').click();
    await menu.waitFor();
    await p.locator('#view h1').click();
    await expect.poll(() => menu.count()).toBe(0);
    await p.locator('#cd-menu-page').click();
    await menu.waitFor();
    await p.keyboard.press('Escape');
    await expect.poll(() => menu.count()).toBe(0);
    // Le client vient d'arriver : aucun mois ne lui manque. La vue le dit, au lieu d'arrêter la page.
    await p.locator('[data-cd-vue="manque"]').click();
    await expect.poll(async () => net(await p.locator('#view .vide-f b').innerText().catch(() => ''))).toBe('Tous tes clients ont envoyé leurs mois');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  // (1.390.493, constat 140) La flèche du navigateur changeait la page SOUS la fenêtre restée ouverte. Les menus, eux, n'ajoutent rien.
  it('à la souris, une fenêtre se ferme de « Retour » et la page reste ; un menu n\'ajoute rien à l\'historique', async () => {
    const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', ORDINATEUR);
    await t.aller(p, '#/clients', /^Clients$/);
    const cran = () => p.evaluate(() => [history.length, !!(history.state as { skCran?: number } | null)?.skCran]);
    const deuxImages = () => p.evaluate(() => new Promise<void>((ok) => { requestAnimationFrame(() => requestAnimationFrame(() => { ok(); })); }));
    const [longueur] = await cran();
    await p.locator('#view [data-rowmenu]').first().click();
    await p.locator('.row-menu').waitFor();
    await deuxImages();
    expect(await cran()).toEqual([longueur, false]);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('.row-menu').count()).toBe(0);

    // Une fenêtre : « Retour » la ferme, la page ne bouge pas ; la pression d'après change de page.
    await p.locator('#new').click();
    await p.locator('#modal-root .modal').waitFor();
    await expect.poll(cran).toEqual([Number(longueur) + 1, true]);
    await p.evaluate(() => { history.back(); });
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(await titre(p)).toBe('Clients');
    expect(await p.evaluate(() => location.hash)).toBe('#/clients');

    // Ctrl K de même, et fermée par son bouton (Échap), elle ne coûte pas une pression de plus.
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').waitFor();
    await expect.poll(async () => (await cran())[1]).toBe(true);
    await p.evaluate(() => { history.back(); });
    await expect.poll(() => p.locator('#pal-q').count()).toBe(0);
    expect(await titre(p)).toBe('Clients');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').waitFor();
    await expect.poll(async () => (await cran())[1]).toBe(true);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#pal-q').count()).toBe(0);
    await p.evaluate(() => { history.back(); });
    await expect.poll(() => titre(p)).toBe('Factures');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);
});
