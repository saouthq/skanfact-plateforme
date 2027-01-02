// La maquette des Réglages, validée par Skander le 14/12/2026 (docs/maquettes/reglages/reglages.html), appliquée pour de
// vrai : seize pages en cinq groupes, une recherche qui trouve chaque réglage là où il vit maintenant, une barre
// d'enregistrement, le modèle de facture avec son aperçu, au téléphone comme à l'ordinateur. Ce que le parcours tient,
// à la souris :
//   - chaque page s'ouvre, depuis son adresse, avec son titre et sa carte ;
//   - la recherche trouve un réglage déplacé (les objectifs partis dans Statistiques, les nouveautés dans Affichage, la
//     lecture par l'IA dans Confidentialité) et mène à sa carte ;
//   - un réglage enregistré revient après rafraîchissement, sur la même page ;
//   - au téléphone, la page « Modèle de facture » montre l'aperçu de la facture, au-dessus des choix ;
//   - un rôle sans droits (un commercial) ne voit ni l'équipe, ni l'abonnement, ni les sauvegardes, et lit la fiche
//     sans pouvoir l'écrire.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
// Les seize pages de la maquette, dans l'ordre de ses cinq groupes.
const PAGES = ['entreprise', 'modele', 'regles', 'efacture', 'caisse', 'emails', 'paiement', 'comptable', 'compte', 'equipe', 'abonnement',
  'sauvegardes', 'confidentialite', 'modules', 'affichage', 'aide'];

describe('la maquette des Réglages (14/12/2026)', () => {
  let nav: Browser; let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-parametres-maquette-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    // Rien « à venir » : la caisse et la facture électronique ont leur page (elles restent cachées tant qu'elles sont à
    // venir : tests/web/a-venir-1379.test.ts).
    process.env.SKANFACT_A_VENIR = '';
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    await admin.connect();
    nav = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8' } });
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await admin.end(); await nav?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (m: string, c: string, j?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${c}`, { method: m, headers: { ...(j ? { authorization: `Bearer ${j}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const t = await r.text(); return { statut: r.status, corps: (t ? JSON.parse(t) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${nom.toLowerCase()}.${Date.now()}${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const c = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } });
    return { email, j: String(c.corps.jeton) };
  };
  // Leila, son atelier de couture en nom propre, la fiche faite par l'API.
  const monter = async () => {
    const leila = await personne('Leila');
    const ent = String((await api('POST', '/entreprises', leila.j, { raisonSociale: 'Atelier Leila Gharbi' })).corps.id);
    const o = (await api('GET', `/entreprises/${ent}/dossier-v10`, leila.j)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const f = o.find((x) => x.collection === '_racine' && x.cle === 'company');
    await api('POST', `/entreprises/${ent}/dossier-v10`, leila.j, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: f ? f.revision : null,
      contenu: { ...(f ? f.contenu : {}), setupDone: true, activity: 'commerce', formeJuridique: 'physique', address: 'Rue de Marseille 7\n1000 Tunis', phone: '+216 71 333 444' } }] });
    return { j: leila.j, ent };
  };
  const fiche = async (x: { j: string; ent: string }) => ((await api('GET', `/entreprises/${x.ent}/dossier-v10`, x.j)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[])
    .find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu ?? {};
  const ouvrir = async (x: { j: string; ent: string }, adresse: string, telephone = false) => {
    const cx = await nav.newContext({ viewport: telephone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(telephone ? { hasTouch: true } : {}) });
    await cx.addInitScript((jj) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', jj); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, x.j);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${x.ent}${adresse}`);
    await p.locator('#rg').waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3000 }).catch(() => undefined);
    return { p, erreurs };
  };
  const pageVue = (p: Page, id: string) => p.locator(`#rg section[data-pane="${id}"]`).first();

  it('chaque page s\'ouvre depuis son adresse, avec son titre, sa carte, et sa ligne allumée dans le menu des réglages', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '#/parametres');
    expect(net(await p.locator('#view h1').first().innerText())).toBe('Réglages');
    // (1.390.285, Skander 15/12) Ouverts depuis leur adresse, les Réglages replient la barre : une seule colonne de menus.
    await expect.poll(() => p.evaluate(() => document.body.classList.contains('barre-repliee'))).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'parametres-maquette-0-ensemble.png') });
    // Le compte et sa liste disent le même chiffre : trois gestes montrés, et ce qui reste au-delà dit.
    const annonce = Number((net(await p.locator('#rg h2').filter({ hasText: /^Encore \d+ gestes?/ }).first().innerText()).match(/\d+/) || ['0'])[0]);
    const montres = await p.locator('#rg [data-rg-vers]').filter({ visible: true }).count();
    const reste = Number((net(await p.locator('#rg-afaire-reste').innerText().catch(() => '')).match(/\d+/) || ['0'])[0]);
    expect(annonce).toBeGreaterThan(3);
    expect(montres + reste).toBe(annonce);
    // Les seize pages, dans l'ordre de la maquette, et rien d'autre.
    expect(await p.locator('#set-tabs [data-tab]:not([data-tab="accueil"])').evaluateAll((xs) => xs.map((b) => (b as HTMLElement).dataset.tab))).toEqual(PAGES);
    for (const id of PAGES) {
      const nom = net(await p.locator(`#set-tabs [data-tab="${id}"]`).innerText());
      await p.evaluate((h) => { location.hash = h; }, `#/parametres/${id}`);
      await expect.poll(() => pageVue(p, id).isVisible(), { timeout: 10_000 }).toBe(true);
      // Une seule page à la fois, sa ligne allumée, son titre, au moins une carte.
      expect(await p.locator('#rg section[data-pane]:visible').evaluateAll((xs) => [...new Set(xs.map((s) => (s as HTMLElement).dataset.pane))])).toEqual([id]);
      expect(await p.locator('#set-tabs .active').evaluateAll((xs) => xs.map((b) => (b as HTMLElement).dataset.tab))).toEqual([id]);
      // Une seule tête, la même pour toutes les pages : un seul titre, celui de la page.
      expect(await p.locator('#view h1:visible').allInnerTexts()).toEqual([nom.replace(/\s*\d+$/, '')]);
      expect(await p.locator(`#rg section[data-pane="${id}"]:visible .panel`).count()).toBeGreaterThan(0);
    }
    await p.screenshot({ path: path.join(PHOTOS, 'parametres-maquette-1-pages.png') });
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 180_000);

  it('la recherche trouve un réglage déplacé, et mène à sa carte', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '#/parametres');
    const chercher = async (mot: string) => {
      await p.locator('#set-q').fill(mot);
      await expect.poll(() => p.locator('#set-res').isVisible()).toBe(true);
      return p.locator('#set-res [data-go]').evaluateAll((xs) => xs.map((b) => (b as HTMLElement).dataset.go));
    };
    // Les objectifs vivent dans Statistiques : la recherche y mène.
    expect(await chercher('objectif')).toContain('#stats');
    // La lecture par l'IA est passée dans « Confidentialité » ; les nouveautés dans « Affichage ».
    expect(await chercher('ocr')).toContain('p-ocr');
    expect(await chercher('nouveautés')).toContain('p-volontaire');
    await p.locator('#set-res [data-go="p-volontaire"]').click();
    await expect.poll(() => pageVue(p, 'affichage').isVisible(), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => p.locator('#p-volontaire').isVisible()).toBe(true);
    expect(await p.evaluate(() => location.hash)).toBe('#/parametres/affichage');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('un réglage enregistré revient après rafraîchissement, sur la même page', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '#/parametres/regles');
    // Un seuil qui discrimine : trois décimales, rien de rond.
    const seuil = p.locator('#pf input[name="withholdingThreshold"]');
    await p.locator('#p-facturation').scrollIntoViewIfNeeded();
    if (!await seuil.isVisible()) await p.locator('#rg-regles-av > summary').click();
    await seuil.fill('1234.567');
    await expect.poll(() => p.locator('#save-bar').evaluate((b) => !b.classList.contains('save-bar-repos') && !(b as HTMLElement).hidden)).toBe(true);
    await p.locator('#save-bar #save').click();
    // Le serveur garde un nombre décimal sous la forme { '~n': '…' } : on lit son texte.
    const lu = (v: unknown) => Number(v && typeof v === 'object' ? (v as Record<string, unknown>)['~n'] : v);
    await expect.poll(async () => lu((await fiche(x)).withholdingThreshold), { timeout: 10_000 }).toBe(1234.567);
    await p.reload();
    await p.locator('#rg').waitFor({ timeout: 25_000 });
    expect(await p.evaluate(() => location.hash)).toBe('#/parametres/regles');
    await expect.poll(() => pageVue(p, 'regles').isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await p.locator('#pf input[name="withholdingThreshold"]').inputValue())).toBe('1 234,567');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('au téléphone, « Modèle de facture » montre l\'aperçu de la facture, au-dessus des choix', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '#/parametres/modele', true);
    const mini = p.locator('#rg-apercu-mini');
    await expect.poll(() => mini.isVisible(), { timeout: 10_000 }).toBe(true);
    const m = await mini.boundingBox(), choix = await p.locator('#p-modele').boundingBox();
    expect(m && m.width).toBeGreaterThan(60);
    expect(m && choix && m.y < choix.y).toBe(true);
    // L'aperçu est une vraie facture : son numéro s'y lit, et la page ne déborde pas de l'écran.
    await expect.poll(() => mini.evaluate((f) => (f as HTMLIFrameElement).contentDocument?.body?.innerText || ''), { timeout: 10_000 }).toMatch(/FAC-\d{4}-\d{3}/);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'parametres-maquette-2-telephone.png') });
    // « ‹ Réglages » ramène à la vue d'ensemble, qui tient dans la largeur du téléphone.
    await p.getByRole('link', { name: 'Réglages' }).or(p.getByRole('button', { name: 'Réglages' })).filter({ visible: true }).first().click();
    await expect.poll(() => p.locator('#rg section[data-pane="accueil"]').first().isVisible(), { timeout: 10_000 }).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'parametres-maquette-3-telephone-ensemble.png') });
    const larges = await p.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 8).map((e) => `${e.tagName}#${e.id}.${String(e.className).slice(0, 40)} ${Math.round(e.getBoundingClientRect().right)}`));
    expect(larges).toEqual([]);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('un rôle sans droits ne voit pas ce qu\'il ne doit pas voir, et lit la fiche sans l\'écrire', async () => {
    const x = await monter();
    const sami = await personne('Sami');
    await admin.query('insert into socle.membre (utilisateur, entreprise, roles) select u.id, $2, $3 from socle.utilisateur u where u.email = $1', [sami.email, x.ent, ['commercial']]);
    const { p, erreurs } = await ouvrir({ j: sami.j, ent: x.ent }, '#/parametres');
    const pages = await p.locator('#set-tabs [data-tab]').evaluateAll((xs) => xs.map((b) => (b as HTMLElement).dataset.tab));
    expect(pages).toContain('entreprise');
    expect(pages).toContain('compte');
    expect(pages).not.toContain('equipe');
    expect(pages).not.toContain('abonnement');
    // La recherche ne mène pas non plus à ce qui lui est caché.
    await p.locator('#set-q').fill('abonnement');
    await expect.poll(() => p.locator('#set-res').isVisible()).toBe(true);
    expect(await p.locator('#set-res [data-go="p-abonnement"], #set-res [data-go="p-equipe"]').count()).toBe(0);
    // Les sauvegardes : une phrase dit qui les règle, sans leurs cartes.
    await p.evaluate(() => { location.hash = '#/parametres/sauvegardes'; });
    await expect.poll(() => pageVue(p, 'sauvegardes').isVisible(), { timeout: 10_000 }).toBe(true);
    expect(await p.locator('#p-mes-sauvegardes, #p-export').count()).toBe(0);
    expect(net((await p.locator('#rg section[data-pane="sauvegardes"]').allInnerTexts()).join(' '))).toContain('se règlent par le propriétaire ou un administrateur');
    // La fiche : lue, pas écrite ; le bandeau le dit.
    await p.evaluate(() => { location.hash = '#/parametres/entreprise'; });
    await expect.poll(() => pageVue(p, 'entreprise').isVisible(), { timeout: 10_000 }).toBe(true);
    expect(await p.locator('#pf input[name="name"]').isDisabled()).toBe(true);
    expect(await p.locator('#rg [data-lecture]').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);
});
