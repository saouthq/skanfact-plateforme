// Les remarques relevées en tournant le tutoriel des Réglages (22/12/2026, écran de 1440 × 810 ; docs/reglages.md). Ce que
// le parcours tient, à la souris :
//   - la barre principale ne se replie qu'une fois la page Réglages là, et ne se rouvre qu'une fois partie ;
//   - la recherche rend des lignes (icône, titre, chemin), pas des blocs centrés en majuscules ;
//   - l'aperçu de la facture ne devient jamais blanc quand on change un choix, n'a pas de barre horizontale, et le cachet ne
//     couvre pas le nom de sa case ;
//   - la vignette « Comme l'appareil » est moitié claire, moitié sombre ; le matricule se lit dans la police du texte ;
//   - le bandeau « Il manque… » suit la frappe sans bouger la page ; la barre « Enregistrer » ne couvre pas le champ écrit ;
//   - annuler une invitation ne redemande pas ; « Tes appareils » replie les vieilles connexions du même navigateur.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

describe('les remarques du tournage sur les Réglages (1.390.379)', () => {
  let nav: Browser; let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-remarques-reglages-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    // Rien « à venir » : la caisse et la facture électronique ont leur page (elles restent cachées tant qu'elles sont à
    // venir : tests/web/a-venir-1379.test.ts).
    process.env.SKANFACT_A_VENIR = '';
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    await admin.connect();
    nav = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], env: { ...process.env, LANG: 'C.UTF-8' } });
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await admin.end(); await nav?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (m: string, c: string, j?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${c}`, { method: m, headers: { ...(j ? { authorization: `Bearer ${j}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const t = await r.text(); return { statut: r.status, corps: (t ? JSON.parse(t) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${nom.toLowerCase()}.${Date.now()}${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const c = await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
    return { email, j: String(c.corps.jeton) };
  };
  // Leila, son atelier de couture en nom propre, la fiche faite par l'API.
  const monter = async (plus: Record<string, unknown> = {}) => {
    const leila = await personne('Leila');
    const ent = String((await api('POST', '/entreprises', leila.j, { raisonSociale: 'Atelier Leila Gharbi' })).corps.id);
    const o = (await api('GET', `/entreprises/${ent}/dossier-v10`, leila.j)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const f = o.find((x) => x.collection === '_racine' && x.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, leila.j, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: f ? f.revision : null,
      contenu: { ...(f ? f.contenu : {}), setupDone: true, activity: 'commerce', formeJuridique: 'physique', address: 'Rue de Marseille 7\n1000 Tunis', phone: '+216 71 333 444', ...plus } }] })).statut).toBe(200);
    return { j: leila.j, ent, email: leila.email };
  };
  const ouvrir = async (x: { j: string; ent: string }, adresse: string, telephone = false) => {
    const cx = await nav.newContext({ viewport: telephone ? { width: 390, height: 844 } : { width: 1440, height: 810 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(telephone ? { hasTouch: true } : {}) });
    await cx.addInitScript((jj) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', jj); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, x.j);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${x.ent}${adresse}`);
    await p.locator(adresse ? '#rg' : '#view h1').first().waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3000 }).catch(() => undefined);
    return { p, erreurs };
  };

  it('la barre principale attend la page Réglages pour se replier, et la page suivante pour se rouvrir', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '');
    await p.evaluate(() => {
      const w = window as unknown as { vus: string[] }; w.vus = [];
      let avant = document.body.classList.contains('barre-repliee');
      new MutationObserver(() => { const n = document.body.classList.contains('barre-repliee'); if (n !== avant) { avant = n; w.vus.push(`${n ? 'repliée' : 'rouverte'}, Réglages ${document.querySelector('#rg') ? 'là' : 'absents'}`); } })
        .observe(document.body, { attributes: true, attributeFilter: ['class'] });
    });
    const vus = () => p.evaluate(() => (window as unknown as { vus: string[] }).vus);
    await p.evaluate(() => { location.hash = '#/parametres'; });
    await expect.poll(vus, { timeout: 10_000 }).toEqual(['repliée, Réglages là']);
    await p.evaluate(() => { location.hash = '#/clients'; });
    await expect.poll(vus, { timeout: 10_000 }).toEqual(['repliée, Réglages là', 'rouverte, Réglages absents']);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 90_000);

  it('la recherche des Réglages rend des lignes : l\'icône à gauche, le chemin sous le titre, sans majuscules', async () => {
    const x = await monter();
    const { p } = await ouvrir(x, '#/parametres');
    await p.locator('#set-q').fill('logo');
    const l = p.locator('#set-res .re').first();
    await l.waitFor();
    const vu = await l.evaluate((b) => {
      const r = (s: string) => (b.querySelector(s) as HTMLElement).getBoundingClientRect();
      const i = r('.gi'), t = r('.rt'), c = r('.rc');
      return { iconeAGauche: i.right <= t.left, cheminDessous: c.top >= t.bottom - 1, memeBord: Math.abs(c.left - t.left) < 2, casse: getComputedStyle(b.querySelector('.rc') as HTMLElement).textTransform };
    });
    await p.screenshot({ path: path.join(PHOTOS, 'remarques-1-recherche.png') });
    expect(vu).toEqual({ iconeAGauche: true, cheminDessous: true, memeBord: true, casse: 'none' });
    await p.context().close();
  }, 90_000);

  // Un cachet large, comme une signature photographiée (3 fois plus large que haut).
  const CACHET = `data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#0b7a70"/></svg>').toString('base64')}`;
  type Feuille = { remplit: boolean; vide: boolean; barreH: boolean; cachet: boolean; couvert: string[] };
  const feuille = (p: Page) => p.evaluate(() => {
    const f = document.querySelector('#rg-apercu') as HTMLIFrameElement, d = f.contentDocument as Document, e = d.documentElement;
    const img = d.querySelector('.sign img');
    const couvert: string[] = [];
    if (img) for (const s of ['.k', 'small']) {
      const n = (img.parentElement as HTMLElement).querySelector(s) as HTMLElement, g = d.createRange(); g.selectNodeContents(n);
      const a = g.getBoundingClientRect(), b = img.getBoundingClientRect();
      if (Math.min(a.right, n.getBoundingClientRect().right) > b.left + 0.5 && b.right > a.left + 0.5 && a.bottom > b.top + 0.5 && b.bottom > a.top + 0.5) couvert.push(s);
    }
    const pg = (d.querySelector('.page') as HTMLElement).getBoundingClientRect();
    return { remplit: Math.abs(pg.height * (pg.width > 700 ? f.clientWidth / 794 : 1) - f.clientHeight) < 12, vide: !d.body || d.body.innerText.trim().length < 50, barreH: (f.contentWindow as Window).innerHeight > e.clientHeight, cachet: !!img && img.getBoundingClientRect().width > 20, couvert };
  }) as Promise<Feuille>;

  it('l\'aperçu de la facture ne clignote pas, n\'a pas de barre horizontale, et le cachet laisse lire sa case', async () => {
    const x = await monter({ stampImage: CACHET, formeJuridique: 'morale', matricule: '1234567B/A/M/000', name: 'Atelier de couture Leila Gharbi et Associés' });
    const { p, erreurs } = await ouvrir(x, '#/parametres/modele');
    await expect.poll(async () => (await feuille(p)).vide, { timeout: 10_000 }).toBe(false);
    // À chaque image de l'écran : la feuille montrée a-t-elle du texte ?
    await p.evaluate(() => {
      const w = window as unknown as { blancs: number; images: number }; w.blancs = 0; w.images = 0;
      const voir = () => {
        const fs = [...document.querySelectorAll('.rg .feuille iframe')].filter((f) => getComputedStyle(f).visibility === 'visible') as HTMLIFrameElement[];
        w.images++; if (!fs.some((f) => (f.contentDocument?.body?.innerText || '').trim().length > 50)) w.blancs++;
        requestAnimationFrame(voir);
      };
      requestAnimationFrame(voir);
    });
    const texte = () => p.evaluate(() => { const d = (document.querySelector('#rg-apercu') as HTMLIFrameElement).contentDocument as Document; return getComputedStyle(d.body).fontFamily + d.querySelector('.page')?.className; });
    const avant = await texte();
    for (const v of await p.locator('#rg [data-rg-champ="policeFacture"], #rg input[name="policeFacture"]').evaluateAll((xs) => xs.length)
      ? [1, 2, 0, 1] : []) { await p.locator('#rg label:has(input[name="policeFacture"]), #rg [data-rg-champ="policeFacture"]').nth(v).click(); await p.waitForTimeout(500); }
    await expect.poll(texte, { timeout: 10_000 }).not.toBe(avant);
    const { blancs, images } = await p.evaluate(() => window as unknown as { blancs: number; images: number }).then(async () => p.evaluate(() => ({ blancs: (window as unknown as { blancs: number }).blancs, images: (window as unknown as { images: number }).images })));
    expect(images).toBeGreaterThan(30);
    expect(blancs).toBe(0);
    expect(await p.locator('.rg .feuille iframe').count()).toBe(1);
    // La facture, puis le devis : le cachet à côté de son nom, jamais dessus.
    expect(await feuille(p)).toEqual({ remplit: true, vide: false, barreH: false, cachet: true, couvert: [] });
    await p.locator('#rg-apercu').evaluate((f) => f.scrollIntoView({ block: 'end' }));
    await p.screenshot({ path: path.join(PHOTOS, 'remarques-2-modele.png') });
    // La colonne de gauche s'allonge : la page prend sa barre verticale, la feuille se remet à la largeur.
    const etrangers = p.locator('#rg [data-rg-etrangers]');
    await etrangers.scrollIntoViewIfNeeded(); await etrangers.click();
    await p.waitForTimeout(700);
    expect((await feuille(p)).barreH).toBe(false);
    await p.evaluate(() => { (document.querySelector('.rg-page') as HTMLElement).style.paddingRight = '120px'; });
    await expect.poll(async () => (await feuille(p)).barreH, { timeout: 5_000 }).toBe(false);
    await p.waitForTimeout(400);
    expect((await feuille(p)).barreH).toBe(false);
    await p.locator('[data-rg-type="devis"]').click();
    await p.waitForTimeout(600);
    expect(await feuille(p)).toEqual({ remplit: true, vide: false, barreH: false, cachet: true, couvert: [] });
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('la vignette « Comme l\'appareil » : une moitié claire, une moitié sombre, sans biais', async () => {
    const x = await monter();
    const { p } = await ouvrir(x, '#/parametres/affichage');
    const ill = p.locator('.rg .themes .ill.auto');
    const vu = await ill.evaluate((e) => [...e.children].map((i) => { const s = getComputedStyle(i), r = i.getBoundingClientRect(), b = e.getBoundingClientRect(); return { biais: s.backgroundImage !== 'none', fond: s.backgroundColor, dedans: r.top >= b.top && r.bottom <= b.bottom && r.left >= b.left && r.right <= b.right }; }));
    await p.locator('#set-theme').screenshot({ path: path.join(PHOTOS, 'remarques-3-themes.png') });
    expect(vu).toEqual([{ biais: false, fond: 'rgb(255, 255, 255)', dedans: true }, { biais: false, fond: 'rgb(17, 32, 30)', dedans: true }]);
    await p.context().close();
  }, 90_000);

  it('le matricule se lit dans la police du texte ; le bandeau suit la frappe sans bouger la page ; la barre ne couvre pas le champ', async () => {
    const x = await monter({ matricule: '7654321B/A/M/000', activity: 'informatique', formeJuridique: 'morale' });
    const { p, erreurs } = await ouvrir(x, '#/parametres/entreprise');
    const police = (n: string) => p.locator(`#pf [name="${n}"]`).evaluate((e) => getComputedStyle(e).fontFamily);
    expect(await police('matricule')).toBe(await police('phone'));
    expect(await police('rc')).toBe(await police('capital'));
    const zone = p.locator('#set-manque-zone');
    expect(net(await zone.innerText())).toMatch(/Il manque 1 information : le RIB/);
    // Le RIB est en bas de la page : on y va, on tape ; ni la page ni la barre ne le cachent.
    const rib = p.locator('#pf [name="rib"]');
    // Le champ tout en bas de l'écran, là où la barre va apparaître à la première frappe.
    // La page finit de se remplir pendant qu'on y va : on s'y remet jusqu'à ce que le champ tienne sa place.
    await expect.poll(async () => {
      await rib.evaluate((e) => { const m = document.querySelector('main') as HTMLElement; m.scrollTop = 0; for (let i = 0; i < 400 && e.getBoundingClientRect().bottom > innerHeight - 12; i++) m.scrollTop += 8; });
      await rib.click();
      await p.waitForTimeout(250);
      return rib.evaluate((e) => innerHeight - e.getBoundingClientRect().bottom);
    }, { timeout: 15_000 }).toBeLessThan(110); // la barre en prendra 113
    const haut = () => p.evaluate(() => (document.querySelector('#set-manque-zone') as HTMLElement).offsetHeight);
    const h0 = await haut();
    // Dès la première frappe, pas à la vingtième.
    await p.keyboard.type('0');
    await expect.poll(() => p.locator('#save-bar').isVisible()).toBe(true);
    // Les mesures avec le verdict : un rouge sur une autre version de Chrome dit pourquoi.
    const vu = await p.evaluate(() => { const c = (document.activeElement as HTMLElement).getBoundingClientRect(), b = (document.querySelector('#save-bar') as HTMLElement).getBoundingClientRect(), m = document.querySelector('main') as HTMLElement;
      return { champ: (document.activeElement as HTMLInputElement).name, haut: c.top, bas: c.bottom, barre: b.top, ecran: innerHeight, page: m.scrollTop, max: m.scrollHeight - m.clientHeight }; });
    expect(vu.bas, `${nav.version()} ${JSON.stringify(vu)}`).toBeLessThanOrEqual(vu.barre);
    await p.keyboard.type('8006000671012345644', { delay: 15 });
    const cle = await p.evaluate(() => { const C = (window as unknown as { SkanCore?: { verifRib?: (r: string) => { ok: boolean } } }).SkanCore; return C?.verifRib ? C.verifRib((document.querySelector('#pf [name="rib"]') as HTMLInputElement).value).ok : null; });
    expect(cle === null || typeof cle === 'boolean').toBe(true);
    await expect.poll(() => p.locator('#save-bar').isVisible()).toBe(true);
    const couvert = () => p.evaluate(() => { const c = (document.activeElement as HTMLElement).getBoundingClientRect(), b = (document.querySelector('#save-bar') as HTMLElement).getBoundingClientRect(); return c.bottom > b.top; });
    await expect.poll(couvert).toBe(false);
    await p.screenshot({ path: path.join(PHOTOS, 'remarques-4-rib.png') });
    expect(await haut()).toBe(h0);
    await expect.poll(async () => net(await zone.innerText())).toMatch(/Il ne manque plus rien/);
    // Un bouton à moitié sous la barre, pressé à la souris sur ce qui dépasse : la page ne bouge pas, le clic arrive.
    const lien = p.locator('#p-banque [data-vers-champ]');
    const pose = await lien.evaluate((e) => {
      const m = document.querySelector('main') as HTMLElement, barre = document.querySelector('#save-bar') as HTMLElement;
      m.scrollTop = 0;
      for (let i = 0; i < 900 && e.getBoundingClientRect().top + 4 > barre.getBoundingClientRect().top; i++) m.scrollTop += 2;
      const r = e.getBoundingClientRect(); return { x: r.left + 8, y: r.top + 1.5, couvert: r.bottom > barre.getBoundingClientRect().top, st: m.scrollTop };
    });
    expect(pose.couvert).toBe(true);
    await p.mouse.move(pose.x, pose.y); await p.mouse.down(); await p.waitForTimeout(60);
    expect(await p.evaluate(() => (document.querySelector('main') as HTMLElement).scrollTop)).toBe(pose.st);
    await p.mouse.move(5, 5); await p.mouse.up();
    await rib.click();
    // Chaque champ de la page, pris au clavier : jamais sous la barre.
    for (let i = 0; i < 14; i++) { await p.keyboard.press('Shift+Tab'); expect(await couvert(), `champ ${i}`).toBe(false); }
    await p.locator('#save').click();
    await expect.poll(async () => net(await zone.innerText())).toBe('');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('au téléphone aussi, la barre « Enregistrer » ne couvre pas le champ écrit, et l\'aperçu réduit reste en place', async () => {
    const x = await monter({ matricule: '7654322B/A/M/000', activity: 'informatique', formeJuridique: 'morale' });
    const { p, erreurs } = await ouvrir(x, '#/parametres/entreprise', true);
    const rib = p.locator('#pf [name="rib"]');
    await rib.scrollIntoViewIfNeeded(); await rib.click();
    await p.keyboard.type('0800', { delay: 15 });
    await expect.poll(() => p.locator('#save-bar').isVisible()).toBe(true);
    await expect.poll(() => p.evaluate(() => { const c = (document.activeElement as HTMLElement).getBoundingClientRect(), b = (document.querySelector('#save-bar') as HTMLElement).getBoundingClientRect(); return c.bottom <= b.top && c.top > 0; })).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'remarques-6-telephone-rib.png') });
    await p.context().close();
    const m = await ouvrir(x, '#/parametres/modele', true);
    await m.p.waitForTimeout(800);
    const cadre = () => m.p.evaluate(() => { const v = document.querySelector('.ap-vign') as HTMLElement, f = v.querySelector('#rg-apercu-mini') as HTMLIFrameElement, a = v.getBoundingClientRect(), b = f.getBoundingClientRect();
      return { un: v.querySelectorAll('iframe').length, enPlace: Math.abs(a.top - b.top) < 1 && Math.abs(a.left - b.left) < 1, texte: (f.contentDocument?.body.innerText || '').length > 50 }; });
    expect(await cadre()).toEqual({ un: 1, enPlace: true, texte: true });
    await m.p.locator('#rg [data-rg-champ="policeFacture"], #rg label:has(input[name="policeFacture"])').nth(1).click();
    await m.p.waitForTimeout(900);
    expect(await cadre()).toEqual({ un: 1, enPlace: true, texte: true });
    await m.p.evaluate(() => { document.querySelector('.ap-mini')?.scrollIntoView(); });
    await m.p.screenshot({ path: path.join(PHOTOS, 'remarques-7-telephone-modele.png') });
    expect([...erreurs, ...m.erreurs]).toEqual([]);
    await m.p.context().close();
  }, 120_000);

  it('annuler une invitation ferme sans question ; un Échap de trop, lui, demande', async () => {
    const x = await monter();
    const { p } = await ouvrir(x, '#/parametres/equipe');
    const fen = p.locator('#modal-root .modal').filter({ has: p.locator('#eqp-email') });
    const question = p.locator('#modal-root').getByText('Abandonner cette saisie ?');
    await p.locator('#eqp-inviter').click();
    await p.locator('#eqp-email').fill('amine@exemple.tn');
    await fen.getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(() => fen.count(), { timeout: 3_000 }).toBe(0);
    expect(await question.count()).toBe(0);
    await p.locator('#eqp-inviter').click();
    await p.locator('#eqp-email').fill('amine@exemple.tn');
    await p.keyboard.press('Escape');
    await question.waitFor({ timeout: 5_000 });
    await p.context().close();
  }, 90_000);

  it('deux personnes à tour de rôle sur le même navigateur : chacune garde son appareil', async () => {
    const [leila, amine] = [await personne('Leila'), await personne('Amine')];
    const cx = await nav.newContext({ viewport: { width: 1440, height: 810 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    const p = await cx.newPage();
    for (const x of [leila, amine, leila, amine, leila]) {
      await p.goto(`${serveur.adresse}/`);
      await p.locator('input[type=email]').fill(x.email);
      await p.locator('input[type=password]').fill(MDP);
      await p.getByRole('button', { name: /^Se connecter/ }).click();
      await expect.poll(() => p.evaluate(() => !!sessionStorage.getItem('skanfact.jeton')), { timeout: 15_000 }).toBe(true);
      await p.evaluate(() => { sessionStorage.removeItem('skanfact.jeton'); localStorage.removeItem('skanfact.jeton'); });
    }
    // Celui de l'inscription par l'API, et celui de ce navigateur : un seul, pas un par connexion.
    for (const x of [leila, amine]) expect(((await api('GET', '/moi/appareils', x.j)).corps.appareils as unknown[]).length).toBe(2);
    await cx.close();
  }, 90_000);

  it('« Tes appareils » : les vieilles connexions du même navigateur se replient, et se retirent d\'un geste', async () => {
    const x = await monter();
    for (let i = 0; i < 5; i++) await api('POST', '/connexion', undefined, { email: x.email, motDePasse: MDP, appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    await api('POST', '/connexion', undefined, { email: x.email, motDePasse: MDP, appareil: { nom: 'Safari sur iPhone', type: 'navigateur' } });
    const { p } = await ouvrir(x, '#/parametres/compte');
    const liste = p.locator('#appareils-liste');
    await liste.scrollIntoViewIfNeeded();
    const lignes = async () => (await p.locator('#appareils-panel tr:visible strong').allInnerTexts()).map(net);
    expect((await lignes()).filter((n) => n === 'Chrome sur Linux')).toHaveLength(1);
    expect((await lignes()).filter((n) => n === 'Safari sur iPhone')).toHaveLength(1);
    const replis = p.locator('#appareils-panel details').filter({ hasText: 'Chrome sur Linux' });
    expect(net(await replis.locator('summary').innerText())).toBe('4 connexions plus anciennes depuis « Chrome sur Linux »');
    await replis.locator('summary').click();
    await p.screenshot({ path: path.join(PHOTOS, 'remarques-5-appareils.png') });
    await replis.getByRole('button', { name: 'Retirer ces 4 connexions' }).click();
    await replis.getByRole('button', { name: 'Oui, les retirer' }).click();
    await expect.poll(async () => ((await api('GET', '/moi/appareils', x.j)).corps.appareils as { nom: string; retireLe: string | null }[]).filter((a) => a.nom === 'Chrome sur Linux' && !a.retireLe).length, { timeout: 10_000 }).toBe(1);
    await p.context().close();
  }, 90_000);
});
