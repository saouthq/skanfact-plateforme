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

  it('une mission d\'octobre : après l\'ouverture, le cumul de janvier à septembre se reprend d\'un geste, charges et produits dans l\'année', async () => {
    const associe = await personne('Sonia');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Trabelsi' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Hôtel Dar Jerba', fiche: { from: '2026-10' } })).corps.entreprise);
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

    // L'ouverture au 01/01 : la balance de fin 2025.
    await p.locator('#lv-reprendre').click();
    const f = p.locator('#modal-root .modal').first();
    await choisir(f.locator('#rf-csv'), 'BAL_2025.csv', ['Compte;Intitulé;Solde débiteur;Solde créditeur', '10100000;Capital social;;20 000,000', '53200000;BIAT;20 000,000;']);
    await p.getByRole('button', { name: 'Reprendre ces soldes', exact: true }).click();
    await expect.poll(async () => net(await f.locator('#rf-ecart').innerText()), { timeout: 10_000 }).toContain('Équilibrée : 20 000,000 de chaque côté');
    await f.getByRole('button', { name: 'Créer le livre', exact: true }).click();

    // La mission commence en octobre : les mois d'avant se proposent tout de suite.
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.innerText().catch(() => '')), { timeout: 20_000 }).toMatch(/^Et les mois d'avant ta mission \? Ta mission commence en octobre 2026\. .*arrêtée au 30\/09\/2026/);
    const [fc] = await Promise.all([p.waitForEvent('filechooser'), fen.getByRole('button', { name: 'Choisir la balance…', exact: true }).click()]);
    // Au 30/09 : la banque a bougé, un client doit, l'électricité et les ventes de l'année (elles restent en 6 et 7).
    await fc.setFiles({ name: 'BAL_SAGE_300926.csv', mimeType: 'text/csv', buffer: Buffer.from(['Compte;Intitulé;Solde débiteur;Solde créditeur', '10100000;Capital social;;20 000,000',
      '41100000;Clients;5 000,000;', '53200000;BIAT;23 450,750;', '60610000;Électricité;1 250,250;', '70600000;Ventes de services;;9 701,000', 'Total;;29 701,000;29 701,000'].join('\r\n'), 'latin1') });
    await expect.poll(async () => net(await p.locator('#modal-root .modal').last().innerText().catch(() => '')), { timeout: 10_000 })
      .toMatch(/^Reprendre le cumul jusqu'au 30\/09\/2026 \? « BAL_SAGE_300926\.csv » arrête les comptes au 30\/09\/2026\. .* 4 comptes bougent, pour 9 701,000 DT de chaque côté\./);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-cumul-1-apercu.png') });
    await p.getByRole('button', { name: 'Écrire le cumul', exact: true }).click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Cumul de janvier 2026 à septembre 2026 écrit au brouillard : 4 comptes, 9 701,000 DT de chaque côté\./);

    // Au serveur : UNE écriture au 30/09, au brouillard, l'écart compte par compte (le capital n'a pas bougé).
    type Ecr = { journal: string; piece: string; date: string; statut: string; lignes: { compte: string; debit: string; credit: string }[] };
    const ecr = ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecr[]).filter((e) => e.piece === 'CUMUL');
    expect(ecr.map((e) => [e.journal, e.date, e.statut])).toEqual([['OD', '2026-09-30', 'brouillard']]);
    expect(ecr[0]?.lignes.map((l) => `${l.compte} ${l.debit} ${l.credit}`).sort()).toEqual(['41100000 5000.000 0.000', '53200000 3450.750 0.000', '60610000 1250.250 0.000', '70600000 0.000 9701.000']);

    // Le livre-journal ne propose plus le geste : le cumul est repris.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/journal`);
    await p.locator('#lv-reimport').waitFor({ timeout: 20_000 });
    expect(await p.locator('#lv-cumul').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
