// Le Catalogue dans la nouvelle DA (1.278.0), comme le Stock et la Trésorerie : l'en-tête (chemin, titre de l'onglet,
// phrase), quatre chiffres au-dessus des onglets (ce qu'on vend, sans prix, marge moyenne, modèles ou exemples), les
// onglets en barre segmentée, la liste dans une carte. La marge ne se lit que sur ce qui a un prix ET un coût, et dit ce
// qui se vend sans marge. Le chiffre des modèles ouvre leur onglet. Au téléphone, rien ne déborde.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'tests/web/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('le Catalogue dans la nouvelle DA', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-catalogue-'));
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
    return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
  };
  const plusTard = async (p: Page) => {
    await p.waitForTimeout(300);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };

  it('l\'en-tête, ce qui demande un geste, les onglets ; la marge sur ce qui a un coût ; les modèles s\'ouvrent ; au téléphone rien ne déborde', async () => {
    const email = `catalogue-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Mehdi Trabelsi', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Atelier Trabelsi' })).id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // Cinq prestations : une avec sa marge (120,500 pour 72,300 de coût), une vendue sous son coût (45,250 pour 47,800),
    // une sans prix, une sans coût saisi mais suivie en stock (5 en stock à 10,000 : son coût est son coût moyen, 1.387.66).
    // La marge se lit sur ces trois-là : (48,200 − 2,550 + 23,750) / (120,500 + 45,250 + 33,750) = 69,400 / 199,500
    // = 34,78… % → 34,8 %.
    const art = (id: string, label: string, prix: number, cout: number, suivi = false) => ({ collection: 'catalog', cle: id, rang: 0, revision: null,
      contenu: { id, label, unit: 'u', unitPrice: { '~n': String(prix) }, unitCost: { '~n': String(cout) }, vatRate: 19,
        ...(suivi ? { tracked: true, initialQty: { '~n': '5' }, initialCost: { '~n': '10' } } : {}) } });
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      art('pose', 'Pose de faïence (m²)', 120.5, 72.3), art('depl', 'Déplacement Grand Tunis', 45.25, 47.8),
      art('devis', 'Étude sur place', 0, 0), art('joint', 'Joint époxy (seau)', 33.75, 0, true),
      // Une cinquième, vendue 60,000 sans aucun coût (ni saisi, ni stock) : elle n'entre pas dans la marge.
      art('conseil', 'Conseil de pose', 60, 0)] });
    expect(ecrit.motif ?? 'écrit').toBe('écrit');
    expect((ecrit.revisions as unknown[] | undefined)?.length).toBe(5);

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => {
      if (!location.protocol.startsWith('http')) return;
      sessionStorage.setItem('skanfact.jeton', j);
      localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false }));
    }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await p.locator('#list-wrap tfoot').waitFor({ timeout: 20_000 });
    await plusTard(p);

    // L'en-tête du modèle : le chemin, le nom de la page (celui du menu, 1.390.389), la phrase.
    expect(net(await p.locator('#cat-head .chemin').innerText())).toBe('Accueil Catalogue');
    expect(net(await p.locator('#cat-head h1').innerText())).toMatch(/^Catalogue( i)?$/);
    expect(net(await p.locator('#cat-head .sous').innerText())).toBe('Ce que tu vends, avec son prix, sa TVA et son unité : tes devis et tes factures le reprennent d\'un clic');
    // (1.390.468) Ce qui demande un geste, à côté de la recherche, seulement s'il y en a ; le pied compte la sélection et sa marge.
    const montrer = async () => (await p.locator('#ca .segment [data-f]').allInnerTexts()).map(net);
    expect(await montrer()).toEqual(['Tous', 'Sans prix 1', 'À perte 1']);
    expect(net(await p.locator('#list-wrap tfoot').innerText())).toBe('5 articles 1 suivi en stock 34,8 % en moyenne 50,000 valeur, au coût moyen');
    // Les onglets : une barre segmentée, l'onglet ouvert le dit, chacun compte ce qu'il garde.
    expect((await p.locator('#cat-tabs.pa-seg button').allInnerTexts()).map(net)).toEqual(['Articles 5', 'Modèles de documents', 'Textes prédéfinis']);
    expect(await p.locator('#cat-tabs.pa-seg button[aria-selected=true]').getAttribute('data-tab')).toBe('presta');
    expect(await p.locator('.lf.mg #list-wrap table.list tbody tr').count()).toBe(5);
    await p.screenshot({ path: path.join(PHOTOS, 'catalogue-da-1.png') });

    // L'onglet des modèles : la phrase et la sélection suivent.
    await p.locator('#cat-tabs button[data-tab=modeles]').click();
    await expect.poll(() => p.locator('#cat-tabs button[aria-selected=true]').innerText()).toBe('Modèles de documents');
    expect(await p.locator('#cat-tabs button[aria-selected=true]').count()).toBe(1);
    expect(net(await p.locator('#cat-head .sous').innerText())).toBe('Des devis et des factures prêts à reprendre, enregistrés depuis une pièce');
    expect(await p.locator('[data-pane=modeles]').isVisible()).toBe(true);
    expect(await p.locator('[data-pane=presta]').isVisible()).toBe(false);

    // Une prestation reçoit son prix : « Sans prix » disparaît, sans recharger la page.
    await p.locator('#cat-tabs button[data-tab=presta]').click();
    await p.locator('#list-wrap tr[data-ouvrir=devis]').click();
    await p.locator('#modal-root input[name=unitPrice]').fill('25');
    await p.locator('#modal-root .modal-actions .btn-primary').click();
    await expect.poll(montrer).toEqual(['Tous', 'À perte 1']);

    // Au téléphone : les onglets sur une ligne, rien ne déborde de la page ni d'un chiffre.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.waitForTimeout(400);
    const lignes = await p.locator('#cat-tabs button').evaluateAll((bs) => new Set(bs.map((b) => Math.round(b.getBoundingClientRect().top))).size);
    expect(lignes).toBe(1);
    const debord = await p.evaluate(() => {
      const largeur = document.documentElement.clientWidth;
      const hors = [...document.querySelectorAll('#list-wrap .k-prix, #list-wrap .k-stock, #list-wrap .cherche')].filter((x) => x.getBoundingClientRect().right > largeur + 0.5 || x.scrollWidth > x.clientWidth + 1).length;
      // Une ligne ne dépasse pas de sa carte (vu à l'essai : coupée à droite).
      const carte = document.querySelector('#list-wrap .lf-tab')?.getBoundingClientRect().right ?? 0;
      const coupes = [...document.querySelectorAll('#list-wrap table.list tbody tr, #list-wrap table.list tfoot tr')]
        .filter((x) => x.getBoundingClientRect().right > carte + 0.5).map((x) => `${x.tagName}.${x.className}:${Math.round(x.getBoundingClientRect().right - carte)}`);
      return { page: document.documentElement.scrollWidth - largeur, hors, coupes };
    });
    expect(debord).toEqual({ page: 0, hors: 0, coupes: [] });
    await p.screenshot({ path: path.join(PHOTOS, 'catalogue-da-2-telephone.png'), fullPage: true });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
