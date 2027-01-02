// (1.390.427, affichage au téléphone et à la tablette, constats 1 et 2) Un menu s'ouvre DANS l'écran : chacun de ses gestes se lit en
// entier et se touche. Le « ⋯ » de la caisse sortait par la gauche sur une tablette tenue debout (on lisait « oir… », « (X) »), et
// ceux de « Tous les dossiers » et de la fiche d'un dossier, au Cabinet, sur un téléphone.
//
// L'essai n'a pas de liste de menus : il ouvre, sur chaque page et à chaque taille, tout ce qui s'annonce comme un menu, et mesure ce qui
// vient d'apparaître. Un menu ajouté demain sera donc mesuré lui aussi. Il compte ce qu'il a ouvert : un essai qui n'atteint rien ne dit rien.

import type { Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jour, monterTelephone, photo, type Artisan, type Ecran } from './outils-telephone.ts';

const TELEPHONES: Record<string, Ecran> = { 'petit Android': { largeur: 320, hauteur: 568, doigt: true }, iPhone: { largeur: 390, hauteur: 844, doigt: true }, 'téléphone couché': { largeur: 844, hauteur: 390, doigt: true } };
const TABLETTES: Record<string, Ecran> = { 'petite tablette debout': { largeur: 768, hauteur: 1024, doigt: true }, 'tablette debout': { largeur: 820, hauteur: 1180, doigt: true }, 'tablette couchée': { largeur: 1180, hauteur: 820, doigt: true } };

// Les volets posés au-dessus de la page (un menu, une feuille, une bulle) qu'on voit à présent, comptés par sorte : le Cabinet redessine
// toute sa page à chaque geste, « un bouton qui n'était pas là » n'y dirait donc rien.
const volets = () => {
  const la = new Map<string, HTMLElement[]>();
  for (const e of document.querySelectorAll<HTMLElement>('body *')) {
    const s = getComputedStyle(e);
    if (!['absolute', 'fixed'].includes(s.position) || !(Number(s.zIndex) >= 20) || !e.querySelector('button, a[href]') || !e.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const sorte = `${e.tagName}.${e.id}.${[...e.classList].sort().join('.')}`;
    la.set(sorte, [...(la.get(sorte) ?? []), e]);
  }
  const w = window as unknown as { __volets?: Map<string, number> };
  const avant = w.__volets;
  w.__volets = new Map([...la].map(([k, v]) => [k, v.length]));
  if (!avant) return { combien: 0, mal: [] as string[] };
  const neufs = [...la].filter(([k, v]) => v.length > (avant.get(k) ?? 0)).flatMap(([, v]) => v);
  const mal: string[] = [];
  let combien = 0;
  // Avant tout défilement : un volet se voit entier. Un cadre qui défile (un tableau large) coupe ce qui s'ouvre dedans, et une feuille du bas
  // prend sa hauteur, pas celle qui reste sous son bouton.
  for (const v of neufs) {
    const b = v.getBoundingClientRect();
    let place = getComputedStyle(v).position;
    // Au doigt, le menu d'une conversation est une feuille au bas de l'écran : attaché à son bouton, il se fait rapetisser par la boîte.
    if (v.matches('.msg-menu') && matchMedia('(pointer: coarse)').matches && place !== 'fixed') mal.push(`le menu d'une conversation reste attaché à son bouton (${place})`);
    if (place === 'fixed' && v.matches('.cd-menu, .msg-menu') && v.style.maxHeight) mal.push(`la feuille « ${(v.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 34)} » est rapetissée à ${v.style.maxHeight}`);
    for (let x = v.parentElement; x && place !== 'fixed' && x.id !== 'view' && x !== document.body; x = x.parentElement) {
      const s = getComputedStyle(x), c = x.getBoundingClientRect();
      if (place === 'absolute' && s.position === 'static') continue;
      if ((s.overflowX !== 'visible' || s.overflowY !== 'visible') && (b.left < c.left - 1 || b.right > c.right + 1 || b.top < c.top - 1 || b.bottom > c.bottom + 1)) {
        mal.push(`le menu « ${(v.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 34)} » est coupé par son cadre (${Math.round(b.top)} à ${Math.round(b.bottom)}, le cadre de ${Math.round(c.top)} à ${Math.round(c.bottom)})`); break;
      }
      place = s.position;
    }
  }
  for (const e of new Set(neufs.flatMap((v) => [...v.querySelectorAll<HTMLElement>('button, a[href]')]))) {
    if (!e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || !e.getBoundingClientRect().width) continue;
    combien++;
    e.scrollIntoView({ block: 'nearest' });
    const r = e.getBoundingClientRect();
    const mot = (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 34) || e.getAttribute('aria-label');
    if (r.left < -1 || r.right > document.documentElement.clientWidth + 1) mal.push(`« ${mot} » va de ${Math.round(r.left)} à ${Math.round(r.right)} dans un écran de ${document.documentElement.clientWidth}`);
    else if (r.top < -1 || r.bottom > window.innerHeight + 1) mal.push(`« ${mot} » va de ${Math.round(r.top)} à ${Math.round(r.bottom)} dans un écran haut de ${window.innerHeight}`);
    else for (const x of [r.left + 8, r.right - 8]) {
      const t = document.elementFromPoint(x, r.top + r.height / 2);
      if (!t || !(t === e || e.contains(t))) { mal.push(`« ${mot} » est couvert à ${Math.round(x)}`); break; }
    }
  }
  return { combien, mal };
};

describe('un menu s\'ouvre dans l\'écran, à chaque taille', () => {
  let t: Awaited<ReturnType<typeof monterTelephone>>;
  let a: Artisan;
  let cab: { jeton: string; cabinet: string; code: string };
  const CLIENT = { id: 'c-1', name: 'Société Méditerranéenne de Matériaux', address: 'Sfax' };
  beforeAll(async () => {
    t = await monterTelephone('menus');
    a = await t.artisan([['clients', CLIENT], ['suppliers', { id: 's-1', name: 'Les Ciments de Bizerte' }],
      ['catalog', { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 25, vatRate: 19, tracked: true, initialQty: 100 }],
      ['purchases', { id: 'p-1', kind: 'facture', number: 'CB-2026-0457', supplierId: 's-1', date: jour(), createdAt: 1, payments: [], lines: [{ label: 'Ciment', qty: 10, unitPrice: 18, vatRate: 19 }] }],
      ['employees', { id: 'e-1', name: 'Sami Trabelsi', firstName: 'Sami', lastName: 'Trabelsi', grossSalary: 1450, hireDate: '2025-01-15' }]]);
    await t.emettre(a, { id: 'f-1', type: 'facture', date: jour(), clientId: 'c-1', withholdingRate: 0, applyStamp: false, lines: [{ label: 'Ciment', qty: 1, unitPrice: 100, vatRate: 19 }] }, CLIENT, '119.000');
    cab = await t.comptable(a);
    // Un nom d'une longueur courante : c'est lui qui poussait « ⋯ » à la ligne, dans l'en-tête de la caisse.
    await t.admin.query("update socle.utilisateur set nom = 'Nadia Ben Youssef' where nom = 'Mongi Trabelsi' and id = (select utilisateur from socle.membre where entreprise = $1 limit 1)", [a.ent]);
    await t.api('POST', `/entreprises/${a.ent}/caisse/ouvrir`, a.jeton, { fond: '50' });
  }, 180_000);
  afterAll(async () => { await t?.fermer(); });

  // Ouvre un à un les menus d'une page (au plus trois de la même sorte), et dit ce qui dépasse.
  const ouvrirLesMenus = async (p: Page, ou: string) => {
    const mal: string[] = [];
    let ouverts = 0;
    const cible = '#view [aria-haspopup="menu"], #view .more > .btn, #view [data-rowmenu]';
    const sortes = new Map<string, number>();
    const combien = await p.locator(cible).count();
    for (let i = 0; i < combien; i++) {
      const b = p.locator(cible).nth(i);
      if (!await b.isVisible().catch(() => false) || await b.isDisabled()) continue;
      const sorte = await b.evaluate((e) => (e.id || e.className).replace(/\d+/g, ''));
      if ((sortes.get(sorte) ?? 0) >= 2) continue;
      sortes.set(sorte, (sortes.get(sorte) ?? 0) + 1);
      await b.scrollIntoViewIfNeeded();
      await p.evaluate(() => { delete (window as unknown as { __volets?: unknown }).__volets; });
      await p.evaluate(volets);
      await b.tap();
      await p.waitForTimeout(250);
      const { combien: n, mal: m } = await p.evaluate(volets);
      if (n) ouverts++;
      if (m.length) { mal.push(`${ou}, « ${(await b.getAttribute('aria-label').catch(() => null)) ?? sorte} » : ${m.join(' ; ')}`); await photo(p, `427-menu-${ou.replace(/[^a-z0-9]+/gi, '-')}`); }
      await p.keyboard.press('Escape');
      await p.waitForTimeout(80);
      if (n && await b.getAttribute('aria-expanded').catch(() => null) === 'true') await p.mouse.click(2, 2);
    }
    return { mal, ouverts };
  };

  it('la caisse : le menu « ⋯ » et tous ses gestes, sur une tablette debout, un téléphone couché, un petit écran', async () => {
    const mal: string[] = [];
    for (const [nom, e] of Object.entries({ ...TELEPHONES, ...TABLETTES })) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/caisse', e);
      await p.locator('#cs-menu-bouton').waitFor();
      // « ⋯ » reste au bout de la première rangée, là où l'on range les gestes d'une page.
      const zero = { x: 0, y: 0, width: 0, height: 0 };
      const tete = await p.locator('#cs-menu-bouton').boundingBox() ?? zero, sortie = await p.locator('.ct-sortie').boundingBox() ?? zero;
      if (Math.abs(tete.y - sortie.y) > 8) mal.push(`${nom} : « ⋯ » est seul sur sa rangée (${tete.y} contre ${sortie.y})`);
      if (tete.x + tete.width < e.largeur - 24) mal.push(`${nom} : « ⋯ » n'est pas au bout de la rangée (${tete.x})`);
      const r = await ouvrirLesMenus(p, `caisse ${nom}`);
      mal.push(...r.mal);
      expect(r.ouverts, nom).toBeGreaterThan(0);
      // Où que tombe le bouton (un long nom, un texte agrandi), son menu tient dans l'écran. Plus large, l'en-tête ne passe pas à la ligne.
      if (e.largeur <= 1100) await p.addStyleTag({ content: '.ct-tete .ct-menu { order: -1 !important; }' });
      mal.push(...(await ouvrirLesMenus(p, `caisse ${nom}, « ⋯ » à gauche`)).mal);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
  }, 200_000);

  const entreprise = (tailles: Record<string, Ecran>) => async () => {
    const mal: string[] = [];
    let ouverts = 0;
    for (const [nom, e] of Object.entries(tailles)) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/factures', e);
      for (const h of ['#/factures', '#/doc/f-1', '#/devis', '#/clients', '#/client/c-1', '#/catalogue', '#/stock', '#/achats', '#/achat/p-1', '#/fournisseur/s-1', '#/paie', '#/salarie/e-1', '#/tresorerie', '#/relances', '#/compta']) {
        await p.evaluate((x) => { location.hash = x; }, h);
        await p.waitForTimeout(500);
        await t.plusTard(p);
        const r = await ouvrirLesMenus(p, `${h.slice(2)} ${nom}`);
        mal.push(...r.mal); ouverts += r.ouverts;
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
    expect(ouverts).toBeGreaterThan(40);
  };
  it('les menus de l\'entreprise, au téléphone', entreprise(TELEPHONES), 300_000);
  it('les menus de l\'entreprise, à la tablette', entreprise(TABLETTES), 300_000);

  const cabinet = (tailles: Record<string, Ecran>) => async () => {
    const mal: string[] = [];
    let ouverts = 0;
    const an = jour().slice(0, 4);
    for (const [nom, e] of Object.entries(tailles)) {
      const cx = await t.navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
      await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
      const p = await cx.newPage();
      const erreurs: string[] = [];
      p.on('pageerror', (x) => erreurs.push(x.message));
      const d = `#/dossier/${a.ent}`;
      await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossiers`);
      await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
      await t.plusTard(p);
      for (const h of ['#/dossiers', '#/', d, `${d}/classeur`, `${d}/suivi`, '#/messages', '#/echeances', '#/pieces', '#/production', `${d}/comptabilite/journal/${an}`, `${d}/comptabilite/paie/${an}`]) {
        await p.evaluate((x) => { location.hash = x; }, h);
        await p.waitForTimeout(700);
        await t.plusTard(p);
        const r = await ouvrirLesMenus(p, `cabinet ${h.replace(a.ent, '')} ${nom}`);
        mal.push(...r.mal); ouverts += r.ouverts;
      }
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    expect(mal).toEqual([]);
    expect(ouverts).toBeGreaterThan(30);
  };
  it('les menus du Cabinet, au téléphone', cabinet(TELEPHONES), 300_000);
  it('les menus du Cabinet, à la tablette', cabinet(TABLETTES), 300_000);

  // (Au téléphone tenu debout, « Tous les dossiers » est une liste de cartes : pas de « ⋯ » sur une ligne. Il est au tableau, dès 761 points.)
  it('au Cabinet, sur une petite tablette, la feuille des gestes d\'un dossier garde sa hauteur, où que soit son bouton', async () => {
    const cx = await t.navigateur.newContext({ viewport: { width: 800, height: 500 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    const p = await cx.newPage();
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/dossiers`);
    const bouton = p.locator('#view [data-cd-menu]').filter({ visible: true }).first();
    await bouton.waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    // Le bouton au milieu de l'écran : la feuille ne tiendrait ni dessous ni dessus, mais elle se pose au bas de l'écran.
    await p.addStyleTag({ content: '#view { padding-bottom: 700px !important; }' });
    await bouton.evaluate((e) => { e.scrollIntoView({ block: 'center' }); });
    await bouton.tap();
    const feuille = p.locator('#view .cd-menu:not(.cd-menu-p)').filter({ visible: true }).first();
    await feuille.waitFor();
    const f = await feuille.evaluate((e) => { const r = e.getBoundingClientRect(); return { place: getComputedStyle(e).position, max: e.style.maxHeight, cache: e.scrollHeight - e.clientHeight, haut: r.height, sous: window.innerHeight - r.bottom }; });
    expect(f.place).toBe('fixed');
    expect(f.haut).toBeGreaterThan(300);   // plus haute que la place qui reste d'un côté ou de l'autre du bouton : l'essai mesure bien ce cas
    expect(f.max).toBe('');
    expect(f.cache).toBeLessThanOrEqual(1);
    expect(f.sous).toBeLessThanOrEqual(12);
    await cx.close();
  }, 120_000);

  it('à la souris, dans une fenêtre basse, le menu d\'une conversation défile dans sa boîte : le dernier geste se lit et se touche', async () => {
    const cx = await t.navigateur.newContext({ viewport: { width: 1366, height: 640 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, cab.jeton);
    // Une note de l'équipe ajoute son entrée : le menu ne tient plus entre l'en-tête et le bas de la boîte.
    await t.api('POST', `/cabinets/${cab.cabinet}/notes/${a.ent}`, cab.jeton, { texte: 'Relancer plutôt le matin.' });
    const p = await cx.newPage();
    await p.goto(`${t.serveur.adresse}/v10/cabinet/?c=${cab.cabinet}#/messages`);
    await p.locator('[data-msg-menu]').first().waitFor({ timeout: 30_000 });
    await t.plusTard(p);
    await p.locator('[data-msg-menu]').first().click();
    const x = await p.locator('.msg-menu').evaluate((m) => {
      const boite = m.closest('.msg-integre')?.getBoundingClientRect().bottom ?? 0, b = m.getBoundingClientRect(), dernier = [...m.querySelectorAll('button')].at(-1);
      dernier?.scrollIntoView({ block: 'nearest' });
      const r = dernier?.getBoundingClientRect(), la = r ? document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) : null;
      return { sort: Math.round(b.bottom - boite) > 0, defile: m.scrollHeight > m.clientHeight, dernier: !!la && !!dernier?.contains(la), entier: !!r && r.bottom <= b.bottom + 1 };
    });
    expect(x).toEqual({ sort: false, defile: true, dernier: true, entier: true });
    await cx.close();
  }, 120_000);
});
