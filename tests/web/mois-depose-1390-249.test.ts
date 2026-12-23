// 1.390.249 — Un exercice qu'on ne pouvait plus clôturer (essai A du 02/01/2029, défaut n° 1 de son rapport). Des
// écritures nées APRÈS le dépôt de leur mois (un relevé rapproché plus tard, un complément) restaient au brouillard pour
// toujours : « Valider par lot » les refusait (« juillet est déjà déclaré »), « Valider cette écriture » les acceptait
// sans un mot, et l'exercice affichait « ils ne bloquent pas » au-dessus d'un bouton « Clôturer » éteint.
//   - le bandeau de l'exercice dit quel contrôle bloque ;
//   - une seule règle : valider dans un mois déposé se peut, et se dit AVANT, pour l'écriture seule comme pour le lot
//     (le lot demande : « Les valider aussi » ou « Laisser au brouillard », et nomme celles qu'il laisse).
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('1.390.249 — valider dans un mois déjà déposé, une seule règle', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-clo-'));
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


  it('le bandeau dit ce qui bloque ; l\'écriture seule prévient ; le lot demande, laisse ou valide', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const cafe = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Café du Port' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${cafe}/compta/exercices`, associe, { annee: 2025, ouverture: [
      { compte: '532', libelle: 'Banque', debit: '12500,250' }, { compte: '101', libelle: 'Capital', credit: '12500,250' }] })).statut).toBe(201);
    const saisir = async (date: string, piece: string, montant: string) => String((await api('POST', `/entreprises/${cafe}/compta/ecritures`, associe, { date, journal: 'OD', piece, libelle: `Frais ${piece}`,
      lignes: [{ compte: '627', debit: montant }, { compte: '532', credit: montant }] })).corps.id);
    // Novembre 2025 : une écriture validée, la déclaration préparée et déposée. Puis trois écritures arrivent : deux en
    // novembre (le mois déposé), une en décembre.
    const avant = await saisir('2025-11-05', 'OD-1', '12,345');
    expect((await api('POST', `/entreprises/${cafe}/compta/ecritures/valider`, associe, { ids: [avant] })).statut).toBe(200);
    expect((await api('PUT', `/entreprises/${cafe}/compta/declarations/2025-11`, associe, { cases: {} })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${cafe}/compta/declarations/2025-11/pointer`, associe, { quoi: 'deposee', le: '2025-12-20' })).statut).toBe(200);
    const seule = await saisir('2025-11-28', 'OD-7', '4,115');
    const tardive = await saisir('2025-11-30', 'OD-8', '7,230');
    const decembre = await saisir('2025-12-15', 'OD-9', '3,480');
    const statut = async (id: string) => ((await api('GET', `/entreprises/${cafe}/compta/ecritures?limite=500`, associe)).corps.ecritures as { id: string; statut: string }[]).find((e) => e.id === id)?.statut;

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${cafe}/comptabilite/exercice/2025`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();

    // ── Le bandeau ne dit plus « ils ne bloquent pas » au-dessus d'un bouton éteint ──────────────────
    await p.locator('#cl-cloturer').waitFor({ timeout: 20_000 });
    expect(await p.locator('#cl-cloturer').isDisabled()).toBe(true);
    expect(net(await p.locator('#cl-bloque').innerText())).toMatch(/bloque la clôture : les pièces au brouillard, qui n'entrent dans aucun état — valide-les ou supprime-les\./);

    // ── L'écriture seule : le mois déposé se dit avant le geste ───────────────────────────────────────
    await p.locator('[data-ctrl="brouillard"]').click();
    await expect.poll(async () => {
      if (!await p.getByRole('menuitem').filter({ hasText: 'Valider cette écriture' }).count()) await p.locator(`[data-rowmenu="B:${seule}"]`).first().click({ timeout: 2_000 }).catch(() => {});
      return p.getByRole('menuitem').filter({ hasText: 'Valider cette écriture' }).count();
    }, { timeout: 20_000 }).toBe(1);
    await p.getByRole('menuitem').filter({ hasText: 'Valider cette écriture' }).click();
    expect(net(await p.locator('#ecr-mois-depose').innerText())).toBe('Novembre est déjà déposé. Validée, elle entre au livre d\'un mois dont la déclaration est déjà déposée. Ce qui a été déposé ne change pas ; si elle porte de la TVA ou une retenue, elle se déclare en décembre 2025, le premier mois pas encore déposé, sur une ligne à part (À VÉRIFIER).');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => statut(seule), { timeout: 10_000 }).toBe('validee');
    // L'écran l'a relue : sa ligne a quitté le brouillard (le lot lancé avant comptait encore deux écritures de novembre).
    await expect.poll(() => p.locator(`[data-rowmenu="B:${seule}"]`).count(), { timeout: 15_000 }).toBe(0);

    // ── Le lot : il demande. « Laisser au brouillard » : décembre se valide, novembre reste et se nomme ──
    const lancerLeLot = async () => {
      await expect.poll(async () => { await p.locator('[data-lot-journal="OD"]').first().evaluate((b) => (b as HTMLElement).click()).catch(() => {}); return p.locator('#modal-root #lot-liste').count(); }, { timeout: 20_000 }).toBe(1);
    };
    await lancerLeLot();
    expect(net(await p.locator('#lot-verif').innerText())).toBe('1 tombe sur un mois déposé : la question suivante te demandera si elle se valide aussi.');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#lot-deposes').count(), { timeout: 10_000 }).toBe(1);
    expect(net(await p.locator('#modal-root .modal').last().locator('h2').innerText())).toBe('Une écriture tombe sur un mois déjà déposé');
    expect(net(await p.locator('#lot-deposes').innerText())).toMatch(/^Novembre : validée, elle entre au livre d'un mois dont la déclaration est déjà déposée\..* OD-8$/);
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Laisser au brouillard', exact: true }).click();
    await expect.poll(() => statut(decembre), { timeout: 10_000 }).toBe('validee');
    expect(await statut(tardive)).toBe('brouillard');
    await expect.poll(async () => net(await p.locator('#modal-root').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/OD-8.*Novembre est déjà déclaré : elle reste au brouillard/);
    await p.locator('#modal-root #ok').click();

    // ── « La valider aussi » : elle entre, et l'exercice n'a plus rien qui bloque ─────────────────────
    await lancerLeLot();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#lot-deposes').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'La valider aussi', exact: true }).click();
    await expect.poll(() => statut(tardive), { timeout: 10_000 }).toBe('validee');
    await p.evaluate(() => { document.querySelectorAll('#modal-root #ok').forEach((b) => (b as HTMLElement).click()); });
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${cafe}/comptabilite/exercice/2025`);
    await expect.poll(() => p.locator('#cl-sec-controles').innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/Les pièces encore en brouillard\s+rien à signaler/);
    expect(await p.locator('#cl-bloque').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
