// (1.390.289, essai B n° 32) Les factures de décembre encore dues rouvrent une par une dans l'à-nouveau ; le virement de
// janvier qui en paie une la trouve « au même montant » à la Banque, et « Rapprocher et lettrer » la lettre seule, sans
// toucher l'autre facture du même client dans la même pièce d'à-nouveaux.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('1.390.289 — la Banque et les à-nouveaux pièce par pièce', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-bq-an-piece-'));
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

  it('le virement de janvier se lettre avec SA facture rouverte, l\'autre facture du client reste ouverte', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Hôtel Dar Jerba' })).corps.entreprise);
    const cr = (await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-01-01', journal: 'AN', piece: 'AN-2026', libelle: 'À-nouveaux 2026', lignes: [
      { compte: '411', tiers: 'Agence Ulysse', libelle: 'Agence Ulysse — K-2511-118 du 07/11/2025', debit: '903,118' },
      { compte: '411', tiers: 'Agence Ulysse', libelle: 'Agence Ulysse — K-2512-131 du 09/12/2025', debit: '2006,407' },
      { compte: '110', libelle: 'Report', credit: '2909,525' }] }));
    const an = String(cr.corps.id);
    const v = await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [an] });
    expect(v.statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'janvier.csv', empreinte: 'e'.repeat(64),
      soldeDebut: '0', soldeFin: '2006,407', lignes: [{ date: '2026-01-03', libelle: 'VIR RECU AGENCE ULYSSE', reference: '', montant: '2006,407' }] })).statut).toBe(201);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const ligne = p.locator('table.bq-t tr[data-bq-ligne]', { hasText: 'ULYSSE' });
    await ligne.waitFor({ timeout: 15_000 });
    await ligne.locator('td.bq-d').click();
    const net = (s: string) => s.replace(/\s+/g, ' ');
    await expect.poll(async () => net(await p.locator('.bq-livre').innerText()), { timeout: 10_000 }).not.toContain('Rien dans le livre');
    await expect.poll(() => p.locator('#bq-principal').innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/^Rapprocher et lettrer/);
    // La facture rouverte se nomme par son numéro, et le règlement la nomme.
    expect(net(await p.locator('.bq-livre').innerText())).toMatch(/K-2512-131[\s\S]*2 006,407[\s\S]*K-2511-118[\s\S]*903,118[\s\S]*Agence Ulysse · lettre K-2512-131/);
    await p.screenshot({ path: path.join(PHOTOS, 'banque-an-par-piece.png') });
    await p.locator('#bq-principal').click();
    await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(0);
    // Au serveur : la ligne de la facture de décembre est lettrée, celle de novembre reste ouverte.
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[])
      .find((e) => e.id === an)?.lignes.map((l) => [l.compte, !!l.lettre]), { timeout: 15_000 }).toEqual([['411', false], ['411', true], ['110', false]]);
    expect(erreurs).toEqual([]);
  }, 120_000);
});
