// (1.390.268, agent B) Une entreprise avec une banque et sans caisse : « Espèces » choisi dans un règlement rangeait l'argent
// du tiroir sur la banque sans un mot. La fenêtre le dit sous les modes, sans rien déplacer, et crée la caisse d'un geste :
// le règlement y va.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
const noter = (...x: unknown[]) => fs.appendFileSync(path.join(PHOTOS, 'especes-sans-caisse.txt'), `${x.map((y) => (typeof y === 'string' ? y : JSON.stringify(y, null, 1))).join(' ')}\n`);

describe('(1.390.268) des espèces sans caisse ne vont pas en silence à la banque', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-especes-1390-268-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
    fs.writeFileSync(path.join(PHOTOS, 'especes-sans-caisse.txt'), '');
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  const personne = async (qui: string) => {
    const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const contexte = async (jeton: string, largeur = 1440, hauteur = 900): Promise<BrowserContext> => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    return cx;
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  const n = (x: string) => ({ '~n': x });
  it('le règlement d\'un achat en espèces : la phrase sous les modes, la caisse créée d\'un geste, le règlement dans la caisse', async () => {
    const sarra = await personne('sarra');
    const ent = String((await api('POST', '/entreprises-essai', sarra)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, sarra);
    await api('POST', `/entreprises/${ent}/dossier-v10`, sarra, { changements: [
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: n('5000'), openingDate: '2026-01-01', isDefault: true, statementBalance: '', notes: '' } },
      { collection: 'suppliers', cle: 's2', rang: 0, revision: null, contenu: { id: 's2', name: 'Droguerie Ben Salah', paymentTermsDays: 0 } },
      { collection: 'purchases', cle: 'a2', rang: 0, revision: null, contenu: { id: 'a2', kind: 'facture', number: 'DBS-0412', date: '2026-11-12', dueDate: '2026-11-12', supplierId: 's2', currency: 'DT', fees: 0, withholdingRate: 0,
        category: 'Entretien', createdAt: Date.parse('2026-11-12T09:00:00Z'), attachments: [], payments: [], lines: [{ label: 'Produits d\'entretien', qty: n('1'), unitPrice: n('37.430'), vatRate: 19, destination: 'charge' }] } },
    ] });
    const erreurs: string[] = [];
    const cx = await contexte(sarra);
    await cx.clock.setFixedTime(new Date('2026-11-13T10:00:00+01:00'));
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    p.on('dialog', (d) => { erreurs.push(`fenêtre du navigateur : ${d.message()}`); void d.dismiss(); });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/tresorerie`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 }).catch(async (e) => { await p.screenshot({ path: path.join(PHOTOS, 'especes-sans-caisse-0.png') }); noter('texte', net(await p.locator('body').innerText()).slice(0, 800), erreurs); throw e; });
    await plusTard(p);
    await p.evaluate(() => { location.hash = '#/achat/a2'; });
    await p.getByRole('button', { name: 'Enregistrer un règlement' }).first().click({ timeout: 20_000 });
    const f = p.locator('.modal').filter({ has: p.locator('#spf') });
    await f.waitFor({ timeout: 10_000 });
    const note = f.locator('.pf-especes-sans-caisse');
    const visible = () => note.evaluate((x) => ((x as HTMLElement).hidden ? 'hidden' : 'visible'));
    await f.locator('[data-mode=carte]').click();
    expect(await visible()).toBe('hidden');
    const avant = await f.locator('[data-mode=especes]').boundingBox();
    await f.locator('[data-mode=especes]').click();
    expect(await visible()).toBe('visible');
    expect(net(await note.innerText())).toBe('Pas encore de caisse : ces espèces seront rangées sur « BIAT », et la Trésorerie ne suivra pas le tiroir. Créer ma caisse…');
    // La phrase paraît SOUS les modes : le bouton qu'on vient de toucher ne bouge pas.
    expect(await f.locator('[data-mode=especes]').boundingBox()).toEqual(avant);
    noter('phrase', net(await note.innerText()));
    await p.screenshot({ path: path.join(PHOTOS, 'especes-sans-caisse-1.png') });
    await note.getByRole('button', { name: 'Créer ma caisse…' }).click();
    const af = p.locator('.modal').filter({ has: p.locator('#af') });
    await af.waitFor({ timeout: 10_000 });
    // Ce que le tiroir contient ce matin : 200 DT.
    await af.locator('[name=opening]').fill('200');
    await af.locator('#ok').click();
    await expect.poll(() => af.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(visible, { timeout: 10_000 }).toBe('hidden');
    const caisse = await f.locator('[name=accountId]').inputValue();
    expect(await f.locator(`[name=accountId] option[value="${caisse}"]`).innerText()).toBe('Caisse');
    await p.screenshot({ path: path.join(PHOTOS, 'especes-sans-caisse-2.png') });
    await f.locator('#ok').click();
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 10_000 }).toMatch(/13\/11\/2026 Espèces Caisse — 44,542/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
  it('l\'encaissement d\'une facture, une seule banque (pas de champ « Compte ») : la phrase, la caisse créée, l\'encaissement dans la caisse', async () => {
    const nour = await personne('nour');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nour);
    const client = { id: 'c1', name: 'Café El Ali', city: 'Sousse', email: '', paymentTermsDays: 0, withholdingRate: 0 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: n('8000'), openingDate: '2026-01-01', isDefault: true, statementBalance: '' } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client },
    ] })).statut).toBe(200);
    // 63,450 HT + 19 % (12,056) + 1 DT de timbre = 76,506 DT.
    const doc = { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: '2026-11-10', dueDate: '2026-11-10', clientId: 'c1', createdAt: 10, subject: 'Gâteaux',
      lines: [{ label: 'Gâteaux', description: '', qty: n('1'), unit: '', unitPrice: n('63.450'), vatRate: 19 }],
      discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, exchangeRate: '', notes: '', currency: 'DT', regimeTva: 'reel', payments: [] };
    const em = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, nour, { document: doc, client, revision: null, rang: 30, netAPayer: '76.506' });
    expect(em.statut, JSON.stringify(em.corps)).toBe(200);
    const erreurs: string[] = [];
    const cx = await contexte(nour);
    await cx.clock.setFixedTime(new Date('2026-11-13T10:00:00+01:00'));
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    p.on('dialog', (d) => { erreurs.push(`fenêtre du navigateur : ${d.message()}`); void d.dismiss(); });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/tresorerie`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await plusTard(p);
    await p.evaluate(() => { location.hash = '#/doc/f1'; });
    await p.locator('#ed-geste #pay').click({ timeout: 20_000 });
    const f = p.locator('.modal').filter({ has: p.locator('#pf2') });
    await f.waitFor({ timeout: 10_000 });
    expect(await f.locator('select[name=accountId]').count()).toBe(0);
    const note = f.locator('.pf-especes-sans-caisse');
    await f.locator('[data-mode=virement]').click();
    expect(await note.isVisible()).toBe(false);
    await f.locator('[data-mode=especes]').click();
    expect(net(await note.innerText())).toBe('Pas encore de caisse : ces espèces seront rangées sur « BIAT », et la Trésorerie ne suivra pas le tiroir. Créer ma caisse…');
    await p.screenshot({ path: path.join(PHOTOS, 'especes-sans-caisse-3.png') });
    await note.getByRole('button', { name: 'Créer ma caisse…' }).click();
    const af = p.locator('.modal').filter({ has: p.locator('#af') });
    await af.waitFor({ timeout: 10_000 });
    await af.locator('#ok').click();
    await expect.poll(() => af.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => note.isVisible(), { timeout: 10_000 }).toBe(false);
    await f.locator('#ok').click();
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // La caisse arrive au serveur avec l'envoi suivant de l'écran : on l'attend, sans lire trop tôt.
    await expect.poll(async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[])
      .find((o) => o.collection === 'accounts' && (o.contenu as Obj).kind === 'caisse')?.contenu as Obj | undefined)?.name, { timeout: 15_000 }).toBe('Caisse');
    const caisse = (((await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[])
      .find((o) => o.collection === 'accounts' && (o.contenu as Obj).kind === 'caisse')?.contenu ?? {}) as Obj;
    await expect.poll(async () => {
      const o = (await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[];
      return ((o.find((x) => x.collection === 'documents' && x.cle === 'f1')?.contenu as Obj)?.payments as Obj[] || []).map((x) => `${x.method} ${x.accountId === caisse.id ? 'caisse' : x.accountId}`);
    }, { timeout: 15_000 }).toEqual(['especes caisse']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
});
