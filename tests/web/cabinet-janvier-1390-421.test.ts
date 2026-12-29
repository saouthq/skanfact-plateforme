// (1.390.421) Janvier au Cabinet : le mois qui se dépose est décembre, dans le livre de l'année d'avant. La fiche d'un dossier ne
// lisait que le livre de l'année qui commence : décembre, saisi et validé, s'y disait « à saisir » ou « rien reçu », un client suivi
// depuis des mois redevenait « nouveau », et ses boutons ouvraient la mauvaise année. Au 15 janvier 2027.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('(1.390.421) la fiche d\'un dossier en janvier lit décembre dans le livre de l\'année d\'avant', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-janvier-'));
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
    if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${texte.slice(0, 200)}`);
    return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
  };

  it('validé, au brouillard, ou rien reçu : décembre dit son vrai état, et ses boutons ouvrent la bonne année', async () => {
    const personne = async (nom: string) => {
      const email = `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      const j = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
      await api('POST', '/moi/code', j, { methode: 'application' });
      return j;
    };
    const jeton = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' })) as { id: string; code: string };
    const cabinet = cab.id;
    const livre = async (ent: string, contact: string) => {
      await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, jeton, { contenu: { contact, from: '2026-10' }, revision: null });
      await api('POST', `/entreprises/${ent}/compta/exercices`, jeton, { annee: 2026, ouverture: [] });
    };
    const ecrire = async (ent: string, date: string, piece: string, valider: boolean) => {
      const id = String((await api('POST', `/entreprises/${ent}/compta/ecritures`, jeton, { date, journal: 'VT', piece, libelle: 'Vente', lignes: [{ compte: '411', debit: '1190' }, { compte: '706', credit: '1000' }, { compte: '4367', credit: '190' }] })).id);
      if (valider) await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, jeton, { ids: [id] });
    };
    const deposer = async (ent: string, periode: string, le: string) => {
      await api('PUT', `/entreprises/${ent}/compta/declarations/${periode}`, jeton, { cases: { tvaCollectee: '190', aDecaisser: '190' } });
      await api('POST', `/entreprises/${ent}/compta/declarations/${periode}/pointer`, jeton, { quoi: 'deposee', le });
    };
    const tenu = async (raisonSociale: string, contact: string) => {
      const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, jeton, { raisonSociale })).entreprise);
      await livre(ent, contact);
      return ent;
    };
    const valide = await tenu('Menuiserie Ben Salah', 'Karim Ben Salah');
    const brouillard = await tenu('Garage Ennasr', 'Sami Ennasr');
    const yasmine = await personne('Yasmine Dridi');
    const rien = String((await api('POST', '/entreprises', yasmine, { raisonSociale: 'Institut Yasmine' })).id);
    const mandat = String((await api('POST', `/entreprises/${rien}/mandat`, yasmine, { codeCabinet: cab.code })).mandat);
    await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, jeton);
    await livre(rien, 'Yasmine Dridi');
    for (const ent of [valide, brouillard, rien]) {
      for (const [m, le] of [['2026-10', '2026-11-27'], ['2026-11', '2026-12-22']] as const) { await ecrire(ent, `${m}-20`, `V-${m.slice(5)}`, true); await deposer(ent, m, le); }
    }
    await ecrire(valide, '2026-12-18', 'V-12', true);
    await ecrire(brouillard, '2026-12-18', 'V-12', false);
    // Un client tenu dont la fiche ne dit pas le début de la mission : seuls ses livres disent qu'il était là en 2026.
    const sansDebut = String((await api('POST', `/cabinets/${cabinet}/dossiers`, jeton, { raisonSociale: 'Épicerie du Lac' })).entreprise);
    await api('POST', `/entreprises/${sansDebut}/compta/exercices`, jeton, { annee: 2026, ouverture: [] });
    await ecrire(sansDebut, '2026-12-18', 'V-12', true);
    // Un client relié qui commence en janvier : son premier mois est le mois en cours.
    const nour = await personne('Nour Khelifi');
    const commence = String((await api('POST', '/entreprises', nour, { raisonSociale: 'Fleurs de Nour' })).id);
    await api('POST', `/cabinets/${cabinet}/mandats/${String((await api('POST', `/entreprises/${commence}/mandat`, nour, { codeCabinet: cab.code })).mandat)}/accepter`, jeton);
    await api('POST', `/entreprises/${commence}/compta/exercices`, jeton, { annee: 2027, ouverture: [] });
    await ecrire(commence, '2027-01-08', 'V-01', false);

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2027-01-15T10:00:00+01:00'));
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const page = () => p.locator('#view').innerText({ timeout: 500 }).then(net).catch(() => '');
    const fiche = async (ent: string) => {
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}`);
      await p.locator('.fd-phrase').waitFor({ timeout: 30_000 });
      await p.waitForLoadState('networkidle');
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    };

    // Le geste proposé pour décembre, et l'année où il mène.
    const geste = async (nom: RegExp) => {
      await p.getByRole('button', { name: nom }).first().click();
      // (1.390.438) Le bouton vise le mois ; l'adresse redevient celle de l'année une fois le mois ouvert.
      await p.waitForFunction(() => /comptabilite\/[a-z-]+\/\d{4}$/.test(location.hash));
      const a = decodeURIComponent(await p.evaluate(() => location.hash)); // l'adresse, sans l'identifiant du dossier
      return a.replace(/^#\/dossier\/[^/]+/, '');
    };
    const neuf = /Par où commencer|Bienvenue au cabinet|Tout est à jour|Rien n'attend|livres sont vides/;
    const attend = async (ent: string, n: number, phrase: RegExp) => {
      await fiche(ent);
      await expect.poll(page, { timeout: 15_000 }).toMatch(phrase);
      await p.screenshot({ path: path.join(PHOTOS, `cabinet-janvier-${n}.png`) });
      const t = await page();
      expect(t).not.toMatch(neuf);
      return t;
    };
    // Décembre validé : il est dit, sa déclaration se prépare, dans le livre de 2026.
    let t = await attend(valide, 1, /Décembre · validé, à déposer d'ici le 28\/01/);
    expect(t).toMatch(/L'année 2026/);
    expect(t).toMatch(/Chiffre d'affaires 2026 3 000,000 DT/i);
    expect(t).toMatch(/2 déclarations déposées/);
    expect(await geste(/^Préparer la déclaration$/)).toBe('/comptabilite/declaration/2026');
    // Au brouillard : à réviser, dans la saisie de 2026.
    t = await attend(brouillard, 2, /Décembre · à déposer d'ici le 28\/01/);
    expect(t).toMatch(/1 écriture au brouillard à réviser, puis la déclaration/);
    expect(await geste(/^Réviser décembre$/)).toBe('/comptabilite/saisie/2026');
    await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 15_000 }).toMatch(/V-12/);
    // Un client sur SkanFact qui n'a rien envoyé en décembre : la relance, pas la bienvenue. (1.390.476) Tant que ses livres n'arrivent pas, la fiche ne dit
    // rien de ses écritures (elle annonçait « Aucune écriture encore ») ; lus, elle dit depuis quand il n'y en a plus.
    let livrer: () => void = () => undefined;
    const lus = new Promise<void>((r) => { livrer = r; }), sesLivres = new RegExp(`/entreprises/${rien}/compta/ecritures`);
    await p.route(sesLivres, async (r) => { await lus; await r.continue(); });
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${rien}`);
    await expect.poll(page, { timeout: 15_000 }).toMatch(/Décembre 2026 · rien reçu Décembre se dépose d'ici le 28\/01/);
    livrer();
    await expect.poll(page, { timeout: 15_000 }).toMatch(/Aucune écriture depuis le 20\/11\/2026/);
    await p.unroute(sesLivres);
    await attend(rien, 3, /Décembre 2026 · rien reçu/);

    // Le classeur s'ouvre sur l'année finie, et la Comptabilité, sans année dans l'adresse, sur le livre où l'on travaille.
    const ouvrir = async (adresse: string) => { await p.goto('about:blank'); await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#${adresse}`); };
    await ouvrir(`/dossier/${valide}/classeur`);
    await expect.poll(page, { timeout: 20_000 }).toMatch(/3 pièces en 2026 · les pièces sont en ordre/);
    expect(await page()).toMatch(/Décembre 2026 1 pièce/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-janvier-6.png') });
    await p.locator('[data-cl-an="2027"]').first().click(); // l'année neuve, vide, n'est pas « un classeur qui commence »
    await expect.poll(page, { timeout: 15_000 }).toMatch(/0 pièce en 2027/);
    expect(await page()).not.toMatch(/un classeur qui commence|s'ouvre Tenu au cabinet/);
    expect(await page()).toMatch(/Le premier mois aucune pièce encore rien encore Les déclarations mensuelles aucune déposée encore rien encore/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-janvier-7.png') });
    await ouvrir(`/dossier/${sansDebut}/classeur`); // la page dessinée avant le résumé des livres ne garde pas l'année neuve
    await expect.poll(page, { timeout: 20_000 }).toMatch(/1 pièce en 2026/);
    // Son premier mois est le mois en cours : le chiffre d'affaires se lit quand même.
    await ouvrir(`/dossier/${commence}/suivi`);
    await expect.poll(async () => net(await p.locator('#d-etat').innerText().catch(() => '')), { timeout: 20_000 }).toMatch(/1 mois écrit .*CA janvier 2027 : 1 000,000 DT/);
    await ouvrir(`/dossier/${brouillard}/comptabilite/saisie`);
    await expect.poll(page, { timeout: 20_000 }).toMatch(/1 écriture attend au brouillard/);
    expect(await p.locator('#lv-annee').inputValue()).toBe('2026');

    // Décembre déposé : la fiche garde l'année finie, et janvier, dans l'autre livre, dit ce qui y est déjà saisi.
    await deposer(valide, '2026-12', new Date().toISOString().slice(0, 10));
    await ecrire(valide, '2027-01-12', 'V-01', false);
    await fiche(valide);
    await p.reload(); await p.locator('.fd-phrase').waitFor({ timeout: 30_000 });
    await expect.poll(page, { timeout: 15_000 }).toMatch(/Janvier · se saisit au cabinet 1 écriture saisie jusqu'au 12\/01/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-janvier-4.png') });
    t = await page();
    expect(t).toMatch(/Décembre déposé · janvier se saisit au cabinet/);
    expect(t).toMatch(/3 déclarations déposées/);
    expect(await geste(/^Continuer la saisie$/)).toBe('/comptabilite/saisie/2027');
    await ouvrir(`/dossier/${valide}/comptabilite/journal`); // décembre déposé, le travail est à l'année neuve
    await expect.poll(() => p.locator('#lv-annee').inputValue().catch(() => ''), { timeout: 20_000 }).toBe('2027');

    // Le lettrage de 2027 dit que les soldes de 2026 n'y sont pas, et mène à 2026 ; celui de 2026, qui a tout, ne dit rien.
    const reglement = String((await api('POST', `/entreprises/${valide}/compta/ecritures`, jeton, { date: '2026-12-20', journal: 'BQ', piece: 'R-1', libelle: 'Règlement', lignes: [{ compte: '532', debit: '1190' }, { compte: '411', credit: '1190' }] })).id);
    await api('POST', `/entreprises/${valide}/compta/ecritures/valider`, jeton, { ids: [reglement] });
    await ouvrir(`/dossier/${valide}/comptabilite/lettrage/2027`);
    const avant = p.locator('#lv-an-avant');
    await avant.waitFor({ timeout: 20_000 });
    expect(net(await avant.innerText())).toBe('Les soldes de 2026 n\'y sont pas encore : ils arrivent à la clôture de 2026. D\'ici là, une facture de 2026 réglée en 2027 se lit dans les deux années. Voir 2026');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-janvier-8.png') });
    await p.locator('#c-tabs [data-tab="balance"]').click();
    await avant.waitFor({ timeout: 15_000 });
    await p.locator('#c-tabs [data-tab="journal"]').click(); // le journal d'une année est entier : rien à dire
    await avant.waitFor({ state: 'detached', timeout: 15_000 });
    await p.locator('#c-tabs [data-tab="lettrage"]').click();
    await p.locator('#lv-voir-avant').click();
    await expect.poll(page, { timeout: 15_000 }).toMatch(/Ce qui reste ouvert est bien le solde du compte/);
    expect(await p.locator('#lv-annee').inputValue()).toBe('2026');
    expect(await avant.count()).toBe(0);

    // Décembre se verse en janvier : le versement noté par le client est dans le livre de 2027, et la déclaration de 2026 le dit.
    await api('POST', `/entreprises/${valide}/compta/ecritures`, jeton, { date: '2027-01-12', journal: 'BQ', piece: 'TVA-2026-12', libelle: 'TVA de décembre', lignes: [{ compte: '4365', debit: '570' }, { compte: '532', credit: '570' }] });
    await ouvrir(`/dossier/${valide}/comptabilite/declaration/2026`);
    await p.locator('#dc-mois').waitFor({ timeout: 20_000 });
    await p.locator('#dc-mois').selectOption('2026-12');
    await expect.poll(async () => net(await p.locator('#dc-client-tva').innerText().catch(() => '')), { timeout: 15_000 })
      .toMatch(/^Karim a versé la TVA du mois le 12\/01\/2027 : 570,000 DT/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-janvier-9.png') });

    // En février, la fiche est passée à 2027 ; décembre, resté au brouillard, y est en retard avec son vrai état.
    await cx.clock.setFixedTime(new Date('2027-02-10T10:00:00+01:00'));
    await fiche(brouillard);
    await p.reload(); await p.locator('.fd-phrase').waitFor({ timeout: 30_000 });
    await expect.poll(page, { timeout: 15_000 }).toMatch(/Décembre 2026 · en retard depuis le 28\/01 1 écriture au brouillard à réviser/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-janvier-5.png') });
    t = await page();
    expect(t).toMatch(/L'année 2027/);
    expect(t).not.toMatch(neuf);
    expect(await geste(/^Réviser décembre$/)).toBe('/comptabilite/saisie/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);
});
