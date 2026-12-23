// (1.390.260) Les retours de l'essai en production « Cabinet » (Sonia), à la souris.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { classeur } from '../classeur.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('(1.390.260) essai en production « Cabinet »', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-essai-cab-1390-260-'));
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


  it('un journal qui ne va pas avec ses comptes se demande, une pièce déjà passée à un autre journal se signale, un double clic n\'enregistre qu\'une fois, une balance au solde signé se reprend et ses intitulés différents se lisent', async () => {
    const associe = await personne('Sonia');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Essai Sfax' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Librairie El Kitab' })).corps.entreprise);
    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ');
    const aller = async (h: string) => { await p.evaluate((x) => { location.hash = x; }, h); };
    const choisir = async (bouton: ReturnType<Page['locator']>, nom: string, contenu: Buffer) => {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), bouton.click()]);
      await fc.setFiles({ name: nom, mimeType: 'application/octet-stream', buffer: contenu });
    };
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/saisie`);
    await p.locator('#lv-reprendre').waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();

    // ── Une balance qui n'a qu'une colonne « Solde », signée (débit positif, crédit négatif), et un intitulé qui ne dit
    //    pas le compte du plan (532 « Caisse du magasin ») ───────────────────────────────────────────────────────
    const rangees: (string | number | null)[][] = [['Compte', 'Intitulé', 'Solde'], ['101', 'Capital social', -15000], ['411', 'Clients divers', 4200.25],
      ['532', 'Caisse du magasin', 12000.75], ['401', 'Fournisseurs divers', -1201]];
    await p.locator('#lv-reprendre').click();
    const f = p.locator('#modal-root .modal').first();
    await choisir(f.locator('#rf-csv'), 'balance-signee.xlsx', classeur(rangees));
    const rapport = p.locator('#bal-rapport');
    await rapport.waitFor({ timeout: 15_000 });
    const lu = net(await rapport.innerText());
    expect(lu).toContain('Les colonnes prises le solde de chaque compte : positif au débit, négatif au crédit');
    expect(lu).toContain('Les comptes lus dans le fichier 4 comptes');
    const intitules = net(await p.locator('#bal-intitules').innerText());
    expect(intitules).toContain('532 : « Caisse du magasin » dans ton fichier');
    expect(intitules).not.toContain('101 :');
    await p.screenshot({ path: path.join(PHOTOS, 'essai-cabinet-balance-signee.png') });
    await p.getByRole('button', { name: 'Reprendre ces soldes', exact: true }).click();
    await expect.poll(async () => net(await f.locator('#rf-ecart').innerText()), { timeout: 10_000 }).toContain('Équilibrée : 16 201,000 de chaque côté');
    await f.getByRole('button', { name: 'Créer le livre', exact: true }).click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 15_000 }).toBe(0);

    type Ecr = { id: string; piece: string; journal: string; lignes: { compte: string; debit: string; credit: string }[] };
    const ecritures = async () => (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=200`, associe)).corps.ecritures as Ecr[];
    const an = new Date().getFullYear();
    await aller(`#/dossier/${ent}/comptabilite/saisie/${an}`);
    await p.locator('#sa-journal').waitFor({ timeout: 20_000 });
    const saisir = async (journal: string, piece: string, lignes: [string, string, string][]) => {
      await p.locator('#sa-journal').selectOption(journal);
      await p.locator('#sa-date').fill(`05/01/${an}`);
      await p.locator('#sa-piece').fill(piece);
      await p.locator('#sa-libelle').fill(`Pièce ${piece}`);
      for (const [i, [compte, debit, credit]] of lignes.entries()) {
        if (!(await p.locator(`#sa-lignes tr[data-i="${i}"]`).count())) await p.locator('#sa-ajouter').click();
        const tr = p.locator(`#sa-lignes tr[data-i="${i}"]`);
        await tr.locator('input[data-k="compte"]').fill(compte);
        await tr.locator('input[data-k="debit"]').fill(debit);
        await tr.locator('input[data-k="credit"]').fill(credit);
      }
    };

    // ── Une facture d'achat au journal des Ventes : la question, « Changer le journal » ne garde rien ─────────
    await saisir('VT', 'FA-5521', [['601', '100,250', ''], ['401', '', '100,250']]);
    await p.locator('#sa-ok').click();
    const q = p.locator('#modal-root .modal').last();
    await expect.poll(() => q.innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/Des comptes d'achat au journal des Ventes \?/);
    expect(net(await q.innerText())).toContain('les comptes 601, 401, ceux d\'une pièce d\'achat, dans le journal des Ventes (VT)');
    await p.screenshot({ path: path.join(PHOTOS, 'essai-cabinet-journal-etrange.png') });
    await q.getByRole('button', { name: 'Changer le journal', exact: true }).click();
    expect((await ecritures()).filter((e) => e.piece === 'FA-5521')).toEqual([]);
    // La question refermée, le geste fini (le bouton n'est plus « occupé ») : la grille qu'on touche est celle qui restera.
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await expect.poll(() => p.locator('#sa-ok:not([aria-busy]):not([disabled])').count()).toBe(1);
    await p.locator('#sa-journal').selectOption('AC');
    expect(await p.locator('#sa-journal').inputValue()).toBe('AC');
    await p.locator('#sa-ok').click();
    await expect.poll(async () => (await ecritures()).filter((e) => e.piece === 'FA-5521').map((e) => e.journal), { timeout: 15_000 }).toEqual(['AC']);

    // ── La même pièce, au même total, saisie une seconde fois à un autre journal : « Déjà au livre ? » ───────────
    await saisir('VT', 'FA-5521', [['411', '100,250', ''], ['707', '', '100,250']]);
    await p.locator('#sa-ok').click();
    await expect.poll(() => q.innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/Déjà au livre \?[\s\S]*AC FA-5521 du 05\/01\//);
    await q.getByRole('button', { name: 'Annuler', exact: true }).click();
    expect((await ecritures()).filter((e) => e.piece === 'FA-5521').length).toBe(1);

    // ── Un double clic sur « Enregistrer » : une seule écriture, et le bouton dit qu'il travaille ───────────
    await p.locator('#sa-vider').click();
    await saisir('OD', 'OD-2X', [['627', '12,345', ''], ['532', '', '12,345']]);
    await p.locator('#sa-ok').dblclick();
    await expect.poll(async () => (await ecritures()).filter((e) => e.piece === 'OD-2X').length, { timeout: 10_000 }).toBe(1);
    await p.waitForTimeout(1500);
    expect((await ecritures()).filter((e) => e.piece === 'OD-2X').length).toBe(1);
    expect(erreurs).toEqual([]);
  }, 240_000);
  it('« Mettre en attente (471) » cliqué deux fois pendant que l\'écriture part : une seule écriture au 471', async () => {
    const associe = await personne('Sonia');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Essai Gabès' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Quincaillerie El Amel' })).corps.entreprise);
    const an = String((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-01-01', journal: 'BQ', piece: 'AN-1', libelle: 'Solde repris',
      lignes: [{ compte: '532', debit: '10000', credit: '' }, { compte: '101', debit: '', credit: '10000' }] })).corps.id);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [an] })).statut).toBe(200);
    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const choisir = async (bouton: ReturnType<Page['locator']>, nom: string, contenu: Buffer) => {
      const [fc] = await Promise.all([p.waitForEvent('filechooser'), bouton.click()]);
      await fc.setFiles({ name: nom, mimeType: 'application/octet-stream', buffer: contenu });
    };
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/banque/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#bq-import').first().click();
    const imp = p.locator('.bqi-page');
    await imp.locator('[name=banque]').fill('BIAT');
    await choisir(imp.locator('#rv-fichier'), 'releve.csv', Buffer.from(['Date;Libellé;Crédit;Débit', '10/03/2026;PRLV SEPA INCONNU 0310;;850,000'].join('\r\n'), 'utf8'));
    await expect.poll(() => imp.locator('#rv-apercu').innerText(), { timeout: 10_000 }).toMatch(/1 ligne lue/);
    await imp.locator('[name=compte]').fill('532');
    await imp.locator('[name=debut]').fill('10000');
    await imp.locator('[name=fin]').fill('9150');
    await imp.getByRole('button', { name: 'Importer', exact: true }).click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 10_000 }).toMatch(/^Relevé importé : 1 ligne/);
    const R = ((await api('GET', `/entreprises/${ent}/compta/releves?annee=2026`, associe)).corps.releves as { lignes: { id: string }[] }[])[0];
    await p.locator(`table.bq-t [data-bq-ligne="${R?.lignes[0]?.id}"] td.bq-d`).click();
    await p.locator('.bq-livre #bq-attente').waitFor({ timeout: 10_000 });

    // Le serveur met 3 s à écrire, comme en production ce jour-là.
    await p.route(/\/compta\//, async (route) => { if (route.request().method() !== 'GET') await new Promise((r) => setTimeout(r, 3000)); await route.continue(); });
    await p.locator('.bq-livre #bq-attente').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Mettre au 471' }).click();
    await p.waitForTimeout(400);
    expect(await p.locator('.bq-livre #bq-attente').getAttribute('aria-busy')).toBe('true');
    await p.screenshot({ path: path.join(PHOTOS, 'essai-cabinet-banque-occupe.png') });
    // Le second clic de Sonia : rien ne s'ouvre, rien ne s'écrit deux fois.
    await p.locator('.bq-livre #bq-attente').click({ force: true });
    await p.waitForTimeout(300);
    // (1.390.398) Rien ne s'ouvre : le geste de la Banque est retenu une seconde fois plus loin, et seul ce clic montre que le bouton l'est.
    expect(await p.getByRole('button', { name: 'Mettre au 471' }).count()).toBe(0);
    await p.waitForTimeout(8000);
    await p.unroute(/\/compta\//);
    type Ecr = { piece: string; lignes: { compte: string }[] };
    const au471 = ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=50`, associe)).corps.ecritures as Ecr[]).filter((e) => e.lignes.some((l) => l.compte.startsWith('471')));
    expect(au471.length).toBe(1);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
