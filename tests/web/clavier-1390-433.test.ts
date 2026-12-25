// (1.390.433, constats 15, 16, 23 et 25 de l'audit du téléphone) Le clavier du téléphone couvre le bas de l'écran SANS rétrécir la
// page (un iPhone, un Android depuis 2022) : « Enregistrer » d'une fenêtre passait dessous, et il fallait fermer le clavier pour
// enregistrer. Une case de moins de 16 points faisait zoomer l'iPhone à la première touche. Un texte plus long que sa case y était
// coupé. Et ce qu'on venait de taper se perdait si le téléphone fermait la page derrière un appel.
// Ici, pas de vrai clavier : on dit à la page ce que le téléphone lui dirait (`visualViewport` plus court, la page inchangée).

import type { Locator, Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { choisirClient, jour, ligneLibre, monterTelephone, type Artisan, type Ecran } from './outils-telephone.ts';

const IPHONE_DEBOUT: Ecran = { largeur: 390, hauteur: 664, doigt: true };
const PETIT: Ecran = { largeur: 320, hauteur: 568, doigt: true };
const TABLETTE: Ecran = { largeur: 820, hauteur: 1180, doigt: true };

// Ce que fait le téléphone quand son clavier s'ouvre : la page garde sa hauteur, seule la partie qu'on voit raccourcit.
const poserClavier = (p: Page) => p.evaluate(() => {
  const v = window.visualViewport;
  if (!v || '__clavier' in window) return;
  const e = { clavier: 0, haut: 0, echelle: 1 };
  Object.defineProperties(v, {
    height: { configurable: true, get: () => (innerHeight - e.clavier) / e.echelle },
    offsetTop: { configurable: true, get: () => e.haut },
    scale: { configurable: true, get: () => e.echelle },
  });
  Object.assign(window, { __clavier: (clavier: number, haut = 0, echelle = 1) => { Object.assign(e, { clavier, haut, echelle }); v.dispatchEvent(new Event('resize')); } });
});
const clavier = async (p: Page, points: number, haut = 0, echelle = 1) => {
  await poserClavier(p);
  await p.evaluate(([c, h, s]) => { (window as unknown as { __clavier: (c: number, h: number, s: number) => void }).__clavier(c, h, s); }, [points, haut, echelle] as const);
  await p.waitForTimeout(120);
};
const place = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { haut: Math.round(r.top), bas: Math.round(r.bottom) }; });
// Le bouton et la case qu'on remplit sont-ils dans ce que le clavier laisse voir, et la case au-dessus du bouton ?
const visibles = async (p: Page, bouton: Locator, reste: number, haut = 0) => {
  const b = await place(bouton), c = await p.evaluate(() => { const r = (document.activeElement as HTMLElement).getBoundingClientRect(); return { haut: Math.round(r.top), bas: Math.round(r.bottom) }; });
  expect(b.haut).toBeGreaterThanOrEqual(haut);
  expect(b.bas).toBeLessThanOrEqual(haut + reste);
  expect(c.haut).toBeGreaterThanOrEqual(haut);
  expect(c.bas).toBeLessThanOrEqual(b.haut + 1);
};
const cacher = (p: Page) => p.evaluate(() => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' });
  document.dispatchEvent(new Event('visibilitychange', { bubbles: true }));
});

describe('le clavier du téléphone et de la tablette', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  let cab: { jeton: string; cabinet: string };
  const CLIENT = { id: 'c-1', name: 'Quincaillerie Ben Salah' };
  const LIGNE = { label: 'Ciment gris 50 kg', qty: 1200, unit: 'sac', unitPrice: 1250.75, vatRate: 19 };

  beforeAll(async () => {
    t = await monterTelephone('clavier433');
    a = await t.artisan([['clients', CLIENT],
      ['documents', { id: 'dv-1', type: 'devis', status: 'brouillon', date: jour(), clientId: CLIENT.id, lines: [LIGNE], notes: 'Paiement à trente jours, livraison sur le chantier. '.repeat(8) }],
      ['documents', { id: 'fb-1', type: 'facture', status: 'brouillon', date: jour(), clientId: CLIENT.id, lines: [LIGNE] }],
      ...['Sotumag', 'Les Grands Moulins', 'Cartonnage du Sahel', 'Ciments de Bizerte', 'Aciers du Nord', 'Peintures Ennour'].map((name, i): [string, Record<string, unknown>] => ['suppliers', { id: `s-${i}`, name }]),
      ...['Hôtel Dar El Bahr', 'Clinique Les Oliviers', 'École Ibn Khaldoun', 'Café du Port'].map((name, i): [string, Record<string, unknown>] => ['clients', { id: `c-${i + 2}`, name }])]);
    await t.societe(a, { setupDone: true });
    // Une facture émise : le Cabinet a un livre à montrer.
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(), clientId: CLIENT.id, lines: [{ ...LIGNE, qty: 1, unitPrice: 100 }] }, CLIENT, '119.000');
    cab = await t.comptable(a);
  }, 240_000);
  afterAll(async () => { await t?.fermer(); });

  it('une fenêtre se resserre au-dessus du clavier : « Enregistrer » et la case qu\'on remplit restent à l\'écran', async () => {
    for (const [e, points] of [[IPHONE_DEBOUT, 300], [PETIT, 253], [TABLETTE, 400]] as const) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/clients', e);
      await p.locator('#new').filter({ visible: true }).first().tap();
      const fenetre = p.locator('#modal-root .modal').last(), bouton = fenetre.locator('.modal-actions .btn-primary').last();
      await bouton.waitFor();
      const cases = fenetre.locator('input:not([type=hidden]):not([type=checkbox]), textarea').filter({ visible: true });
      for (const i of [0, -1]) {
        await cases.nth(i).evaluate((x) => { x.focus(); });
        await clavier(p, points);
        await visibles(p, bouton, e.hauteur - points);
        // Le rappel « * obligatoire » laisse sa place aux boutons.
        expect(await fenetre.locator('.oblig-note').isVisible()).toBe(false);
        // La page poussée par le téléphone (un champ bas) : ce qu'on voit commence plus bas, et la fenêtre suit.
        await clavier(p, points, 90);
        await visibles(p, bouton, e.hauteur - points, 90);
        // Son titre aussi : sans cela, la fenêtre commence derrière le haut de l'écran.
        expect((await place(fenetre)).haut).toBeGreaterThanOrEqual(90);
      }
      await expect.poll(() => p.locator('.sb-onglets').isVisible()).toBe(false);
      // Le clavier refermé : la fenêtre reprend sa place, et les onglets du bas reviennent.
      await clavier(p, 0);
      expect(await p.evaluate(() => [document.documentElement.className.includes('clavier'), document.documentElement.style.getPropertyValue('--vue')])).toEqual([false, '']);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 180_000);

  it('la feuille d\'une ligne de facture garde « Valider » au-dessus du clavier, même là où la page rétrécit d\'elle-même', async () => {
    const { cx, p } = await t.ouvrir(a, '#/doc/dv-1', PETIT);
    await p.locator('#ed-tel-l > button').first().tap();
    const feuille = p.locator('.t-feuille'), valider = feuille.locator('[data-tf-ok]');
    await valider.waitFor();
    for (const k of ['unitPrice', 'qty']) {
      await feuille.locator(`[data-tf="${k}"]`).evaluate((x) => { (x as HTMLElement).focus(); });
      await clavier(p, 253);
      await visibles(p, valider, 315);
    }
    await clavier(p, 0);
    // Une application installée : c'est la page entière qui raccourcit, et rien n'est à reprendre.
    await p.setViewportSize({ width: 320, height: 315 });
    await feuille.locator('[data-tf="unitPrice"]').evaluate((x) => { (x as HTMLElement).focus(); });
    await expect.poll(() => p.evaluate(() => document.documentElement.className)).toMatch(/\bclavier\b/);
    expect(await p.evaluate(() => document.documentElement.classList.contains('clavier-dessus'))).toBe(false);
    await visibles(p, valider, 315);
    await cx.close();
  }, 90_000);

  it('une recherche monte avec ses résultats : le client d\'une facture, le fournisseur d\'un achat', async () => {
    const { cx, p } = await t.ouvrir(a, '#/doc/new/facture', IPHONE_DEBOUT);
    // Ce que le haut de la page couvre, puis la case, puis au moins trois réponses au-dessus du clavier.
    const reponses = async (case_: Locator, lignes: Locator) => {
      const tete = await p.evaluate(() => { const e = document.elementFromPoint(195, 4)?.closest('header, .topbar, .sb-haut, .mobile-bar'); return e ? Math.round(e.getBoundingClientRect().bottom) : 0; });
      expect((await place(case_)).haut).toBeGreaterThanOrEqual(tete);
      expect((await place(lignes.nth(2))).bas).toBeLessThanOrEqual(364);
      expect(await lignes.nth(2).evaluate((x) => { const r = x.getBoundingClientRect(), d = document.elementFromPoint(r.left + 30, r.top + r.height / 2); return !!d && (x === d || x.contains(d)); })).toBe(true);
    };
    const client = p.locator('#ed-pq-q');
    await client.waitFor();
    await client.tap();
    await clavier(p, 300);
    await reponses(client, p.locator('#ed-pq-liste [role=option]'));
    await clavier(p, 0);
    await p.goto('about:blank');
    await p.goto(`${t.serveur.adresse}/v10/?e=${a.ent}#/achat/new`);
    await p.locator('#ac-main').waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    await p.locator('#ac-main').tap();
    // Le clavier est déjà là (on venait d'une autre case) : la liste s'ouvre au-dessus de lui.
    const combo = p.locator('[data-combo=supplierId]').filter({ visible: true }).first();
    await clavier(p, 300);
    await combo.locator('.combo-btn').evaluate((x) => { x.scrollIntoView({ block: 'end' }); (x as HTMLElement).click(); });
    await reponses(combo.locator('.combo-q'), combo.locator('.combo-it'));
    expect((await place(combo.locator('.combo-add'))).bas).toBeLessThanOrEqual(364);
    await cx.close();
  }, 120_000);

  it('la recherche de tout SkanFact montre ses résultats au-dessus du clavier', async () => {
    const { cx, p } = await t.ouvrir(a, '#/dashboard', IPHONE_DEBOUT);
    await t.plusTard(p);
    await p.locator('.sb-onglets :is(button, a)').last().tap();
    await p.locator('[data-plus=chercher]').tap();
    await p.locator('#pal-q').waitFor();
    await p.keyboard.type('a');
    await expect.poll(() => p.locator('#pal-res button, #pal-res .res, #pal-res [role=option]').count()).toBeGreaterThan(6);
    await clavier(p, 300);
    const r = await place(p.locator('#palette-root .palette'));
    expect(r.haut).toBeGreaterThanOrEqual(0);
    expect(r.bas).toBeLessThanOrEqual(364);
    await cx.close();
  }, 60_000);

  it('la console, au doigt : la case du mot de passe et de l\'adresse à 16 points', async () => {
    const cx = await t.navigateur.newContext({ viewport: { width: 390, height: 664 }, locale: 'fr-FR', isMobile: true, hasTouch: true });
    const p = await cx.newPage();
    await p.goto(`${t.serveur.adresse}/console/`);
    await p.locator('input').first().waitFor({ timeout: 30_000 });
    expect(await p.locator('input').evaluateAll((l) => l.filter((x) => Number(getComputedStyle(x).fontSize.replace('px', '')) < 16).length)).toBe(0);
    await cx.close();
  }, 60_000);

  it('une liste qui a sa recherche tient au-dessus du clavier, et l\'application installée ne la referme pas', async () => {
    for (const installee of [false, true]) {
      const { cx, p } = await t.ouvrir(a, '#/catalogue', IPHONE_DEBOUT);
      await p.locator('#new').filter({ visible: true }).first().tap();
      const unite = p.locator('#modal-root .modal select[name=unit]');
      await unite.scrollIntoViewIfNeeded();
      await unite.tap();
      const liste = p.locator('.lm-pop'), cherche = liste.locator('.lm-q');
      await cherche.waitFor();
      await expect.poll(() => cherche.evaluate((x) => x === document.activeElement)).toBe(true);
      if (installee) { await p.setViewportSize({ width: 390, height: 364 }); await p.waitForTimeout(200); } else await clavier(p, 300);
      expect(await liste.count()).toBe(1);
      const r = await place(liste);
      expect(r.haut).toBeGreaterThanOrEqual(0);
      expect(r.bas).toBeLessThanOrEqual(364);
      expect(r.bas - r.haut).toBeGreaterThan(130);
      await p.keyboard.type('kg');
      await liste.locator('.combo-it').first().tap();
      expect(await unite.inputValue()).toMatch(/kg/);
      await cx.close();
    }
  }, 120_000);

  it('un message au comptable : la case et « Envoyer » restent au-dessus du clavier', async () => {
    const { cx, p } = await t.ouvrir(a, '#/comptable', IPHONE_DEBOUT);
    await t.plusTard(p);
    const ecrire = p.locator('#view textarea').filter({ visible: true }).first();
    await ecrire.tap();
    await p.keyboard.type('Bonjour, voici la facture du chantier de Sfax, il me manque encore le bon de livraison du mardi.');
    for (const haut of [0, 150]) {
      await clavier(p, 300, haut);
      const e = await place(p.locator('[data-msg-envoyer]').filter({ visible: true }).first()), c = await place(ecrire);
      expect(c.haut).toBeGreaterThanOrEqual(haut);
      expect(c.bas).toBeLessThanOrEqual(haut + 364);
      expect(e.bas).toBeLessThanOrEqual(haut + 364);
    }
    await cx.close();
  }, 60_000);

  it('une page agrandie à deux doigts ne bouge pas, et un vrai clavier non plus', async () => {
    const { cx, p } = await t.ouvrir(a, '#/clients', IPHONE_DEBOUT);
    await p.locator('#new').filter({ visible: true }).first().tap();
    const fenetre = p.locator('#modal-root .modal').last();
    await fenetre.locator('[name=name]').evaluate((x) => { (x as HTMLElement).focus(); });
    const avant = await place(fenetre);
    await clavier(p, 0, 40, 2);
    expect(await place(fenetre)).toEqual(avant);
    await clavier(p, 300, 40, 1.5);
    expect(await place(fenetre)).toEqual(avant);
    await clavier(p, 0);
    // La petite barre d'un clavier branché (55 points) ne resserre rien.
    await clavier(p, 55);
    expect(await place(fenetre)).toEqual(avant);
    await cx.close();
  }, 60_000);

  it('au doigt, aucune case n\'a moins de 16 points (l\'iPhone zoomait), et ce qu\'elle contient se lit en entier', async () => {
    const mesurer = (p: Page) => p.evaluate(() => {
      const out: string[] = [];
      for (const x of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input:not([type=checkbox], [type=radio], [type=hidden], [type=file], [type=range], [type=color]), select, textarea')) {
        if (!x.checkVisibility() || x.getBoundingClientRect().width < 2) continue;
        const nom = `${x.tagName} ${x.id || x.getAttribute('name') || x.dataset.k || x.className}`;
        if (Number(getComputedStyle(x).fontSize.replace('px', '')) < 16) out.push(`${nom} : ${getComputedStyle(x).fontSize}`);
        if (x.tagName === 'TEXTAREA' && x.scrollHeight > x.clientHeight + 2 && x.clientHeight < innerHeight * 0.4) out.push(`${nom} : ${x.clientHeight} pour ${x.scrollHeight}`);
        if (x.matches('.d-txt') && x.scrollWidth > x.clientWidth + 1) out.push(`${nom} : ${(x as HTMLInputElement).value} coupée`);
      }
      return out;
    });
    let vues = 0;
    for (const e of [PETIT, IPHONE_DEBOUT, TABLETTE]) {
      const { cx, p } = await t.ouvrir(a, '#/doc/dv-1', e);
      for (const h of ['#/doc/dv-1', '#/achat/new', '#/commandef/new', '#/catalogue', '#/parametres']) {
        await p.evaluate((x) => { location.hash = x; }, h);
        await p.waitForTimeout(700);
        await p.evaluate(() => { document.querySelectorAll<HTMLDetailsElement>('#view details').forEach((d) => { d.open = true; }); });
        vues += await p.locator('#view :is(input, select, textarea)').filter({ visible: true }).count();
        expect(await mesurer(p), `${h} à ${e.largeur}`).toEqual([]);
      }
      await cx.close();
    }
    expect(vues).toBeGreaterThan(40);
  }, 180_000);

  it('au Cabinet aussi : les cases de la saisie à 16 points, et l\'écriture commencée gardée quand la page se cache', async () => {
    const cx = await t.navigateur.newContext({ viewport: { width: 390, height: 664 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage(), an = jour().slice(0, 4), adresse = `${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossier/${a.ent}/comptabilite/saisie/${an}`;
    await p.goto(adresse);
    await p.locator('.sa-grille input').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    const petites = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#view :is(input:not([type=checkbox], [type=radio], [type=hidden], [type=file]), select, textarea)')].filter((x) => x.checkVisibility() && Number(getComputedStyle(x).fontSize.replace('px', '')) < 16).map((x) => x.outerHTML.slice(0, 80)));
    expect(petites).toEqual([]);
    await p.locator('#sa-libelle').fill('Loyer du mois');
    await p.locator('#sa-lignes tr[data-i="0"] input[data-k="debit"]').fill('125,500');
    await cacher(p);
    await p.waitForTimeout(250);
    await p.goto('about:blank').catch(() => undefined);
    await p.goto(adresse);
    await expect.poll(() => p.locator('#sa-reprendre-ok').count(), { timeout: 30_000 }).toBe(1);
    await cx.close();
  }, 120_000);

  it('ce qu\'on vient de taper part dès que la page se cache (un appel, une autre application)', async () => {
    const { cx, p } = await t.ouvrir(a, '#/doc/fb-1', IPHONE_DEBOUT);
    await p.locator('#ed-tel-l > button').first().tap();
    const feuille = p.locator('.t-feuille');
    const envois: number[] = [];
    p.on('request', (r) => { if (r.method() === 'POST' && r.url().includes('/dossier-v10')) envois.push(Date.now()); });
    await feuille.locator('[data-tf="qty"]').evaluate((x) => { (x as HTMLInputElement).select(); });
    await p.keyboard.type('77');
    await feuille.locator('[data-tf-ok]').tap();
    await expect.poll(() => p.locator('#ed-tel-l').innerText()).toContain('77');
    const depart = Date.now();
    await cacher(p);
    await expect.poll(() => envois.length, { timeout: 1000 }).toBeGreaterThan(0);
    expect((envois[0] ?? 0) - depart).toBeLessThan(700);
    await cx.close();
  }, 60_000);

  it('une pièce neuve commencée est gardée sur l\'appareil quand la page se cache, et proposée au retour', async () => {
    const { cx, p } = await t.ouvrir(a, '#/doc/new/devis', IPHONE_DEBOUT, { garde: true });
    await choisirClient(p, CLIENT.name);
    await ligneLibre(p, 'Pose du carrelage');
    await p.locator('.t-feuille [data-tf-ok]').tap();
    await expect.poll(() => p.locator('#ed-tel-l').innerText()).toContain('Pose du carrelage');
    await cacher(p);
    await p.waitForTimeout(250);
    // Le téléphone ferme la page derrière, sans rien demander.
    await p.goto('about:blank').catch(() => undefined);
    const q = await cx.newPage();
    await q.goto(`${t.serveur.adresse}/v10/?e=${a.ent}#/doc/new/devis`);
    await q.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await expect.poll(() => q.locator('#view').innerText(), { timeout: 15_000 }).toMatch(/repren/i);
    // Un achat et une commande de même : le fournisseur choisi, un appel arrive.
    for (const h of ['#/achat/new', '#/commandef/new']) {
      const r = await cx.newPage();
      await r.goto(`${t.serveur.adresse}/v10/?e=${a.ent}${h}`);
      await r.locator('#view h1').first().waitFor({ timeout: 30_000 });
      await t.plusTard(r);
      if (h === '#/achat/new') await r.locator('#ac-main').tap();
      const combo = r.locator('[data-combo=supplierId]').filter({ visible: true }).first();
      await combo.locator('.combo-btn').tap();
      await combo.locator('.combo-it').first().tap();
      await cacher(r);
      await r.waitForTimeout(250);
      await r.goto('about:blank').catch(() => undefined);
      await r.goto(`${t.serveur.adresse}/v10/?e=${a.ent}${h}`);
      await r.locator('#view h1').first().waitFor({ timeout: 30_000 });
      await expect.poll(() => r.locator('#view').innerText(), { timeout: 15_000, message: h }).toMatch(/repren/i);
      await r.close();
    }
    await cx.close();
  }, 150_000);
});
