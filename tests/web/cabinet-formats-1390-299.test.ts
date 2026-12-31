// (1.390.299) Trois défauts remontés au Cabinet, joués ici sur un dossier au plan à six chiffres (le plan de Sage) :
//   - l'écriture proposée face à la pièce écrivait 4366 et 401 dans un plan de 436600 et 401000 : elle prend le format du plan ;
//   - pour un nouveau fournisseur, la pièce proposée était « EN-2026-0419 », la suite de la facture du fournisseur d'avant :
//     le numéro d'une facture tapé comme pièce n'a pas de suite chez un autre. Lue, la pièce porte son propre numéro
//     (1.390.387) ; pas lue, la case reste vide (cabinet-lecture-1390-387) ;
//   - le classeur d'un dossier sans contact disait « de le client », « à le client » : « du client », « au client ».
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
const LE_28 = new Date('2026-10-28T10:00:00+01:00');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const net = (t: string) => t.replace(/[\u202f\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();

describe('le Cabinet sur un plan à six chiffres : les comptes proposés, la pièce suivante, « du client »', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-formats-'));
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
    const email = `${(nom.split(' ')[0] ?? '').normalize('NFD').replace(/[^a-z]/gi, '')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return { jeton, email };
  };

  it('face à la pièce : 436600 et 401000, pas 4366 et 401 ; aucune pièce inventée d\'après la facture d\'un autre ; « du client »', async () => {
    const { jeton: associe, email: courriel } = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const { jeton: sarra } = await personne('Sarra Ben Salah');
    const ent = String((await api('POST', '/entreprises', sarra, { raisonSociale: 'Garage Ennour' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, sarra, { codeCabinet: cab.code })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const fiche = await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, associe, { contenu: { from: '2026-09' }, revision: null });
    expect(fiche.statut).toBeLessThan(300);
    // Le livre du cabinet, au plan de Sage : tous ses comptes à six chiffres. Une seule facture d'achat au livre, celle
    // d'Ennakl, sous son propre numéro (EN-2026-0418).
    const ecrire = async (corps: unknown) => expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, corps)).statut).toBe(201);
    await ecrire({ date: '2026-09-02', journal: 'AC', piece: 'EN-2026-0418', libelle: 'Pièces Ennakl', lignes: [
      { compte: '606600', debit: '312,450' }, { compte: '436600', debit: '59,366' }, { compte: '401000', tiers: 'Ennakl Automobiles', credit: '371,816' }] });
    await ecrire({ date: '2026-09-05', journal: 'BQ', piece: 'BQ-0905', libelle: 'Règlement Ennakl', lignes: [
      { compte: '401000', tiers: 'Ennakl Automobiles', debit: '371,816' }, { compte: '532000', credit: '371,816' }] });
    await ecrire({ date: '2026-09-08', journal: 'VT', piece: 'VT-0908', libelle: 'Vidange client', lignes: [
      { compte: '411000', debit: '238,714' }, { compte: '706000', credit: '200,600' }, { compte: '436700', credit: '38,114' }] });
    // La pièce d'un NOUVEAU fournisseur (Sotupa), envoyée par Sarra et lue (le test ne paie pas la lecture).
    const f = await api('POST', `/entreprises/${ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'facture-sotupa.png', contenu: PNG });
    const m = await api('POST', `/entreprises/${ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id });
    expect(m.statut).toBe(201);
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try {
      await admin.query(`update messagerie.message set ecrit_le = '2026-10-27T18:12:00+01:00' where entreprise = $1`, [ent]);
      await admin.query(`insert into cabinet.lecture (cabinet, entreprise, message, fournisseur, numero, date_piece, total, devise, lu_par)
        values ($1, $2, $3, 'Sotupa', 'SO-2611', '2026-09-20', '297.500', 'TND', (select id from socle.utilisateur where lower(email) = lower($4)))`, [cab.id, ent, String(m.corps.id), courriel]);
    } finally { await admin.end(); }

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_28);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/dossier/${ent}/comptabilite/saisie/2026`);
    await p.locator('[data-cp-mois="2026-09"]').waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('[data-cp-mois="2026-09"]').click();
    await p.locator('#sx-four').waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Sotupa');
    // Le fournisseur nouveau prend le compte fournisseurs du plan (401000), et sa pièce porte SON numéro, celui que la
    // facture porte (1.390.387) : ni la suite de celle d'Ennakl, ni une case vide quand la pièce est lue.
    expect(await p.locator('#sx-c40').innerText()).toBe('401000');
    expect(await p.locator('#sx-piece').inputValue()).toBe('SO-2611');
    // Sans relevé, le règlement en espèces se dit au compte de caisse du plan (540000), pas « 54 ».
    expect(net(await p.locator('#sx-especes').locator('xpath=..').innerText())).toContain('en caisse (540000)');
    await p.locator('#sx-tva').selectOption({ label: '19 % de TVA' });
    await p.locator('#sx-compte').fill('606600');
    await p.locator('#sx-compte').press('Tab');
    await expect.poll(async () => (await p.locator('#sx-ec-l tr td.mono').allInnerTexts()).join(' '), { timeout: 10_000 }).toBe('606600 436600 401000');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-formats-1-saisie.png') });

    // Le classeur du dossier : une recherche vide propose de demander la pièce à qui a confié le dossier, faute de contact à sa fiche (1.390.493).
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/classeur`);
    await p.locator('#cl-q').fill('ooredoo', { timeout: 20_000 });
    await expect.poll(async () => net(await p.locator('#cl-q-demander').innerText().catch(() => '')), { timeout: 15_000 }).toBe('Demander à Sarra une facture ooredoo');
    // Un contact qui n'est qu'une adresse n'a pas de prénom : « au client », pas « à le client ».
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, associe, { contenu: { from: '2026-09', contact: 'compta@ennour.example' }, revision: fiche.corps.revision })).statut).toBeLessThan(300);
    await p.reload();
    await p.locator('#cl-q').fill('ooredoo', { timeout: 20_000 });
    await expect.poll(async () => net(await p.locator('#cl-q-demander').innerText().catch(() => '')), { timeout: 15_000 }).toBe('Demander au client une facture ooredoo');
    expect(net(await p.locator('#view').innerText())).not.toMatch(/\b(de|à) le client\b/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
