// (1.390.334) Les trouvailles de l'essai comptable de deux ans (Sana, Papeterie El Amal), à la souris :
//   - T25 : dans une entreprise de plus de 500 pièces, la recherche attend que la frappe se pose (150 ms). « DEV-2027-004 »
//     tapé, la ligne cliquée aussitôt : le clic tombait sur la ligne d'avant le filtre (un paiement posé trois fois sur la
//     mauvaise facture). Un appui pendant l'attente filtre d'abord la liste : jamais la pièce d'avant le filtre.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';
import { ouvrirOnglet } from './livres.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('l\'essai comptable de deux ans, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-essai-334-'));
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
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const ouvrir = async (jeton: string, ent: string, route: string, largeur = 1440, avant?: (cx: import('playwright-core').BrowserContext) => Promise<void>) => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    if (avant) await avant(cx);
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}${route}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
    return { p, erreurs, fermer: () => cx.close() };
  };
  const essai = async () => {
    const email = `sana-334-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Sana Gharbi', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await api('POST', '/entreprises-essai', jeton)).corps.id);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    expect((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).statut).toBe(200);
    return { jeton, ent };
  };

  it('T25 : un clic juste après la frappe ne tombe jamais sur la pièce d\'avant le filtre (plus de 500 pièces)', async () => {
    const { jeton, ent } = await essai();
    // 520 devis : la liste attend que la frappe se pose. Le plus récent (DEV-2027-520) est en tête avant le filtre.
    const client = { id: 'c-sah', name: 'Sahel Services' };
    const devis = Array.from({ length: 520 }, (_, i) => {
      const n = String(i + 1).padStart(3, '0'), jour = `2027-0${1 + Math.floor(i / 100)}-${String(1 + (i % 28)).padStart(2, '0')}`;
      return { collection: 'documents', cle: `d${n}`, rang: i, revision: null, contenu: { id: `d${n}`, type: 'devis', number: `DEV-2027-${n}`, status: 'envoyé', date: jour, validUntil: jour,
        createdAt: i + 1, subject: `Fournitures ${n}`, discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], clientId: client.id, currency: 'DT',
        lines: [{ label: 'Ramettes', description: '', qty: 1, unit: 'u', unitPrice: { '~n': '12.345' }, vatRate: 19 }] } };
    });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'clients', cle: client.id, rang: 0, revision: null, contenu: client }, ...devis] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/devis');
    const premiere = p.locator('table.ld-table tbody tr.clickable[data-id]').first();
    await premiere.waitFor({ timeout: 30_000 });
    const avant = await premiere.getAttribute('data-id');
    expect(avant).not.toBe('d004');
    // La recherche tapée, la première ligne cliquée aussitôt (avant les 150 ms) : jamais la pièce d'avant le filtre.
    await p.locator('#q').fill('DEV-2027-004');
    await premiere.click({ timeout: 2_000 }).catch(() => undefined);
    await p.waitForTimeout(400);
    expect(await p.evaluate(() => location.hash)).not.toBe(`#/doc/${avant}`);
    // La liste filtrée ne montre que la pièce cherchée ; un clic l'ouvre.
    if (!(await p.evaluate(() => location.hash)).startsWith('#/doc/')) {
      await expect.poll(() => p.locator('table.ld-table tbody tr.clickable[data-id]').evaluateAll((trs) => trs.map((tr) => (tr as HTMLElement).dataset.id))).toEqual(['d004']);
      await p.locator('table.ld-table tbody tr.clickable[data-id="d004"]').click();
    }
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/d004');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T14 (1.390.335) : l\'année d\'une reprise par opération diverse reste dans le choix d\'année, sans aucune vente ce jour-là', async () => {
    const { jeton, ent } = await essai();
    // La reprise du bilan au 31/12/2025, rien d'autre en 2025 : l'année se proposait seulement si une VENTE y était datée.
    const od = { id: 'od-reprise', date: '2025-12-31', label: 'Reprise du bilan d\'ouverture', lignes: [
      { compte: '532', label: 'Banque', debit: { '~n': '23618.745' }, credit: 0 }, { compte: '101', label: 'Capital', debit: 0, credit: { '~n': '23618.745' } }] };
    const pose = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'ecrituresOD', cle: od.id, rang: 0, revision: null, contenu: od }] });
    expect(pose.statut, JSON.stringify(pose.corps)).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/compta');
    await ouvrirOnglet(p, 'ventes', 30_000);
    const annee = p.locator('#c-year');
    await annee.waitFor({ timeout: 30_000 });
    expect(await annee.locator('option').allInnerTexts()).toContain('2025');
    await annee.selectOption('2025');
    await expect.poll(() => annee.inputValue()).toBe('2025');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  // T17 (1.390.336, À VÉRIFIER) : un achat neuf sous le seuil de retenue ne retient rien, l'écran le dit, la pièce garde son
  // seuil. Deux ordres : la règle du jour lue AVANT d'ouvrir l'achat, ou APRÈS (la réponse tenue exprès, 1.390.338).
  const t17 = async (regleEnRetard: boolean) => {
    const { jeton, ent } = await essai();
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try {
      const proprio = String((await admin.query(`select u.id from socle.utilisateur u where u.email like 'sana-334-%' order by u.id desc limit 1`)).rows[0].id);
      await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par) values ($1, 'retenue.seuil', '1000000', '2000-01-01', 'Seuil de l''essai', $2)`, [ent, proprio]);
    } finally { await admin.end(); }
    const stylos = { id: 's-stylos', name: 'Stylos et Cie', matricule: '1472583B/A/M/000', withholdingRate: 1 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'suppliers', cle: stylos.id, rang: 0, revision: null, contenu: stylos }] })).statut).toBe(200);
    let lacher = () => {};
    const tenue = new Promise<void>((r) => { lacher = r; });
    let regleLue = () => {};
    const lue = new Promise<void>((r) => { regleLue = r; });
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, regleEnRetard ? '#/achat/new/s-stylos' : '#/dashboard', 1440, async (cx) => {
      await cx.route(/\/regles\/retenue\.seuil/, async (route) => {
        if (regleEnRetard) await tenue;
        await route.continue();
        regleLue();
      });
    });
    if (!regleEnRetard) { await lue; await p.waitForTimeout(300); await p.evaluate(() => { location.hash = '#/achat/new/s-stylos'; }); }
    const num = p.locator('#b-head [name=number]');
    await num.waitFor({ timeout: 15_000 });
    await num.fill('ST-2701-04');
    await p.locator('#b-lines input[data-k=label]').first().fill('Stylos à bille');
    await p.locator('#b-lines input[data-k=unitPrice]').first().fill('668.141');
    if (regleEnRetard) lacher();
    // 795,088 TTC à 1 % de sa fiche : sous les 1 000 DT, aucune retenue (l'essai retenait 7,951).
    await expect.poll(() => p.locator('#ac-rs-fiche').innerText()).toMatch(/sous\s1\s?000,000\sDT\sTTC\s:\saucune/);
    await p.locator('#save').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toMatch(/^#\/achat\/[^/]+$/);
    // L'enregistrement part au serveur sans attendre : on relit jusqu'à ce qu'il y soit (rouge de GitHub, 1.390.338).
    const seuilGarde = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === 'purchases' && o.contenu.number === 'ST-2701-04')?.contenu.seuilRetenue;
    await expect.poll(seuilGarde, { timeout: 15_000 }).toBe(1000);
    expect(erreurs).toEqual([]);
    await fermer();
  };
  it('T17 (1.390.336) : la règle lue avant d\'ouvrir l\'achat neuf, il garde le seuil et ne retient rien sous lui', () => t17(false), 180_000);
  it('T17 (1.390.338) : la règle arrivée après l\'ouverture, l\'achat neuf la reprend', () => t17(true), 180_000);

  it('T44 (1.390.341) : une autre année choisie en Comptabilité se lit en entier, le mois d\'avant ne reste pas', async () => {
    const { jeton, ent } = await essai();
    const od = { id: 'od-reprise', date: '2025-12-31', label: 'Reprise du bilan d\'ouverture', lignes: [
      { compte: '532', label: 'Banque', debit: { '~n': '1000.5' }, credit: 0 }, { compte: '101', label: 'Capital', debit: 0, credit: { '~n': '1000.5' } }] };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'ecrituresOD', cle: od.id, rang: 0, revision: null, contenu: od }] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/compta');
    await ouvrirOnglet(p, 'ventes', 30_000);
    const annee = p.locator('#c-year'), mois = p.locator('#c-month');
    await annee.waitFor({ timeout: 30_000 });
    await mois.selectOption('03');
    await expect.poll(() => mois.inputValue()).toBe('03');
    await annee.selectOption('2025');
    await expect.poll(() => p.locator('#c-year').inputValue()).toBe('2025');
    expect(await p.locator('#c-month').inputValue()).toBe('');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T3 (1.390.342) : une opération diverse sur le 411 dit quel client, et la reprise se range sous lui', async () => {
    const { jeton, ent } = await essai();
    const oli = { id: 'c-oli', name: 'Clinique Les Oliviers' };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'clients', cle: oli.id, rang: 0, revision: null, contenu: oli }] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/compta');
    await ouvrirOnglet(p, 'ecritures');
    await p.locator('#ecr-od').click({ timeout: 15_000 });
    await p.locator('#modal-root #odf').waitFor({ timeout: 10_000 });
    await p.locator('#modal-root #odf input[name=label]').fill('Reprise du bilan au 31/12');
    const lignes = p.locator('#modal-root #od-lignes tbody tr');
    // Le choix du tiers n'apparaît que pour un compte de clients ou de fournisseurs.
    expect(await lignes.nth(0).locator('.od-tiers').isVisible()).toBe(false);
    await lignes.nth(0).locator('.od-compte').fill('411');
    await expect.poll(() => lignes.nth(0).locator('.od-tiers').isVisible()).toBe(true);
    await lignes.nth(0).locator('.od-tiers').selectOption({ label: 'Clinique Les Oliviers' });
    await lignes.nth(0).locator('.od-debit').fill('2480.150');
    await lignes.nth(1).locator('.od-compte').fill('101');
    await lignes.nth(1).locator('.od-credit').fill('2480.150');
    expect(await lignes.nth(1).locator('.od-tiers').isVisible()).toBe(false);
    await p.locator('#modal-root #od-ok').click();
    const od = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: { label?: string; lignes?: { compte: string; tiersId?: string; tiers?: string }[] } }[])
      .find((o) => o.collection === 'ecrituresOD' && o.contenu.label === 'Reprise du bilan au 31/12')?.contenu.lignes?.map((l) => [l.compte, l.tiersId ?? '', l.tiers ?? '']);
    await expect.poll(od, { timeout: 15_000 }).toEqual([['411', 'c-oli', 'Clinique Les Oliviers'], ['101', '', '']]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T4 (1.390.352) : un mobilier d\'avant SkanFact entre avec ses amortissements d\'avant, au premier jour que SkanFact tient', async () => {
    const { jeton, ent } = await essai();
    // La reprise du bilan au 31/12/2026 : SkanFact tient les comptes à partir du 01/01/2027.
    const od = { id: 'od-rep', date: '2026-12-31', journal: 'OD', piece: 'REPRISE', label: 'Reprise du bilan au 31/12/2026', lignes: [{ compte: '532', debit: 20000 }, { compte: '101', credit: 20000 }] };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'ecrituresOD', cle: od.id, rang: 0, revision: null, contenu: od }] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/immos');
    await p.getByRole('button', { name: /Enregistrer mon premier bien/ }).click();
    await p.locator('#imf [name=label]').fill('Mobilier du magasin');
    await p.locator('#imf select[name=category]').selectOption({ index: 1 });
    // Mis en service cette année : la question ne se pose pas.
    expect(await p.locator('#imf-entree').isVisible()).toBe(false);
    await p.locator('#imf .datefield .d-txt').first().fill('01/07/2020');
    await p.locator('#imf .datefield .d-txt').first().press('Tab');
    await p.locator('#imf [name=amount]').fill('18450');
    await p.locator('#imf [name=years]').fill('10');
    await p.locator('#imf [name=residual]').click();
    // La question se pose, et part du premier exercice que SkanFact tient ; le cumul d'avant se compte à la main :
    // 922,500 (2020, six mois) + 6 × 1 845,000 = 11 992,500 ; valeur nette 6 457,500.
    await expect.poll(() => p.locator('#imf-entree').isVisible()).toBe(true);
    expect(await p.locator('#imf select[name=entreeLe]').inputValue()).toBe('2027-01-01');
    const avant = async () => ((await p.locator('#amort-avant').count()) ? (await p.locator('#amort-avant').innerText()).replace(/\s/g, ' ') : '');
    await expect.poll(avant).toContain('Déjà amorti avant SkanFact : 11 992,500 DT (2020 à 2026)');
    expect(await avant()).toContain('Valeur nette ce jour-là : 6 457,500 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'essai-334-t4-mobilier.png') });
    // « Dès sa mise en service » : plus de cumul annoncé (SkanFact tient alors aussi les années d'avant).
    await p.locator('#imf select[name=entreeLe]').selectOption('');
    await expect.poll(avant).toBe('');
    await p.locator('#imf select[name=entreeLe]').selectOption('2027-01-01');
    await expect.poll(avant).toContain('11 992,500');
    await p.locator('.modal').last().locator('#ok').click();
    const bien = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: { date?: string; entreeLe?: string } }[])
      .find((o) => o.collection === 'assets')?.contenu ?? null);
    await expect.poll(async () => (await bien())?.entreeLe ?? '', { timeout: 15_000 }).toBe('2027-01-01');
    expect((await bien())?.date).toBe('2020-07-01');
    // Rouverte, la fiche garde le choix (rien ne change derrière le dos).
    await p.locator('#view table.list tbody tr').first().click();
    await expect.poll(async () => (await p.locator('#view').innerText()).replace(/\s/g, ' ')).toContain('entré dans tes livres le 01/01/2027');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T16 (1.390.343) : ce qu\'un client devait avant SkanFact se note depuis sa fiche, puis s\'encaisse', async () => {
    const { jeton, ent } = await essai();
    const oli = { id: 'c-oli', name: 'Clinique Les Oliviers' };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'clients', cle: oli.id, rang: 0, revision: null, contenu: oli }] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/client/c-oli');
    // Aucune facture d'avant : pas d'onglet ; le geste vit dans le menu de la fiche.
    expect(await p.locator('[data-onglet="avant"]').count()).toBe(0);
    await p.locator('[data-rowmenu="CL:c-oli"]').first().click();
    await p.getByRole('menuitem', { name: /Une facture d'avant SkanFact/ }).click();
    const m = p.locator('#modal-root');
    await m.locator('#fa-num').fill('F-118');
    await m.locator('#fa-ttc').fill('2346,275');
    // Sans date : le refus le dit et montre la case, rien n'est écrit.
    await m.locator('#fa-ok').click();
    await expect.poll(() => m.locator('#fa-refus').textContent()).toMatch(/date/);
    const jour = m.locator('[name="fa-date"] ~ .d-txt'), echeance = m.locator('[name="fa-ech"] ~ .d-txt');
    expect(await jour.evaluate((x) => x === document.activeElement)).toBe(true);
    await jour.fill('12/11/2026');
    await m.locator('#fa-reste').fill('1846,275');
    await echeance.fill('12/12/2026');
    await echeance.press('Tab');
    await m.locator('#fa-ok').click();
    // Le serveur rend un nombre à virgule sous la forme { '~n': '…' } (jamais un nombre à virgule flottante).
    const nb = (x: unknown) => Number(x && typeof x === 'object' ? (x as { '~n': string })['~n'] : x);
    const lue = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: { number?: string; clientId?: string; ttc?: unknown; reste?: unknown; source?: string } }[])
      .filter((o) => o.collection === 'ventesAvant').map((o) => [o.contenu.number, o.contenu.clientId, nb(o.contenu.ttc), nb(o.contenu.reste), o.contenu.source]);
    await expect.poll(lue, { timeout: 15_000 }).toEqual([['F-118', 'c-oli', 2346.275, 1846.275, 'saisie']]);
    // La fiche montre l'onglet, la facture et son reste, et elle s'encaisse.
    await expect.poll(() => p.locator('[data-onglet="avant"]').getAttribute('aria-selected')).toBe('true');
    expect(await p.locator('#cf-avant-t').textContent()).toMatch(/1\s846,275\sDT\srestent à encaisser/);
    await p.locator('#cf-avant [data-va-encaisser]').click();
    await m.locator('#va-ok').click();
    await expect.poll(async () => (await lue())[0]?.[3], { timeout: 15_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T35 (1.390.345) : un mouvement de banque solde ce qu\'un client devait au démarrage, en le nommant', async () => {
    const { jeton, ent } = await essai();
    const oli = { id: 'c-oli', name: 'Clinique Les Oliviers' };
    const bq = { id: 'bq', kind: 'banque', isDefault: true, opening: 0, name: 'BIAT' };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'clients', cle: oli.id, rang: 0, revision: null, contenu: oli },
      { collection: 'accounts', cle: bq.id, rang: 0, revision: null, contenu: bq }] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/tresorerie');
    await p.locator('#new-move').click({ timeout: 30_000 });
    const f = p.locator('#modal-root #mf2');
    await f.waitFor({ timeout: 10_000 });
    await f.locator('select[name=kind]').selectOption('autre-entree');
    await f.locator('input[name=amount]').fill('2480.150');
    await f.locator('input[name=label]').fill('La Clinique règle sa créance reprise');
    // Le choix du client n'existe qu'au compte des clients.
    expect(await p.locator('#modal-root #mf-tiers').isVisible()).toBe(false);
    await p.locator('#modal-root #mf-cp summary').click();
    await f.locator('select[name=compte]').selectOption('411');
    await expect.poll(() => p.locator('#modal-root #mf-tiers').isVisible()).toBe(true);
    // Sans client : refusé, rien n'est écrit, la case est montrée.
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('name'))).toBe('tiersId');
    await f.locator('select[name=tiersId]').selectOption({ label: 'Clinique Les Oliviers' });
    await p.locator('#modal-root #ok').click();
    const mv = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: { compte?: string; tiersId?: string; tiers?: string } }[])
      .filter((o) => o.collection === 'movements').map((o) => [o.contenu.compte, o.contenu.tiersId, o.contenu.tiers]);
    await expect.poll(mv, { timeout: 15_000 }).toEqual([['411', 'c-oli', 'Clinique Les Oliviers']]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T22 (1.390.348) : « loyer » tapé dans la recherche ouvre le plan de comptes ; la proposition remplit les cases vides, et le loyer s\'écrit au 613', async () => {
    const { jeton, ent } = await essai();
    const four = { id: 's-imm', name: 'SCI Les Jasmins' };
    const loyer = { id: 'a-loyer', kind: 'depense', number: 'LOY-03', date: '2026-12-01', supplierId: 's-imm', category: 'Loyer et charges locatives',
      lines: [{ label: 'Loyer de décembre', qty: 1, unitPrice: { '~n': '1250.375' }, vatRate: 19, destination: 'charge' }] };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'suppliers', cle: four.id, rang: 0, revision: null, contenu: four },
      { collection: 'purchases', cle: loyer.id, rang: 0, revision: null, contenu: loyer }] })).statut).toBe(200);
    type Ecriture = { origine?: { type: string }; lignes: { compte: string; debit: unknown }[] };
    const charges = async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, jeton)).corps.ecritures as Ecriture[] ?? [])
      .filter((e) => e.origine?.type === 'achat').flatMap((e) => e.lignes.filter((l) => /^6/.test(l.compte)).map((l) => l.compte));
    await expect.poll(charges, { timeout: 15_000 }).toEqual(['606']);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('loyer');
    const res = p.locator('#pal-res .res[data-i]').filter({ hasText: 'Plan de comptes : les comptes de mes charges' });
    await expect.poll(() => res.count(), { timeout: 5_000 }).toBe(1);
    await res.click();
    const m = p.locator('#modal-root #chf');
    await m.waitFor({ timeout: 15_000 });
    expect(p.url()).toContain('#/compta');
    // Une entreprise sans comptes par catégorie voit la section ouverte, chaque case vide sur le compte des charges.
    expect(await m.locator('#ch-cat').getAttribute('open')).not.toBeNull();
    // Ouverte depuis la recherche, la fenêtre montre les charges sans défiler : leur titre est dans la fenêtre.
    expect(await m.locator('#ch-cat summary').evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
    const caseDe = (cat: string) => m.locator(`input[data-cat="${cat}"]`);
    expect([await caseDe('Loyer et charges locatives').inputValue(), await caseDe('Loyer et charges locatives').getAttribute('placeholder')]).toEqual(['', '606']);
    // Un numéro dicté par le comptable ne se remplace pas ; une catégorie hors de la proposition reste vide.
    await caseDe('Téléphone et internet').fill('6261');
    await m.locator('#ch-cat-prop').click();
    expect(await caseDe('Loyer et charges locatives').inputValue()).toBe('613');
    expect(await caseDe('Téléphone et internet').inputValue()).toBe('6261');
    expect(await caseDe('Fournitures de bureau').inputValue()).toBe('');
    await p.screenshot({ path: path.join(PHOTOS, 'essai-t22-plan.png') });
    await p.locator('#modal-root #ch-ok').click();
    const lus = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, string> }[])
      .find((o) => o.collection === '_racine' && o.cle === 'comptesCharges')?.contenu;
    await expect.poll(async () => [(await lus())?.['Loyer et charges locatives'], (await lus())?.['Téléphone et internet'], (await lus())?.['Fournitures de bureau']], { timeout: 15_000 })
      .toEqual(['613', '6261', undefined]);
    // Le brouillard suit le plan : le loyer déjà saisi passe au 613.
    await expect.poll(charges, { timeout: 15_000 }).toEqual(['613']);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T28 (1.390.349) : « Les remettre » ouvre la liste des attestations par fournisseur ; chacune s\'imprime et se note remise', async () => {
    const { jeton, ent } = await essai();
    const fours = [{ id: 's-pap', name: 'Papeterie El Amal' }, { id: 's-imm', name: 'SCI Les Jasmins' }];
    const achat = (id: string, sup: string, number: string, pu: string, regle: string) => ({ id, kind: 'facture', number, date: '2026-11-03', supplierId: sup, withholdingRate: { '~n': '1.5' },
      lines: [{ label: 'Prestation', qty: 1, unitPrice: { '~n': pu }, vatRate: 19, destination: 'charge' }],
      payments: [{ id: `r-${id}`, date: '2026-11-20', amount: { '~n': regle }, method: 'virement' }] });
    // 1 250,375 HT + 19 % = 1 487,946 TTC ; 1,5 % retenus : 22,319 ; versé : 1 465,627. 2 104,6 HT : 2 504,474 TTC ; 37,567 retenus.
    const achats = [achat('a-loy', 's-imm', 'LOY-11', '1250.375', '1465.627'), achat('a-pap', 's-pap', 'FP-0417', '2104.6', '2466.907')];
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      ...fours.map((f, rang) => ({ collection: 'suppliers', cle: f.id, rang, revision: null, contenu: f })),
      ...achats.map((a, rang) => ({ collection: 'purchases', cle: a.id, rang, revision: null, contenu: a }))] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');
    await p.getByRole('button', { name: 'Les remettre', exact: true }).first().click();
    const m = p.locator('#modal-root #ar-liste');
    await m.waitFor({ timeout: 15_000 });
    // Par fournisseur, dans l'ordre de leur nom ; chaque ligne dit sa pièce et sa retenue.
    const lignes = async () => (await m.locator('tbody tr').allInnerTexts()).map((t) => t.replace(/\s+/g, ' ').trim());
    const avant = await lignes();
    expect(avant).toHaveLength(2);
    expect(avant[0]).toMatch(/^Papeterie El Amal FP-0417 du 03\/11\/2026 37,567 DT/);
    expect(avant[1]).toMatch(/^SCI Les Jasmins LOY-11 du 03\/11\/2026 22,319 DT/);
    expect((await p.locator('#modal-root #ar-t').innerText()).replace(/\s+/g, ' ')).toContain('2 attestations · 59,886 DT retenus, 2 fournisseurs');
    await p.screenshot({ path: path.join(PHOTOS, 'essai-t28-attestations.png') });
    await m.locator('[data-ar-pdf="a-loy"]').click();
    await expect.poll(() => p.locator('body').innerText(), { timeout: 15_000 }).toContain('Détail de la retenue LOY-11 prêt');
    await m.locator('[data-ar-remise="a-loy"]').click();
    await expect.poll(lignes).toHaveLength(1);
    const lue = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: { withholdingCertificate?: boolean; withholdingCertificateAmount?: unknown } }[])
      .find((o) => o.collection === 'purchases' && o.cle === 'a-loy')?.contenu;
    await expect.poll(async () => [(await lue())?.withholdingCertificate, String((x => (x && typeof x === 'object' ? (x as { '~n': string })['~n'] : x))((await lue())?.withholdingCertificateAmount))], { timeout: 15_000 })
      .toEqual([true, '22.319']);
    // « Annuler » la remet dans la liste.
    await p.getByRole('button', { name: 'Annuler', exact: true }).last().click();
    await expect.poll(lignes).toHaveLength(2);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T42/T50 (1.390.349) : l\'année finie a sa déclaration annuelle dans la Paie, et « Voir l\'état » montre un salarié par ligne', async () => {
    const { jeton, ent } = await essai();
    const y0 = new Date().getFullYear() - 1;
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sami = { id: 's1', name: 'Sami Gharbi', cin: '08471265', grossSalary: 1234.5, hireDate: `${y0}-01-01`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };
    const saisie = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bul = (m: number) => ({ id: `b-${m}`, employeeId: 's1', year: y0, month: m, ...saisie, computed: ecran.computePayslip(sami, saisie, ecran.baremesPaie({})),
      paidDate: `${y0}-${String(m).padStart(2, '0')}-28`, remisLe: `${y0}-${String(m).padStart(2, '0')}-28`, accountId: '', method: 'especes', reference: '', issuedAt: `${y0}-${String(m).padStart(2, '0')}-28` });
    const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
      : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'employees', cle: 's1', rang: null, revision: null, contenu: encoder(sami) },
      ...[3, 4].map((m) => ({ collection: 'payslips', cle: `b-${m}`, rang: null, revision: null, contenu: encoder(bul(m)) }))] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/paie');
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
    const ligne = p.locator('#dc-verses li').filter({ hasText: `Déclaration annuelle d'employeur ${y0}` });
    await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(1);
    await ligne.getByRole('button', { name: 'Voir l\'état' }).click();
    const pan = p.locator('#an-panneau');
    await expect.poll(async () => (await pan.locator('.pa-carte-t b').first().innerText()).replace(/\s+/g, ' '), { timeout: 15_000 }).toContain(`Déclaration annuelle d'employeur ${y0}`);
    expect(await pan.locator('tbody tr').filter({ hasText: 'Sami Gharbi' }).innerText()).toMatch(/08471265\s+2\s+2\s469,000/);
    expect(await pan.locator('.pa-carte-t b').first().evaluate((el) => { const r = el.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'essai-t42-etat.png') });
    // Le calendrier : « Préparer » la déclaration annuelle ouvre l'état de l'année qu'elle déclare, même si on regardait une autre déclaration.
    await p.locator('#dc-vues [data-dc="mois"]').click();
    await p.goto(`${p.url().split('#')[0]}#/compta`);
    await p.locator('#c-tabs button[data-tab="calendrier"]').click();
    const prep = p.locator(`[data-ec="employeur-${y0}"] .btn`).first();
    await prep.waitFor({ timeout: 15_000 });
    await prep.click();
    await expect.poll(async () => (await p.locator('#an-panneau:visible .pa-carte-t b').first().innerText().catch(() => '')).replace(/\s+/g, ' '), { timeout: 15_000 }).toContain(`Déclaration annuelle d'employeur ${y0}`);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('T2 (1.390.347) : « bilan d\'ouverture » tapé dans la recherche dit où reprendre chaque chose, et ouvre l\'opération diverse', async () => {
    const { jeton, ent } = await essai();
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');
    const m = p.locator('#modal-root #rb-liste');
    const chercher = async (mot: string, ouvrirLe: boolean) => {
      await p.keyboard.press('Control+k');
      await p.locator('#pal-q').fill(mot);
      const res = p.locator('#pal-res .res[data-i]').filter({ hasText: 'Reprendre mon bilan d\'ouverture' });
      await expect.poll(() => res.count(), { timeout: 5_000 }).toBe(1);
      if (!ouvrirLe) { await p.keyboard.press('Escape'); return; }
      await res.click();
      await m.waitFor({ timeout: 10_000 });
    };
    await chercher('bilan d\'ouverture', false);
    await chercher('à-nouveaux', false);
    await chercher('solde de départ', true);
    expect((await m.locator('.rb-l').nth(1).innerText()).replace(/\s+/g, ' ')).toContain('sur la fiche du client (menu « ⋯ »)');
    expect((await m.locator('.rb-l b').allInnerTexts())).toEqual(['L\'argent en banque et en caisse', 'Ce que tes clients te devaient',
      'Ce que tu devais à tes fournisseurs', 'Ton stock', 'Ton matériel', 'Un prêt que tu rembourses', 'Tout le reste']);
    // (1.390.497 et 498) Les deux listes d'avant SkanFact s'ouvrent d'ici, chacune la sienne.
    for (const [bouton, titre] of [['#rb-clients', 'Reprendre mes impayés'], ['#rb-fournisseurs', 'Reprendre ce que je dois']] as const) {
      await m.locator(bouton).click();
      const fenetre = p.locator('#modal-root #ri');
      await expect.poll(async () => (await fenetre.locator('h2').allInnerTexts()).join(' ').replace(/\s+/g, ' ').trim(), { timeout: 10_000 }).toContain(titre);
      await fenetre.locator('[data-close]').first().click();
      await expect.poll(() => fenetre.count(), { timeout: 5_000 }).toBe(0);
      await chercher('solde de départ', true);
    }
    // « Écrire l'opération » mène à Comptabilité › Écritures et ouvre l'opération diverse.
    await m.locator('#rb-od').click();
    await p.locator('#modal-root #odf').waitFor({ timeout: 15_000 });
    expect(p.url()).toContain('#/compta');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);
});
