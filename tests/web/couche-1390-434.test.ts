// Le téléphone couché (1.390.434, constat 10 de l'audit du téléphone, 25/12/2026). Un téléphone tourné a la largeur d'une petite tablette
// et la hauteur d'une bande : il recevait la page d'un petit ordinateur. La barre de gauche se faisait défiler pour « Plus », la cloche et
// le compte ; le titre et ses boutons prenaient la moitié de l'écran ; à la caisse, « Encaisser » et « Valider » étaient dessous.
//
//   - à chaque taille, la barre entière se voit et se touche ;
//   - une liste commence dans la première moitié de l'écran, son titre et ses boutons sur une rangée ;
//   - à la caisse, le total et « Encaisser », toutes les façons de payer, le pavé et « Valider », puis le compte du tiroir tiennent sans défiler ;
//   - un menu plus haut que la place qu'il trouve se pose à côté de son bouton, et le nom de la ligne s'y lit ;
//   - les messages gardent « Envoyer » à l'écran ;
//   - à la souris, à la même taille, tout est comme avant.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jour, monterTelephone, photo, type Artisan, type Ecran } from './outils-telephone.ts';

const TAILLES: Ecran[] = [{ largeur: 844, hauteur: 390, doigt: true }, { largeur: 844, hauteur: 330, doigt: true }, { largeur: 932, hauteur: 430, doigt: true }];

// Ce qui ne se voit pas, ou pas en entier, parmi les éléments montrés : hors de l'écran, coupé par un cadre qui défile, ou couvert. `lus`
// les compte : une page restée vide ne prouve rien.
const horsDeVue = (p: Page, sel: string) => p.evaluate((s) => {
  const mal: string[] = []; let lus = 0;
  for (const e of document.querySelectorAll<HTMLElement>(s)) {
    const r = e.getBoundingClientRect();
    if (!e.checkVisibility({ visibilityProperty: true }) || !r.width) continue;
    lus += 1;
    const mot = (e.textContent || e.getAttribute('aria-label') || e.id).replace(/\s+/g, ' ').trim().slice(0, 28);
    if (r.top < -1 || r.left < -1 || r.bottom > innerHeight + 1 || r.right > document.documentElement.clientWidth + 1) { mal.push(`« ${mot} » de ${Math.round(r.top)} à ${Math.round(r.bottom)}, l'écran en a ${innerHeight}`); continue; }
    for (const y of [r.top + 4, r.bottom - 4]) {
      const la = document.elementFromPoint(r.left + r.width / 2, y);
      if (!la || !(e === la || e.contains(la) || la.contains(e))) { mal.push(`« ${mot} » est coupé ou couvert à ${Math.round(y)}`); break; }
    }
  }
  return { lus, mal };
}, sel);
const place = (p: Page, sel: string) => p.locator(sel).filter({ visible: true }).first().evaluate((e) => { const r = e.getBoundingClientRect(); return { haut: Math.round(r.top), bas: Math.round(r.bottom), gauche: Math.round(r.left), droite: Math.round(r.right) }; });

describe('le téléphone couché', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  let cab: { jeton: string; cabinet: string };
  const CLIENTS = ['Hôtel Dar El Bahr', 'Clinique Les Oliviers', 'École Ibn Khaldoun', 'Café du Port', 'Pâtisserie Ennour', 'Garage Ben Salah'];
  const article = (id: string, label: string, unitPrice: number): [string, Record<string, unknown>] => ['catalog', { id, label, unitPrice, vatRate: 19, kind: 'produit', trackStock: true, startQty: 100, startCost: unitPrice / 2 }];
  beforeAll(async () => {
    t = await monterTelephone('couche434');
    a = await t.artisan([...CLIENTS.map((name, i): [string, Record<string, unknown>] => ['clients', { id: `c${i + 1}`, name }]),
      ['accounts', { id: 'k-caisse', name: 'Caisse', kind: 'caisse', principal: false, opening: 0 }], ['accounts', { id: 'k-banque', name: 'Banque de l\'Habitat', kind: 'banque', principal: true, opening: 0 }],
      article('eau', 'Eau minérale 1,5 L', 0.8), article('lait', 'Lait demi-écrémé 1 L', 1.35), article('the', 'Thé vert 250 g', 3.4), article('cafe', 'Café moulu 500 g', 12.4)]);
    await t.societe(a, { setupDone: true });
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(-3), clientId: 'c1', lines: [{ label: 'Plateau de pâtisseries', qty: 10, unitPrice: 100, vatRate: 19 }] }, { id: 'c1', name: CLIENTS[0] ?? '' }, '1190.000');
    await t.api('POST', `/entreprises/${a.ent}/caisse/ouvrir`, a.jeton, { fond: '50' });
    cab = await t.comptable(a);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  it('à l\'entreprise, la barre entière se voit, une liste commence dans la première moitié de l\'écran, et un menu se pose à côté de son bouton', async () => {
    for (const e of TAILLES) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/clients', e);
      await p.locator('#view table tbody tr').first().waitFor();
      await t.plusTard(p);
      const ou = `${e.largeur} × ${e.hauteur}`, rail = await horsDeVue(p, 'nav.sb-rail > :is(a, button), nav.sb-rail > .bas > *');
      expect(rail.mal, ou).toEqual([]);
      expect(rail.lus, ou).toBeGreaterThanOrEqual(8);
      for (const quoi of ['plus', 'cloche', 'moi']) expect(await p.locator(`nav.sb-rail [data-rail="${quoi}"]`).count(), `${ou} ${quoi}`).toBe(1);
      // Le titre et le bouton de la page sur la même rangée, puis la liste.
      const tete = await place(p, '#view .page-head'), rangee = await place(p, '#view table tbody tr');
      expect(tete.bas, ou).toBeLessThanOrEqual(60);
      expect(rangee.haut, ou).toBeLessThan(e.hauteur * 0.65);
      await photo(p, `couche-clients-${e.largeur}x${e.hauteur}`);
      // Le menu d'une ligne : entier dans l'écran, à côté du bouton, et le nom de la ligne s'y lit.
      await p.locator('#view [data-rowmenu]').filter({ visible: true }).first().tap();
      const menu = await p.locator('.row-menu').evaluate((m) => {
        const r = m.getBoundingClientRect(), tt = m.querySelector('.rm-tete')?.getBoundingClientRect(), b = document.querySelector('[data-rowmenu][aria-expanded="true"]')?.getBoundingClientRect();
        return { dedans: r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= document.documentElement.clientWidth, titre: Math.round(tt?.height ?? 0), couvre: !!b && r.left < b.right && r.right > b.left && r.top < b.bottom && r.bottom > b.top, montre: Math.round(r.height), en: m.scrollHeight };
      });
      expect(menu, ou).toMatchObject({ dedans: true, couvre: false });
      expect(menu.titre, ou).toBeGreaterThanOrEqual(18);
      expect(menu.montre, ou).toBeGreaterThanOrEqual(Math.min(menu.en, e.hauteur - 24));
      expect(erreurs, ou).toEqual([]);
      await cx.close();
    }
  }, 240_000);

  it('à la caisse, « Encaisser », les façons de payer, le pavé, « Valider » et le compte du tiroir tiennent dans l\'écran', async () => {
    for (const e of TAILLES) {
      const ou = `${e.largeur} × ${e.hauteur}`, { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', e);
      const entier = async (sel: string, combien: number) => {
        const x = await horsDeVue(p, sel);
        expect(x.mal, `${ou} ${sel}`).toEqual([]);
        expect(x.lus, `${ou} ${sel}`).toBeGreaterThanOrEqual(combien);
      };
      await p.locator('#cs-articles .cs-art').first().waitFor();
      await t.plusTard(p);
      for (const i of [0, 1]) await p.locator('#cs-articles .cs-art').nth(i).tap();
      await expect.poll(() => p.locator('#cs-zone .ct-ligne').count()).toBe(2);
      await entier('#cs-total, #cs-encaisser, .ct-tete .ct-onglets button, #cs-menu-bouton, .ct-sortie', 5);
      // Au moins une ligne du ticket se lit entre son en-tête et son total, une rangée d'articles à gauche.
      const ligne = await place(p, '#cs-zone .ct-ligne'), total = await place(p, '#cs-total'), tuile = await place(p, '#cs-articles .cs-art');
      expect(ligne.bas, ou).toBeLessThanOrEqual(total.haut);
      // Le total et « Encaisser » côte à côte : l'un sous l'autre, ils prendraient la place d'une ligne du ticket.
      const encaisser = await place(p, '#cs-encaisser');
      expect(total.droite, ou).toBeLessThanOrEqual(encaisser.gauche);
      expect(total.haut, ou).toBeLessThan(encaisser.bas);
      expect(encaisser.haut, ou).toBeLessThan(total.bas);
      expect(tuile.bas, ou).toBeLessThanOrEqual(e.hauteur);
      await photo(p, `couche-caisse-${e.largeur}x${e.hauteur}`);
      await p.locator('#cs-encaisser').tap();
      await p.locator('#cs-pave [data-touche]').first().waitFor();
      await entier('#cs-paiement [data-mode]', 4);
      await entier('#cs-pave [data-touche], #cs-a-payer, #cs-valider', 13);
      await photo(p, `couche-paiement-${e.largeur}x${e.hauteur}`);
      await p.locator('#cs-billets button').first().tap();
      await p.locator('#cs-valider').tap();
      await p.locator('#cs-rendu-ecran').waitFor();
      await entier('#cs-nouvelle', 1);
      await p.locator('#cs-nouvelle').tap();
      await p.locator('#cs-menu-bouton').tap();
      await p.locator('#cs-menu button').filter({ hasText: 'Fermer la caisse' }).first().tap();
      await p.locator('#cs-z').waitFor();
      await entier('#cs-z, #cs-compte-total', 2);
      // Le pavé du comptage reste à droite des coupures : pas de fenêtre par-dessus. « Suivant » amène la coupure suivante à l'écran.
      await entier('#cs-pave-compte button', 12);
      await p.locator('[data-coupure="1"]').tap();
      await p.locator('#cs-pave-compte [data-touche="3"]').tap();
      expect(await p.locator('.ct-fenetre-pave').count(), ou).toBe(0);
      expect(await p.locator('#cs-compte-total').textContent(), ou).toMatch(/^60,000/);
      for (let i = 0; i < 4; i += 1) await p.locator('#cs-pave-compte [data-touche="suivant"]').tap();
      await entier('.ct-coupure[aria-pressed="true"]', 1);
      expect(await p.locator('.ct-coupure[aria-pressed="true"]').getAttribute('data-coupure'), ou).toBe('5');
      await photo(p, `couche-fermeture-${e.largeur}x${e.hauteur}`);
      expect(erreurs, ou).toEqual([]);
      await cx.close();
    }
  }, 300_000);

  const cabinet = async (e: Ecran, hash: string) => {
    const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, isMobile: e.doigt, hasTouch: e.doigt, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage();
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}${hash}`);
    await t.plusTard(p);
    return { cx, p };
  };
  it('au Cabinet, la barre du dossier ouvert tient entière, et les messages gardent « Envoyer » à l\'écran', async () => {
    for (const e of TAILLES) {
      const ou = `${e.largeur} × ${e.hauteur}`, { cx, p } = await cabinet(e, `#/dossier/${a.ent}`);
      await p.locator('nav.sb-rail [data-rail="dossier"]').waitFor({ timeout: 30_000 });
      const rail = await horsDeVue(p, 'nav.sb-rail > :is(a, button), nav.sb-rail > .bas > *');
      expect(rail.mal, ou).toEqual([]);
      expect(rail.lus, ou).toBeGreaterThanOrEqual(8);
      await p.evaluate(() => { location.hash = '#/messages'; });
      await p.locator('.msg-envoyer').filter({ visible: true }).first().waitFor({ timeout: 30_000 });
      await p.waitForTimeout(400);
      const envoyer = await horsDeVue(p, '.msg-boite-corps .msg-envoyer, .msg-boite-corps .msg-ecrire textarea');
      expect(envoyer.mal, ou).toEqual([]);
      expect(envoyer.lus, ou).toBe(2);
      // La boîte va jusqu'au bas de l'écran, et ses filtres se lisent en entier.
      expect((await place(p, '.msg-boite-corps')).bas, ou).toBeGreaterThanOrEqual(e.hauteur - 30);
      const filtres = await place(p, '.msg-boite-corps .msg-filtres');
      expect(filtres.bas - filtres.haut, ou).toBeGreaterThanOrEqual(36);
      await photo(p, `couche-messages-${e.largeur}x${e.hauteur}`);
      await cx.close();
    }
  }, 240_000);

  it('à la tablette, la fiche du client ne s\'empile plus sous la liste des conversations', async () => {
    const { cx, p } = await cabinet({ largeur: 1024, hauteur: 768, doigt: true }, '#/messages');
    await p.locator('.msg-envoyer').filter({ visible: true }).first().waitFor({ timeout: 30_000 });
    const boite = await place(p, '.msg-boite-corps'), liste = await place(p, '.msg-boite-corps .msg-liste-l');
    expect(await p.locator('.msg-dossier-cote').isVisible()).toBe(false);
    // Sous elle, il ne reste que le rappel des touches du clavier.
    expect(boite.bas - liste.bas).toBeLessThanOrEqual(60);
    await cx.close();
  }, 120_000);

  it('à la souris, dans une fenêtre de la même taille, la page reste celle d\'un ordinateur', async () => {
    const { cx, p } = await t.ouvrir(a, '#/clients', { largeur: 844, hauteur: 390, doigt: false });
    await p.locator('#view table tbody tr').first().waitFor();
    // La phrase qui présente la liste se lit, et la barre garde ses icônes l'une sous l'autre.
    expect(await p.locator('#view .page-head .sous').first().isVisible()).toBe(true);
    const marque = await place(p, 'nav.sb-rail [data-rail="marque"]'), creer = await place(p, 'nav.sb-rail [data-rail="creer"]');
    expect(creer.haut).toBeGreaterThanOrEqual(marque.bas);
    await cx.close();
  }, 120_000);
});
