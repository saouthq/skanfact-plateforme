// (1.390.240, essai B point 88) « Valider les N » rapproche les N lignes proposées d'un seul clic, qu'elles aient une
// écriture de banque en face ou qu'elles paient une facture encore ouverte (le règlement s'écrit au brouillard).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la Banque : « Valider les N »', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-bq-valider-'));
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
  type Ligne = { compte: string; debit: string; credit: string; tiers: string | null; lettre: string | null; libelle: string };
  type Ecriture = { id: string; journal: string; piece: string; statut: string; lignes: Ligne[] };

  it('« Valider les N » rapproche les N lignes proposées d\'un clic : écritures de banque ET virements qui paient une facture', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Hôtel Dar Jerba' })).corps.entreprise);
    const ecrire = async (date: string, journal: string, piece: string, lignes: { compte: string; debit?: string; credit?: string; tiers?: string }[]) =>
      String((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal, piece, libelle: piece, lignes })).corps.id);
    // Six factures d'agences (montants qui discriminent), validées, encore ouvertes ; six encaissements déjà écrits en banque.
    const ventes: string[] = [];
    const factures: [string, string, string][] = [['K-2703-011', 'Agence Ulysse', '1 214,376'], ['K-2703-012', 'Agence Kerkennah', '903,118'], ['K-2703-013', 'Agence Lotos', '2 006,407'],
      ['K-2703-014', 'Agence Zarzis', '488,259'], ['K-2703-015', 'Agence Djerba Tours', '3 117,642'], ['K-2703-016', 'Agence Sidi Mahrez', '751,933']];
    for (const [i, [piece, tiers, ttc]] of factures.entries()) {
      const m = ttc.replace(/\s/g, '');
      ventes.push(await ecrire(`2027-03-0${i + 1}`, 'VT', piece, [{ compte: '411', tiers, debit: m }, { compte: '7061', credit: m }]));
    }
    const banque: [string, string][] = [['BQ-0310', '1311,014'], ['BQ-0311', '622,775'], ['BQ-0312', '95,481'], ['BQ-0313', '2408,309'], ['BQ-0314', '57,862'], ['BQ-0315', '1730,196']];
    for (const [i, [piece, m]] of banque.entries()) {
      ventes.push(await ecrire(`2027-03-${10 + i}`, 'BQ', piece, [{ compte: '532', debit: m }, { compte: '411', tiers: 'Client comptoir', credit: m }]));
    }
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: ventes })).statut).toBe(200);
    const lignes = [
      ...factures.map(([piece, , ttc], i) => ({ date: `2027-03-${20 + i}`, libelle: `VIR RECU CLIENT ${piece}`, reference: '', montant: ttc.replace(/\s/g, '') })),
      ...banque.map(([piece, m], i) => ({ date: `2027-03-${10 + i}`, libelle: `VERSEMENT ESPECES ${piece}`, reference: '', montant: m }))];
    const total = lignes.reduce((t, l) => t + Math.round(Number(l.montant.replace(',', '.')) * 1000), 0);
    expect((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2027, compte: '532', banque: 'BIAT', fichier: 'mars.csv', empreinte: 'c'.repeat(64),
      soldeDebut: '0', soldeFin: (total / 1000).toFixed(3).replace('.', ','), lignes })).statut).toBe(201);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2027`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const groupes = () => p.locator('table.bq-t [data-bq-ligne]').evaluateAll((ls) => ls.map((l) => l.getAttribute('data-groupe')));
    await expect.poll(async () => (await groupes()).filter((g) => g === 'prop').length, { timeout: 15_000 }).toBe(12);
    const bouton = p.locator('table.bq-t [data-bq-valider]');
    expect(await bouton.innerText()).toContain('Rapprocher les 12');
    // Les lectures du livre pendant le geste : deux par appel groupé, jamais deux par ligne (25 s pour seize lignes chez B).
    let lectures = 0;
    p.on('request', (r) => { if (r.method() === 'GET' && /\/compta\/ecritures\?/.test(r.url())) lectures++; });
    // Deux clics coup sur coup (B recliquait faute de voir bouger l'écran) : un seul geste part.
    await bouton.evaluate((b: HTMLButtonElement) => { b.click(); b.click(); });
    await expect.poll(() => p.locator('table.bq-t [data-bq-valider]').innerText().catch(() => ''), { timeout: 5_000 }).toMatch(/Rapprochement/);
    await expect.poll(() => p.locator('table.bq-t [data-bq-ligne]').count(), { timeout: 30_000 }).toBe(0);
    await expect.poll(() => p.locator('body').innerText(), { timeout: 10_000 }).toContain('Mars 2027 est rapproché jusqu\'au 25/03 à la BIAT');
    expect(await p.locator('body').innerText()).toContain('12 mouvements sur 12 ont leur écriture');
    expect(lectures).toBeLessThanOrEqual(6);
    // Au serveur : un règlement par facture, pas deux ; les douze lignes rapprochées.
    const ecr = (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[];
    const reglements = ecr.filter((e) => e.journal === 'BQ' && e.lignes.some((l) => l.compte === '411' && Number(l.credit.replace(/\s/g, '').replace(',', '.')) > 0) && !banque.some(([piece]) => e.piece === piece));
    expect(reglements.length).toBe(6);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
