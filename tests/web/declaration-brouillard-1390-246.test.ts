// (1.390.246, essai B n°99) Une pièce du mois attend au brouillard : « Marquer déposée » ne se clique pas en silence. Le
// bouton dit avant le geste pourquoi il attend, et mène au brouillard.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');

describe('la déclaration du cabinet : marquer déposée avec une pièce au brouillard', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-decl-brouillard-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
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
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };

  it('une pièce de mars au brouillard : « Marquer déposée » le dit, et mène au brouillard', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Restaurant Dar Jerba' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const ecrire = async (corps: unknown) => { const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, corps); expect(r.statut, JSON.stringify(r.corps)).toBe(201); return String(r.corps.id); };
    // La paie de mars validée ; les salaires versés depuis le téléphone de la cliente, au brouillard.
    const paie = await ecrire({ date: '2026-03-31', journal: 'OD', piece: 'PAIE-03', libelle: 'Salaires de mars', lignes: [
      { compte: '641', debit: '3395,650' }, { compte: '4321', credit: '287,413' }, { compte: '421', credit: '3108,237' }] });
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [paie] })).statut).toBe(200);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/declaration/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#dc-mois').waitFor({ timeout: 15_000 });
    await p.locator('#dc-mois').selectOption('2026-03');
    // Mars préparé ; puis les salaires versés arrivent du téléphone de la cliente, au brouillard.
    await p.locator('#dc-preparer').click();
    await expect.poll(() => p.locator('#dc-deposee').isEnabled(), { timeout: 15_000 }).toBe(true);
    await ecrire({ date: '2026-03-31', journal: 'BQ', piece: 'VIR-0331', libelle: 'Salaires versés — 03/2026', lignes: [{ compte: '421', debit: '3108,237' }, { compte: '532', credit: '3108,237' }] });
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.locator('#dc-mois').waitFor({ timeout: 15_000 });
    await p.locator('#dc-mois').selectOption('2026-03');
    await p.locator('#dc-brouillard-avant').waitFor({ timeout: 15_000 });
    // Le bouton s'éteint, et la ligne grise dit pourquoi AVANT le clic.
    await expect.poll(() => p.locator('#dc-deposee').isDisabled(), { timeout: 15_000 }).toBe(true);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    expect(net(await p.locator('.dc-motif').innerText())).toContain('« Marquer déposée » attend l\'écriture de mars 2026 au brouillard : un mois déposé ne bouge plus, elle ne pourrait plus être validée. Valide d\'abord, puis marque le mois déposé.');
    expect(await p.locator('#dc-deposee').getAttribute('title')).toContain('« Marquer déposée » attend l\'écriture de mars 2026 au brouillard');
    await p.screenshot({ path: path.join(RACINE, 'dist/photos/declaration-brouillard-1390-246.png'), fullPage: true });
    // Validée, le bouton se rallume et le dépôt se pointe.
    const br = ((await api('GET', `/entreprises/${ent}/compta/ecritures?piece=VIR-0331`, associe)).corps.ecritures as { id: string }[]).map((e) => e.id);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: br })).statut).toBe(200);
    await p.reload();
    await p.locator('#dc-mois').waitFor({ timeout: 15_000 });
    await p.locator('#dc-mois').selectOption('2026-03');
    await expect.poll(() => p.locator('#dc-deposee').isEnabled(), { timeout: 15_000 }).toBe(true);
    await p.locator('#dc-deposee').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#dc-deposee').innerText(), { timeout: 15_000 }).toMatch(/^✓?\s*Déposée le /);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
