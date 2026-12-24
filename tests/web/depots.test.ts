// Le stock par dépôt et les transferts, à la souris (brique 94 ; 14 § 3.2 ; web/v10/depots.txt) :
//   - les dépôts se nomment depuis la page Stock (le principal se renomme, un second s'ajoute) ;
//   - une réception entre dans le dépôt choisi ; la page de l'article dit son stock dépôt par dépôt ;
//   - « Transférer… » refuse ce que le dépôt n'a pas, puis fait passer la marchandise sans changer le total ;
//   - l'historique dit le dépôt de chaque mouvement, et la ligne d'une réception mène à la réception.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le stock par dépôt et les transferts, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-depots-'));
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const titre = (p: Page) => p.locator('#view h1').first().innerText().then(net);
  it('Nadia ouvre un second magasin, y reçoit du ciment, puis en transfère une partie', async () => {
    const email = `nadia-depots-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
    const aujourdhui = new Date().toISOString().slice(0, 10);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // 100 sacs au départ ; une commande de 60 sacs, et sa réception en préparation.
    const ligne = { label: 'Ciment gris 50 kg', qty: 60, unit: 'sac', unitPrice: { '~n': '17.25' }, vatRate: 19, itemId: 'ciment' };
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, tracked: true, initialQty: 100, initialCost: 17, initialDate: aujourdhui } },
      { collection: 'supplierOrders', cle: 'o1', rang: 0, revision: null, contenu: { id: 'o1', type: 'commandeFournisseur', number: 'BCF-2026-001', status: 'envoyée', date: aujourdhui, supplierId: 's1', currency: 'DT', lines: [ligne] } },
      { collection: 'receptions', cle: 'r1', rang: 0, revision: null, contenu: { id: 'r1', number: '', status: 'brouillon', date: aujourdhui, supplierId: 's1', orderId: 'o1', orderNumber: 'BCF-2026-001', currency: 'DT', lines: [{ ...ligne, ligneCommande: 0 }], createdAt: Date.now() } },
    ] });
    expect(ecrit.statut).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const parDepot = async () => net(await p.locator('#art-depots').innerText().catch(() => ''));

    // 1. Les dépôts : le principal devient « Magasin de Tunis », « Magasin de Sfax » s'ajoute.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Stock/);
    await plusTard(p);
    await p.locator('#st-depots').click();
    await p.locator('[data-dep="0"]').fill('Magasin de Tunis');
    await p.locator('#dep-add').click();
    await p.locator('[data-dep="1"]').fill('Magasin de Sfax');
    await p.locator('#dep-ok').click();
    await expect.poll(() => p.locator('#dep-ok').count()).toBe(0);

    // 2. La réception entre à Sfax.
    await p.evaluate(() => { location.hash = '#/reception/r1'; });
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Réception \(brouillon\)/);
    await p.locator('#rec-head select[name=depotId]').selectOption({ label: 'Magasin de Sfax' });
    await p.locator('#rec-valider').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Réception BR-/);

    // 3. L'article, dépôt par dépôt ; un transfert trop grand se refuse, puis 25 sacs passent de Sfax à Tunis.
    await p.evaluate(() => { location.hash = '#/article/ciment'; });
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Magasin de Tunis 100 sacs · Magasin de Sfax 60 sacs');
    await p.locator('#transfert').click();
    await p.locator('#tr-form select[name=de]').selectOption({ label: 'Magasin de Sfax' });
    await p.locator('#tr-form select[name=vers]').selectOption({ label: 'Magasin de Tunis' });
    await p.locator('#tr-form input[name=qty]').fill('75');
    await p.locator('#tr-ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/^Magasin de Sfax n'en a que 60 le \d\d\/\d\d\/\d{4} : on ne transfère pas ce qui n'y est pas\.$/);
    await p.locator('#tr-form input[name=qty]').fill('25');
    await p.locator('#tr-ok').click();
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Magasin de Tunis 125 sacs · Magasin de Sfax 35 sacs');
    const fiche = net(await p.locator('#view').innerText());
    expect(fiche).toMatch(/EN STOCK (I )?160 SACS/i);
    expect(fiche).toMatch(/Transfert entre dépôts depuis Magasin de Sfax — Magasin de Tunis \+25/);
    expect(fiche).toMatch(/Transfert entre dépôts vers Magasin de Tunis — Magasin de Sfax -25|Transfert entre dépôts vers Magasin de Tunis — Magasin de Sfax −25/);
    await plusTard(p);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'depots-1-article.png') });
    // Supprimer une moitié du transfert supprime le transfert entier : on revient à 100 et 60.
    await p.locator('#view tr', { hasText: 'vers Magasin de Tunis' }).locator('[data-rm]').click();
    await expect.poll(async () => net(await p.locator('#modal-root').innerText())).toContain('Supprimer ce transfert ? Ses deux mouvements (la sortie et l\'entrée) partent ensemble.');
    await p.locator('#modal-root .btn-danger, #modal-root .btn-primary').last().click();
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Magasin de Tunis 100 sacs · Magasin de Sfax 60 sacs');
    expect(net(await p.locator('#view').innerText())).not.toMatch(/Transfert entre dépôts/);
    // (1.387.64, ENTACHATS-4) L'inventaire compte UN dépôt : Sfax, 60 au théorique, 58 comptés ; Tunis ne bouge pas.
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.locator('#st-tabs button[data-tab="inventaire"]').click({ timeout: 15_000 });
    await p.locator('#inv-depot').selectOption({ label: 'Magasin de Sfax' });
    await expect.poll(async () => net(await p.locator('#st-body tr[data-ligne="ciment"]').innerText()), { timeout: 10_000 }).toContain('60');
    await p.locator('#st-body .inv-in[data-iid="ciment"]').fill('58');
    await p.locator('#inv-apply').click();
    await expect.poll(async () => net(await p.locator('#modal-root').innerText()), { timeout: 10_000 }).toContain('Dépôt compté : Magasin de Sfax. Les autres dépôts ne bougent pas.');
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await p.evaluate(() => { location.hash = '#/article/ciment'; });
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Magasin de Tunis 100 sacs · Magasin de Sfax 58 sacs');
    // (1.388.29, ENTACHATS-9) Transférer depuis la tête de Stock (l'article se choisit), puis lire l'état dépôt par dépôt.
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.locator('#st-transfert').click({ timeout: 15_000 });
    const tf = p.locator('#modal-root .modal').last();
    await expect.poll(() => tf.locator('h2').innerText().then(net), { timeout: 10_000 }).toBe('Transférer de la marchandise');
    await tf.locator('[data-combo=item0] .combo-btn').click();
    await tf.locator('.combo-it').filter({ hasText: 'Ciment gris 50 kg' }).first().click();
    await tf.locator('select[name=de]').selectOption({ label: 'Magasin de Sfax' });
    await tf.locator('select[name=vers]').selectOption({ label: 'Magasin de Tunis' });
    await tf.locator('input[name=qty0]').fill('8');
    await tf.locator('#tr-ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await p.locator('#st-tabs button[data-tab="etat"]').click();
    await p.locator('#st-depot').selectOption({ label: 'Magasin de Sfax' });
    await expect.poll(async () => net(await p.locator('#st-body tr[data-iid="ciment"]').innerText()), { timeout: 10_000 }).toContain('50');
    await p.locator('#st-depot').selectOption({ label: 'Magasin de Tunis' });
    await expect.poll(async () => net(await p.locator('#st-body tr[data-iid="ciment"]').innerText()), { timeout: 10_000 }).toContain('108');
    await p.evaluate(() => { location.hash = '#/article/ciment'; });
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Magasin de Tunis 108 sacs · Magasin de Sfax 50 sacs');
    // La ligne de la réception mène à la réception.
    const lienBR = p.locator('#view tr a', { hasText: /^BR-/ }).first();
    expect(await lienBR.getAttribute('href')).toBe('#/reception/r1');
    await lienBR.click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Réception BR-/);
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);

  // (1.390.402) La fenêtre « Dépôts… » réécrivait chaque dépôt avec son numéro et son nom : ce que sa fiche portait d'autre
  // (demain, la plaque d'un camion ou son chauffeur) disparaissait dès qu'un autre dépôt était renommé.
  it('renommer un dépôt garde le reste de sa fiche', async () => {
    const email = `nadia-depots-fiche-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'depots', cle: 'sfax', rang: 0, revision: null, contenu: { id: 'sfax', nom: 'Magasin de Sfax', adresse: 'Route de Tunis, km 4' } },
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, tracked: true, initialQty: 100, initialCost: 17, initialDate: new Date().toISOString().slice(0, 10) } },
    ] })).statut).toBe(200);
    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Stock/);
    await plusTard(p);
    await p.locator('#st-depots').click();
    expect(await p.locator('[data-dep="1"]').inputValue()).toBe('Magasin de Sfax');
    await p.locator('[data-dep="1"]').fill('Entrepôt de Sfax');
    await p.locator('#dep-add').click();
    await p.locator('[data-dep="2"]').fill('Dépôt de Gabès');
    await p.locator('#dep-ok').click();
    const depots = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .filter((o) => o.collection === 'depots').map((o) => [o.contenu.nom, o.contenu.adresse ?? null]);
    await expect.poll(depots, { timeout: 15_000 }).toEqual([['Entrepôt de Sfax', 'Route de Tunis, km 4'], ['Dépôt de Gabès', null]]);
    await cn.close();
  }, 120_000);

  it('Nadia range un achat à Sfax, puis vend depuis le dépôt qui a la marchandise ; l\'avoir y rentre', async () => {
    const email = `nadia-depots-pieces-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
    const aujourdhui = new Date().toISOString().slice(0, 10);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // Deux dépôts ; 20 sacs au principal ; un achat de 30 sacs pas encore rangé ; une facture de 25 sacs en brouillon.
    const ligne = { label: 'Ciment gris 50 kg', description: '', unit: 'sac', vatRate: 19, itemId: 'ciment' };
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'depots', cle: 'sfax', rang: 0, revision: null, contenu: { id: 'sfax', nom: 'Magasin de Sfax' } },
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Chantier Ennasr', address: 'Ennasr 2, Ariana' } },
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, tracked: true, initialQty: 20, initialCost: 17, initialDate: aujourdhui } },
      { collection: 'purchases', cle: 'p1', rang: 0, revision: null, contenu: { id: 'p1', kind: 'facture', number: 'F-8841', date: aujourdhui, supplierId: 's1', currency: 'DT', category: 'Achats de marchandises', fees: 0, withholdingRate: 0, createdAt: Date.now(),
        lines: [{ ...ligne, qty: 30, unitPrice: { '~n': '17.5' }, destination: 'stock' }] } },
      { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: aujourdhui, clientId: 'c1', createdAt: Date.now(),
        lines: [{ ...ligne, qty: 25, unitPrice: 25 }], discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [] } },
    ] });
    expect(ecrit.statut).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const parDepot = async () => net(await p.locator('#art-depots').innerText().catch(() => ''));
    const avertissement = async () => net(await p.locator('#modal-root .warn-box').innerText().catch(() => ''));

    // 1. L'achat entre à Sfax.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/p1/modifier`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/F-8841/);
    await plusTard(p);
    await p.locator('#b-head select[name=depotId]').selectOption({ label: 'Magasin de Sfax' });
    await p.locator('#save').click();
    await p.evaluate(() => { location.hash = '#/article/ciment'; });
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Dépôt principal 20 sacs · Magasin de Sfax 30 sacs');

    // (1.155.0) Sur la facture, le dépôt se change par son étiquette (la maquette) ; le champ reste dans `#f-head`.
    const choisirDepot = async (nom: string) => { await p.locator('[data-etq=depot]').click(); await p.locator('.ed-pop [data-dp]').filter({ hasText: nom }).first().click(); };
    // 2. La facture part du principal par défaut : il n'en a que 20, les autres en ont. Depuis Sfax, rien à dire.
    await p.evaluate(() => { location.hash = '#/doc/f1'; });
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^(Nouvelle facture|Facture)/);
    await plusTard(p);
    expect(await p.locator('#f-head select[name=depotId]').inputValue()).toBe('principal');
    await p.locator('#issue').click();
    await expect.poll(avertissement, { timeout: 10_000 }).toContain('Stock insuffisant sur « Ciment gris 50 kg » dans Dépôt principal : il en reste 20 sacs et cette pièce en sort 25. Les autres dépôts en ont assez (50 en tout) : choisis le bon dépôt, ou transfère d\'abord (page de l\'article → « Transférer… »).');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'depots-2-avertissement.png') });
    await p.locator('#modal-root [data-close]').first().click();
    await choisirDepot('Magasin de Sfax');
    await p.locator('#issue').click();
    await expect.poll(() => p.locator('#modal-root #ok').count(), { timeout: 10_000 }).toBe(1);
    expect(await avertissement()).not.toContain('Stock insuffisant');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^FAC-\d{4}-001/);
    await p.evaluate(() => { location.hash = '#/article/ciment'; });
    await expect.poll(parDepot, { timeout: 10_000 }).toBe('Par dépôt i : Dépôt principal 20 sacs · Magasin de Sfax 5 sacs');

    // 3. L'avoir de cette facture rentre la marchandise à Sfax, d'où elle était sortie.
    await p.evaluate(() => { location.hash = '#/doc/f1'; });
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^FAC-/);
    await plusTard(p);
    // (1.155.0) Une fenêtre ouverte juste après l'émission (la signature) se referme ; « Créer un avoir » est dans le ⋯.
    await p.waitForTimeout(900);
    for (let i = 0; i < 3 && await p.locator('#modal-root .modal-bg').count(); i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(200); }
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /^Créer un avoir/ }).click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Nouvel avoir/);
    expect(await p.locator('#f-head select[name=depotId] option:checked').textContent()).toBe('Magasin de Sfax');
    // Le dépôt se change à la main, par son étiquette.
    await choisirDepot('Dépôt principal');
    expect(await p.locator('#f-head select[name=depotId]').inputValue()).toBe('principal');
    // (1.155.0) Un avoir né de sa facture la garde (la maquette ne la rechoisit pas) : la règle « la facture choisie
    // donne son dépôt » se vérifie sur un avoir neuf, dont on choisit la facture.
    await p.evaluate(() => { location.hash = '#/doc/new/avoir'; });
    const quitter = p.getByRole('button', { name: 'Quitter sans enregistrer', exact: true });
    await quitter.click({ timeout: 3_000 }).catch(() => undefined);
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Nouvel avoir/);
    await plusTard(p);
    await p.locator('[data-combo=creditOf] .combo-btn').click();
    await p.locator('[data-combo=creditOf] .combo-q').fill('FAC');
    await p.locator('[data-combo=creditOf] .combo-list [role=option]').first().click();
    expect(await p.locator('#f-head select[name=depotId] option:checked').textContent()).toBe('Magasin de Sfax');
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);
});
