// 1.390.396 (N54, N58 et N60, essai du Cabinet) — Le tableau de bord, à l'ouverture, sur l'ordinateur et au téléphone.
//   - tant que les livres ne sont pas lus, rien n'est « en retard », ni « Rien d'urgent » : la page dit qu'elle lit ;
//   - un mois tout validé est « prêt » au tableau de bord comme aux Échéances ;
//   - au téléphone, un dossier s'ouvre sur sa fiche, en haut.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('1.390.396 — le tableau de bord à l\'ouverture', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-ouverture-'));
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
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  const moisMoins = (n: number) => { const d = new Date(); return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - n, 1)).toISOString().slice(0, 7); };
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined); };

  it('rien n\'est en retard avant la lecture ; un seul état par mois ; au téléphone, la fiche du dossier, en haut', async () => {
    const email = `associe-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Associe', motDePasse: 'Un-bon-mot-de-passe' });
    const associe = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', associe, { methode: 'application' });
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    // Huit dossiers tenus depuis trois mois, rien de saisi : de vrais retards, une fois lus. Studio Kairos a son dernier mois validé.
    const fini = moisMoins(1), ids: string[] = [];
    for (const nom of ['Studio Kairos', 'Atelier Un', 'Atelier Deux', 'Atelier Trois', 'Atelier Quatre', 'Atelier Cinq', 'Atelier Six', 'Atelier Sept']) {
      const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: nom })).corps.entreprise);
      expect((await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, associe, { contenu: { forme: 'SUARL', from: moisMoins(3) }, revision: null })).statut).toBeLessThan(300);
      ids.push(ent);
    }
    const kairos = String(ids[0]);
    const piece = await api('POST', `/entreprises/${kairos}/compta/ecritures`, associe, { date: `${fini}-14`, journal: 'OD', piece: 'OD-1', libelle: 'Honoraires', lignes: [{ compte: '6226', debit: '100,125' }, { compte: '401', credit: '100,125' }] });
    expect((await api('POST', `/entreprises/${kairos}/compta/ecritures/valider`, associe, { ids: [String(piece.corps.id)] })).statut).toBe(200);

    const erreurs: string[] = [];
    // Les livres se lisent quand on ouvre la vanne : ce que la page dit avant se regarde à loisir.
    const ouvrir = async (options: Parameters<Browser['newContext']>[0]) => {
      const p = await (await navigateur.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...options })).newPage();
      p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
      await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
      // `lire` rend les premières lectures ; les suivantes attendent `suite` : arrivées après la fenêtre, elles redessinaient la page à la place de ce qu'on regarde.
      let lire = () => {}, suite = () => {}, ouverte = false, enRoute = 0;
      const vanne = new Promise<void>((r) => { lire = () => { ouverte = true; r(); }; }), apres = new Promise<void>((r) => { suite = r; });
      await p.route(/\/v1\/cabinets\/[^/]+\/(questions|production)/, async (r) => {
        if (ouverte) { await apres; await r.continue(); return; }
        enRoute++;
        await vanne;
        const q = await r.fetch();
        await r.fulfill({ response: q });
        enRoute--;
      });
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/production`);
      await p.locator('#tb-afaire').waitFor({ timeout: 20_000 });
      await plusTard(p);
      return { p, lire, suite, enRoute: () => enRoute };
    };
    const dit = (p: Page) => p.locator('body').innerText().then(net);
    const urgences = (p: Page) => p.evaluate(() => (window as unknown as { __nouvelles: () => { sous: string }[] }).__nouvelles().map((x) => x.sous));
    const avantLecture = async (p: Page, photo: string) => {
      expect(await dit(p)).not.toMatch(/en retard|Rien d'urgent/);
      expect(net(await p.locator('#tb-afaire').innerText())).toMatch(/^(À faire maintenant|Lecture des livres : ce qui est à faire s'affiche dès qu'ils sont lus\.$)/);
      expect((await urgences(p)).filter((x) => /urgent|Échéances/.test(x))).toEqual([]);
      await p.screenshot({ path: path.join(PHOTOS, photo) });
    };

    // ── L'ordinateur ────────────────────────────────────────────────────────────────────────────────────
    const { p, lire, suite, enRoute } = await ouvrir({ viewport: { width: 1440, height: 1100 } });
    await avantLecture(p, 'cabinet-ouverture-1-avant.png');
    expect(await p.locator('#nav-echeances').isVisible()).toBe(false);
    // Les livres arrivent pendant qu'on cherche : la liste des dossiers les attend, et se dessine quand la recherche se ferme.
    await p.evaluate(() => { location.hash = '#/dossiers'; });
    const moisDits = () => p.locator('#view tr[data-id] .cd-mo-c').allInnerTexts().then((l) => l.map(net));
    await expect.poll(async () => (await moisDits()).filter((x) => x === '…').length, { timeout: 15_000 }).toBe(8);
    await p.keyboard.press('Control+k');
    await p.locator('#palette-root').waitFor({ timeout: 10_000 });
    lire();
    await expect.poll(() => p.locator('#nav-echeances').innerText(), { timeout: 20_000 }).toMatch(/^\d+$/);
    await expect.poll(enRoute).toBe(0);
    await p.waitForTimeout(250);   // la page range ce qu'elle vient de recevoir, toujours sous la fenêtre
    await p.keyboard.press('Escape');
    await expect.poll(async () => (await moisDits()).filter((x) => x === '…').length, { timeout: 5_000 }).toBe(0);
    suite();
    await p.evaluate(() => { location.hash = '#/production'; });
    await expect.poll(() => p.locator('#tb-afaire').innerText().then(net), { timeout: 20_000 }).toMatch(/en retard de \d+ jours?|\d+ dates passées/);

    // ── Un mois tout validé : prêt ici, prêt aux Échéances ─────────────────────────────────────────────
    const etape = (e: string) => p.locator(`#tb-campagne [data-tb-etape="${e}"]`);
    await expect.poll(() => etape('declare').getAttribute('title'), { timeout: 15_000 }).toBe('Studio Kairos');
    expect(await etape('revise').locator('.tb-et-n').innerText()).toBe('0');
    expect(net(await p.locator('#tb-campagne .tb-h-pp').innerText())).toMatch(/^1 prête à déclarer · /);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-ouverture-2-lu.png') });
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/echeances`);
    const nomDuMois = new Date(`${fini}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', timeZone: 'UTC' });
    await p.locator('#page-ech .ec-i').filter({ hasText: new RegExp(`Déclaration d(e |['’])${nomDuMois}`) }).first().click({ timeout: 20_000 });
    await expect.poll(() => p.locator('#page-ech .ec-det .ec-r').filter({ hasText: 'Studio Kairos' }).innerText().then(net), { timeout: 15_000 }).toMatch(/validé : la déclaration peut se préparer/);

    // ── Le téléphone : la même attente, puis la fiche du dossier, en haut ───────────────────────────────
    const { p: t, lire: lireT, suite: suiteT } = await ouvrir({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await avantLecture(t, 'cabinet-ouverture-3-telephone.png');
    lireT(); suiteT();
    const ligne = t.locator(`#tb-grille tr[data-tb-id="${ids[7]}"]`);
    await ligne.waitFor({ timeout: 20_000 });
    // Les livres arrivent encore : la ligne se redessine sous le geste.
    await expect.poll(() => ligne.scrollIntoViewIfNeeded({ timeout: 2_000 }).then(() => true, () => false), { timeout: 20_000 }).toBe(true);
    await t.evaluate(() => window.scrollBy(0, 300));
    const defile = () => t.evaluate(() => Math.round(Math.max(window.scrollY, document.querySelector('main')?.scrollTop ?? 0)));
    expect(await defile()).toBeGreaterThan(300);
    await ligne.locator('td.cl').tap();
    await expect.poll(() => t.evaluate(() => location.hash)).toBe(`#/dossier/${ids[7]}`);
    await expect.poll(() => t.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/Atelier Sept/);
    await t.waitForTimeout(600);
    expect(await defile()).toBe(0);
    await t.screenshot({ path: path.join(PHOTOS, 'cabinet-ouverture-4-fiche.png') });
    expect(erreurs).toEqual([]);
  }, 240_000);
});
