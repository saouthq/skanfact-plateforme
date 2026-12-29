// Les remarques de Skander sur le module Stock (23/12/2026, en filmant la partie 5), à la souris : le coffret de marchandises, l'avoir
// sur la fiche de l'article, l'achat sans pièce, la réception d'articles non suivis, la cloche, les coches vertes, le dépôt unique,
// le numéro de série à l'émission, les références des mouvements, les mots « article » et « prestation », trois mises en page.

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

describe('les remarques du module Stock, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-stock398-'));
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
    const email = `${qui}-stock398-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Samia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    return { email, jeton };
  };
  it('Skander refait le tour du Stock : chaque écran dit ce qui est', async () => {
    const { jeton } = await compte('skander');
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Papeterie Nour' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
    const pose = (collection: string, cle: string, contenu: Record<string, unknown>) => ({ collection, cle, rang: 0, revision: null, contenu: { id: cle, ...contenu } });
    const article = (id: string, label: string, plus: Record<string, unknown> = {}) => pose('catalog', id, { label, unit: 'unité', unitPrice: 12, vatRate: 19, tracked: true, initialQty: 5, initialCost: 7, initialDate: jour(-60), ...plus });
    const ligne = (itemId: string, label: string, qty: number, unitPrice: number, plus: Record<string, unknown> = {}) => ({ itemId, label, unit: 'unité', qty, unitPrice, vatRate: 19, ...plus });
    const piece = (id: string, type: string, status: string, number: string, lines: unknown[], plus: Record<string, unknown> = {}) => pose('documents', id, { type, status, number, date: jour(-5), clientId: 'c1', createdAt: 1, issuedTs: 1, payments: [], discountRate: 0, withholdingRate: 0, applyStamp: false, lines, ...plus });
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      pose('clients', 'c1', { name: 'Café Mimosa' }), pose('clients', 'c2', { name: 'Hôtel Yasmine' }), pose('suppliers', 's1', { name: 'Imprimerie du Port' }),
      article('carnet', 'Carnet A5 Nour'), article('tote', 'Tote bag'), article('ecran', 'Écran 24 pouces', { serialized: true, unitPrice: 389 }),
      pose('serials', 'EC-1', { itemId: 'ecran', serial: 'EC-1', inDate: jour(-60), status: 'stock', outDocId: '', outDate: '', clientId: '' }),
      pose('receptions', 'r1', { number: 'REC-2026-001', status: 'validée', date: jour(-3), supplierId: 's1', orderId: 'o1', createdAt: 2, validatedTs: 2, lines: [{ label: 'Menus plastifiés', qty: 40, unitPrice: 2, unit: 'unité' }] }),
      pose('receptions', 'r2', { number: 'REC-2026-002', status: 'validée', date: jour(-2), supplierId: 's1', orderId: 'o1', createdAt: 3, validatedTs: 3, facturee: true, lines: [{ itemId: 'tote', label: 'Tote bag', qty: 4, unitPrice: 6, unit: 'unité' }] }),
      pose('purchases', 'p1', { kind: 'facture', number: 'IP-88', date: jour(-4), supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0, category: 'Achats de marchandises', createdAt: 4, payments: [], attachments: [],
        lines: [{ itemId: 'tote', label: 'Tote bag', qty: 8, unitPrice: 6, vatRate: 19, destination: 'stock', deductible: true }] }),
    ] });
    expect(ecrit.statut, JSON.stringify(ecrit.corps)).toBe(200);
    // Émises par le serveur, qui donne les numéros : 3 carnets facturés, 3 rendus.
    const emise = (id: string, type: string, plus: Record<string, unknown> = {}) => ({ ...piece(id, type, 'brouillon', '', [ligne('carnet', 'Carnet A5 Nour', 3, 12)]).contenu, currency: 'DT', subject: '', notes: '', ...plus });
    const FICHE = { id: 'c1', name: 'Café Mimosa' };
    const f = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: emise('f1', 'facture'), client: FICHE, revision: null, rang: 0, netAPayer: '42.840' });
    expect(f.statut, JSON.stringify(f.corps)).toBe(200);
    const a = await api('POST', `/entreprises/${ent}/dossier-v10/emettre-avoir`, jeton, { document: emise('a1', 'avoir', { creditOf: 'f1', creditReason: 'Marchandise rendue' }), client: FICHE, revision: null, rang: 1, netAPayer: '42.840' });
    expect(a.statut, JSON.stringify(a.corps)).toBe(200);
    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const vue = async () => net(await p.locator('#view').innerText());
    const aller = async (h: string) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(250); await plusTard(p); };
    const photo = (n: string) => p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, `stock398-${n}.png`) });

    // 5. La cloche ne dit plus que rien n'attend ; 4. des menus écrits à la main sont arrivés, pas « en stock ».
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/dashboard`);
    await expect.poll(vue, { timeout: 20_000 }).toMatch(/Bonjour/);
    await plusTard(p);
    await photo('0-accueil');
    await expect.poll(vue, { timeout: 5_000 }).toContain('2 réceptions attendent la facture du fournisseur');
    expect(await vue()).toContain('la marchandise est arrivée, sa facture n\'est pas saisie');
    await p.locator('#b-cloche').click();
    const cloche = net(await p.locator('.sb-notifs').innerText());
    expect(cloche).not.toContain('rien n\'attend de toi');
    await p.keyboard.press('Escape');

    // 2. Une facture et son avoir ne font pas deux factures.
    await aller('#/article/carnet');
    await expect.poll(async () => net(await p.locator('#art-vendu').innerText()), { timeout: 10_000 }).toMatch(/· sur 1 facture et 1 avoir$/);

    // 9. Les références des mouvements s'ouvrent, une réception aussi.
    await aller('#/stock');
    await p.locator('#st-tabs button[data-tab="mouvements"]').click();
    // (1.390.480) Les mouvements se lisent par année : les premiers jours de janvier, les quatre sont à cheval sur deux.
    const refs = async () => {
      const l: string[] = [];
      for (const an of await p.locator('#st-year option').allInnerTexts()) { await p.locator('#st-year').selectOption(an); l.push(...await p.locator('#st-body td a[href^="#/"]').evaluateAll((x) => x.map((a) => `${a.textContent} ${a.getAttribute('href')}`))); }
      return l;
    };
    await expect.poll(async () => (await refs()).sort(), { timeout: 10_000 }).toEqual([expect.stringMatching(/^AVO-\d{4}-001 #\/doc\/a1$/), expect.stringMatching(/^FAC-\d{4}-001 #\/doc\/f1$/), 'IP-88 #/achat/p1', 'REC-2026-002 #/reception/r2']);
    await p.locator('#st-year').selectOption(jour(-2).slice(0, 4));
    await p.locator('#st-body tr', { hasText: 'REC-2026-002' }).locator('td').first().click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/reception/r2');

    // 3. L'achat sans sa pièce : le total ne coche plus ce que le bandeau refuse.
    await aller('#/achat/p1/modifier');
    await expect.poll(async () => net(await p.locator('#b-totals').innerText()), { timeout: 10_000 }).toMatch(/toute déductible, à justifier.*TVA déduite : 9,120 DT, à justifier/);
    // 6. Un achat vide ne coche rien d'avance.
    await aller('#/achat/new');
    await p.getByText('Saisir à la main', { exact: true }).click();
    await expect.poll(vue, { timeout: 10_000 }).toMatch(/Avant d'enregistrer/);
    await photo('6-achat-neuf');
    expect(await vue()).not.toMatch(/Ce numéro n'est pas déjà saisi|Chaque ligne a sa TVA/);

    // 7 et 8. Un seul dépôt ne se nomme pas ; le numéro de série manquant se dit au moment d'émettre.
    await aller('#/doc/new/facture');
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Nouvelle facture/);
    await p.locator('#ed-pq-q').fill('Mimosa');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    for (const a of ['Carnet A5', 'Écran 24']) { await p.locator('#ed-ajout').fill(a); await p.locator('[data-aj]').filter({ hasText: a }).first().click(); }
    await p.locator('#lines tr:first-child [data-k=qty]').fill('9');
    await expect.poll(vue, { timeout: 10_000 }).toContain('Stock insuffisant sur « Carnet A5 Nour »');
    expect(await vue()).not.toMatch(/dans le dépôt/);
    await p.locator('#issue').click();
    await expect.poll(async () => net(await p.locator('#modal-root').innerText()), { timeout: 10_000 }).toContain('« Écran 24 pouces » : 1 numéro de série n\'est pas choisi. Sans lui, tu ne sauras pas quel appareil est parti');
    await photo('8-emission');
    await p.keyboard.press('Escape');

    // 10. Des marchandises au catalogue : « article », pas « prestation ».
    await aller('#/catalogue');
    await expect.poll(() => p.locator('#new').innerText().then(net), { timeout: 10_000 }).toBe('Nouvel article');
    expect(await vue()).toContain('3 articles 3 suivis en stock');
    // 1. Un coffret de deux marchandises se propose en marchandise ; 14. le deuxième composant s'ajoute sans défiler.
    await p.locator('#new').click();
    expect(await p.locator('#cat-code').evaluate((e: HTMLInputElement) => { const c = document.createElement('canvas').getContext('2d'); if (!c) return 0; c.font = getComputedStyle(e).font; const st = getComputedStyle(e); return e.clientWidth - Number(st.paddingLeft.replace('px', '')) - Number(st.paddingRight.replace('px', '')) - c.measureText(e.placeholder).width; })).toBeGreaterThanOrEqual(0);
    await p.locator('#kf input[name=label]').fill('Coffret rentrée');
    await p.locator('#cat-nature').evaluate((e: HTMLSelectElement) => { e.value = 'services'; });
    for (const [n, a] of [[0, 'carnet'], [1, 'tote']] as const) {
      await p.locator('#kit-add').click();
      await p.locator(`[data-kit="${n}"] [data-kit-art]`).selectOption(a);
      await photo(`14-composant-${n + 1}`);
      const [b, pied] = [await p.locator('#kit-hint').boundingBox(), await p.locator('#modal-root .modal-actions').last().boundingBox()];
      expect((b?.y ?? 0) + (b?.height ?? 0)).toBeLessThanOrEqual((pied?.y ?? 0) + 1);
    }
    expect(await p.locator('#cat-nature').inputValue()).toBe('marchandises');
    await p.locator('#cat-nature').selectOption('services');
    expect(net(await p.locator('#kit-nature').innerText())).toBe('Ses composants sont des marchandises : choisis « Une marchandise » dans « Ce que tu vends », sinon ses ventes iront au compte des prestations.');
    await p.locator('#cat-nature').selectOption('marchandises');
    expect(await p.locator('#kit-nature').innerText()).toBe('');
    await photo('1-coffret');
    await p.keyboard.press('Escape');

    // 11 et 12. Deux mises en page : le texte de l'encadré ne touche plus son trait, les deux cases de l'inventaire s'alignent.
    await p.locator('#modal-root').getByRole('button', { name: /^(Quitter sans enregistrer|Abandonner)/ }).click({ timeout: 2_000 }).catch(() => undefined);
    await aller('#/stock');
    await p.locator('#st-tabs button[data-tab="series"]').click();
    await photo('11-series');
    const cadre = p.locator('#st-body .warn-box').first();
    const [c0, t0] = [await cadre.boundingBox(), await cadre.locator('p').first().boundingBox()];
    expect((t0?.x ?? 0) - (c0?.x ?? 0)).toBeGreaterThanOrEqual(12);
    await p.locator('#st-tabs button[data-tab="inventaire"]').click();
    await photo('12-inventaire');
    const [d, q] = [await p.locator('#st-body .datefield').first().boundingBox(), await p.locator('#inv-q').boundingBox()];
    expect(Math.abs(((d?.y ?? 0) + (d?.height ?? 0)) - ((q?.y ?? 0) + (q?.height ?? 0)))).toBeLessThanOrEqual(2);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
