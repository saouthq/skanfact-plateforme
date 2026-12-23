// Le premier article, créé depuis une caisse vide (vu sur le serveur d'essai le 05/10/2026 : « + Nouvel article » ouvrait
// une fiche « Nouvelle prestation », à un commerçant qui vend des marchandises). Hichem le crée au clavier, son prix tapé
// avec la virgule, dans un navigateur réglé en anglais : la fiche dit « Nouvel article », et l'article arrive dans la
// caisse à son prix toutes taxes comprises.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le premier article de la caisse', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-premier-article-'));
  beforeAll(async () => {
    fs.mkdirSync(PHOTOS, { recursive: true });
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch({ args: ['--lang=en-US'] });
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
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();

  it('« + Nouvel article » ouvre « Nouvel article » ; tapé « 12,500 » HT, il arrive dans la caisse à 14,875 DT', async () => {
    const email = `hichem-article-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hichem', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie El Amen' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // La caisse ouverte sur ce poste (la caisse tactile : fermée, elle ne montre pas ses articles, elle s'ouvre d'abord).
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    const nouvel = p.locator('#cs-new-art');
    await nouvel.waitFor({ timeout: 20_000 });
    for (const b of await p.getByRole('button', { name: 'Plus tard', exact: true }).all()) await b.click().catch(() => undefined);
    await nouvel.click();
    await expect.poll(() => p.locator('#modal-root h2').first().innerText().then(net)).toBe('Nouvel article');
    await p.locator('#modal-root [name=label]').fill('Piles AA (lot de 4)');
    await p.locator('#modal-root [name=unitPrice]').click();
    await p.keyboard.press('Control+A');
    await p.keyboard.type('12,500');
    await p.locator('#modal-root').getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const tuile = p.locator('#cs-articles .cs-art', { hasText: 'Piles AA (lot de 4)' });
    await expect.poll(() => tuile.locator('.cs-art-prix').innerText().then(net), { timeout: 10_000 }).toBe('14,875 DT');
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);

  // Le prix de l'étiquette (vu sur le serveur d'essai le 05/10/2026 : 4,200 HT tapé arrivait à 4,998 DT en caisse, jamais
  // aux 5,000 de l'étiquette) : la fiche se remplit aussi par son prix TTC, qui donne le HT qui y retombe exactement.
  it('le prix TTC de l\'étiquette donne le HT ; la TVA changée ne bouge pas l\'étiquette ; la caisse affiche 5,000 DT', async () => {
    const email = `hichem-ttc-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hichem', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie El Amen' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // La caisse ouverte sur ce poste (la caisse tactile : fermée, elle ne montre pas ses articles, elle s'ouvre d'abord).
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await p.locator('#cs-new-art').waitFor({ timeout: 20_000 });
    for (const b of await p.getByRole('button', { name: 'Plus tard', exact: true }).all()) await b.click().catch(() => undefined);
    await p.locator('#cs-new-art').click();
    const fiche = p.locator('#modal-root');
    await fiche.locator('[name=label]').fill('Piles AA (lot de 4)');
    // La phrase de marge ne parle pas de « prestation » à qui vend des marchandises.
    expect(net(await fiche.locator('#marge-hint').innerText())).toBe('Sans coût de revient, la marge ne pourra pas se calculer.');
    const ht = fiche.locator('[name=unitPrice]'), ttc = fiche.locator('#cat-ttc'), tva = fiche.locator('select[name=vatRate]');
    // (1.356.9) Les cases de montant s'écrivent en français (« 4,998 ») : on les relit comme l'application.
    const lu = (v: string) => Number(v.replace(/[\s\u00a0]/g, '').replace(',', '.'));
    // 5,000 TTC à 19 % : 4,202 HT (4,202 + 0,798 = 5,000).
    await ttc.click();
    await p.keyboard.type('5');
    await expect.poll(() => ht.inputValue()).toBe('4,202');
    // La TVA change : l'étiquette tapée tient, le HT suit.
    await tva.selectOption('7');
    await expect.poll(() => ht.inputValue()).toBe('4,673');
    expect(lu(await ttc.inputValue())).toBe(5);
    await tva.selectOption('19');
    await expect.poll(() => ht.inputValue()).toBe('4,202');
    // Le HT tapé : le TTC le suit, au millime de la caisse (4,200 HT : 4,998 TTC).
    await ht.click();
    await p.keyboard.press('Control+A');
    await p.keyboard.type('4,2');
    await expect.poll(async () => lu(await ttc.inputValue())).toBe(4.998);
    // Un prix TTC qu'aucun HT au millime n'atteint à 19 % (5,001) : la case le garde (1.390.386), et la fiche dit les deux prix,
    // celui de la caisse et celui d'une facture.
    await ttc.click();
    await p.keyboard.press('Control+A');
    await p.keyboard.type('5,001');
    await ttc.press('Tab');
    await expect.poll(async () => net(await fiche.locator('#cat-ttc-ecart').innerText().catch(() => '')), { timeout: 5_000 })
      .toBe('À la caisse : 5,001 DT, exactement. Sur une facture, une unité fait 5,002 DT : le prix hors taxe s\'y écrit au millime (4,203).');
    expect(await ttc.inputValue()).toBe('5,001');
    expect(await ht.inputValue()).toBe('4,203');
    // Le prix de l'étiquette, enfin : 5,000.
    await ttc.click();
    await p.keyboard.press('Control+A');
    await p.keyboard.type('5');
    await expect.poll(() => ht.inputValue()).toBe('4,202');
    expect(await fiche.locator('#cat-ttc-ecart').count()).toBe(0);
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const tuile = p.locator('#cs-articles .cs-art', { hasText: 'Piles AA (lot de 4)' });
    await expect.poll(() => tuile.locator('.cs-art-prix').innerText().then(net), { timeout: 10_000 }).toBe('5,000 DT');
    // Le prix TTC tapé reste sur l'article, à côté de son HT (1.390.386).
    const lireArticle = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === 'catalog' && o.contenu.label === 'Piles AA (lot de 4)')?.contenu ?? {});
    await expect.poll(async () => (await lireArticle()).unitPrice, { timeout: 10_000 }).toEqual({ '~n': '4.202' });
    const article = await lireArticle();
    expect(article.vatRate).toBe(19);
    expect(article.prixEtiquette).toBe(5);
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);

  // (1.390.386, S1) Une ceinture à 49 DT : 41,176 hors taxe donne 48,999, 41,177 donne 49,001. Salma ne pouvait ni l'étiqueter ni la
  // vendre à 49, et la cliente qui donnait ses 49 DT s'entendait réclamer (ou rendre) un millime.
  it('un article tapé 49 DT TTC se rouvre à 49, se vend 49 sur la tuile, le ticket et le paiement, et deux font 98 sur une facture tapée TTC', async () => {
    const email = `salma-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Salma', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Boutique Salma' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'clients', cle: 'mouna', rang: 0, revision: null, contenu: { id: 'mouna', name: 'Mouna', address: 'Sfax' } },
      { collection: 'catalog', cle: 'cei', rang: 0, revision: null, contenu: { id: 'cei', label: 'Ceinture', unit: 'u', unitPrice: 1, vatRate: 19 } },
    ] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);
    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const plusTard = async () => { for (const b of await p.getByRole('button', { name: 'Plus tard', exact: true }).all()) await b.click().catch(() => undefined); };
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    const ouvrirFiche = async () => { await p.locator('#view table.list tbody tr', { hasText: 'Ceinture' }).first().click({ timeout: 20_000 }); await p.locator('#cat-ttc').waitFor({ timeout: 10_000 }); };
    await ouvrirFiche();
    await plusTard();
    await p.locator('#cat-ttc').click();
    await p.keyboard.press('Control+A');
    await p.keyboard.type('49');
    await p.keyboard.press('Tab');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'etiquette-1-fiche.png') });
    await p.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    // Rouverte, la fiche redit 49 ; un autre champ enregistré ne la fait pas glisser.
    await ouvrirFiche();
    expect(await p.locator('#cat-ttc').inputValue()).toBe('49,000');
    expect(net(await p.locator('#cat-ttc-ecart').innerText())).toBe('À la caisse : 49,000 DT, exactement. Sur une facture, une unité fait 48,999 DT : le prix hors taxe s\'y écrit au millime (41,176).');
    await p.locator('#kf [name=description]').fill('Cuir noir');
    await p.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    const surLeServeur = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[]).find((o) => o.collection === 'catalog')?.contenu;
    await expect.poll(surLeServeur, { timeout: 10_000 }).toMatchObject({ description: 'Cuir noir', unitPrice: { '~n': '41.176' }, prixEtiquette: 49 });

    // La caisse : la tuile, la ligne, le total, et 49 DT donnés suffisent.
    await p.evaluate(() => { location.hash = '#/caisse'; });
    const tuile = p.locator('#cs-articles .cs-art', { hasText: 'Ceinture' });
    await tuile.waitFor({ timeout: 10_000 });
    await plusTard();
    expect(net(await tuile.locator('.cs-art-prix').innerText())).toBe('49,000 DT');
    await tuile.click();
    expect(net(await p.locator('#cs-total').innerText())).toBe('49,000 DT');
    await p.locator('#cs-encaisser').click();
    for (const k of ['4', '9']) await p.locator(`#cs-pave [data-touche="${k}"]`).click();
    await expect.poll(async () => net(await p.locator('#cs-valider').innerText())).toBe('Valider 49,000 DT');
    await p.locator('#cs-valider').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ticket TIC-\d{4}-001 encaissé/);

    // Une facture tapée en « P.U. TTC » pose l'étiquette : deux ceintures font 98,000 (97,999 au hors taxe du catalogue).
    await p.evaluate(() => { location.hash = '#/doc/new/facture'; });
    await p.locator('.ed-seg [data-prix=ttc]').click({ timeout: 10_000 });
    await p.locator('#ed-ajout').fill('Ceinture');
    await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines input[data-k=puTtc]').first().waitFor({ timeout: 5_000 });
    expect(Number(await p.locator('#lines input[data-k=puTtc]').first().inputValue())).toBe(49);
    await p.locator('#lines input[data-k=qty]').first().fill('2');
    // Les deux ceintures (98,000) et le timbre (1,000).
    await expect.poll(async () => net(await p.locator('#totals').innerText()), { timeout: 5_000 }).toContain('99,000');
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);

  // (1.356.0) « + Créer cet article », depuis une recherche qui ne trouve rien (vu à la souris le 11/11/2026, la boulangerie
  // de Sarra) : la fiche s'ouvrait « Modifier la prestation », avec « Supprimer » ; le croissant enregistré entrait dans le
  // ticket mais jamais au catalogue (à recréer le lendemain) ; la nature proposée était « Une prestation · compte 706 » ; et
  // le HT recalculé s'écrivait « 0.2 » à côté de « 0.200 ».
  const PS13560 = '« + Créer cet article » : une création, rangée au catalogue, une marchandise au comptoir, le HT à trois décimales';
  it(PS13560, async () => {
    const email = `hichem-creer-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hichem', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie El Amen' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // Une baguette déjà au catalogue (la boulangerie n'est pas neuve) : la caisse montre sa recherche. Vide, elle ne montre que
    // « + Nouvel article » (ni recherche ni filtres au-dessus du vide).
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'catalog', cle: 'baguette', rang: 0, revision: null,
      contenu: { id: 'baguette', label: 'Baguette', unitPrice: 1, vatRate: 0, unit: '' } }] })).statut).toBe(200);
    // La caisse ouverte sur ce poste (la caisse tactile : fermée, elle ne montre pas ses articles, elle s'ouvre d'abord).
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    const recherche = p.locator('#cs-scan');
    await recherche.waitFor({ timeout: 20_000 });
    for (const b of await p.getByRole('button', { name: 'Plus tard', exact: true }).all()) await b.click().catch(() => undefined);
    await recherche.fill('Croissant');
    await p.locator('#cs-creer-art').click();
    const fiche = p.locator('#modal-root');
    await expect.poll(() => fiche.locator('h2').first().innerText().then(net)).toBe('Nouvel article');
    expect(await fiche.locator('#del-cat').count()).toBe(0);
    expect(await fiche.locator('[name=label]').inputValue()).toBe('Croissant');
    // Au comptoir, sans métier dit : une marchandise (707), jamais une prestation.
    expect(await fiche.locator('select[name=nature]').inputValue()).toBe('marchandises');
    // 1 DT TTC, puis la TVA à 0 % : le HT s'écrit « 1.000 », pas « 1 ».
    await fiche.locator('#cat-ttc').click();
    await p.keyboard.type('1');
    await expect.poll(() => fiche.locator('[name=unitPrice]').inputValue()).toBe('0,840');
    await fiche.locator('select[name=vatRate]').selectOption('0');
    await expect.poll(() => fiche.locator('[name=unitPrice]').inputValue()).toBe('1,000');
    // « Suivi en stock » coché puis décoché : la proposition du comptoir revient, pas une prestation.
    await fiche.locator('input[name=tracked]').check();
    await fiche.locator('input[name=tracked]').uncheck();
    expect(await fiche.locator('select[name=nature]').inputValue()).toBe('marchandises');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    // Il entre dans le ticket ET au catalogue : sa tuile est là, et le dossier le porte.
    await expect.poll(() => p.locator('#cs-articles .cs-art', { hasText: 'Croissant' }).count(), { timeout: 10_000 }).toBe(1);
    const lireArticle = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === 'catalog' && o.contenu.label === 'Croissant')?.contenu ?? null);
    await expect.poll(async () => (await lireArticle())?.nature ?? null, { timeout: 10_000 }).toBe('marchandises');
    // La même boulangerie, depuis son Catalogue : une fiche neuve y reste une prestation (706), sans métier dit ; « Suivi en
    // stock » propose la marchandise, et décoché, la prestation revient.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await p.locator('#new').click();
    const autre = p.locator('#modal-root .modal').last();
    await autre.locator('input[name=label]').fill('Gâteau sur commande');
    expect(await autre.locator('select[name=nature]').inputValue()).toBe('services');
    await autre.locator('input[name=tracked]').check();
    await expect.poll(() => autre.locator('select[name=nature]').inputValue()).toBe('marchandises');
    await autre.locator('input[name=tracked]').uncheck();
    await expect.poll(() => autre.locator('select[name=nature]').inputValue()).toBe('services');
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);
});
