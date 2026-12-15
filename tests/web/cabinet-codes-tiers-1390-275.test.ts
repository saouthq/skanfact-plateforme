// (1.390.275, l'essai du comptable qui garde Sage, n° 3 et 4) Chaque client et chaque fournisseur a son code dans Sage
// (CHOTELULY, FSEMOULE…). La balance des tiers le donne, colonne « N° compte tiers » : la fiche du dossier le garde au
// « Créer le livre », et le FEC exporté le porte en compte auxiliaire — Sage reprend le fichier sur SES tiers, au lieu
// d'en créer un « 411HOTELULYSSE » à côté de celui qui existe déjà.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les codes des tiers de Sage, gardés et portés par le FEC (1.390.275)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-codes-'));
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
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };

  it('la balance des tiers donne leurs codes : la fiche les garde, le FEC les porte en compte auxiliaire', async () => {
    const associe = await personne('Sonia');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Trabelsi' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Hôtel Dar Jerba' })).corps.entreprise);
    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const choisir = async (bouton: ReturnType<Page['locator']>, nom: string, lignes: string[]) => {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), bouton.click()]);
      await fc.setFiles({ name: nom, mimeType: 'text/csv', buffer: Buffer.from(lignes.join('\r\n'), 'latin1') });
    };
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/saisie`);
    await p.locator('#lv-reprendre').waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();

    // La balance générale de Sage : les collectifs à huit chiffres, sans le nom de qui doit quoi.
    await p.locator('#lv-reprendre').click();
    const f = p.locator('#modal-root .modal').first();
    await choisir(f.locator('#rf-csv'), 'BAL_GEN_DARJER.csv', ['Compte;Intitulé;Solde débiteur;Solde créditeur',
      '10100000;Capital social;;20 000,000', '41100000;Clients;8 200,250;', '40100000;Fournisseurs;;3 100,500', '53200000;BIAT;14 900,250;']);
    await p.getByRole('button', { name: 'Reprendre ces soldes', exact: true }).click();
    await expect.poll(async () => net(await f.locator('#rf-ecart').innerText()), { timeout: 10_000 }).toContain('Équilibrée : 23 100,500 de chaque côté');

    // La balance des tiers : le code de chacun dans Sage, puis son nom.
    await choisir(f.locator('#rf-tiers'), 'BAL_AUX_DARJER.csv', ['N° compte tiers;Intitulé;Compte collectif;Solde débiteur;Solde créditeur',
      'CHOTELULY;Hôtel Ulysse;41100000;5 000,250;', 'CRESTOMEN;Restaurant El Menzel;41100000;3 200,000;', 'FSEMOULE;Semoulerie du Sud;40100000;;3 100,500']);
    await p.getByRole('button', { name: 'Détailler ces comptes', exact: true }).click();
    await expect.poll(async () => net(await f.locator('#rf-ecart').innerText()), { timeout: 10_000 }).toContain('Équilibrée : 23 100,500 de chaque côté');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-codes-tiers-1-detail.png') });
    await f.getByRole('button', { name: 'Créer le livre', exact: true }).click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 20_000 }).toMatch(/Livre de \d{4} créé/);

    // La fiche du dossier au serveur : les trois codes, rien d'autre.
    const fiche = async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { codesTiers?: Record<string, string> } }[])
      .find((x) => x.entreprise === ent)?.contenu.codesTiers;
    await expect.poll(fiche, { timeout: 15_000 }).toEqual({ 'Hôtel Ulysse': 'CHOTELULY', 'Restaurant El Menzel': 'CRESTOMEN', 'Semoulerie du Sud': 'FSEMOULE' });

    // Le FEC, depuis le livre-journal : chaque tiers sous son code de Sage.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/journal`);
    await p.locator('.filters [data-rowmenu="EXP"]').waitFor({ timeout: 20_000 });
    const attente = p.waitForEvent('download', { timeout: 15_000 });
    await p.locator('.filters [data-rowmenu="EXP"]').click();
    await p.getByRole('menuitem', { name: /Fichier FEC/ }).click({ timeout: 2_000 }).catch(() => undefined);
    const sans = p.getByRole('button', { name: 'Exporter sans les brouillards', exact: true });
    if (await sans.count()) await sans.click();
    const d = await attente;
    const lignesFec = fs.readFileSync(await d.path(), 'utf8').trim().split('\r\n').map((x) => x.split('\t'));
    const col = (n: string) => (lignesFec[0] ?? []).indexOf(n);
    const tiersFec = lignesFec.slice(1).filter((x) => /^4[01]/.test(x[col('CompteNum')] ?? '')).map((x) => `${x[col('CompteNum')]}|${x[col('CompAuxNum')]}|${x[col('CompAuxLib')]}`).sort();
    expect(tiersFec).toEqual(['40100000|FSEMOULE|Semoulerie du Sud', '41100000|CHOTELULY|Hôtel Ulysse', '41100000|CRESTOMEN|Restaurant El Menzel']);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
