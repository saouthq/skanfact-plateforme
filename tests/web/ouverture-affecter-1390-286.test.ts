// 1.390.286 (essai B n° 95) — Le client ouvre sa banque avec un solde de départ : l'écriture arrive au brouillard du cabinet,
// 532 contre le compte d'attente 471 (« à affecter : apport, retrait de la banque ou solde déjà repris »). Le menu de
// l'écriture n'offrait que « Valider », « Joindre », « Poser une question » : le 471 restait ouvert jusqu'à la clôture.
// « Affecter le solde de départ… » passe une OD du même jour, 471 contre le compte choisi, et ne se propose plus ensuite.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('1.390.286 : le solde de départ au compte d\'attente s\'affecte d\'un geste (essai B n° 95)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-ouverture-286-'));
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
  const plusTard = async (p: import('playwright-core').Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };

  it('le cabinet affecte au compte courant de l\'associé le solde de départ de la BIAT, et le geste ne se propose plus', async () => {
    const leila = await personne('leila');
    const cab = await api('POST', '/cabinets', leila, { nom: 'Cabinet Jlassi Conseil' });
    const cabinet = String(cab.corps.id);
    const sarra = await personne('sarra');
    const ent = String((await api('POST', '/entreprises-essai', sarra)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, sarra);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, sarra, { codeCabinet: String(cab.corps.code), perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, leila)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, sarra, { changements: [
      { collection: 'accounts', cle: 'a-biat', rang: 20, revision: null, contenu: { id: 'a-biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', opening: { '~n': '48250.375' }, openingDate: '2026-11-01', isDefault: true } },
    ] })).statut).toBe(200);
    type Ecriture = { id: string; date: string; statut: string; libelle: string; journal: string; lignes: { compte: string; debit: string; credit: string }[] };
    const ouverture = async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?piece=OUVERTURE&limite=50`, leila)).corps.ecritures as Ecriture[] ?? []);
    const lues = async () => (await ouverture()).map((x) => [x.journal, x.date, x.statut, ...x.lignes.map((l) => `${l.compte} ${l.debit} ${l.credit}`)].join(' | ')).sort();
    await expect.poll(lues, { timeout: 20_000 }).toEqual(['BQ | 2026-11-01 | brouillard | 532 48250.375 0.000 | 471 0.000 48250.375']);
    const id = (await ouverture())[0]?.id ?? '';

    const cx = await contexte(leila);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/saisie/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    const geste = 'Affecter le solde de départ…';
    const ouvrirMenu = async () => {
      if (!await p.getByRole('menuitem').count()) await p.locator(`[data-rowmenu="B:${id}"]`).first().click({ timeout: 2_000 }).catch(() => {});
      return p.getByRole('menuitem').filter({ hasText: geste }).count();
    };
    await expect.poll(ouvrirMenu, { timeout: 20_000 }).toBe(1);
    await p.getByRole('menuitem').filter({ hasText: geste }).click();
    const fen = p.locator('.modal-bg').last();
    await expect.poll(async () => net(await fen.innerText()), { timeout: 10_000 }).toMatch(/Affecter le solde de départ de BIAT .*48 250,375 DT attendent au compte d'attente 471 depuis le 01\/11\/2026/);
    await p.screenshot({ path: path.join(PHOTOS, 'ouverture-affecter.png') });
    // « Un autre compte » ouvre sa case ; un compte d'une lettre se refuse en montrant la case.
    await fen.locator('input[name=k][value=autre]').check();
    await expect.poll(() => fen.locator('#ao-autre:visible').count()).toBe(1);
    await fen.locator('[name=compte]').fill('4');
    await fen.locator('#ok').click();
    await expect.poll(async () => net(await p.locator('body').innerText())).toContain('Écris le numéro du compte où va ce solde');
    expect(await fen.locator('[name=compte]').evaluate((x) => x === document.activeElement)).toBe(true);
    // L'apport de l'associé : l'OD du même jour sort les 48 250,375 du 471.
    await fen.locator('input[name=k][value=apport]').check();
    await fen.locator('#ok').click();
    await expect.poll(lues, { timeout: 20_000 }).toEqual([
      'BQ | 2026-11-01 | brouillard | 532 48250.375 0.000 | 471 0.000 48250.375',
      'OD | 2026-11-01 | brouillard | 471 48250.375 0.000 | 4421 0.000 48250.375']);
    await expect.poll(async () => net(await p.locator('body').innerText()), { timeout: 10_000 }).toContain('Solde de départ affecté au 4421 : 48 250,375 DT au brouillard, à valider.');
    // Affectée, l'ouverture ne propose plus le geste (deux affectations videraient le compte d'attente deux fois).
    await p.keyboard.press('Escape');
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    await expect.poll(async () => { if (!await p.getByRole('menuitem').count()) await p.locator(`[data-rowmenu="B:${id}"]`).first().click({ timeout: 2_000 }).catch(() => {}); return p.getByRole('menuitem').count(); }, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(await p.getByRole('menuitem').filter({ hasText: geste }).count()).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('(A n° 10) le premier relevé qui ne part pas du solde du livre offre « Reprendre les soldes d\'ouverture… » à l\'endroit où il le dit', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Atelier Zitouna' })).corps.entreprise);
    const id = String((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2027-03-12', journal: 'BQ', piece: 'BQ-0312', libelle: 'Versement espèces',
      lignes: [{ compte: '532', debit: '517,284' }, { compte: '706', credit: '517,284' }] })).corps.id);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [id] })).statut).toBe(200);
    // La banque disait 12 406,915 au 1er mars ; le livre, rien : l'ouverture n'a pas été reprise.
    expect((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2027, compte: '532', banque: 'BIAT', fichier: 'mars.csv', empreinte: 'd'.repeat(64),
      soldeDebut: '12406,915', soldeFin: '12924,199', lignes: [{ date: '2027-03-12', libelle: 'VERSEMENT ESPECES', reference: '', montant: '517,284' }] })).statut).toBe(201);
    const cx = await contexte(associe);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2027`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    const piste = p.locator('.bqp-pi').filter({ hasText: 'Le premier relevé ne part pas du solde du livre' });
    await expect.poll(async () => net(await piste.innerText().catch(() => '')), { timeout: 20_000 }).toMatch(/commence à 12 406,915 DT ; le livre 532 disait 0,000 DT la veille/);
    await piste.locator('#bq-reprendre-soldes').click();
    await expect.poll(async () => net(await p.locator('.modal-bg').last().innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Reprendre les soldes d'ouverture d'Atelier Zitouna/);
    await p.screenshot({ path: path.join(PHOTOS, 'banque-reprendre-soldes.png') });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
