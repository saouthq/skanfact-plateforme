// 1.390.399 (relecture du lot « un seul compte par rôle ») — Les comptes d'un dossier, à la souris, sur un plan repris à six chiffres.
//   - une case qu'on ne touche pas ne devient pas un choix : seul le compte tapé est retenu ;
//   - un compte qui tient déjà un rôle se refuse sur la case qu'on vient de remplir ;
//   - un autre dossier ouvert pendant que les comptes se retiennent : le geste s'arrête, rien ne s'écrit avec le livre de l'autre ;
//   - hors réseau, l'achat payé en espèces se garde sur le poste, même si la caisse n'est pas encore retenue.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('1.390.399 — les comptes d\'un dossier : choisir, refuser, changer de dossier, perdre le réseau', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-comptes399-'));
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
  const personne = async (nom: string) => {
    const email = `${nom.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };

  it('une case pas touchée reste au plan, un compte déjà pris se refuse, et l\'achat en espèces suit son dossier, réseau ou pas', async () => {
    const leila = await personne('Leila'), sarra = await personne('Sarra');
    const cab = (await api('POST', '/cabinets', leila, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const cafe = String((await api('POST', '/entreprises', sarra, { raisonSociale: 'Café Dar Zitouna' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${cafe}/mandat`, sarra, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations', 'saisie_achats'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, leila)).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${cafe}`, leila, { contenu: { contact: 'Walid', from: '2026-09' }, revision: null })).statut).toBeLessThan(300);
    const voisin = String((await api('POST', `/cabinets/${cab.id}/dossiers`, leila, { raisonSociale: 'Voisin du Lac' })).corps.entreprise);
    const plan = [['101000', 'Capital', '', '9000'], ['401000', 'Fournisseurs', '', '500'], ['432100', 'IRPP', '', '10'], ['436610', 'TVA déductible', '200', ''], ['436700', 'TVA collectée', '', '190'], ['532000', 'Banque', '9000', ''], ['541000', 'Caisse', '500', '']];
    for (const ent of [cafe, voisin]) {
      expect((await api('POST', `/entreprises/${ent}/compta/exercices`, leila, { annee: 2026, ouverture: plan.map(([compte, libelle, debit, credit]) => ({ compte, libelle, ...(debit ? { debit } : {}), ...(credit ? { credit } : {}) })) })).statut).toBe(201);
    }
    await api('GET', `/entreprises/${cafe}/dossier-v10`, sarra);
    const f = await api('POST', `/entreprises/${cafe}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'ticket-carburant.png', contenu: PNG });
    expect((await api('POST', `/entreprises/${cafe}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id })).statut).toBe(201);
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try { await admin.query(`update messagerie.message set ecrit_le = '2026-10-27T18:12:00+01:00' where entreprise = $1`, [cafe]); } finally { await admin.end(); }
    const roles = async () => ((await api('GET', `/cabinets/${cab.id}/fiches`, leila)).corps.fiches as { entreprise: string; contenu: { rolesCabinet?: Record<string, string> } }[]).find((x) => x.entreprise === cafe)?.contenu.rolesCabinet ?? {};
    const achats = async () => ((await api('GET', `/entreprises/${cafe}/compta/ecritures?du=2026-01-02&au=2026-12-31`, leila)).corps.ecritures as unknown[]).length;

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 1000 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2026-10-28T10:00:00+01:00'));
    const p = await cx.newPage(), erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    // « Mon ordinateur », qui promet de garder : sans lui, rien ne se garde sur le poste quand le réseau manque.
    await cx.addInitScript((j) => {
      if (navigator.storage) Object.assign(navigator.storage, { persist: async () => true, persisted: async () => true });
      if (location.protocol.startsWith('http') && !localStorage.getItem('skanfact.jeton')) localStorage.setItem('skanfact.jeton', j);
    }, leila);
    const fenetre = p.locator('#modal-root .modal').last(), toast = () => p.locator('#toast').innerText().then(net).catch(() => '');
    const plusTard = async () => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined); };

    // ── Les comptes de la déclaration : on ne change que le timbre ───────────────────────────────────────
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/dossier/${cafe}/comptabilite/declaration/2026`);
    await p.locator('#dc-mois').waitFor({ timeout: 25_000 });
    await plusTard();
    // La page se redessine quand la déclaration relue arrive : un clic tombé pendant ce temps-là se refait.
    const ouvrir = () => expect.poll(async () => {
      if (!(await p.locator('#modal-root .modal').count())) await p.getByRole('button', { name: 'Choisir ces comptes…', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
      return fenetre.locator('h2').innerText({ timeout: 1_000 }).catch(() => '');
    }, { timeout: 25_000 }).toBe('Les comptes de la déclaration');
    await ouvrir();
    expect(await fenetre.locator('[data-role="tvaDeductible"]').inputValue()).toBe('436610');
    await fenetre.locator('[data-role="timbre"]').fill('436800');
    await fenetre.locator('#ok').click();
    await expect.poll(toast, { timeout: 15_000 }).toBe('Les comptes de la déclaration sont enregistrés.');
    expect(await roles()).toEqual({ timbre: '436800' });
    // Le 436700 collecte la TVA : les retenues ne peuvent pas y aller aussi.
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await ouvrir();
    await fenetre.locator('[data-role="rsOperee"]').fill('436700');
    await fenetre.locator('#ok').click();
    await expect.poll(async () => `${net(await fenetre.innerText())} ${await toast()}`, { timeout: 10_000 }).toMatch(/Le 436700 sert déjà à « TVA collectée » : un compte ne tient qu'un rôle/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-comptes-399-1-refus.png') });
    await fenetre.getByRole('button', { name: 'Annuler', exact: true }).click();
    expect(await roles()).toEqual({ timbre: '436800' });

    // ── Un ticket payé en espèces : la caisse se retient, et pendant ce temps on ouvre le dossier d'à côté ──
    const saisir = async () => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/dossier/${cafe}/comptabilite/saisie/2026`);
      await p.locator('[data-cp-mois="2026-10"]').waitFor({ timeout: 25_000 });
      await plusTard();
      await p.locator('[data-cp-mois="2026-09"]').click();
      await p.locator('#sx-rang').waitFor({ timeout: 20_000 });
      await p.locator('#sx-four').fill('Station Total Ennasr');
      await p.locator('#sx-date').fill('24/09/2026');
      await p.locator('#sx-ttc').fill('60');
      await p.locator('#sx-tva').selectOption('sans');
      await p.locator('#sx-compte').fill('6066');
      await p.locator('#sx-especes').check();
    };
    await saisir();
    // (1.390.431) « Autre… » se ferme d'Échap (donc de « Retour » au téléphone) sans rien toucher à la fiche : il restait par-dessus la suite.
    await p.locator('#sx-autre').click();
    await expect.poll(() => p.locator('.sx-menu').count()).toBe(1);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('.sx-menu').count()).toBe(0);
    expect(await p.locator('#sx-four').inputValue()).toBe('Station Total Ennasr');
    let lacher = () => {}; const retenue = new Promise<void>((r) => { lacher = r; }); let vue = false;
    await p.route('**/fiches/**', async (r) => { if (r.request().method() === 'PUT') { vue = true; await retenue; } await r.continue(); });
    await p.locator('#sx-ok').click();
    await expect.poll(() => vue, { timeout: 10_000 }).toBe(true);
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${voisin}/comptabilite/saisie/2026`);
    await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 20_000 }).toMatch(/Voisin du Lac/);
    lacher();
    await expect.poll(toast, { timeout: 15_000 }).toBe('Tu as changé de page avant la fin : rien n\'a été écrit pour Café Dar Zitouna. Refais le geste depuis son dossier.');
    expect([await achats(), await roles()]).toEqual([0, { timbre: '436800', caisse: '541000' }]);
    await p.unroute('**/fiches/**');

    // ── Hors réseau, la caisse pas encore retenue : l'achat se garde sur le poste ─────────────────────────
    const fiche = ((await api('GET', `/cabinets/${cab.id}/fiches`, leila)).corps.fiches as { entreprise: string; contenu: Record<string, unknown>; revision: number }[]).find((x) => x.entreprise === cafe);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${cafe}`, leila, { contenu: { ...fiche?.contenu, rolesCabinet: { timbre: '436800' } }, revision: fiche?.revision })).statut).toBeLessThan(300);
    await saisir();
    await p.route('**/v1/**', (r) => r.abort('internetdisconnected'));
    await p.locator('#sx-ok').click();
    await expect.poll(toast, { timeout: 20_000 }).toMatch(/^Gardée sur ce poste, au brouillard/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-comptes-399-2-hors-reseau.png') });
    expect(await achats()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
