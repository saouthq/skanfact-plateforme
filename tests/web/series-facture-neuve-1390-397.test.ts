// Les numéros de série choisis sur une facture jamais rouverte (1.390.397 ; signalé par Skander le 23/12/2026), à la souris :
//   - « Attribuer » laisse sur la facture en cours, à son adresse, avec son numéro choisi ; avant, une facture neuve et vide ;
//   - sans client, on le dit avant de choisir, et aucun numéro n'est pris ;
//   - tant qu'elle est en brouillon, l'accueil ne parle pas d'écart avec le stock ; supprimée, elle rend son numéro, et « Annuler »
//     le lui remet.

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

describe('les numéros de série d\'une facture neuve, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-series-'));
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
  const compte = async (qui: string) => {
    const email = `${qui}-series-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Samia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    return { email, jeton };
  };
  type Changement = { collection: string; cle: string; rang: number; revision: null; contenu: Record<string, unknown> };
  const decor = async (qui: string, plus: Changement[] = [], role = '') => {
    const { jeton } = await compte(qui);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Informatique Ben Yedder' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const numero = (n: string) => ({ collection: 'serials', cle: n, rang: 0, revision: null, contenu: { id: n, itemId: 'pc', serial: n, inDate: '2026-12-01', status: 'stock', outDocId: '', outDate: '', clientId: '', warrantyMonths: 0 } });
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Lycée Ibn Rachiq', address: 'Avenue Habib Bourguiba, Ezzahra' } },
      { collection: 'clients', cle: 'c2', rang: 0, revision: null, contenu: { id: 'c2', name: 'Clinique El Yosr' } }, // le seul client d'un dossier est déjà pris
      { collection: 'catalog', cle: 'pc', rang: 0, revision: null, contenu: { id: 'pc', label: 'Ordinateur portable', unit: 'unité', unitPrice: 2150, vatRate: 19, tracked: true, serialized: true, warrantyMonths: 12,
        initialQty: 2, initialCost: 1700, initialDate: '2026-12-01' } },
      numero('PC-7F31'), numero('PC-7F32'), ...plus,
    ] });
    expect(ecrit.statut, JSON.stringify(ecrit.corps)).toBe(200);
    // Un autre rôle que le propriétaire : il est invité, et c'est lui qui ouvre l'écran.
    const autre = role ? await compte(`${qui}-${role}`) : null;
    if (autre) {
      const invitation = String((await api('POST', `/entreprises/${ent}/invitations`, jeton, { email: autre.email, roles: [role] })).corps.jeton);
      expect((await api('POST', '/invitations/accepter', autre.jeton, { jeton: invitation })).statut).toBe(200);
    }

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, autre?.jeton ?? jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const series = async () => net(await p.locator('#lines .ed-series').first().innerText().catch(() => ''));
    const adresse = () => p.evaluate(() => location.hash);
    const vue = async () => net(await p.locator('#view').innerText());
    const aller = async (h: string) => { await p.evaluate((x) => { location.hash = x; }, h); };
    const auServeur = async () => JSON.stringify((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps);
    const ecart = async () => { await aller('#/dashboard'); await p.locator('#a-bonjour').waitFor({ timeout: 10_000 }); return /ne collent pas au stock/.test(await vue()); };
    const ligneDuPortable = async () => {
      await p.locator('#ed-ajout').fill('Ordinateur');
      await p.locator('[data-aj]').filter({ hasText: 'Ordinateur portable' }).first().click();
      await expect.poll(series, { timeout: 10_000 }).toMatch(/sur 1/);
    };
    const pour = async (nom: string) => { await p.locator('#ed-pq-q').fill(nom); await p.locator('#ed-pq-liste [role=option][data-cl]').filter({ hasText: nom }).first().click(); };
    const choisir = async (numeros: string[]) => {
      await p.getByRole('button', { name: /^(Choisir|Changer)/ }).filter({ hasText: '…' }).first().click();
      for (const n of numeros) await p.locator(`#modal-root [data-pick="${n}"]`).check();
      await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
      await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 5_000 }).toBe(0);
    };
    return { p, cn, ent, jeton, sien: autre?.jeton ?? jeton, erreurs, series, adresse, vue, auServeur, ecart, aller, ligneDuPortable, pour, choisir };
  };
  it('Inès choisit le numéro d\'un portable sur une facture neuve, et reste dessus', async () => {
    const { p, ent, erreurs, series, adresse, vue, auServeur, ecart } = await decor('ines');

    // Une facture neuve, l'article d'abord : sans client, choisir le numéro dit ce qui manque et ne prend rien.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/facture`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Nouvelle facture/);
    await plusTard(p);
    await p.locator('#ed-ajout').fill('Ordinateur');
    await p.locator('[data-aj]').filter({ hasText: 'Ordinateur portable' }).first().click();
    await expect.poll(series, { timeout: 10_000 }).toMatch(/0 choisi sur 1 Choisir celui qui manque/);
    await p.getByRole('button', { name: 'Choisir celui qui manque…', exact: true }).click();
    await expect.poll(() => p.locator('body').innerText(), { timeout: 5_000 }).toContain('Choisis un client');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);

    // Le client choisi, puis le numéro tout de suite : la page reste sur CETTE facture.
    await p.locator('#ed-pq-q').fill('Lycée');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    await p.getByRole('button', { name: 'Choisir celui qui manque…', exact: true }).click();
    await p.locator('#modal-root [data-pick="PC-7F31"]').check();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-1-choix.png') });
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(adresse, { timeout: 10_000 }).toMatch(/^#\/doc\/(?!new)[\w-]+$/);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/1 choisi sur 1 PC-7F31 Changer…/);
    expect(await vue()).toContain('Lycée Ibn Rachiq');
    expect(await vue()).not.toContain('t\'attend en brouillon');
    await p.waitForTimeout(800);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-2-facture.png') });
    const facture = await adresse();

    // Elle est au serveur avec son numéro : la page rechargée la montre telle quelle.
    await p.waitForTimeout(1_500);
    await p.reload();
    await expect.poll(series, { timeout: 20_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    expect(await adresse()).toBe(facture);
    expect(await auServeur()).toContain('PC-7F31');
    await plusTard(p);

    // Une quantité changée puis « Choisir » dans la foulée : la page garde le changement.
    // La garde automatique (1,5 s après la dernière frappe) n'a pas encore eu lieu : on la retient le temps du geste.
    await p.evaluate(() => { const st = window.setTimeout; window.setTimeout = ((f: () => void, d?: number) => st(f, d === 1500 ? 600_000 : d)) as unknown as typeof window.setTimeout; });
    await p.locator('#lines [data-k=qty]').first().fill('2');
    await p.getByRole('button', { name: /^Choisir/ }).first().click();
    await expect.poll(async () => net(await p.locator('#sa-body').innerText()), { timeout: 5_000 }).toContain('2 unités sur ce document');
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(series, { timeout: 10_000 }).toMatch(/2 choisis sur 2/);
    expect(await adresse()).toBe(facture);

    // En brouillon, rien n'est sorti : l'accueil et la page Stock ne parlent pas d'écart.
    expect(await ecart()).toBe(false);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-3-accueil.png') });

    // Supprimé, le brouillon rend ses numéros : toujours aucun écart, et ils se proposent de nouveau.
    await p.evaluate((h) => { location.hash = h; }, facture);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/2 choisis sur 2/);
    await plusTard(p);
    const supprimer = async () => {
      await p.locator('#more-btn').click();
      await p.getByRole('menuitem', { name: /^Supprimer le brouillon/ }).click();
      await p.locator('#modal-root').getByRole('button', { name: 'Supprimer', exact: true }).click();
      await expect.poll(adresse, { timeout: 10_000 }).not.toBe(facture);
    };
    // Supprimé par erreur puis « Annuler » (UE26) : il revient avec ses deux numéros.
    // Chaque étape arrive au serveur avant la suivante : il range les numéros lui aussi, et sa réponse, en retard, corrigerait la page pendant la seconde suppression.
    const auRayon = async () => (await admin.query<{ s: string }>(`select contenu->>'status' s from socle.dossier_v10 where entreprise = $1 and collection = 'serials' order by cle`, [ent])).rows.map((x) => x.s);
    await supprimer();
    await expect.poll(auRayon, { timeout: 10_000 }).toEqual(['stock', 'stock']);
    await p.locator('#toast').getByRole('button', { name: 'Annuler', exact: true }).click();
    await p.evaluate((h) => { location.hash = h; }, facture);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/2 choisis sur 2/);
    await plusTard(p);
    await expect.poll(auRayon, { timeout: 10_000 }).toEqual(['vendu', 'vendu']);
    // Le serveur remet lui aussi les numéros au rayon, et sa réponse corrige la page : on la retient, pour lire ce que la page range seule (hors ligne, elle est seule).
    let repondre = () => { /* posé juste après */ };
    const retenue = new Promise<void>((ok) => { repondre = ok; });
    await p.route(/\/dossier-v10$/, async (r) => { if (r.request().method() === 'POST') await retenue; await r.continue(); });
    await supprimer();
    expect(await ecart()).toBe(false);
    repondre();
    await expect.poll(auRayon, { timeout: 10_000 }).toEqual(['stock', 'stock']);
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.locator('#st-tabs button[data-tab="series"]').click({ timeout: 15_000 });
    await expect.poll(async () => (net(await p.locator('#st-body').innerText()).match(/En stock/g) ?? []).length, { timeout: 10_000 }).toBeGreaterThanOrEqual(2);
    expect(net(await p.locator('#st-body table').innerText())).not.toContain('Chez le client');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(1.390.398) une fiche créée pendant une facture neuve ne la vide pas, et le numéro suit le client qui change', async () => {
    const { p, ent, erreurs, series, adresse, vue, ligneDuPortable, pour, choisir } = await decor('hela');
    const numero = async () => (await admin.query<{ c: Record<string, string> }>('select contenu c from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3', [ent, 'serials', 'PC-7F31'])).rows[0]?.c;
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/facture`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Nouvelle facture/);
    await plusTard(p);
    await ligneDuPortable();
    // Le client n'existe pas encore : « Créer › Client », comme on le fait. La ligne reste, le client se propose.
    await p.locator('#b-creer').click();
    await p.locator('.sb-creer [role=menuitem]').filter({ hasText: /^Client/ }).click();
    await p.locator('#modal-root input[name=name]').fill('Hôtel Dar Zaghouan');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await p.waitForTimeout(400);
    expect(await series()).toMatch(/0 choisi sur 1/);
    await pour('Hôtel Dar Zaghouan');
    await choisir(['PC-7F31']);
    await expect.poll(adresse, { timeout: 10_000 }).toMatch(/^#\/doc\/(?!new)/);
    await expect.poll(async () => (await numero())?.status, { timeout: 10_000 }).toBe('vendu');
    // Finalement, c'est pour la clinique : l'appareil et sa garantie la suivent.
    await plusTard(p);
    await p.getByRole('button', { name: 'Changer', exact: true }).first().click();
    await pour('Clinique');
    await expect.poll(async () => (await numero())?.clientId, { timeout: 15_000 }).toBe('c2');
    // Un second numéro pour une seule unité : dit avant d'émettre.
    await choisir(['PC-7F32']);
    await expect.poll(vue, { timeout: 10_000 }).toContain('2 numéros de série choisis pour 1 unité, retire ce qui est de trop');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-4-de-trop.png') });
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(1.390.398) la facture tirée d\'un bon tient son numéro, et le bon supprimé le lui laisse', async () => {
    const ligne = { label: 'Ordinateur portable', itemId: 'pc', unit: 'unité', qty: 1, unitPrice: 2150, vatRate: 19 };
    const piece = (id: string, contenu: Record<string, unknown>) => ({ collection: 'documents', cle: id, rang: 0, revision: null, contenu: { id, date: '2026-12-10', clientId: 'c1', createdAt: Date.now(), payments: [], discountRate: 0, withholdingRate: 0, applyStamp: true, ...contenu } });
    const { p, ent, erreurs, series, adresse, vue, aller, ecart } = await decor('nour', [
      piece('b1', { type: 'livraison', status: 'livré', number: 'BL-2026-001', lines: [ligne] }),
      piece('f1', { type: 'facture', status: 'brouillon', number: '', fromDocType: 'livraison', fromDocId: 'b1', fromDocNumber: 'BL-2026-001', lines: [{ ...ligne, fromBon: 'BL-2026-001' }] }),
    ]);
    await admin.query(`update socle.dossier_v10 set contenu = contenu || $3::jsonb where entreprise = $1 and collection = 'serials' and cle = $2`, [ent, 'PC-7F31', JSON.stringify({ status: 'vendu', outDocId: 'b1', outDate: '2026-12-10', clientId: 'c1' })]);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await expect.poll(series, { timeout: 20_000 }).toBe('Numéros de série · 1 choisi sur 1, avec le bon de livraison PC-7F31');
    await plusTard(p);
    expect(await vue()).not.toContain('de série à choisir');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-5-du-bon.png') });
    await aller('#/doc/b1');
    await expect.poll(() => titre(p), { timeout: 10_000 }).toContain('BL-2026-001');
    await plusTard(p);
    const porteur = async () => (await admin.query<{ d: string }>(`select contenu ->> 'outDocId' d from socle.dossier_v10 where entreprise = $1 and collection = 'serials' and cle = 'PC-7F31'`, [ent])).rows[0]?.d;
    const supprimer = async () => {
      if (await p.locator('#more-btn').count()) await p.locator('#more-btn').click();
      await p.getByRole('menuitem', { name: /^Supprimer/ }).or(p.locator('#del:visible')).first().click();
      await p.locator('#modal-root').getByRole('button', { name: 'Supprimer', exact: true }).click();
      await expect.poll(adresse, { timeout: 10_000 }).not.toBe('#/doc/b1');
      await expect.poll(porteur, { timeout: 10_000 }).toBe('f1');
    };
    await supprimer();
    // « Annuler » (UE26) : le bon revient avec son numéro, et la facture ne le tient plus que par lui.
    await p.locator('#toast').getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect.poll(porteur, { timeout: 10_000 }).toBe('b1');
    await aller('#/doc/f1');
    await expect.poll(series, { timeout: 10_000 }).toBe('Numéros de série · 1 choisi sur 1, avec le bon de livraison PC-7F31');
    await aller('#/doc/b1');
    await expect.poll(() => titre(p), { timeout: 10_000 }).toContain('BL-2026-001');
    await plusTard(p);
    await supprimer();
    expect(typeof await ecart()).toBe('boolean');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(1.390.398) un devis neuf envoyé par WhatsApp s\'enregistre d\'abord et reste à l\'écran', async () => {
    const { p, ent, erreurs, adresse, vue, pour } = await decor('sami');
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/devis`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Nouveau devis/);
    await plusTard(p);
    await pour('Lycée');
    await p.locator('#ed-ajout').fill('Ordinateur');
    await p.locator('[data-aj]').filter({ hasText: 'Ordinateur portable' }).first().click();
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /WhatsApp/ }).first().click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal h2').first().innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Envoyer le devis DEV-\d{4}-001$/);
    // Le même titre pour les trois envois (UE25) ; WhatsApp est choisi.
    expect(net(await p.locator('#modal-root [data-canal].on').innerText())).toBe('WhatsApp');
    expect(await adresse()).toMatch(/^#\/doc\/(?!new)/);
    await p.locator('#modal-root').getByRole('button', { name: 'Annuler', exact: true }).click();
    expect(await vue()).toContain('Lycée Ibn Rachiq');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(1.390.399) un commercial choisit le numéro de ce qu\'il vend ; émise, sa facture garde le sien', async () => {
    const { p, ent, erreurs, series, vue, aller, ligneDuPortable, pour, choisir } = await decor('leila', [], 'commercial');
    const numero = async (n: string) => (await admin.query<{ c: Record<string, unknown> }>('select contenu c from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3', [ent, 'serials', n])).rows[0]?.c;
    const messages = async () => net(await p.locator('body').innerText());
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/new/facture`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toMatch(/^Nouvelle facture/);
    await plusTard(p);
    await ligneDuPortable();
    await pour('Lycée');
    await expect.poll(vue, { timeout: 10_000 }).toMatch(/1 numéro de série à choisir(?!, par le propriétaire)/);
    await choisir(['PC-7F31']);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/1 choisi sur 1 PC-7F31 Changer…/);
    // Au serveur, avec le client, la date et la garantie de l'article.
    await expect.poll(async () => (await numero('PC-7F31'))?.status, { timeout: 10_000 }).toBe('vendu');
    expect(await numero('PC-7F31')).toMatchObject({ clientId: 'c1', warrantyMonths: 12, serial: 'PC-7F31' });
    // Il se ravise, puis le brouillon part : chaque fois, l'unité laissée revient en stock.
    await p.getByRole('button', { name: /^Changer…/ }).first().click();
    await p.locator('#modal-root [data-pick="PC-7F31"]').uncheck();
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(async () => [(await numero('PC-7F31'))?.status, (await numero('PC-7F32'))?.status], { timeout: 10_000 }).toEqual(['stock', 'vendu']);
    const brouillon = await p.evaluate(() => location.hash);
    const supprimer = async () => {
      await plusTard(p);
      await p.locator('#more-btn').click();
      await p.getByRole('menuitem', { name: /^Supprimer le brouillon/ }).click();
      await p.locator('#modal-root').getByRole('button', { name: 'Supprimer', exact: true }).click();
    };
    await supprimer();
    await expect.poll(async () => (await numero('PC-7F32'))?.status, { timeout: 10_000 }).toBe('stock');
    expect(await messages()).not.toContain('reste réservé');
    // « Annuler » vaut pour lui aussi (UE26) : la facture et son numéro repartent ensemble au serveur, qui les accepte.
    await p.locator('#toast').getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect.poll(async () => (await numero('PC-7F32'))?.outDocId, { timeout: 10_000 }).toBe(brouillon.slice('#/doc/'.length));
    await aller(brouillon);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/1 choisi sur 1 PC-7F32/);
    // L'autre appareil est mis sur cette facture depuis une page que celle-ci n'a pas relue. Supprimée, la pièce rend les deux au
    // serveur, la page l'apprend (`remis`) sans que rien prenne la place d'« Annuler », et l'annulation repart de là, sans conflit.
    await admin.query(`update socle.dossier_v10 set contenu = contenu || $3::jsonb, revision = revision + 1 where entreprise = $1 and collection = 'serials' and cle = $2`,
      [ent, 'PC-7F31', JSON.stringify({ status: 'vendu', outDocId: brouillon.slice('#/doc/'.length), outDate: '2026-12-10', clientId: 'c1' })]);
    const etats = async () => [(await numero('PC-7F31'))?.status, (await numero('PC-7F32'))?.status];
    await supprimer();
    await expect.poll(etats, { timeout: 10_000 }).toEqual(['stock', 'stock']);
    await p.waitForTimeout(800);
    expect(net(await p.locator('#toast').innerText())).toBe('Brouillon de Lycée Ibn Rachiq supprimé Annuler');
    await p.locator('#toast').getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect.poll(etats, { timeout: 10_000 }).toEqual(['stock', 'vendu']);
    await aller(brouillon);
    await expect.poll(series, { timeout: 10_000 }).toMatch(/1 choisi sur 1 PC-7F32/);
    await p.getByRole('button', { name: /^Changer…/ }).first().click();
    await p.locator('#modal-root [data-pick="PC-7F32"]').uncheck();
    await p.locator('#modal-root [data-pick="PC-7F31"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(etats, { timeout: 10_000 }).toEqual(['vendu', 'stock']);
    await supprimer();
    await expect.poll(etats, { timeout: 10_000 }).toEqual(['stock', 'stock']);

    // Une facture émise avec un numéro sur deux : il ajoute celui qui manque, sans pouvoir retirer l'autre.
    const ligne = { label: 'Ordinateur portable', itemId: 'pc', unit: 'unité', qty: 2, unitPrice: 2150, vatRate: 19 };
    await admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, rang, contenu) values ($1, 'documents', 'fe', 0, $2::jsonb)`, [ent, JSON.stringify({ id: 'fe', type: 'facture', status: 'envoyée', number: 'FAC-2026-009', date: '2026-12-10', clientId: 'c2',
      createdAt: Date.now(), issuedTs: Date.now(), payments: [], discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, regimeTva: 'reel', lines: [ligne] })]);
    await admin.query(`update socle.dossier_v10 set contenu = contenu || $3::jsonb, revision = revision + 1 where entreprise = $1 and collection = 'serials' and cle = $2`, [ent, 'PC-7F31', JSON.stringify({ status: 'vendu', outDocId: 'fe', outDate: '2026-12-10', clientId: 'c2', warrantyMonths: 12 })]);
    await aller('#/doc/fe');
    await p.reload();
    await expect.poll(() => titre(p), { timeout: 20_000 }).toContain('FAC-2026-009');
    await plusTard(p);
    await p.locator('#more-btn').click();
    await p.getByRole('menuitem', { name: /Numéros de série/ }).first().click();
    expect(await p.locator('#modal-root [data-pick="PC-7F31"]').isDisabled()).toBe(true);
    expect(net(await p.locator('#sa-body').innerText())).toContain('se retire par le propriétaire ou le magasinier');
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-6-commercial-emise.png') });
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(async () => [(await numero('PC-7F31'))?.outDocId, (await numero('PC-7F32'))?.outDocId], { timeout: 10_000 }).toEqual(['fe', 'fe']);

    // La fiche d'une unité reste au stock : elle le dit au lieu de s'enregistrer à l'écran seulement.
    await aller('#/stock');
    await p.locator('#st-tabs button[data-tab="series"]').click({ timeout: 15_000 });
    await p.locator('#st-body [data-ser]').first().click();
    await expect.poll(messages, { timeout: 5_000 }).toContain('La fiche d\'une unité se corrige par le propriétaire, un administrateur ou le magasinier');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 120_000);

  // (1.390.399, relecture) Le numéro qu'un vendeur change pendant qu'on émet sa facture ailleurs : le serveur garde le sien. Avant, ce
  // refus bloquait tous les enregistrements suivants, et après un travail hors ligne l'entreprise ne s'ouvrait plus sur le poste.
  const brouillonAvecNumero = [
    { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', type: 'facture', status: 'brouillon', number: '', date: '2026-12-10', clientId: 'c1', createdAt: Date.now(), payments: [], discountRate: 0, withholdingRate: 0, applyStamp: true,
      lines: [{ label: 'Ordinateur portable', itemId: 'pc', unit: 'unité', qty: 1, unitPrice: 2150, vatRate: 19 }] } },
  ] as Changement[];
  const unites = async (ent: string) => (await admin.query<{ s: string; d: string }>(`select contenu ->> 'status' s, coalesce(contenu ->> 'outDocId', '') d from socle.dossier_v10 where entreprise = $1 and collection = 'serials' order by cle`, [ent])).rows.map((x) => `${x.s} ${x.d}`.trim());
  const clientEcrit = async (ent: string, nom: string) => Number((await admin.query(`select count(*) n from socle.dossier_v10 where entreprise = $1 and collection = 'clients' and contenu ->> 'name' = $2`, [ent, nom])).rows[0].n);
  const poserSurF1 = (ent: string) => admin.query(`update socle.dossier_v10 set contenu = contenu || '{"status":"vendu","outDocId":"f1","outDate":"2026-12-10","clientId":"c1","warrantyMonths":12}'::jsonb where entreprise = $1 and collection = 'serials' and cle = 'PC-7F31'`, [ent]);
  const emettreAilleurs = (ent: string) => admin.query(`update socle.dossier_v10 set contenu = contenu || '{"status":"envoyée","number":"FAC-2026-031","stampFee":1,"regimeTva":"reel"}'::jsonb, revision = revision + 1 where entreprise = $1 and collection = 'documents' and cle = 'f1'`, [ent]);
  const echanger = async (p: Page) => {
    await p.getByRole('button', { name: 'Changer…', exact: true }).first().click();
    await p.locator('#modal-root [data-pick="PC-7F31"]').uncheck();
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 5_000 }).toBe(0);
  };
  const creerClient = async (p: Page, nom: string) => {
    await p.locator('#b-creer').click();
    await p.locator('.sb-creer [role=menuitem]').filter({ hasText: /^Client/ }).click();
    await p.locator('#modal-root input[name=name]').fill(nom);
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
  };

  it('(1.390.399) un numéro que le serveur garde se dit, revient sur la ligne, et ne bloque pas la suite', async () => {
    const { p, ent, erreurs, series } = await decor('karim', brouillonAvecNumero, 'commercial');
    await poserSurF1(ent);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await expect.poll(series, { timeout: 20_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    await plusTard(p);
    await emettreAilleurs(ent);
    await echanger(p);
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 10_000 }).toMatch(/numéro PC-7F31 n'a pas changé : la facture FAC-2026-031 est émise.*Le reste est enregistré\./);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-7-gardee.png') });
    await expect.poll(series, { timeout: 5_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    expect(await unites(ent)).toEqual(['vendu f1', 'stock']);
    await creerClient(p, 'Pharmacie El Menzah');
    await expect.poll(() => clientEcrit(ent, 'Pharmacie El Menzah'), { timeout: 10_000 }).toBe(1);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('(1.390.399) changé sans réseau, la facture émise entre-temps : l\'entreprise se rouvre, le reste arrive, et le numéro gardé se dit', async () => {
    const { ent, sien } = await decor('amine', brouillonAvecNumero, 'commercial');
    await poserSurF1(ent);
    // « Mon ordinateur » : ce qui se fait sans réseau se garde sur le poste.
    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.jeton', j); }, sien);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const ligne = async (q: Page) => net(await q.locator('#lines .ed-series').first().innerText().catch(() => ''));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await expect.poll(() => ligne(p), { timeout: 20_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    await plusTard(p);
    await p.waitForTimeout(1_500);   // la copie du poste se range
    await cn.setOffline(true);
    await echanger(p);
    await creerClient(p, 'Café de la Gare');
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 10_000 }).toMatch(/Hors ligne/);
    await p.waitForTimeout(1_000);
    await p.close();
    await emettreAilleurs(ent);
    await cn.setOffline(false);
    const q = await cn.newPage();
    q.on('pageerror', (e) => erreurs.push(e.message));
    await q.goto(`${serveur.adresse}/v10/?e=${ent}#/clients`);
    await expect.poll(async () => net(await q.locator('body').innerText()), { timeout: 20_000 }).toMatch(/Le réseau est revenu.*numéro PC-7F31 n'a pas changé : la facture FAC-2026-031 est émise/);
    await q.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'series-neuve-8-reprise.png') });
    expect(await clientEcrit(ent, 'Café de la Gare')).toBe(1);
    expect(await unites(ent)).toEqual(['vendu f1', 'stock']);
    // Rouvert encore : plus rien n'attend, plus rien ne se redit.
    await q.reload();
    await expect.poll(() => titre(q), { timeout: 20_000 }).toBe('Clients');
    expect(net(await q.locator('body').innerText())).not.toContain('n\'a pas changé');
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 120_000);

  it('(1.390.399) la ligne retirée rend son numéro ; le bon d\'une facture émise garde les siens ; une unité retournée ne repart pas', async () => {
    const ligne = { label: 'Ordinateur portable', itemId: 'pc', unit: 'unité', qty: 1, unitPrice: 2150, vatRate: 19 };
    const piece = (id: string, contenu: Record<string, unknown>) => ({ collection: 'documents', cle: id, rang: 0, revision: null, contenu: { id, date: '2026-12-10', clientId: 'c1', createdAt: Date.now(), payments: [], discountRate: 0, withholdingRate: 0, applyStamp: true, lines: [ligne], ...contenu } });
    const { p, ent, erreurs, aller, series, vue } = await decor('rim', [piece('f1', { type: 'facture', status: 'brouillon', number: '', lines: [ligne, { label: 'Sacoche', unit: 'unité', qty: 1, unitPrice: 60, vatRate: 19 }] }), piece('b1', { type: 'livraison', status: 'émis', number: 'BL-2026-001' })], 'commercial');
    await poserSurF1(ent);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await expect.poll(series, { timeout: 20_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    await plusTard(p);
    // La ligne du portable retirée : l'appareil n'est plus vendu, il revient en stock, et ça se dit.
    await p.locator('#lines tr[data-i="0"] [data-rowmenu]').click();
    await p.getByRole('menuitem', { name: /^Supprimer la ligne/ }).click();
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 10_000 }).toContain('Le numéro PC-7F31 revient en stock : son article n\'est plus sur la pièce.');
    await expect.poll(() => unites(ent), { timeout: 15_000 }).toEqual(['stock', 'stock']);

    // Le bon tient PC-7F31, sa facture est émise : les cases du bon sont figées pour qui vend, avec la raison.
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"status":"vendu","outDocId":"b1","outDate":"2026-12-10","clientId":"c1","warrantyMonths":12}'::jsonb, revision = revision + 1 where entreprise = $1 and collection = 'serials' and cle = 'PC-7F31'`, [ent]);
    await admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, rang, contenu) values ($1, 'documents', 'fb', 0, $2::jsonb)`, [ent, JSON.stringify(piece('fb', { type: 'facture', status: 'envoyée', number: 'FAC-2026-032', stampFee: 1, regimeTva: 'reel', fromDocType: 'livraison', fromDocId: 'b1', issuedTs: Date.now() }).contenu)]);
    await aller('#/doc/b1');
    await p.reload();
    await expect.poll(series, { timeout: 20_000 }).toMatch(/1 choisi sur 1 PC-7F31/);
    await plusTard(p);
    await p.getByRole('button', { name: 'Changer…', exact: true }).first().click();
    expect(await p.locator('#modal-root [data-pick="PC-7F31"]').isDisabled()).toBe(true);
    // Un de plus ne passe pas : il ne pourrait plus se retirer.
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 5_000 }).toContain('1 unité sur cette pièce, 2 numéros choisis. Retire ce qui est de trop.');
    await p.locator('#modal-root').getByRole('button', { name: 'Annuler', exact: true }).click();
    expect(await unites(ent)).toEqual(['vendu b1', 'stock']);

    // Retournée par le client, l'unité garde le nom de son bon, sans se compter ni se cocher.
    await admin.query(`delete from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = 'fb'`, [ent]);
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"status":"retour"}'::jsonb, revision = revision + 1 where entreprise = $1 and collection = 'serials' and cle = 'PC-7F31'`, [ent]);
    await p.reload();
    await expect.poll(series, { timeout: 20_000 }).toMatch(/0 choisi sur 1/);
    await plusTard(p);
    await p.getByRole('button', { name: 'Choisir celui qui manque…', exact: true }).first().click();
    expect(await p.locator('#modal-root [data-pick="PC-7F31"]').isDisabled()).toBe(true);
    expect(await p.locator('#modal-root [data-pick="PC-7F31"]').isChecked()).toBe(false);
    expect(net(await p.locator('#sa-body').innerText())).toMatch(/PC-7F31 01\/12\/2026 Retourné/);
    await p.locator('#modal-root [data-pick="PC-7F32"]').check();
    await p.locator('#modal-root').getByRole('button', { name: 'Attribuer', exact: true }).click();
    await expect.poll(() => unites(ent), { timeout: 10_000 }).toEqual(['retour b1', 'vendu b1']);
    expect(await vue()).toMatch(/1 choisi sur 1 PC-7F32/);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
