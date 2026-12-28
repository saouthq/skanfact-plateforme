// La recette « alpha » du 20/10/2026 (1.79.0 ; docs/recette.md), à la souris, chez un commerçant :
//   - la caisse : la rangée des familles est là dès le premier ticket ; la première vente ne pousse pas les tuiles ;
//   - une facture d'achat réglée ne se supprime pas : le refus dit pourquoi et où retirer le règlement ;
//   - une fenêtre plus haute que l'écran garde « Enregistrer » à l'écran ;
//   - l'invitation « Première fois sur cette page ? » ne revient pas quand la page se redessine sur place ;
//   - une date tapée après un clic dans sa case remplace celle qui y était ;
//   - au Stock, « Choisir dans le Catalogue » mène au geste ; aux Relances, chaque canal est sur la ligne (1.80.0) ;
//   - Ctrl+S enregistre dans le navigateur ; la liste des devis dit « facturé » ; l'Aide ne promet que les raccourcis qui marchent ;
//   - une commande fournisseur crée son fournisseur sans quitter la pièce ;
//   - « Payer les salaires » : chaque RIB manquant a son bouton, qui dit de qui ;
//   - un avoir négatif ne s'émet pas : le refus vient avant la fenêtre d'émission ;
//   - « Partir d'une pièce existante » ne propose pas un ticket, et sa liste s'ouvre en entier (1.81.0).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la recette alpha, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-alpha-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

  // Le commerce de Rania : sa caisse, sa banque, deux articles sans famille, un fournisseur et un achat réglé.
  async function commerce() {
    const email = `rania-alpha-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Rania', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Comptoir', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie Ennasr' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const compte = (id: string, nom: string, kind: string, defaut: boolean) => ({ collection: 'accounts', cle: id, rang: defaut ? 1 : 0, revision: null,
      contenu: { id, name: nom, kind, bank: '', rib: '', opening: 0, openingDate: aujourdhui, isDefault: defaut, statementBalance: '', notes: '' } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      compte('k-caisse', 'Caisse', 'caisse', false), compte('k-banque', 'BIAT', 'banque', true),
      { collection: 'catalog', cle: 'vis', rang: 0, revision: null, contenu: { id: 'vis', label: 'Vis à bois 4×40', unit: 'u', unitPrice: { '~n': '0.35' }, vatRate: 19 } },
      { collection: 'catalog', cle: 'colle', rang: 1, revision: null, contenu: { id: 'colle', label: 'Colle à bois', unit: 'u', unitPrice: { '~n': '6.8' }, vatRate: 19 } },
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Grossiste du Sahel' } },
      { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: {
        id: 'a1', kind: 'facture', supplierId: 's1', number: 'GS-118', date: aujourdhui, currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true,
        lines: [{ label: 'Clous', qty: 3, unitPrice: { '~n': '41.735' }, vatRate: 19, destination: 'charge', deductible: true }],
        payments: [{ id: 'r1', date: aujourdhui, amount: { '~n': '148.994' }, method: 'virement', accountId: 'k-banque', reference: '', note: '' }] } },
    ] })).statut).toBe(200);
    return { jeton, ent };
  }

  it('la caisse ne pousse pas ses tuiles, un achat réglé ne se supprime pas, la fenêtre garde son bouton, l\'invitation ne revient pas, la date se remplace', async () => {
    const { jeton, ent } = await commerce();
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));

    // 1. L'invitation de la page des clients : posée en entrant ; refermée d'un clic ailleurs, un redessin sur place ne la
    //    repose pas.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/clients`);
    await p.locator('#guide-appel').waitFor({ timeout: 20_000 });
    await p.locator('#view h1').first().click();
    await expect.poll(() => p.locator('#guide-appel').count()).toBe(0);
    await p.evaluate(() => window.dispatchEvent(new HashChangeEvent('hashchange')));
    await p.waitForTimeout(800);
    expect(await p.locator('#guide-appel').count()).toBe(0);

    // 2. La facture d'achat réglée : « Supprimer » refuse, dit pourquoi et où défaire le règlement ; l'achat reste.
    await p.evaluate(() => { location.hash = '#/achat/a1'; });
    await p.locator('#view h1').filter({ hasText: 'GS-118' }).waitFor({ timeout: 15_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#more-btn').click();
    // (1.155.13) Le menu « ⋯ » de la maquette : « Supprimer » s'y lit éteint, avec sa raison ; cliqué, il le redit.
    const supprimer = p.getByRole('menuitem').filter({ hasText: 'Supprimer' });
    expect(net(await supprimer.innerText())).toMatch(/elle porte un règlement : retire-le d'abord/);
    await supprimer.click();
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toBe('GS-118 porte un règlement : retire-le d\'abord (« Actions » sur sa ligne, dans « Règlements »). Rien n\'a été supprimé.');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets).toEqual(expect.arrayContaining([expect.objectContaining({ collection: 'purchases', cle: 'a1' })]));

    // 3. La fiche d'un nouveau fournisseur, plus haute que l'écran (un portable de 700 px) : « Enregistrer » est à l'écran,
    //    sans défiler.
    await p.setViewportSize({ width: 1440, height: 700 });
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture d\'achat' }).waitFor({ timeout: 15_000 });
    // (1.155.12) Une facture d'achat neuve ne montre que « Comment arrive cette pièce ? » : on choisit de la saisir à la main.
    await p.locator('#ac-main').click();
    await p.locator('[data-combo=supplierId] .combo-btn').click();
    await p.locator('[data-combo=supplierId] .combo-add').click();
    const enregistrer = p.locator('#modal-root .modal').last().getByRole('button', { name: 'Enregistrer', exact: true });
    await enregistrer.waitFor({ timeout: 10_000 });
    // (1.132.0) Un fournisseur neuf ouvre court : la fenêtre devient longue quand on déplie « Plus de détails ».
    await p.locator('#sf-plus > summary').click();
    expect(await p.locator('#modal-root .modal').last().evaluate((m) => m.scrollHeight > m.clientHeight)).toBe(true);
    expect(await enregistrer.evaluate((b) => {
      const r = b.getBoundingClientRect();
      return r.bottom <= window.innerHeight && document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2) === b;
    })).toBe(true);
    await p.keyboard.press('Escape');
    await p.setViewportSize({ width: 1440, height: 900 });

    // 4. La caisse, sans famille au Catalogue : la rangée « Tout » est là dès le premier ticket ; vendue une fois, « Favoris »
    //    s'y ajoute sans pousser les tuiles.
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '20' })).statut).toBe(200);
    await p.evaluate(() => { location.hash = '#/caisse'; });
    await expect.poll(() => p.locator('#cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    expect((await p.locator('#cs-familles [data-famille]').allInnerTexts()).map(net)).toEqual(['Tout']);
    const haut = () => p.locator('#cs-articles').evaluate((e) => Math.round(e.getBoundingClientRect().top));
    // (1.129.0) La position se lit une fois la caisse posée (deux lectures égales à 300 ms d'écart) : la proposition de
    // visite, qu'il fallait fermer avant, ne se pose plus qu'une fois par ouverture de l'application, et la caisse se
    // lisait encore en train de se dessiner.
    let avant = -1;
    await expect.poll(async () => { const a = await haut(); await p.waitForTimeout(300); const b = await haut(); avant = b; return a === b; }, { timeout: 10_000 }).toBe(true);
    await p.locator('#cs-articles .cs-art').filter({ hasText: 'Colle à bois' }).click();
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-paiement [data-mode=carte]').click();
    await p.locator('#cs-valider').click();
    await p.locator('#cs-nouvelle').click();
    await expect.poll(() => p.locator('#cs-familles [data-famille]').allInnerTexts().then((t) => t.map(net))).toEqual(['Favoris', 'Tout']);
    expect(await haut()).toBe(avant);
    await p.screenshot({ path: path.join(PHOTOS, 'recette-alpha-caisse.png') });
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture d\'achat' }).waitFor({ timeout: 15_000 });
    // (1.155.12) Une facture d'achat neuve ne montre que « Comment arrive cette pièce ? » : on choisit de la saisir à la main.
    await p.locator('#ac-main').click();
    // 5. Une nouvelle facture d'achat, la date d'un clic puis au clavier : la frappe remplace la date du jour (elle s'y ajoutait : « Date incomprise »).
    const date = p.locator('#view .datefield .d-txt').first();
    const box = await date.boundingBox();
    await p.mouse.click((box?.x ?? 0) + (box?.width ?? 0) * 0.6, (box?.y ?? 0) + (box?.height ?? 0) / 2);
    await p.keyboard.type('01092026');
    await p.keyboard.press('Tab');
    expect(await date.inputValue()).toBe('01/09/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('au Stock, « Choisir dans le Catalogue » ouvre le choix, puis la fiche suivie en stock, le curseur dans le stock de départ', async () => {
    const { jeton, ent } = await commerce();
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#st-pick').waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#st-pick').click();
    const fenetre = p.locator('#modal-root .modal').last();
    await expect.poll(() => fenetre.locator('h2').innerText()).toBe('Quel article suivre en stock ?');
    expect(p.url()).toMatch(/#\/stock$/);
    await fenetre.locator('[data-combo=astocker] .combo-btn').click();
    await fenetre.locator('.combo-it').filter({ hasText: 'Colle à bois' }).click();
    await fenetre.locator('#astocker-ok').click();
    const fiche = p.locator('#modal-root .modal').last();
    await expect.poll(() => fiche.locator('h2').innerText()).toBe('Suivre « Colle à bois » en stock');
    expect(await fiche.locator('input[name=tracked]').isChecked()).toBe(true);
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLInputElement | null)?.name)).toBe('initialQty');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('12');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => p.locator('#view tr').filter({ hasText: 'Colle à bois' }).innerText().then(net), { timeout: 15_000 }).toMatch(/Colle à bois .*12 unités/);
    // Un achat neuf : l'article pris au catalogue remplace la ligne vide du départ (elle s'enregistrait avec la pièce).
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture d\'achat' }).waitFor({ timeout: 15_000 });
    // (1.155.12) Une facture d'achat neuve ne montre que « Comment arrive cette pièce ? » : on choisit de la saisir à la main.
    await p.locator('#ac-main').click();
    const lignes = () => p.locator('#view input[data-k=label]').count();
    expect(await lignes()).toBe(1);
    await p.locator('#b-cat .combo-btn').click();
    await p.locator('#b-cat .combo-it').filter({ hasText: 'Colle à bois' }).click();
    await expect.poll(() => p.locator('#view input[data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['Colle à bois']);
    // (1.387.54, issue 13, ENTACHATS-12) Un article qui n'est pas au catalogue se crée depuis la ligne : le nom tapé dans la
    // recherche préremplit sa fiche, suivie en stock, et la ligne se pose à la fermeture — sans quitter la facture.
    await p.locator('#b-cat .combo-btn').click();
    await p.locator('#b-cat .combo-q').fill('Farine T55');
    await p.locator('#b-cat .combo-add').click();
    const neuf = p.locator('.modal').filter({ hasText: 'Nouvel article' });
    await neuf.waitFor({ timeout: 10_000 });
    expect(await neuf.locator('input[name=label]').inputValue()).toBe('Farine T55');
    expect(await neuf.locator('input[name=tracked]').isChecked()).toBe(true);
    await neuf.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => p.locator('#view input[data-k=label]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value)), { timeout: 10_000 }).toEqual(['Colle à bois', 'Farine T55']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('(1.387.55, ENTACHATS-19) un article suivi en stock se propose à l\'achat au prix du dernier achat, pas au coût de sa fiche', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'catalog', cle: 'farine', rang: 2, revision: null, contenu: { id: 'farine', label: 'Farine T55', unit: 'sac', unitPrice: { '~n': '80' }, unitCost: { '~n': '50' }, vatRate: 19, tracked: true } },
      { collection: 'purchases', cle: 'a2', rang: 1, revision: null, contenu: {
        id: 'a2', kind: 'facture', supplierId: 's1', number: 'GS-120', date: aujourdhui, currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true,
        lines: [{ label: 'Farine T55', itemId: 'farine', qty: 4, unitPrice: { '~n': '62.5' }, vatRate: 19, destination: 'stock', deductible: true }], payments: [] } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/new`);
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture d\'achat' }).waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#ac-main').click();
    await p.locator('#b-cat .combo-btn').click();
    const choix = p.locator('#b-cat .combo-it').filter({ hasText: 'Farine T55' });
    expect(net(await choix.innerText())).toContain('prix du dernier achat');
    await choix.click();
    await expect.poll(() => p.locator('#view input[data-k=unitPrice]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['62,500']);
    // (1.388.29, ENTACHATS-19) Sans achat ni coût sur sa fiche, la colle n'arrive pas à son prix de VENTE : sans prix, et
    // l'enregistrement le demande en montrant la case.
    await p.locator('#b-cat .combo-btn').click();
    const colle = p.locator('#b-cat .combo-it').filter({ hasText: 'Colle à bois' });
    expect(net(await colle.innerText())).toContain('prix à saisir');
    await colle.click();
    await expect.poll(() => p.locator('#view input[data-k=unitPrice]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['62,500', '']);
    expect(await p.locator('#view input[data-k=unitPrice]').nth(1).getAttribute('placeholder')).toBe('prix d\'achat');
    // La commande fournisseur aussi : le dernier prix d'achat, pas le coût de la fiche.
    // (La facture en cours n'est pas enregistrée : on la quitte sans l'enregistrer, comme on répondrait à la question.)
    await p.evaluate(() => { location.hash = '#/commandef/new'; });
    await p.getByRole('button', { name: 'Quitter sans enregistrer', exact: true }).click({ timeout: 15_000 });
    await p.locator('#cf-cat .combo-btn').click({ timeout: 20_000 });
    await p.locator('#cf-cat .combo-it').filter({ hasText: 'Farine T55' }).click();
    await expect.poll(() => p.locator('#cf-lines input[data-k=unitPrice]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).toEqual(['62,500']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('(1.387.56, ENTACHATS-11) une commande reçue en partie ne s\'« annule » plus : la solder demande, en nommant le reste ; la liste n\'engage que ce reste', async () => {
    const { jeton, ent } = await commerce();
    const ligne = { label: 'Farine T55', qty: 40, unit: 'sac', unitPrice: { '~n': '62.5' }, vatRate: 19 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'supplierOrders', cle: 'o1', rang: 0, revision: null, contenu: { id: 'o1', type: 'commandeFournisseur', number: 'BCF-2026-001', status: 'envoyée', date: aujourdhui, supplierId: 's1', currency: 'DT', lines: [ligne] } },
      { collection: 'receptions', cle: 'r1', rang: 0, revision: null, contenu: { id: 'r1', number: 'BR-2026-001', status: 'validée', date: aujourdhui, supplierId: 's1', orderId: 'o1', orderNumber: 'BCF-2026-001', currency: 'DT', lines: [{ ...ligne, qty: 15, ligneCommande: 0 }] } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/commandesf`);
    // La liste : 25 sacs restent à recevoir, 25 × 62,500 = 1 562,500 engagés (et non les 2 500,000 de la commande entière).
    await expect.poll(() => p.locator('#cf-resume').innerText().then(net), { timeout: 20_000 }).toContain('1 562,500 DT HT engagés');
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/commandef/o1`);
    const statut = p.locator('#view select[name=status]');
    await statut.waitFor({ timeout: 20_000 });
    const options = await statut.locator('option').allInnerTexts();
    expect(options.some((o) => /annul/i.test(o))).toBe(false);
    expect(options).toContain('Soldée — ne plus attendre le reste');
    // Refuser la question laisse la commande ouverte ; l'accepter la solde.
    await statut.selectOption('soldée');
    const q = p.locator('#modal-root .modal').last();
    await expect.poll(() => q.innerText().then(net), { timeout: 10_000 }).toContain('25 sacs « Farine T55 »'); // (1.390.204) l'unité s'accorde au nombre
    await q.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect.poll(() => statut.inputValue()).toBe('envoyée');
    await statut.selectOption('soldée');
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Ne plus attendre le reste', exact: true }).click();
    await expect.poll(() => statut.inputValue()).toBe('soldée');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('(1.387.57, ENTACHATS-17) la date d\'un achat se dit dans « Avant d\'enregistrer » : dans plus de trois mois, ou dans un mois clôturé', async () => {
    const { jeton, ent } = await commerce();
    const cl = (await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: '2026-08-31' }] }));
    expect(cl.statut, JSON.stringify(cl.corps)).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/new`);
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture d\'achat' }).waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#ac-main').click();
    const date = p.locator('#view [name=date]').locator('xpath=ancestor::*[contains(@class,"datefield")][1]').locator('.d-txt');
    const avant = p.locator('#ac-avant');
    await date.fill('15/03/2031');
    await date.press('Tab');
    await expect.poll(() => avant.innerText().then(net), { timeout: 10_000 }).toContain('Datée du 15/03/2031, dans plus de trois mois');
    await avant.getByRole('button', { name: 'Changer la date', exact: true }).click();
    await expect.poll(() => p.evaluate(() => document.activeElement?.classList.contains('d-txt'))).toBe(true);
    // Un mois clôturé (août) : la ligne dit d'avance que l'achat ne s'enregistrera pas à cette date.
    await date.fill('15/08/2026');
    await date.press('Tab');
    await expect.poll(() => avant.innerText().then(net), { timeout: 10_000 }).toContain('est dans un mois clôturé : l\'achat ne s\'enregistrera pas à cette date');
    expect(net(await avant.innerText())).not.toContain('dans plus de trois mois');
    // (1.388.29, ENTACHATS-17) L'achat déjà rangé, redaté en août : la fenêtre propose d'abord de changer la date.
    await p.evaluate(() => { location.hash = '#/achat/a1/modifier'; });
    const quitter = p.getByRole('button', { name: 'Quitter sans enregistrer', exact: true });
    await quitter.click({ timeout: 5_000 }).catch(() => undefined);
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toContain('/achat/a1');
    const date1 = p.locator('#view [name=date]').locator('xpath=ancestor::*[contains(@class,"datefield")][1]').locator('.d-txt');
    await date1.waitFor({ timeout: 15_000 });
    // « Enregistrer les modifications » n'apparaît qu'une fois la date changée (un seul bouton principal) : sur une machine
    // lente, on retape tant qu'il ne s'est pas montré, comme quelqu'un qui le cherche des yeux.
    // La page peut encore se redessiner (le dossier relu arrive après) et remettre la date rangée : le bouton repart alors,
    // et l'on recommence le geste entier, retaper puis cliquer, jusqu'à ce que la question s'ouvre.
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => {
      if (await p.locator('#modal-root .modal').count()) return fen.locator('h2').innerText().then(net);
      if (!await p.locator('#save').isVisible()) { await date1.fill('15/08/2026'); await date1.press('Tab'); }
      else await p.locator('#save').click({ timeout: 3_000 }).catch(() => undefined);
      return '';
    }, { timeout: 40_000 }).toBe('Période clôturée');
    expect(net(await fen.locator('.btn-primary').innerText())).toBe('Changer la date');
    await fen.locator('.btn-primary').click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(await p.evaluate(() => location.hash)).toContain('/achat/a1');
    await expect.poll(() => p.evaluate(() => document.activeElement?.classList.contains('d-txt'))).toBe(true);
    // (1.388.29, X-3) Une date qui n'existe pas : le texte tapé reste, et l'achat ne s'enregistre pas.
    await date1.fill('31/02/2026');
    await date1.press('Tab');
    expect(await date1.inputValue()).toBe('31/02/2026');
    await p.locator('#save').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 10_000 }).toContain('Cette date n\'existe pas');
    const lu = await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const a1 = (lu.corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[]).find((o) => o.collection === 'purchases' && o.cle === 'a1');
    expect(a1 && a1.contenu.date).toBe(aujourdhui);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 240_000);

  it('(1.387.67, ENTACHATS-22) un commerce importe des ARTICLES : l\'aperçu, le bouton et le compte rendu parlent son métier', async () => {
    const { jeton, ent } = await commerce();
    const lu = await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const fiche = (lu.corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, name: 'Épicerie du Sahel', activity: 'commerce' } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', acceptDownloads: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await p.locator('#imp-catalogue').click({ timeout: 30_000 });
    const f = p.locator('#modal-root .modal').last();
    await f.locator('#imp-texte').fill('Désignation;Prix HT;Unité\nSucre 1 kg;1,450;u\nHuile 1 L;4,200;u\nColle à bois;6,800;u');
    await expect.poll(() => f.locator('#imp-apercu').innerText().then(net), { timeout: 15_000 }).toContain('2 nouveaux articles');
    expect(net(await f.locator('#imp-apercu').innerText())).not.toContain('prestation');
    await expect.poll(() => f.locator('#imp-ok').innerText().then(net), { timeout: 10_000 }).toBe('Importer 2 articles');
    await f.locator('#imp-ok').click();
    await expect.poll(() => p.locator('body').innerText().then(net), { timeout: 15_000 }).toContain('2 articles importés');
    expect(net(await p.locator('body').innerText())).not.toContain('prestations importées');
    // (1.387.68, ENTACHATS-16) Au téléphone, une page neuve s'ouvre en haut, pas là où la précédente a été laissée.
    await p.setViewportSize({ width: 390, height: 700 });
    await p.evaluate(() => { location.hash = '#/aide'; });
    // (1.387.86) L'Aide doit être DESSINÉE avant le geste : le Catalogue plein suffisait à rendre la page haute, et le
    // geste partait avant que l'Aide ne soit posée (la page ne changeait alors pas, et rien ne remontait).
    await expect.poll(() => p.locator('#view h1').first().innerText().then(net), { timeout: 15_000 }).toMatch(/^Aide/);
    await expect.poll(() => p.evaluate(() => document.documentElement.scrollHeight > innerHeight + 300), { timeout: 15_000 }).toBe(true);
    // Le défilement et le changement de page dans le même geste : rien ne redessine entre les deux.
    expect(await p.evaluate(() => { window.scrollTo(0, 400); const y = window.scrollY; location.hash = '#/catalogue'; return y; })).toBeGreaterThan(200);
    await expect.poll(() => p.evaluate(() => location.hash + ' ' + Math.round(window.scrollY)), { timeout: 10_000 }).toBe('#/catalogue 0');
    // (1.388.29, ENTACHATS-16) Au téléphone, la tête des achats garde « Facture d'achat » à côté de « Dépense » ; celle des
    // factures, non.
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view .la-tete #new').isVisible(), { timeout: 15_000 }).toBe(true);
    expect(await p.locator('#view .la-tete #new-dep').isVisible()).toBe(true);
    expect(await p.locator('#view .la-tete').evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await p.evaluate(() => { location.hash = '#/factures'; });
    await expect.poll(() => p.locator('#view .la-tete').count(), { timeout: 15_000 }).toBe(0);
    await p.locator('#view .lf-tete').first().waitFor({ timeout: 15_000 });
    expect(await p.locator('#view .lf-tete #new').isVisible()).toBe(false);
    await p.evaluate(() => { location.hash = '#/catalogue'; });
    // (1.387.69, ENTACHATS-20) Un commerce lit d'abord les unités de la marchandise dans la fiche d'un article.
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.locator('#new').click({ timeout: 20_000 });
    await p.locator('#cat-unit').waitFor({ timeout: 15_000 });
    expect(await p.locator('#cat-unit option').evaluateAll((l) => l.slice(0, 8).map((o) => (o as HTMLOptionElement).value))).toEqual(['', 'u', 'pièce', 'carton', 'paquet', 'sac', 'boîte', 'bouteille']);
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Annuler', exact: true }).click();
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
  it('(1.387.63, ENTACHATS-18) le téléphone d\'un fournisseur se refuse s\'il n\'a pas de chiffres ; son nom, sur la pièce, mène à sa page', async () => {
    const { jeton, ent } = await commerce();
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', acceptDownloads: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/a1`);
    // La pièce enregistrée s'ouvre en résumé ; le nom du fournisseur est un lien vers sa page.
    const lien = p.locator('#sup-page');
    if (!(await lien.isVisible().catch(() => false))) {
      const modifier = p.getByRole('button', { name: 'Modifier la pièce' });
      if (await modifier.isVisible({ timeout: 15_000 }).catch(() => false)) await modifier.click();
    }
    await lien.waitFor({ timeout: 20_000 });
    await p.locator('#sup-fiche').click();
    const q = p.locator('#modal-root .modal').last();
    await q.locator('input[name=phone]').fill('xyz');
    await q.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => p.locator('body').innerText().then(net), { timeout: 10_000 }).toContain('« xyz » n\'est pas un numéro de téléphone');
    await q.locator('input[name=phone]').fill('71 234 567');
    await q.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await p.locator('#sup-page').click();
    const quitter = p.getByRole('button', { name: 'Quitter sans enregistrer' });
    if (await quitter.isVisible({ timeout: 2_000 }).catch(() => false)) await quitter.click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toBe('#/fournisseur/s1');
    await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 15_000 }).toContain('71 234 567');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
  it('(1.387.62, ENTACHATS-13) une entreprise qui commence par acheter lit ce qu\'elle doit sur l\'accueil, dès son premier achat', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'purchases', cle: 'a2', rang: 1, revision: null, contenu: {
        id: 'a2', kind: 'facture', supplierId: 's1', number: 'GS-119', date: aujourdhui, currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, tvaRecuperable: true,
        lines: [{ label: 'Farine', qty: 2, unitPrice: { '~n': '50' }, vatRate: 19, destination: 'charge', deductible: true }], payments: [] } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', acceptDownloads: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    // Aucune facture de vente : « Tu dois » se lit quand même, 2 × 50 + 19 % = 119,000 (l'achat réglé ne compte plus).
    const dois = p.locator('#view [data-stat="dois"]');
    await expect.poll(() => dois.innerText().then(net), { timeout: 20_000 }).toContain('119,000');
    expect(net(await dois.innerText())).toContain('1 achat');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
  it('(1.387.59, ENTACHATS-10) envoyer une commande à un fournisseur sans e-mail le dit d\'abord : compléter sa fiche, ou noter qu\'elle est partie autrement', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'supplierOrders', cle: 'o2', rang: 0, revision: null, contenu: { id: 'o2', type: 'commandeFournisseur', number: 'BCF-2026-007', status: 'brouillon', date: aujourdhui, supplierId: 's1', currency: 'DT',
        lines: [{ label: 'Colle à bois', qty: 10, unit: 'u', unitPrice: { '~n': '5' }, vatRate: 19 }] } },
      { collection: 'suppliers', cle: 's2', rang: 1, revision: null, contenu: { id: 's2', name: 'Moulins du Nord', email: 'cmd@moulins.example' } },
      { collection: 'supplierOrders', cle: 'o3', rang: 1, revision: null, contenu: { id: 'o3', type: 'commandeFournisseur', number: 'BCF-2026-008', status: 'brouillon', date: aujourdhui, supplierId: 's2', currency: 'DT',
        lines: [{ label: 'Farine', qty: 5, unit: 'sac', unitPrice: { '~n': '50' }, vatRate: 19 }] } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', acceptDownloads: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/commandef/o2`);
    await p.locator('#cf-envoyer').click({ timeout: 20_000 });
    const q = p.locator('#modal-root .modal').last();
    await expect.poll(() => q.innerText().then(net), { timeout: 10_000 }).toContain('Grossiste du Sahel n\'a pas d\'adresse e-mail dans sa fiche');
    // « Annuler » ne change rien ; « Partie autrement » télécharge le bon et la passe « envoyée ».
    await q.getByRole('button', { name: 'Annuler', exact: true }).click();
    expect(net(await p.locator('#view .ed-h1').innerText())).not.toContain('envoyée');
    await p.locator('#cf-envoyer').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Partie autrement', exact: true }).click();
    await expect.poll(() => p.locator('#view .ed-h1').innerText().then(net), { timeout: 15_000 }).toContain('envoyée');
    // (1.388.29, ENTACHATS-10) Avec une adresse : un lien d'e-mail ne prouve pas l'envoi, la commande demande si elle est partie.
    await p.evaluate(() => { location.hash = '#/commandef/o3'; });
    await p.locator('#cf-envoyer').click({ timeout: 20_000 });
    const q2 = p.locator('#modal-root .modal').last();
    await expect.poll(() => q2.innerText().then(net), { timeout: 15_000 }).toContain('La commande est-elle partie ?');
    await q2.getByRole('button', { name: 'Pas encore', exact: true }).click();
    expect(net(await p.locator('#view .ed-h1').innerText())).not.toContain('envoyée');
    await expect.poll(() => p.locator('#cf-envoyer').isEnabled()).toBe(true);
    await p.locator('#cf-envoyer').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Oui, elle est partie', exact: true }).click({ timeout: 15_000 });
    await expect.poll(() => p.locator('#view .ed-h1').innerText().then(net), { timeout: 15_000 }).toContain('envoyée');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('(1.387.60, ENTACHATS-9) Stock › Mouvements cherche, filtre par nature, ouvre l\'article, et retire un mouvement saisi à la main', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'catalog', cle: 'farine', rang: 2, revision: null, contenu: { id: 'farine', label: 'Farine T55', unit: 'sac', unitPrice: { '~n': '80' }, vatRate: 19, tracked: true, initialQty: 30, initialCost: { '~n': '60' }, initialDate: aujourdhui } },
      { collection: 'catalog', cle: 'sucre', rang: 3, revision: null, contenu: { id: 'sucre', label: 'Sucre blanc', unit: 'sac', unitPrice: { '~n': '40' }, vatRate: 19, tracked: true, initialQty: 10, initialCost: { '~n': '30' }, initialDate: aujourdhui } },
      { collection: 'stockAdjustments', cle: 'm1', rang: 0, revision: null, contenu: { id: 'm1', itemId: 'farine', date: aujourdhui, qty: -2, source: 'casse', note: 'Sacs percés', createdAt: Date.now() } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#st-tabs button[data-tab="mouvements"]').click({ timeout: 20_000 });
    const lignes = () => p.locator('#st-body tbody tr').allInnerTexts().then((l) => l.map(net));
    await expect.poll(async () => (await lignes()).length, { timeout: 10_000 }).toBe(3);
    // La recherche tape dans le champ sans perdre la frappe ; la nature filtre.
    await p.locator('#st-mvq').pressSequentially('percés');
    await expect.poll(lignes).toHaveLength(1);
    expect(await p.locator('#st-mvq').inputValue()).toBe('percés');
    await p.locator('#st-mvq').fill('');
    await p.locator('#st-mvq').dispatchEvent('input');
    await p.locator('#st-mvnat').selectOption('casse');
    await expect.poll(lignes).toHaveLength(1);
    // Retirer… demande, puis le mouvement disparaît.
    await p.locator('#st-body [data-mv-rm="m1"]').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect.poll(async () => net(await p.locator('#st-body').innerText()), { timeout: 10_000 }).not.toContain('Sacs percés');
    // La ligne d'un stock de départ ouvre la fiche de son article.
    await p.locator('#st-mvnat').selectOption('');
    await p.locator('#st-body tbody tr').filter({ hasText: 'Sucre blanc' }).first().click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/article/sucre');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('aux Relances, chaque ligne porte ses canaux et son menu, et le numéro de la facture ne se coupe pas ; payée en partie, elle reste en retard partout', async () => {
    const { jeton, ent } = await commerce();
    const echue = new Date(Date.now() - 20 * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    const avant = new Date(Date.now() - 25 * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Hôtel du Lac', email: 'compta@lac.exemple.tn' } },
      { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', type: 'facture', number: '', date: avant, dueDate: echue, clientId: 'c1', subject: 'Échafaudage',
        status: 'brouillon', lines: [{ label: 'Location', description: '', qty: 1, unit: '', unitPrice: { '~n': '850.5' }, vatRate: 19 }], discountRate: 0, applyStamp: false,
        withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0 } },
    ] })).statut).toBe(200);
    // 1101 px : le bureau le plus étroit, la barre entière (à 1100 px et moins, la barre devient un rail : la place suffit
    // et le numéro ne se coupait plus, même sans sa règle — la preuve restait verte depuis la 1.151.0).
    const cx = await navigateur.newContext({ viewport: { width: 1101, height: 800 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await p.getByRole('button', { name: 'Émettre la facture', exact: true }).click({ timeout: 20_000 });
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^FAC-\d{4}-\d{3}$/);
    const numero = (await p.locator('#view h1').first().innerText()).replace('Facture ', '');
    await p.evaluate(() => { location.hash = '#/relances'; });
    const ligne = p.locator('#r-wrap tr[data-groupe]').filter({ hasText: numero });
    await ligne.waitFor({ timeout: 15_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    // Le numéro tient sur une ligne, au-dessus des canaux et du menu.
    expect(await ligne.locator('.rl-plus').evaluate((b, n) => { const r = document.createRange(), x = b.firstChild as Text; r.setStart(x, 0); r.setEnd(x, n); return [r.toString().length, r.getClientRects().length]; }, numero.length)).toEqual([numero.length, 1]);
    expect(await ligne.locator('.row-menu-btn').count()).toBe(1);
    await ligne.getByRole('button', { name: 'E-mail', exact: true }).click();
    const fenetre = p.locator('#modal-root .modal').last();
    // (1.155.0, maquette « Relancer ») La fenêtre nomme le client ; l'adresse se lit sous les canaux.
    await expect.poll(() => fenetre.locator('h2').innerText()).toBe('Relancer Hôtel du Lac');
    expect(net(await fenetre.locator('#rg-vers').innerText())).toBe('À compta@lac.exemple.tn');
    // Un règlement partiel depuis la ligne : la facture reste en retard, et l'accueil le dit comme les Relances.
    await p.keyboard.press('Escape');
    await ligne.locator('.row-menu-btn').click();
    await p.getByRole('menuitem').filter({ hasText: 'Paiement reçu' }).click();
    const paiement = p.locator('#modal-root .modal').last();
    await paiement.locator('[name=amount]').fill('100');
    // (1.155.0) Le bouton dit ce qui suivra : « Enregistrer · reste … ».
    await paiement.getByRole('button', { name: /^Enregistrer/ }).click();
    await expect.poll(() => ligne.locator('.rl-du').innerText().then(net)).toBe('912,095');
    await p.evaluate(() => { location.hash = '#/'; });
    await expect.poll(() => p.locator('[data-stat=encaisser]').innerText().then(net), { timeout: 15_000 }).toMatch(/1 facture dont .+ en retard/);
    await p.evaluate(() => { location.hash = '#/client/c1'; });
    await expect.poll(() => p.locator('#view .banner').first().innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^912,095 DT en retard depuis \d+ jours? — /);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('Ctrl+S enregistre un devis, la liste dit « facturé », l\'Aide ne promet que les raccourcis qui marchent', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Hôtel du Lac' } },
      { collection: 'documents', cle: 'd1', rang: 0, revision: null, contenu: { id: 'd1', type: 'devis', number: 'DEV-2026-041', date: aujourdhui, validUntil: aujourdhui, clientId: 'c1',
        subject: 'Rayonnages', status: 'accepté', lines: [{ label: 'Rayonnage', description: '', qty: 2, unit: '', unitPrice: { '~n': '312.25' }, vatRate: 19 }], discountRate: 0,
        applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    // 1. Un devis neuf, enregistré au clavier : le navigateur n'ouvre pas « Enregistrer la page », le devis prend son numéro.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/devis`);
    const objet = p.getByPlaceholder('Ce que couvre cette pièce, en une phrase');
    await objet.waitFor({ timeout: 20_000 });
    await objet.fill('Vitrine');
    // (1.155.0) Une pièce neuve n'a pas de ligne : Entrée dans la barre d'ajout vide en pose une, libre.
    await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines input[data-k=label]').first().fill('Vitrine éclairée');
    await p.keyboard.press('Control+s');
    await expect.poll(() => p.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^Devis DEV-\d{4}-\d{3}$/);
    // 2. Le devis accepté devient une facture émise : la liste le dit « facturé », le devis neuf ne dit rien.
    await p.evaluate(() => { location.hash = '#/doc/d1'; });
    await p.getByRole('button', { name: /^Facturer/ }).first().click({ timeout: 15_000 });
    // (la base des tests n'a pas de timbre daté : la facture s'émet sans lui)
    // (1.155.0) Le timbre est une étiquette de la charte : sa case vit dans sa bulle ; on la décoche comme la bulle le fait.
    await p.locator('#view input[name=applyStamp]').waitFor({ state: 'attached', timeout: 15_000 });
    await p.locator('#view input[name=applyStamp]').evaluate((x) => { const c = x as HTMLInputElement; if (c.checked) { c.checked = false; c.dispatchEvent(new Event('change', { bubbles: true })); } });
    await p.getByRole('button', { name: 'Émettre la facture', exact: true }).click({ timeout: 15_000 });
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^FAC-\d{4}-\d{3}$/);
    await p.evaluate(() => { location.hash = '#/devis'; });
    const ligne = p.locator('#view tbody tr').filter({ hasText: 'DEV-2026-041' });
    // (1.387.86) La liste des devis nomme la facture qu'un devis a donnée (« Facturé FAC-… ») au lieu de « accepté facturé ».
    await expect.poll(() => ligne.innerText().then(net), { timeout: 15_000 }).toMatch(/Facturé FAC-\d{4}-\d{3}/);
    expect(await p.locator('#view tbody tr').filter({ hasText: 'Vitrine' }).innerText().then(net)).not.toMatch(/facturé/i);
    // 3. L'Aide ne promet plus Ctrl+N ni Ctrl+1 à 9 (le navigateur les garde) ; elle garde Ctrl+S.
    await p.evaluate(() => { location.hash = '#/aide/raccourcis'; });
    // (1.331.0) L'article range ses raccourcis en trois tableaux (l'application, la pièce, la liste) : la règle vaut pour tous.
    const tableaux = p.locator('#view table.keys');
    await tableaux.first().waitFor({ timeout: 15_000 });
    const aide = (await tableaux.allInnerTexts()).join('\n');
    expect(aide).toMatch(/Enregistrer/);
    expect(aide).not.toMatch(/Nouveau devis\s/);
    expect(aide).not.toMatch(/Trésorerie/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('une commande fournisseur crée son fournisseur sans quitter la pièce, et le prend', async () => {
    const { jeton, ent } = await commerce();
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/commandef/new`);
    const choix = p.locator('[data-combo=supplierId]');
    await choix.locator('.combo-btn').click({ timeout: 20_000 });
    await choix.locator('.combo-q').fill('Electro Sfax');
    await expect.poll(() => choix.locator('.combo-add').innerText().then(net)).toBe('+ Nouveau fournisseur « Electro Sfax »');
    await choix.locator('.combo-add').click();
    const fiche = p.locator('#modal-root .modal').last();
    await expect.poll(() => fiche.locator('h2').innerText()).toBe('Nouveau fournisseur');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => choix.locator('.combo-val').innerText(), { timeout: 10_000 }).toBe('Electro Sfax');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  // (1.267.0) Les bulletins attendent que le pointage du mois soit réglé (16 § 3.7) : ses journées se relisent et se valident
  // d'un geste, puis « Établir » s'offre.
  const reglerPuisEtablir = async (p: Page) => {
    await p.locator('#p-gen, #p-regler').first().waitFor({ timeout: 20_000 });
    if (await p.locator('#p-regler').count()) {
      await p.locator('#p-regler').click();
      await p.locator('#pt-jav').click();
      await p.locator('#modal-root #jav-ok').click();
      await p.locator('#p-sous [data-sous="bulletins"]').click();
    }
    await p.locator('#p-gen').click();
  };
  it('« Payer les salaires » : chaque RIB manquant a son bouton, qui dit de qui', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Nadia Gharbi', contract: 'CDI', hireDate: '2026-01-01', grossSalary: { '~n': '1250.75' },
        method: 'virement', iban: '', headOfFamily: false, children: 0 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/paie`);
    // (1.267.0) La paie s'ouvre sur « Aujourd'hui » : les bulletins vivent dans Le mois, à leur étape.
    await p.locator('#p-tabs [data-tab="bulletins"]').click({ timeout: 20_000 });
    await p.locator('#p-sous [data-sous="bulletins"]').click();
    await reglerPuisEtablir(p);
    await p.locator('#modal-root #ok').click();
    await p.getByRole('button', { name: /^Payer les salaires/ }).click({ timeout: 15_000 });
    const fenetre = p.locator('#modal-root .modal').last();
    // Le salarié a son bouton sous sa phrase ; celui du compte dit qu'il est celui du compte.
    await expect.poll(() => fenetre.locator('#ps-hors').innerText().then(net)).toMatch(/Nadia Gharbi \(RIB à renseigner\)\. Renseigner le RIB de Nadia Gharbi…$/);
    expect(await fenetre.locator('#ps-compte-go').innerText()).toBe('Renseigner le RIB du compte…');
    await fenetre.getByRole('button', { name: 'Renseigner le RIB de Nadia Gharbi…', exact: true }).click();
    const fiche = p.locator('#modal-root .modal').last();
    await expect.poll(() => fiche.locator('h2').first().innerText()).toBe('Modifier le salarié');
    await fiche.locator('[name=iban]').fill('08006000000012345663');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    // La fenêtre revient comme on l'a laissée, le salarié dans l'ordre de virement.
    await expect.poll(() => p.locator('#modal-root .modal').last().locator('h2').first().innerText(), { timeout: 10_000 }).toMatch(/^Payer les salaires/);
    expect(await p.locator('#modal-root .modal').last().locator('#ps-hors').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('un avoir négatif ne s\'émet pas : le refus vient avant la fenêtre d\'émission', async () => {
    const { jeton, ent } = await commerce();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Hôtel du Lac' } },
      { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', type: 'facture', number: '', date: aujourdhui, dueDate: aujourdhui, clientId: 'c1', subject: 'Rayonnages',
        status: 'brouillon', lines: [{ label: 'Pose', description: '', qty: 1, unit: '', unitPrice: 100, vatRate: 19 }, { label: 'Remise accordée', description: '', qty: 1, unit: '', unitPrice: -30, vatRate: 19 }],
        discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await p.getByRole('button', { name: 'Émettre la facture', exact: true }).click({ timeout: 20_000 });
    // (1.309.0) Ni signature ni envoi juste après : « Corriger par un avoir… » se clique tout de suite, et ce qui reste coché
    // s'ouvrirait 400 ms après l'émission, par-dessus (le rouge de 1.308.0 dans la recette d'une entreprise neuve).
    await p.locator('#modal-root #ok').waitFor();
    for (const c of await p.locator('#modal-root [data-apres]:checked').all()) await c.uncheck();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^FAC-\d{4}-\d{3}$/);
    await p.getByRole('button', { name: 'Corriger par un avoir…', exact: true }).click();
    const prix = p.locator('#lines [data-k=unitPrice]').first();
    await prix.waitFor({ timeout: 15_000 });
    await prix.fill('10');
    await prix.press('Tab');
    await p.getByRole('button', { name: 'Émettre l\'avoir', exact: true }).click();
    // Le refus dit le montant et la raison ; aucune fenêtre « Émettre l'avoir ? » ne s'ouvre, rien n'est numéroté.
    await expect.poll(() => p.locator('#toast').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toMatch(/^Cet avoir fait − ?23,800 DT hors timbre : un avoir rend de l'argent, son montant est positif\./);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(await p.locator('#view h1').first().innerText()).toMatch(/^Nouvel avoir/);
    // Deux phrases restent le temps de se lire : encore là après 5,5 s (un message court part à 4 s).
    await p.waitForTimeout(5500);
    expect(await p.locator('#toast').getAttribute('class')).toMatch(/\bshow\b/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('« Partir d\'une pièce existante » ne propose pas un ticket, et sa liste s\'ouvre en entier dans la fenêtre', async () => {
    const { jeton, ent } = await commerce();
    const devis = (id: string, n: number) => ({ collection: 'documents', cle: id, rang: n, revision: null, contenu: { id, type: 'devis', number: `DEV-2026-04${n}`, date: aujourdhui,
      validUntil: aujourdhui, clientId: 'c1', subject: `Lot ${n}`, status: 'accepté', lines: [{ label: 'Rayonnage', description: '', qty: n, unit: '', unitPrice: { '~n': '31.25' }, vatRate: 19 }],
      discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0 } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Hôtel du Lac' } },
      devis('d1', 1), devis('d2', 2), devis('d3', 3), devis('d4', 4),
      { collection: 'documents', cle: 't1', rang: 9, revision: null, contenu: { id: 't1', type: 'facture', ticket: true, number: '', date: aujourdhui, clientId: '', status: 'brouillon',
        lines: [{ label: 'Vis', description: '', qty: 1, unit: '', unitPrice: 15, vatRate: 19 }], discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/autres/livraison`);
    await p.getByRole('button', { name: 'Partir d\'une pièce existante', exact: true }).click({ timeout: 20_000 });
    const choix = p.locator('#modal-root [data-combo=depuis]');
    await choix.locator('.combo-btn').click();
    const items = choix.locator('.combo-it');
    await expect.poll(() => items.count()).toBe(4);
    expect((await items.allInnerTexts()).every((t) => /^DEV-2026-04\d — Devis — Hôtel du Lac — /.test(net(t)))).toBe(true);
    // Le premier et le dernier article se voient et se cliquent : la fenêtre ne coupe pas la liste ouverte. (1.276.0) La
    // liste s'ouvre vers le haut quand la place manque dessous : c'est alors le premier qui sortirait de la fenêtre.
    for (const bout of [items.first(), items.last()]) {
      expect(await bout.evaluate((el) => { const r = el.getBoundingClientRect(); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2)?.closest('.combo-it') === el; })).toBe(true);
    }
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
});
