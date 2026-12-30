// 1.390.471 (Skander, 28/12/2026) : la fenêtre « Désigner l'entreprise SkanFact » ne montrait que son entreprise d'essai, déjà choisie ; la vraie, celle de
// son père, n'y était pas. Et le menu « ⋯ » d'un dossier tenu par un cabinet s'ouvrait vide. Ce que le parcours vérifie, à la souris :
//   - rien n'est choisi d'avance ; sans choix, la fenêtre dit ce qui manque et montre le champ ; elle dit quel compte faire inviter ;
//   - administrateur, on la désigne, et la fenêtre dit à qui elle est ; un cabinet coché « essai » se range avec ses dossiers et ne reçoit rien ;
//   - un dossier tenu mène à son cabinet et permet de lui écrire ; un menu sans aucun geste ne se montre pas.
// Et ce que la console montrait au tout début, peu de clients et rien de désigné : l'accueil sans rien à décider, « … » hors du cadre entre 1 280 et
// 1 500 points, la facture de l'an prochain sur la fiche d'un cabinet, un essai qu'on ne rangeait que depuis la liste.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..'), PHOTOS = path.join(RACINE, 'dist/photos'), MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('désigner l\'entreprise SkanFact, et le menu d\'un dossier tenu', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-designer-')), veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-designer-veille-')), 'veille.json');
  const erreurs: string[] = [], essai = `c471-${Date.now() % 1_000_000}`;
  let jD = '', vraie = '', cabinet = '', gestionnaire = '', mail = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (qui: string, nom: string) => {
    const email = `${essai}-${qui}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } })).corps.jeton);
    return { email, jeton, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0]?.id) };
  };
  const ouvrir = async (hash: string, largeur = 1440, avant?: (p: Page) => Promise<unknown>) => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jD);
    const p = await cx.newPage(); p.on('pageerror', (e) => erreurs.push(e.message));
    if (avant) await avant(p);
    await p.goto(`${serveur.adresse}/console/${hash}`);
    await expect.poll(() => p.locator('.c-cote, .c-entete').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  beforeAll(async () => {
    await admin.connect(); fs.mkdirSync(PHOTOS, { recursive: true });
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const fils = await personne('fils', 'Fils Direction'); mail = fils.email;
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', fils.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, fils.email, 'direction', 'essai de la désignation');
    const r = await api('POST', '/console/connexion', undefined, { email: fils.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
    jD = String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    await admin.query('delete from plateforme.facture_abonnement'); await admin.query('delete from plateforme.facture_cabinet'); await admin.query('delete from plateforme.editeur');
    // Son entreprise d'essai à lui, et la vraie, créée par son père, où il est administrateur.
    await api('POST', '/entreprises', fils.jeton, { raisonSociale: `Essai du fils ${essai}` });
    const pere = await personne('pere', 'Hédi Le Père');
    vraie = String((await api('POST', '/entreprises', pere.jeton, { raisonSociale: `Maison Belhaj ${essai}` })).corps.id);
    await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, array['administrateur'])`, [fils.id, vraie]);
    // Un cabinet d'essai qui tient assez de dossiers pour être facturé ; un vrai, qui en tient un.
    const a = await personne('associe', 'Nadia Associée'), b = await personne('associe2', 'Mounir Abidi');
    cabinet = String((await api('POST', '/cabinets', a.jeton, { nom: `Cabinet pour voir ${essai}` })).corps.id);
    for (let i = 1; i <= 6; i++) await api('POST', `/cabinets/${cabinet}/dossiers`, a.jeton, { raisonSociale: `Pour voir ${i} ${essai}` });
    gestionnaire = String((await api('POST', '/cabinets', b.jeton, { nom: `Fiduciaire du Golfe ${essai}` })).corps.id);
    await api('POST', `/cabinets/${gestionnaire}/dossiers`, b.jeton, { raisonSociale: `Pharmacie tenue ${essai}` });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.query('delete from plateforme.editeur'); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true }); });

  it('sans entreprise SkanFact, l\'accueil commence par elle et y mène ; la fiche du cabinet dit la facture qui attend', async () => {
    const p = await ouvrir('#/'), ligne = p.locator('.c-decider li', { hasText: 'Désigner l\'entreprise SkanFact, pour pouvoir facturer' });
    await ligne.waitFor({ timeout: 20_000 });
    expect(net(await ligne.innerText())).toMatch(/Tant que personne n'est désigné, aucune facture d'abonnement ne part\. Cela se fait une fois\. (?:Une facture attend|\d+ factures attendent)/);
    await ligne.getByRole('link', { name: /la désigner/i }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/reglages?onglet=factures');
    await expect.poll(() => p.locator('#rg-factures').evaluate((e) => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }).catch(() => false), { timeout: 15_000 }).toBe(true);
    await p.context().close();
    const c = await ouvrir(`#/cabinets/${cabinet}?onglet=abonnement`), abo = c.locator('section[aria-labelledby="cab-abonnement"]'), jour = String((await admin.query(`select to_char(now() at time zone 'Africa/Tunis', 'DD/MM/YYYY') j`)).rows[0].j);
    await abo.waitFor({ timeout: 20_000 });
    // Six dossiers, trois gratuits : trois à 60 dinars.
    expect(net(await abo.innerText())).toContain(`Sa facture de la période du ${jour} attend : 180,000 DT HT. Elle partira dès que l'entreprise SkanFact sera désignée`);
    await c.context().close();
    // La liste des clients ne le dit plus « gratuit » : ses trois dossiers payants, sa facture qui attend, ce qu'elle rapportera.
    // (cherché par son nom : sur la base de GitHub, d'autres essais ont créé assez de cabinets pour remplir la première page)
    const l = await ouvrir(`#/clients?type=cabinets&q=${encodeURIComponent(`Cabinet pour voir ${essai}`)}`), cab = l.locator('.c-table-clients tbody tr', { hasText: `Cabinet pour voir ${essai}` });
    await cab.waitFor({ timeout: 20_000 });
    expect(net(await cab.locator('.c-cl-abo').innerText())).toBe('3 dossiers payants 6 dossiers tenus');
    expect(net(await cab.locator('.c-cl-etat').innerText())).toBe('Sans échéance Sa facture attend l\'entreprise SkanFact');
    expect(net(await cab.locator('.c-cl-par-an').innerText())).toBe('180,000 DT Attendu');
    await l.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'console-designer-5.png') });
    await l.context().close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('rien n\'est choisi d\'avance ; administrateur, je désigne l\'entreprise de mon père, et le cabinet d\'essai ne reçoit rien', async () => {
    const p = await ouvrir('#/reglages?onglet=factures'), bouton = p.getByRole('button', { name: /désigner l.entreprise SkanFact/i });
    await expect.poll(() => bouton.count(), { timeout: 15_000 }).toBe(1);
    await cliquer(bouton);
    const f = p.locator('.c-dialogue'), liste = f.locator('select').first(), designer = f.getByRole('button', { name: 'Désigner', exact: true });
    await liste.waitFor();
    expect(await liste.inputValue()).toBe('');
    expect(net(await f.innerText())).toContain(`Elle n'est pas dans la liste ? Ton compte de la console est ${mail} : dans l'application, son propriétaire l'invite comme administrateur`);
    await designer.click();
    await expect.poll(() => liste.getAttribute('aria-invalid')).toBe('true');
    expect(net(await f.locator('[role=alert], .c-alerte').last().innerText())).toBe('Choisis d\'abord l\'entreprise où nos factures naissent.');
    await liste.selectOption(vraie);
    await expect.poll(() => f.innerText().then(net)).toContain('Son propriétaire est Hédi Le Père ; tu y es administrateur, tu peux donc la désigner.');
    // Le cabinet d'essai attend sa facture : coché, il n'en reçoit pas.
    const ligne = f.locator('.c-ed-attente li', { hasText: `Cabinet pour voir ${essai}` });
    expect(net(await ligne.innerText())).toBe(`Cabinet pour voir ${essai} Abonnement du cabinet ; 6 dossiers tenus, rangés avec lui À facturer`);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'console-designer-1.png') });
    await ligne.locator('input').check();
    await expect.poll(() => ligne.innerText().then(net)).toMatch(/Essai, rien ne part$/);
    await f.locator('textarea').fill('la société qui porte SkanFact');
    await designer.click();
    await expect.poll(() => f.count(), { timeout: 15_000 }).toBe(0);
    const lu = async (sql: string, v: unknown[]) => (await admin.query(sql, v)).rows[0] as Record<string, unknown>;
    expect(await lu('select entreprise from plateforme.editeur', [])).toEqual({ entreprise: vraie });
    expect(await lu('select motif from plateforme.cabinet_test where cabinet = $1', [cabinet])).toEqual({ motif: 'la société qui porte SkanFact' });
    expect(Number((await lu('select count(*) n from plateforme.organisation_test t join socle.entreprise e on e.id = t.entreprise where e.tenue_par = $1', [cabinet])).n)).toBe(6);
    await expect.poll(() => p.locator('section:has(#rg-factures)').innerText().then(net), { timeout: 15_000 }).toContain(`Maison Belhaj ${essai}`);
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('le menu d\'un dossier tenu mène à son cabinet et lui écrit ; une ligne sans aucun geste n\'a pas de bouton « ⋯ »', async () => {
    const p = await ouvrir(`#/clients?type=tenues&q=${encodeURIComponent(`Pharmacie tenue ${essai}`)}`), ligne = p.locator('main tbody tr', { hasText: `Pharmacie tenue ${essai}` });
    await ligne.waitFor({ timeout: 20_000 });
    await ligne.locator('.c-menu-btn').click();
    const choix = p.locator('.c-menu-liste button');
    await expect.poll(() => choix.count()).toBe(2);
    expect((await choix.allInnerTexts()).map(net)).toEqual([`Ouvrir le cabinet qui le tient Fiduciaire du Golfe ${essai}`, `Écrire à son cabinet… Mounir Abidi · ${essai}-associe2@exemple.tn`]);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'console-designer-2-menu.png') });
    await choix.first().click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/cabinets/${gestionnaire}`);
    await p.context().close();
    // Un serveur qui ne sait pas qui tient le dossier : rien à proposer, donc pas de bouton, et la ligne garde sa place.
    const s = await ouvrir(`#/clients?type=tenues&q=${encodeURIComponent(`Pharmacie tenue ${essai}`)}`, 1440, (q) => q.route('**/v1/console/entreprises?*', async (route) => {
      const r = await route.fetch(), corps = await r.json() as { lignes?: { tenuPar?: unknown }[] }; for (const l of corps.lignes ?? []) delete l.tenuPar; await route.fulfill({ response: r, json: corps });
    })), seule = s.locator('main tbody tr', { hasText: `Pharmacie tenue ${essai}` });
    await seule.waitFor({ timeout: 20_000 });
    expect([await seule.locator('.c-menu-btn').count(), await seule.locator('.c-cl-sans-menu').count()]).toEqual([0, 1]);
    expect(erreurs).toEqual([]);
    await s.context().close();
  }, 120_000);

  it('la liste des clients tient dans son cadre, « … » compris, de 1 280 à 1 500 points de large', async () => {
    for (const largeur of [1280, 1366, 1440, 1500]) {
      const p = await ouvrir('#/clients', largeur), lignes = p.locator('main .c-table-clients tbody tr');
      await lignes.first().waitFor({ timeout: 20_000 });
      const dehors = await lignes.evaluateAll((l) => { const c = document.querySelector('.c-table-clients')?.getBoundingClientRect(), bord = document.documentElement.clientWidth;
        return l.flatMap((tr) => { const b = tr.querySelector('.c-menu-btn, .c-cl-sans-menu')?.getBoundingClientRect(); return b && c && c.right <= bord && b.right <= c.right - 4 && b.left >= c.left ? [] : [tr.textContent?.slice(0, 40) ?? '?']; }); });
      expect(dehors, `${largeur} points`).toEqual([]);
      if (largeur === 1366) await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'console-designer-3-liste-1366.png') });
      // Le menu ouvert d'une ligne passe devant celles d'en dessous : leur dernière colonne, collée au bord, le recouvrait.
      if (largeur === 1440) {
        await p.setViewportSize({ width: largeur, height: 1600 });
        const bouton = lignes.filter({ has: p.locator('.c-menu-btn') }).first().locator('.c-menu-btn'), menu = p.locator('.c-menu-liste');
        await bouton.click(); await menu.waitFor();
        // Il s'ouvre vers le bas, et la ligne d'en dessous a sa dernière colonne sous lui : sans quoi l'essai ne mesurerait rien.
        await expect.poll(async () => { const m = await menu.boundingBox(), b = await bouton.boundingBox(); return !!m && !!b && m.y > b.y; }).toBe(true);
        expect(await menu.evaluate((m) => { const r = m.getBoundingClientRect(); return [...document.querySelectorAll('.c-table-clients .c-cl-ouvrir')].filter((c) => !c.contains(m)).some((c) => { const b = c.getBoundingClientRect(); return b.top < r.bottom - 20 && b.bottom > r.top + 20 && b.left < r.right; }); })).toBe(true);
        await expect.poll(() => menu.evaluate((m) => [...m.querySelectorAll('button')].flatMap((b) => { const r = b.getBoundingClientRect();
          return [0.05, 0.5, 0.95].filter((x) => !m.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height / 2))); }).length)).toBe(0);
      }
      await p.context().close();
    }
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un essai se range depuis sa fiche, et sa fiche le dit : le cabinet avec ses dossiers, l\'entreprise seule ; ils se remettent', async () => {
    const motif = async (p: Page, bouton: string, mot: string) => {
      const d = p.locator('.c-dialogue'); await d.locator('textarea').fill(mot);
      const c = d.locator('input[type=checkbox]'); if (await c.count()) await c.check();
      await d.getByRole('button', { name: bouton, exact: true }).click(); await expect.poll(() => d.count(), { timeout: 15_000 }).toBe(0);
    };
    const p = await ouvrir(`#/cabinets/${gestionnaire}`), note = p.locator('.c-alerte-info', { hasText: 'organisations de test' });
    await cliquer(p.getByRole('button', { name: 'Gestes', exact: true }));
    await cliquer(p.locator('.c-menu-liste button', { hasText: 'Ranger avec les organisations de test…' }));
    expect(net(await p.locator('.c-dialogue').innerText())).toContain('Son dossier tenu est aussi un essai : il se range avec lui');
    await motif(p, 'Ranger avec les tests', 'cabinet créé pour essayer');
    await expect.poll(() => note.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Rangé avec les organisations de test le \d\d\/\d\d\/\d{4} par Fils Direction : il ne reçoit ni facture ni relance, et ne compte dans aucune liste\. « cabinet créé pour essayer »/);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'console-designer-4-cabinet-test.png') });
    await cliquer(note.getByRole('button', { name: 'Remettre dans la liste', exact: true }));
    await motif(p, 'Remettre dans la liste', 'finalement un vrai cabinet');
    await expect.poll(() => note.count(), { timeout: 15_000 }).toBe(0);
    expect(Number((await admin.query('select count(*) n from plateforme.organisation_test t join socle.entreprise e on e.id = t.entreprise where e.tenue_par = $1', [gestionnaire])).rows[0].n)).toBe(0);
    await p.context().close();
    const essaiDuFils = String((await admin.query('select id from socle.entreprise where raison_sociale = $1', [`Essai du fils ${essai}`])).rows[0].id);
    const f = await ouvrir(`#/clients/${essaiDuFils}`), dit = f.locator('.c-alerte-info', { hasText: 'organisations de test' });
    await cliquer(f.locator('.c-fiche-gestes'));
    await cliquer(f.locator('.c-menu-liste button', { hasText: 'Ranger avec les organisations de test…' }));
    await motif(f, 'Ranger avec les tests', 'mon entreprise pour voir');
    await expect.poll(() => dit.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Rangée avec les organisations de test le .* : elle ne reçoit ni facture ni relance/);
    // Rangée, « Gestes » ne le propose plus ; l'entreprise SkanFact, elle, ne se range jamais.
    await cliquer(f.locator('.c-fiche-gestes'));
    expect(await f.locator('.c-menu-liste button', { hasText: 'organisations de test' }).count()).toBe(0);
    await f.context().close();
    const v = await ouvrir(`#/clients/${vraie}`);
    await cliquer(v.locator('.c-fiche-gestes'));
    expect(await v.locator('.c-menu-liste button', { hasText: 'organisations de test' }).count()).toBe(0);
    expect(erreurs).toEqual([]);
    await v.context().close();
  }, 120_000);
});
