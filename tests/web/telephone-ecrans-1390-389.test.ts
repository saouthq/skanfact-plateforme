// Le quatrième essai (1.390.389 ; docs/telephone.md, « Le plombier ») : ce qu'un iPhone montre et laisse toucher.
//   - un menu d'actions, une bulle de la pièce passent devant les onglets et le pied (M16) ;
//   - la recherche se ferme d'une croix, comprend « ce qu'on me doit », et « annuler » mène à l'avoir (M10) ;
//   - l'accueil d'un métier commencé : les chiffres avant les premiers pas (M9) ; un avis lu ne revient plus (M8) ;
//   - on appelle depuis la fiche d'un client et d'un fournisseur (M39) ; on voit l'autre sur la même pièce (M40) ;
//   - « Grand » agrandit le texte, sur cet appareil (M45) ; « Hors ligne » se touche et dit sa phrase ;
//   - couché, une facture et un devis se lisent (M44) ; l'aperçu en grand garde ses boutons dans l'écran (M18).

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Locator, Page } from 'playwright-core';
import { boite, COUCHE, immobile, IPHONE, jour, monterTelephone, net, ORDINATEUR, photo, touchable } from './outils-telephone.ts';

type Outil = Awaited<ReturnType<typeof monterTelephone>>;
const rafika = { id: 'c-rafika', name: 'Rafika Khelil', address: 'Ben Arous', phone: '98 123 456 / 71 000 111', email: 'rafika@exemple.tn' };
const lignes = [{ label: 'Remplacement du chauffe-eau', description: '', qty: 1, unit: 'u', unitPrice: 500, vatRate: 19 }, { label: 'Main d\'œuvre', description: '', qty: 3, unit: 'h', unitPrice: 25, vatRate: 19 }];
// Chaque ligne d'un menu se touche : dans l'écran, et rien par-dessus son milieu.
const horsAtteinte = async (l: Locator) => {
  const mal: string[] = [];
  for (const x of await l.all()) {
    if (!await x.isVisible()) continue;
    await x.evaluate((e) => { e.scrollIntoView({ block: 'nearest' }); });
    if (!await touchable(x)) mal.push(net(await x.innerText()));
  }
  return mal;
};
const chercher = async (p: Page, quoi: string) => {
  if (!await p.locator('#pal-q').count()) { await p.locator('.sb-onglets [data-tel="plus"]').tap(); await p.locator('.sb-plus [data-plus="chercher"]').tap(); }
  await p.locator('#pal-q').fill(quoi);
  await p.waitForTimeout(250);
  return (await p.locator('.palette .res .main').allInnerTexts()).map((x) => net(x.split('\n')[0] ?? ''));
};

describe('ce qu\'un iPhone montre et laisse toucher', () => {
  let t: Outil;
  beforeAll(async () => { t = await monterTelephone('ecrans-tel'); }, 120_000);
  afterAll(async () => { await t?.fermer(); });
  const facture = (a: Awaited<ReturnType<Outil['artisan']>>, id: string, plus: Record<string, unknown> = {}) =>
    t.emettre(a, { id, type: 'facture', date: jour(), clientId: rafika.id, lines: lignes, applyStamp: false, ...plus }, rafika, '684.250');

  it('un menu d\'actions et une bulle de la pièce passent devant les onglets et le pied', async () => {
    const a = await t.artisan([['clients', rafika], ['documents', { id: 'b1', type: 'facture', number: '', status: 'brouillon', date: jour(), clientId: rafika.id, lines: lignes, createdAt: 1, applyStamp: true, discountRate: 0, withholdingRate: 0 }]]);
    for (const id of ['f1', 'f2', 'f3']) await facture(a, id, { date: jour(-40), dueDate: jour(-30) });
    const { cx, p, erreurs } = await t.ouvrir(a, '#/relances');
    const onglets = (await boite(p.locator('.sb-onglets'))).haut;
    // Relances → « Actions », le bouton vers le haut de l'écran : le menu descend plus bas que les onglets, et sa dernière
    // ligne (« Relevé de compte du client… ») se touche quand même.
    const actions = p.locator('#r-wrap').getByRole('button', { name: /^Actions/ }).first();
    await actions.waitFor({ timeout: 15_000 });
    // La page tient presque dans l'écran depuis la 1.390.469 : on lui donne de quoi défiler.
    await p.addStyleTag({ content: '#r-wrap { padding-bottom: 900px; }' });
    await actions.evaluate((e) => { window.scrollBy(0, e.getBoundingClientRect().top - 190); });
    await actions.tap();
    const menu = p.locator('.row-menu');
    await menu.waitFor();
    expect((await boite(menu)).bas).toBeGreaterThan(onglets + 20);
    expect(await horsAtteinte(menu.locator('button, a'))).toEqual([]);
    await photo(p, 'menu-devant-onglets');
    await p.keyboard.press('Escape');
    await expect.poll(() => menu.count()).toBe(0);
    // La bulle d'une étiquette du brouillon : elle passe devant le pied, sa dernière phrase se lit.
    await t.aller(p, '#/doc/b1', /facture|brouillon/i);
    const etq = p.locator('#ed-puces [data-etq="timbre"]');
    await etq.scrollIntoViewIfNeeded();
    await etq.evaluate((e) => { const y = e.getBoundingClientRect().top; window.scrollBy(0, y - 380); });
    await etq.tap();
    const bulle = p.locator('.ed-pop');
    await bulle.waitFor();
    const pied = await boite(p.locator('#ed-geste')), b = await boite(bulle);
    expect(b.bas).toBeGreaterThan(pied.haut);
    const devant = await bulle.evaluate((e) => { const r = e.getBoundingClientRect(), x = document.elementFromPoint(r.left + r.width / 2, Math.min(innerHeight, r.bottom) - 6); return !!x && e.contains(x); });
    expect(devant).toBe(true);
    await photo(p, 'bulle-devant-pied');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 150_000);

  it('la recherche se ferme d\'une croix, comprend « ce qu\'on me doit », et « annuler » mène à l\'avoir', async () => {
    const a = await t.artisan([['clients', rafika]]);
    await facture(a, 'f1');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    expect((await chercher(p, 'ce qu\'on me doit'))[0]).toBe('À encaisser : ce qu\'on te doit');
    expect((await chercher(p, 'factures payées'))[0]).toBe('Factures payées');
    // « annuler » : l'avoir d'abord, jamais le retour de toute l'entreprise à une autre date.
    const annuler = await chercher(p, 'annuler une facture');
    expect(annuler[0]).toBe('Nouvel avoir');
    expect(annuler.slice(0, 3).join(' · ')).not.toMatch(/Revenir en arrière/);
    // Aucune touche à lire, une croix de 44 points.
    expect(net(await p.locator('.palette').innerText())).not.toMatch(/Échap|Entrée pour|↵/);
    const croix = await boite(p.locator('.palette .pal-fermer'));
    expect([croix.large >= 44, croix.grand >= 44]).toEqual([true, true]);
    await photo(p, 'recherche');
    await p.locator('.palette .pal-fermer').tap();
    await expect.poll(() => p.locator('.palette').count()).toBe(0);
    await chercher(p, 'on me doit');
    await p.locator('.palette .res').first().tap();
    await expect.poll(() => p.evaluate(() => location.hash)).toContain('#/factures');
    await expect.poll(() => p.locator('#lf-puces [aria-pressed="true"]').innerText().then(net), { timeout: 10_000 }).toMatch(/^À encaisser/);
    // Sur un ordinateur, la touche se lit, la croix n'est pas là.
    const o = await t.ouvrir(a, '#/dashboard', ORDINATEUR);
    await o.p.keyboard.press('Control+k');
    await o.p.locator('#pal-q').waitFor();
    expect([await o.p.locator('.palette .pal-fermer').count(), net(await o.p.locator('.palette .pal-champ kbd').innerText())]).toEqual([0, 'Échap']);
    expect([...erreurs, ...o.erreurs]).toEqual([]);
    await o.cx.close();
    await cx.close();
  }, 120_000);

  it('l\'accueil d\'un métier commencé : les chiffres avant les premiers pas ; un avis lu ne revient plus', async () => {
    // Une vraie entreprise : celle d'essai n'a pas de premiers pas.
    const essai = await t.artisan();
    const a = { jeton: essai.jeton, ent: String((await t.api('POST', '/entreprises', essai.jeton, { raisonSociale: 'Mongi Plomberie' })).id) };
    await t.api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton);
    await t.ecrire(a, [['clients', rafika]]);
    await facture(a, 'f1');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    const haut = async (s: string) => (await boite(p.locator(s).first())).haut;
    await p.locator('#view .premiers-pas').first().waitFor();
    expect(await haut('#view .stats.a-ch')).toBeLessThan(await haut('#view .premiers-pas'));
    await photo(p, 'accueil-commence');
    // L'essai qui commence n'est pas une chose à faire : sa pastille ne prend pas une rangée de chaque page.
    expect(await p.locator('#barre [data-puce="abo"]').count()).toBe(0);
    await t.aller(p, '#/marges', /Marges/);
    await p.locator('#bandeau-ordinateur [data-avis-lu]').tap();
    expect(await p.locator('#bandeau-ordinateur').count()).toBe(0);
    await p.reload();
    await p.locator('#view h1').first().waitFor();
    await p.waitForTimeout(500);
    expect(await p.locator('#bandeau-ordinateur').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('on appelle un client et un fournisseur depuis leur fiche, dès le premier écran', async () => {
    const a = await t.artisan([['clients', rafika], ['suppliers', { id: 's1', name: 'Quincaillerie du Port', phone: '+216 71 222 333' }], ['clients', { id: 'c-sans', name: 'Sans téléphone' }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/client/c-rafika');
    const appeler = p.locator('#view [data-appeler]');
    expect(await appeler.getAttribute('href')).toBe('tel:98123456');
    const b = await boite(appeler);
    expect([b.grand >= 44, b.bas < 500, await touchable(appeler)]).toEqual([true, true, true]);
    // Deux numéros, deux liens.
    expect(await p.locator('#view .tel-lien').evaluateAll((l) => l.map((x) => x.getAttribute('href')))).toEqual(['tel:98123456', 'tel:71000111']);
    await photo(p, 'fiche-appeler');
    await t.aller(p, '#/client/c-sans', /Sans téléphone/);
    expect(await p.locator('#view [data-appeler]').count()).toBe(0);
    await t.aller(p, '#/fournisseur/s1', /Quincaillerie/);
    expect(await p.locator('#view [data-appeler]').getAttribute('href')).toBe('tel:+21671222333');
    // Le clavier des chiffres, quand on écrit un numéro.
    await t.aller(p, '#/clients', /Clients/);
    await p.evaluate(() => { location.hash = '#/client/c-rafika'; });
    await p.locator('#view [data-rowmenu]').first().tap();
    await p.getByRole('menuitem', { name: /Modifier/ }).first().tap();
    expect(await p.locator('#modal-root [name="phone"]').getAttribute('type')).toBe('tel');
    // Une case de fenêtre s'écrit à 16 px : en dessous, l'iPhone agrandit la page à chaque case.
    const petites = await p.locator('#modal-root .modal').last().locator('input:visible, select:visible, textarea:visible').evaluateAll((l) => l
      .filter((x) => !['checkbox', 'radio', 'file'].includes((x as HTMLInputElement).type) && Number(getComputedStyle(x).fontSize.replace('px', '')) < 16).map((x) => (x as HTMLInputElement).name));
    expect(petites).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
    // À l'ordinateur, le numéro reste un lien dans la fiche ; le bouton est celui du téléphone.
    const o = await t.ouvrir(a, '#/client/c-rafika', ORDINATEUR);
    expect([await o.p.locator('#view [data-appeler]').isVisible(), await o.p.locator('#view .tel-lien').count()]).toEqual([false, 2]);
    await o.cx.close();
  }, 120_000);

  it('la fiche d\'un salarié tient dans la largeur : ses onglets défilent, pas la page', async () => {
    const a = await t.artisan([['employees', { id: 'e-bilel', name: 'Bilel Mejri', grossSalary: 900, method: 'especes', hireDate: '2024-01-01', active: true, contract: 'cdi' }]]);
    const { cx, p, erreurs } = await t.ouvrir(a, '#/salarie/e-bilel');
    await p.locator('.pa-fiche .pa-sous-f').waitFor();
    // Une page plus large que l'écran se voit d'abord là : le téléphone la rétrécit, et la barre du bas sort du bord.
    expect(await p.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])).toEqual([390, 390]);
    expect(await p.locator('.pa-fiche .pa-sous-f').evaluate((e) => e.scrollWidth > e.clientWidth)).toBe(true);
    await photo(p, 'fiche-salarie');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 60_000);

  it('« Emna écrit aussi » se lit au téléphone ; l\'aperçu en grand garde ses boutons dans l\'écran', async () => {
    const a = await t.artisan([['clients', rafika]]);
    await facture(a, 'f1');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/dashboard');
    await cx.route('**/presence?**', (r) => r.fulfill({ json: { autres: [{ nom: 'Emna Sassi', ecrit: true, depuis: new Date().toISOString() }] } }));
    await p.evaluate(() => { location.hash = '#/doc/f1'; });
    const pastille = p.locator('#ed-presence');
    await expect.poll(() => pastille.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await pastille.innerText())).toMatch(/Emna écrit aussi/);
    const b = await boite(pastille);
    expect([b.gauche >= 0, b.droite <= 390, b.bas < 400]).toEqual([true, true, true]);
    await photo(p, 'presence');
    await p.locator('#ed-grand').tap();
    await p.locator('#pv-full .pv-full-bar').waitFor();
    for (const largeur of [390, 360]) {
      await p.setViewportSize({ width: largeur, height: 664 });
      await p.waitForTimeout(200);
      const mal = await p.locator('#pv-full .pv-full-bar button:visible').evaluateAll((l, w) => l.map((x) => ({ n: (x.getAttribute('aria-label') || x.textContent || '').trim(), r: x.getBoundingClientRect() }))
        .filter((x) => x.r.left < 0 || x.r.right > w || x.r.width < 44 || x.r.height < 44).map((x) => `${x.n} ${Math.round(x.r.left)}-${Math.round(x.r.right)} × ${Math.round(x.r.height)}`), largeur);
      expect(mal).toEqual([]);
      await photo(p, `apercu-${largeur}`);
    }
    await p.locator('#pv-full-close').tap();
    await expect.poll(() => p.locator('#pv-full').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('« Grand » agrandit le texte sans faire déborder la page, et reste choisi sur cet appareil', async () => {
    const a = await t.artisan([['clients', rafika]]);
    await facture(a, 'f1');
    const { cx, p, erreurs } = await t.ouvrir(a, '#/parametres/affichage');
    const tuiles = p.locator('[data-rg-densite]');
    await tuiles.first().waitFor();
    // Sur un écran qu'on touche, « Compact » ne changerait rien : il ne se propose pas.
    expect(await tuiles.evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.rgDensite))).toEqual(['confortable', 'grand']);
    const hauteur = () => p.getByText('Le thème et la taille du texte, sur cet appareil.').first().evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return r.getClientRects()[0]?.height ?? 0; });
    const avant = await hauteur();
    await photo(p, 'texte-normal');
    await p.locator('[data-rg-densite="grand"]').tap();
    await expect.poll(async () => (await hauteur()) / avant, { timeout: 5_000 }).toBeGreaterThan(1.12);
    expect(await p.locator('[data-rg-densite="grand"]').getAttribute('aria-checked')).toBe('true');
    await photo(p, 'texte-grand');
    await t.aller(p, '#/doc/f1', /FAC-/);
    expect(await p.evaluate(() => [document.documentElement.classList.contains('grand'), document.documentElement.scrollWidth <= document.documentElement.clientWidth])).toEqual([true, true]);
    await p.reload();
    await p.locator('#view h1').first().waitFor();
    expect(await p.evaluate(() => document.documentElement.classList.contains('grand'))).toBe(true);
    await photo(p, 'texte-grand-facture');
    expect(erreurs).toEqual([]);
    await cx.close();
    // À l'ordinateur : trois tailles, et la page change d'échelle.
    const o = await t.ouvrir(a, '#/parametres/affichage', ORDINATEUR);
    await o.p.locator('[data-rg-densite]').first().waitFor();
    expect(await o.p.locator('[data-rg-densite]').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.rgDensite))).toEqual(['confortable', 'grand', 'compact']);
    const large = async () => (await boite(o.p.locator('#view h1').first())).grand;
    const n = await large();
    await o.p.locator('[data-rg-densite="grand"]').click();
    await expect.poll(async () => (await large()) / n, { timeout: 5_000 }).toBeGreaterThan(1.1);
    await o.p.locator('[data-rg-densite="compact"]').click();
    expect(await o.p.evaluate(() => ['grand', 'compact'].map((c) => document.documentElement.classList.contains(c)))).toEqual([false, true]);
    await o.cx.close();
  }, 120_000);

  it('la pastille « Hors ligne » se touche et dit sa phrase', async () => {
    const a = await t.artisan([['clients', rafika]]);
    for (const sombre of [false, true]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/clients', IPHONE, { sombre, garde: true });
      await cx.setOffline(true);
      await p.evaluate(() => { window.dispatchEvent(new Event('offline')); });
      const pastille = p.locator('#barre [data-puce="hors"]');
      await pastille.waitFor({ timeout: 20_000 });
      await expect.poll(async () => (await boite(pastille)).grand, { timeout: 5_000 }).toBeGreaterThanOrEqual(44);
      await pastille.tap();
      const dit = p.locator('.sb-hors-dit');
      await dit.waitFor();
      // La phrase entière du poste : celle que la souris lit dans la bulle de la puce, à l'ordinateur.
      expect(net(await dit.locator('p').innerText())).toBe(net(await p.locator('#b-hors').getAttribute('data-tip') ?? '-'));
      expect(net(await dit.locator('p').innerText()).length).toBeGreaterThan(25);
      await photo(p, `hors-ligne-${sombre ? 'sombre' : 'claire'}`);
      await dit.getByRole('button', { name: 'J\'ai compris' }).tap();
      await expect.poll(() => dit.count()).toBe(0);
      expect(erreurs).toEqual([]);
      await cx.setOffline(false);
      await cx.close();
    }
  }, 120_000);

  it('couché, une facture et un devis se lisent : le pied tient sur une rangée, les onglets sur une ligne', async () => {
    const a = await t.artisan([['clients', rafika], ['documents', { id: 'd1', type: 'devis', number: 'DEV-2026-001', status: 'envoyé', date: jour(), clientId: rafika.id, lines: lignes, createdAt: 1 }]]);
    await facture(a, 'f1');
    for (const sombre of [false, true]) {
      const { cx, p, erreurs } = await t.ouvrir(a, '#/doc/f1', COUCHE, { sombre });
      for (const [hash, titre, nom] of [['#/doc/f1', /FAC-/, 'facture'], ['#/doc/d1', /DEV-/, 'devis']] as const) {
        await t.aller(p, hash, titre);
        await p.evaluate(() => { window.scrollTo(0, 300); });
        await p.waitForTimeout(300);
        const pied = await boite(p.locator('#ed-geste')), onglets = await boite(p.locator('.sb-onglets')), barre = await boite(p.locator('#barre'));
        expect(onglets.grand).toBeLessThanOrEqual(50);
        // Ce qui reste pour lire, entre ce qui tient en haut et le pied : la moitié de l'écran au moins.
        expect(pied.haut - Math.max(0, barre.bas), nom).toBeGreaterThanOrEqual(171);
        const gestes = await p.locator('#ed-geste button:visible').evaluateAll((l) => l.map((x) => x.getBoundingClientRect()).filter((r) => r.height < 44 || r.right > document.documentElement.clientWidth || r.left < 0).length);
        expect(gestes).toBe(0);
        await photo(p, `couche-${nom}${sombre ? '-sombre' : ''}`);
      }
      await t.aller(p, '#/dashboard', /./);
      await photo(p, `couche-accueil${sombre ? '-sombre' : ''}`);
      await p.locator('.sb-onglets [data-tel="creer"]').tap();
      await p.locator('.sb-feuille').waitFor();
      await immobile(p.locator('.sb-feuille'));
      await photo(p, `couche-creer${sombre ? '-sombre' : ''}`);
      expect(await horsAtteinte(p.locator('.sb-feuille button, .sb-feuille a'))).toEqual([]);
      expect(erreurs).toEqual([]);
      await cx.close();
    }
  }, 150_000);
});
