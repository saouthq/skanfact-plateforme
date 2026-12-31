// « Réglages » de la plateforme, à la souris (docs/console.md C28 ; serveur/console/reglages.ts ;
// web/console/src/ecrans/Reglages.tsx ; web/public/plateforme/message.js). Ce que le parcours vérifie :
//   - la grille du jour et la frise des échéances ;
//   - la relecture d'une règle : la fenêtre nomme la règle, l'avis se choisit, et la carte dit qui l'a relue ;
//   - un refus dans une longue fenêtre se lit au-dessus des boutons, et le champ refusé reste à l'écran (vu le
//     13/10/2026 à la souris : la phrase tombait sous le bas de la fenêtre, on ne voyait qu'un cadre rouge) ;
//   - écrire, remplacer, retirer un message : le bandeau de l'application du client suit ; « Plus tard » le cache sans
//     faire remonter la page sous le curseur, et un message neuf reparaît ;
//   - un nouveau prix (0103) : l'aperçu du serveur, le jour trop tôt refusé sur sa case, le prix à venir sous la grille
//     avec qui l'a préparé, lu par le client dans « Ton abonnement », retiré avant sa date ; le préavis se règle ;
//   - les nouveautés (0120, C43) : allumer pour une entreprise par son numéro (un nom refusé sur sa case), la ligne et
//     l'onglet la disent, l'éteindre ; l'ouvrir à tous, la refermer ; le journal nomme la nouveauté ;
//   - le support lit sans aucun geste ; au téléphone, rien ne déborde.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe, ouvrirAdresses, titulaire as designerTitulaire } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { versionTeif } from '../../serveur/v10/teif.ts';
import { cliquer } from '../cliquer.ts';
import { reposerLesReglesDeDepart } from '../regles-de-depart.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const CODE = 'essai.web_reglages';
// Deux nouveautés propres à ce passage (la base est commune aux essais) : ce serveur les porte, comme une version à venir.
const SUFFIXE = `${Date.now().toString(36)}${Math.floor(Math.random() * 1e6).toString(36)}`;
const NOUVEAUTES = [
  { code: `salle_${SUFFIXE}`, nom: 'La caisse en salle', quoi: 'Les tables, les commandes en cuisine, l\'addition.' },
  { code: `banque_${SUFFIXE}`, nom: 'Le rapprochement bancaire', quoi: 'Le relevé de la banque, pointé tout seul.' },
];

describe('les réglages de la plateforme, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-reglages-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-reglages-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jS = '', jClient = '', ent = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Un membre de l'équipe : son compte, le code de son téléphone, son rôle, et une session de la console.
  const adresses: Record<string, string> = {};
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `console-reglages-${role}-${Date.now()}@exemple.tn`;
    adresses[nom] = email;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des réglages à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const console_ = async (jeton: string, onglet = '', largeur = 1440, hauteur = 900) => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/#/reglages${onglet ? `?onglet=${onglet}` : ''}`);
    await expect.poll(() => p.locator('.c-rg, .c-of, .c-rf, .c-ff').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  // L'application du client, sur l'accueil de son entreprise.
  const client = async (e = ent) => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jClient);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${e}#/dashboard`);
    await expect.poll(() => p.locator('#view .page-head h1').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const AFFICHE = '.c-rg-actuel:not(.c-rg-nv)';
  const ecrire = async (p: Page, texte: string, sorte: 'nouveaute' | 'maintenance', motif: string, cible?: string) => {
    await cliquer(p.getByRole('button', { name: 'Écrire un message…' }));
    const f = p.locator('[role="dialog"]');
    await f.getByLabel('La sorte', { exact: true }).selectOption(sorte);
    if (cible) await f.getByLabel('À qui', { exact: true }).selectOption(cible);
    await f.locator('textarea').first().fill(texte);
    await f.locator('textarea').last().fill(motif);
    await cliquer(f.getByRole('button', { name: 'Afficher le message', exact: true }));
    await expect.poll(() => f.count()).toBe(0);
  };

  beforeAll(async () => {
    await admin.connect();
    await admin.query('delete from plateforme.message_diffusion');
    await admin.query('delete from plateforme.message_clients');
    // Les règles de l'abonnement telles que la migration les a posées : un autre fichier de test a pu en poser d'autres.
    await reposerLesReglesDeDepart(admin, aujourdhuiATunis());
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source) values ($1, '250', '2024-01-01', 'Une règle d''essai : à vérifier avec un comptable')`, [CODE]);
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 }, { nouveautes: NOUVEAUTES });
    navigateur = await chromium.launch();
    // Des noms à ce fichier : les autres écrans de la console écrivent dans la même base (le journal liste chacun).
    jD = await membre('Amira Réglages', 'direction');
    jS = await membre('Karim Réglages', 'support');
    const email = `client-reglages-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Lina Réglages', motDePasse: MDP });
    jClient = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    ent = String((await api('POST', '/entreprises', jClient, { raisonSociale: 'Studio Lina Réglages' })).corps.id);
  }, 180_000);
  afterAll(async () => {
    // Aucun message ne reste affiché : les parcours suivants ouvrent l'application des clients sans lui. Aucun prix à venir
    // ne reste non plus (la base laisse effacer un prix tant qu'il est à venir).
    await admin.query('delete from plateforme.adresse_console');
    await admin.query('delete from plateforme.message_diffusion');
    await admin.query('delete from plateforme.message_clients');
    await admin.query('delete from plateforme.prix where a_partir_du > (now() at time zone \'Africa/Tunis\')::date');
    await admin.query('delete from plateforme.prix_option where a_partir_du > (now() at time zone \'Africa/Tunis\')::date');
    await admin.query('delete from plateforme.contenu_offre where a_partir_du > (now() at time zone \'Africa/Tunis\')::date');
    await admin.query('delete from plateforme.regle_remise where a_partir_du > (now() at time zone \'Africa/Tunis\')::date');
    await reposerLesReglesDeDepart(admin, aujourdhuiATunis());
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  });

  it('les offres et prix : la grille du jour, en dinars hors taxes, et la frise des échéances', async () => {
    const p = await console_(jD);
    expect(net(await p.locator('.c-onglets [aria-current="page"]').innerText())).toBe('Offres et prix');
    const rang = async (ou: string) => net(await p.locator(`.c-of-grille tr[${ou}]`).innerText());
    expect(await rang('data-ligne="annuel"')).toBe('À l\'année, hors taxes 390,000 DT 690,000 DT');
    expect(await rang('data-ligne="mensuel"')).toBe('Au mois, hors taxes 39,000 DT 69,000 DT');
    expect(net(await p.locator('.c-of .c-entete-sous').innerText())).toContain('Un prix par entreprise, jamais par utilisateur');
    // Ce que chaque offre comprend, et ce qui s'achète en plus (14c) à son prix du jour, sur la même ligne.
    expect(await p.locator('.c-of-grille tr[data-quoi]').evaluateAll((e) => e.map((x) => (x as HTMLElement).dataset.quoi)))
      .toEqual(['caisses', 'etablissements', 'salaries', 'paie', 'compta', 'stock', 'pilotage']);
    expect(await rang('data-quoi="caisses"')).toBe('Caisses 1 2 120,000 DT à l\'année · 12,000 DT au mois');
    expect(await rang('data-quoi="salaries"')).toBe('Salariés dans la paie Ceux dont l\'entreprise fait la fiche de paie ; un salarié sorti ne compte plus 10 20 12,000 DT à l\'année · 1,200 DT au mois');
    expect(await rang('data-quoi="paie"')).toMatch(/^La paie Sans elle, ce qui existe se lit et rien de nouveau ne se crée En plus Comprise 150,000 DT à l'année · 15,000 DT au mois( Une entreprise l'a achetée| \d+ entreprises l'ont achetée)?$/);
    expect(await rang('data-quoi="stock"')).toBe('Le stock Compris Compris Ne s\'achète pas seul');
    expect(await rang('data-ligne="utilisateurs"')).toBe('Utilisateurs Sans limite Sans limite Jamais comptés');
    expect((await p.locator('.c-of-frise li b').allInnerTexts()).map(net)).toEqual(['15 jours avant', '7 jours avant', 'La veille', 'L\'échéance', '8 jours après']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('un nouveau prix : préparé avec son aperçu, lu à venir par le client, retiré avant sa date ; le préavis se règle', async () => {
    const p = await console_(jD);
    const aujourdhui = aujourdhuiATunis();
    const plusTot = plusJours(aujourdhui, 30);
    const enFrancais = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
    await cliquer(p.getByRole('button', { name: 'Changer un prix…' }));
    const f = p.locator('[role="dialog"]');
    // L'aperçu a sa place dès l'ouverture : il dit ce qu'il dira, et le motif, dessous, ne bougera pas quand il arrivera.
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe('Écris le nouveau prix : l\'aperçu dira l\'écart avec celui d\'aujourd\'hui et combien d\'entreprises l\'ont.');
    const motifAvant = (await f.locator('textarea').boundingBox())?.y;
    await f.locator('select').selectOption({ label: 'Complet, au mois' });
    // Le prix à l'année tapé pour le mois : l'écart le dit, en couleur, avant le geste.
    await f.getByLabel('Le nouveau prix, hors taxes, en dinars').fill('690');
    await expect.poll(() => f.locator('.c-rg-prix-attention').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe('Une hausse de 900,0 % : vérifie que c\'est bien le prix au mois');
    await f.getByLabel('Le nouveau prix, hors taxes, en dinars').fill('72');
    // L'aperçu du serveur : l'ancien prix barré, le nouveau, l'écart, qui l'a aujourd'hui.
    await expect.poll(() => f.locator('.c-rg-prix-zone').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toMatch(/^69,000 DT → 72,000 DT HT au mois Une hausse de 4,3 % (Aucun abonné ne l'a aujourd'hui|Une entreprise l'a aujourd'hui|\d+ entreprises l'ont aujourd'hui)$/);
    expect(await f.locator('.c-rg-prix-apercu del').innerText()).toMatch(/^69,000/);
    expect(await f.locator('.c-rg-prix-attention').count()).toBe(0);
    expect(motifAvant).toBeDefined();
    expect((await f.locator('textarea').boundingBox())?.y).toBe(motifAvant);
    // Trop tôt : la case de la date se refuse, en disant le premier jour possible.
    await f.getByLabel('À partir du').fill(plusJours(aujourdhui, 5));
    await f.locator('textarea').fill('Nouvelle grille au mois');
    // (1.383.0, CONSOLE-14) le refus se lit DANS l'aperçu, sans cliquer : plus de hausse affichée, la case marquée, le
    // bouton éteint, et les phrases ne promettent plus la date refusée.
    await expect.poll(() => f.locator('.c-rg-prix-zone').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe(`Un nouveau prix commence au plus tôt le ${enFrancais(plusTot)} : c'est le préavis.`);
    await expect.poll(() => f.getByLabel('À partir du').getAttribute('aria-invalid')).toBe('true');
    expect(await f.getByRole('button', { name: 'Préparer ce prix', exact: true }).isDisabled()).toBe(true);
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).not.toContain(enFrancais(plusJours(aujourdhui, 5)));
    await f.getByLabel('À partir du').fill(plusTot);
    await cliquer(f.getByRole('button', { name: 'Préparer ce prix', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // À venir, à côté : le prix, sa date, qui l'a préparé et pourquoi ; et dans sa case de la grille.
    const venir = p.locator(`.c-of-venir li[data-cle="prix-complet-mensuel-${plusTot}"]`);
    await expect.poll(() => p.locator('tr[data-ligne="mensuel"] td[data-offre="complet"]').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe(`69,000 DT → 72,000 DT le ${enFrancais(plusTot)}`);
    await expect.poll(() => venir.innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toMatch(new RegExp(`^Le ${enFrancais(plusTot)}, dans 30 jours Complet, au mois 72,000 DT au lieu de 69,000 DT Préparé par Amira Réglages, aujourd'hui, \\d\\d:\\d\\d : « Nouvelle grille au mois » Retirer…$`));
    fs.mkdirSync(path.join(RACINE, 'dist/photos'), { recursive: true });
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-prix-a-venir.png') });
    // Un deuxième prix annoncé pour Complet, à l'année (par l'API) : sa carte en dit deux, celle d'Essentiel aucun.
    expect((await api('POST', '/console/reglages/prix', jD, { quoi: 'complet', periodicite: 'annuel', montant: '720', aPartirDu: plusTot, motif: 'Nouvelle grille à l\'année' })).statut).toBe(201);
    // Le client les lit dans « Ton abonnement », sous le prix d'aujourd'hui, l'année d'abord.
    const c = await client();
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await expect.poll(() => c.locator('.abo-offre[data-offre="complet"] .abo-avenir').allInnerTexts().then((t) => t.map(net)).catch(() => []), { timeout: 15_000 })
      .toEqual([`À partir du ${enFrancais(plusTot)} : 720 DT HT par an.`, `À partir du ${enFrancais(plusTot)} : 72 DT HT par mois.`]);
    expect(net(await c.locator('.abo-section-tete p').first().innerText())).toContain('Un changement annoncé vaut pour les périodes qui commencent à sa date');
    // L'autre offre le dit à la même place, et ce que chacune comprend commence à la même hauteur.
    expect(net(await c.locator('.abo-offre[data-offre="essentiel"] .abo-avenir-rien').innerText())).toBe('Aucun changement annoncé.');
    const haut = async (offre: string) => (await c.locator(`.abo-offre[data-offre="${offre}"] .abo-inclus`).boundingBox())?.y;
    // À moins d'un quart de ligne près : un vrai décalage fait la hauteur d'une ligne (celle de « Aucun changement
    // annoncé. », mesurée ici). Les deux cartes partagent leurs lignes, mais le navigateur arrondit les positions, et pas
    // pareil d'une colonne à l'autre ni d'une machine à l'autre : 0,096 point vu le 14/10/2026, 1,09 puis 0,6 point le
    // 15/10/2026 (ici, puis sur GitHub) sans qu'aucune ligne ne soit décalée. Mesuré jusqu'à ce que la page soit posée.
    const uneLigne = (await c.locator('.abo-offre[data-offre="essentiel"] .abo-avenir-rien').boundingBox())?.height ?? 0;
    expect(uneLigne).toBeGreaterThan(10);
    expect(await haut('essentiel')).toBeDefined();
    await expect.poll(async () => Math.abs((await haut('essentiel') ?? 0) - (await haut('complet') ?? Infinity)), { timeout: 5_000 }).toBeLessThan(uneLigne / 4);
    // Retiré avant sa date : il quitte la grille et l'écran du client.
    await cliquer(venir.getByRole('button', { name: 'Retirer avant sa date : Complet, au mois' }));
    const r = p.locator('[role="dialog"]');
    expect(net(await r.locator('.c-dialogue-sous').innerText())).toBe(`À venir : Complet, au mois, 72,000 DT HT à partir du ${enFrancais(plusTot)}`);
    await r.locator('textarea').fill('Grille repoussée');
    await cliquer(r.getByRole('button', { name: 'Retirer ce prix', exact: true }));
    await expect.poll(() => r.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => venir.count(), { timeout: 10_000 }).toBe(0);
    expect((await api('POST', '/console/reglages/prix/retirer', jD, { quoi: 'complet', periodicite: 'annuel', aPartirDu: plusTot, motif: 'Grille à l\'année repoussée' })).statut).toBe(200);
    await c.reload();
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await c.locator('.abo-offre[data-offre="complet"]').waitFor({ timeout: 15_000 });
    expect(await c.locator('.abo-avenir, .abo-avenir-rien').count()).toBe(0);
    await fermer(c);
    // Le préavis se règle ; la carte le dit aussitôt.
    await cliquer(p.getByRole('button', { name: 'Changer le préavis…' }));
    const pr = p.locator('[role="dialog"]');
    await pr.getByLabel('Le préavis, en jours').fill('20');
    await pr.locator('textarea').fill('Préavis plus court pour la rentrée');
    await cliquer(pr.getByRole('button', { name: 'Régler le préavis', exact: true }));
    await expect.poll(() => pr.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => p.locator('.c-of-preavis').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe('Un changement commence au plus tôt 20 jours après ; les clients le lisent dans leur application dès qu\'il est préparé. Changer…');
    // Qui l'a posé, et pourquoi : au bas de la page, avec les autres règles.
    await cliquer(p.locator('.c-of-pli > summary'));
    expect(net(await p.locator('.c-of-pli li', { hasText: 'Le préavis d\'un changement' }).innerText())).toMatch(/^Le préavis d'un changement « Préavis plus court pour la rentrée » Posée par Amira Réglages, aujourd'hui, \d\d:\d\d$/);
    // Un prix d'Essentiel, préparé puis retiré (par l'API) : le journal l'élide (« le prix d'Essentiel »).
    expect((await api('POST', '/console/reglages/prix', jD, { quoi: 'essentiel', periodicite: 'annuel', montant: '420', aPartirDu: plusJours(aujourdhui, 20), motif: 'Grille Essentiel essayée' })).statut).toBe(201);
    expect((await api('POST', '/console/reglages/prix/retirer', jD, { quoi: 'essentiel', periodicite: 'annuel', aPartirDu: plusJours(aujourdhui, 20), motif: 'Grille Essentiel repoussée' })).statut).toBe(200);
    // Le journal dit chaque geste : sur quel prix, de quoi à quoi ; le préavis, d'avant à après.
    await p.goto(`${serveur.adresse}/console/#/journal`);
    const ligne = (geste: string, sur: string) => p.locator('tr').filter({ hasText: geste }).filter({ hasText: sur }).first().innerText().then(net).catch(() => '');
    // Sa sorte et son cadenas (« réservé à la direction ») se lisent au bout de la ligne.
    await expect.poll(() => ligne('Nouveau prix préparé', 'Complet, au mois'), { timeout: 15_000 }).toMatch(/ direction Réglages$/);
    await expect.poll(() => ligne('Nouveau prix préparé', 'Complet, au mois'), { timeout: 15_000 })
      .toContain(`Nouveau prix préparé Le prix de Complet, au mois « Nouvelle grille au mois » 69,000 DT → 72,000 DT à partir du ${enFrancais(plusTot)}`);
    expect(await ligne('Prix à venir retiré', 'Complet, au mois'))
      .toContain(`Prix à venir retiré Le prix de Complet, au mois « Grille repoussée » 72,000 DT à partir du ${enFrancais(plusTot)} → 69,000 DT`);
    expect(await ligne('Prix à venir retiré', 'Grille Essentiel repoussée')).toContain('Prix à venir retiré Le prix d\'Essentiel, à l\'année « Grille Essentiel repoussée »');
    expect(await ligne('Préavis d\'un nouveau prix réglé', 'Préavis plus court'))
      .toContain('Préavis d\'un nouveau prix réglé Le préavis d\'un nouveau prix « Préavis plus court pour la rentrée » 30 jours → 20 jours');
    expect((await api('POST', '/console/reglages/preavis', jD, { jours: 30, motif: 'retour aux trente jours' })).statut).toBe(200);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('ce que chaque offre comprend : préparé avec son aperçu, lu à venir par le client, retiré avant sa date', async () => {
    const p = await console_(jD);
    const aujourdhui = aujourdhuiATunis();
    const plusTot = plusJours(aujourdhui, 30);
    const enFrancais = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
    const changer = p.getByRole('button', { name: 'Changer ce qui est compris…' });
    // Préparer : Complet comprendra trois caisses. L'aperçu a sa place dès l'ouverture, puis dit ce qui change.
    await cliquer(changer);
    const f = p.locator('[role="dialog"]');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe('Écris le nouveau nombre : l\'aperçu dira ce qui change et combien d\'entreprises ont cette offre.');
    const motifAvant = (await f.locator('textarea').boundingBox())?.y;
    await f.getByLabel('L\'offre', { exact: true }).selectOption('complet');
    await f.getByLabel('Ce qui change', { exact: true }).selectOption('caisses');
    await f.getByLabel('Combien l\'offre en comprendra').fill('3');
    expect(net(await f.locator('.c-rg-prix-zone').innerText()))
      .toMatch(/^Complet : 2 caisses comprises → 3 caisses comprises (Aucune entreprise n'a Complet aujourd'hui|Une entreprise a Complet aujourd'hui : à sa prochaine période, elle le lira sur sa facture|\d+ entreprises ont Complet aujourd'hui : à leur prochaine période, elles le liront sur leur facture)\.$/);
    expect((await f.locator('textarea').boundingBox())?.y).toBe(motifAvant);
    expect(await f.getByLabel('À partir du').inputValue()).toBe(plusTot);
    await f.locator('textarea').fill('Trois caisses en Complet');
    await cliquer(f.getByRole('button', { name: 'Préparer ce changement', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // À venir : dans la case de Complet, et à côté avec qui l'a préparé et pourquoi.
    await expect.poll(() => p.locator('tr[data-quoi="caisses"] td[data-offre="complet"]').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe(`2 → 3 le ${enFrancais(plusTot)}`);
    const venir = p.locator(`.c-of-venir li[data-cle="contenu-complet-caisses-${plusTot}"]`);
    expect(net(await venir.innerText()))
      .toMatch(new RegExp(`^Le ${enFrancais(plusTot)}, dans 30 jours Complet 3 caisses comprises au lieu de 2 caisses comprises Préparé par Amira Réglages, aujourd'hui, \\d\\d:\\d\\d : « Trois caisses en Complet » Retirer…$`));
    // Choisir n'est pas taper : la paie choisie (le nombre, vide, fait place à une liste), Échap referme sans question.
    await cliquer(changer);
    await f.getByLabel('Ce qui change', { exact: true }).selectOption('paie');
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    // Essentiel à quatre caisses ce jour-là : plus que Complet, qui dit « Tout Essentiel » ; l'aperçu le dit en couleur.
    await cliquer(changer);
    // La fenêtre rouverte part d'Essentiel et des caisses.
    expect(await f.getByLabel('L\'offre', { exact: true }).inputValue()).toBe('essentiel');
    expect(await f.getByLabel('Ce qui change', { exact: true }).inputValue()).toBe('caisses');
    // Un module se propose dans l'autre état que le sien : la paie de Complet, comprise aujourd'hui, s'y propose achetée
    // seule, et l'aperçu dit ce que les abonnés de Complet perdraient.
    await f.getByLabel('L\'offre', { exact: true }).selectOption('complet');
    await f.getByLabel('Ce qui change', { exact: true }).selectOption('paie');
    expect(await f.getByLabel('La paie', { exact: true }).inputValue()).toBe('0');
    expect(net(await f.locator('.c-champ').filter({ has: p.locator('label', { hasText: /^La paie$/ }) }).locator('.c-champ-aide').innerText())).toBe('Aujourd\'hui, la paie est comprise.');
    expect(net(await f.locator('.c-rg-prix-zone').innerText()))
      .toMatch(/^Complet : la paie comprise → la paie achetée seule (Aucune entreprise n'a Complet aujourd'hui|Une entreprise a Complet aujourd'hui : à sa prochaine période, ce module se fermera chez elle, sauf acheté seul depuis sa fiche|\d+ entreprises ont Complet aujourd'hui : à leur prochaine période, ce module se fermera chez elles, sauf acheté seul depuis leur fiche)\.$/);
    await f.getByLabel('L\'offre', { exact: true }).selectOption('essentiel');
    await f.getByLabel('Ce qui change', { exact: true }).selectOption('caisses');
    await f.getByLabel('Combien l\'offre en comprendra').fill('4');
    expect(net(await f.locator('.c-rg-prix-attention').innerText()))
      .toBe(`Le ${enFrancais(plusTot)}, Complet : 3 caisses comprises. Essentiel comprendrait plus que Complet, dont la carte dit « Tout Essentiel » : change Complet d'abord.`);
    // Une ligne déjà préparée : l'aperçu le dit, et le bouton attend.
    await f.getByLabel('L\'offre', { exact: true }).selectOption('complet');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe(`Un changement est déjà préparé pour cette ligne, à partir du ${enFrancais(plusTot)} : retire-le avant d'en préparer un autre.`);
    expect(await f.getByRole('button', { name: 'Préparer ce changement', exact: true }).isDisabled()).toBe(true);
    await cliquer(f.getByRole('button', { name: 'Annuler', exact: true }));
    await expect.poll(() => f.locator('.c-dialogue-question').count()).toBe(1);
    await cliquer(f.getByRole('button', { name: 'Abandonner', exact: true }));
    await expect.poll(() => f.count()).toBe(0);
    // Le client le lit sur la carte de Complet ; Essentiel dit à la même place que rien ne change pour elle.
    const c = await client();
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await expect.poll(() => c.locator('.abo-offre[data-offre="complet"] .abo-avenir').allInnerTexts().then((t) => t.map(net)).catch(() => []), { timeout: 15_000 })
      .toEqual([`À partir du ${enFrancais(plusTot)} : trois caisses comprises.`]);
    expect(net(await c.locator('.abo-offre[data-offre="essentiel"] .abo-avenir-rien').innerText())).toBe('Aucun changement annoncé.');
    // Ce que chaque carte dit aujourd'hui vient des mêmes nombres que la console.
    expect(await c.locator('.abo-offre[data-offre="complet"] .abo-inclus li').allInnerTexts().then((t) => t.map(net)))
      .toEqual(['Tout Essentiel', 'La paie, jusqu\'à vingt salariés', 'La comptabilité complète', 'Deux caisses au comptoir', 'Des utilisateurs sans limite, deux établissements']);
    // « Ce qui peut s'ajouter à l'offre » est replié tant que l'entreprise ne dépasse pas son offre (1.118.0) : il s'ouvre.
    await cliquer(c.locator('#abo-plus > summary'));
    expect(net(await c.locator('#abo-plus li[data-option="caisse"] .abo-plus-quoi').innerText())).toBe('Une caisse de plus Essentiel en comprend une ; Complet, deux.');
    // (1.390.364) La caisse « arrive bientôt » : la page ne la vend plus, ni dans les cartes, ni en plus, ni à venir.
    // L'état des modules arrive avec le compte (`/moi`), comme quand la direction la laisse « à venir ».
    await c.route(/\/v1\/moi$/, async (r) => {
      const rep = await r.fetch(), m = await rep.json() as { entreprises?: { modules?: Record<string, unknown> }[] };
      (m.entreprises ?? []).forEach((e) => { e.modules = { ...e.modules, aVenir: ['caisse'] }; });
      await r.fulfill({ response: rep, json: m });
    });
    await c.reload();
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await c.locator('#abo-offres .abo-inclus').first().waitFor({ timeout: 15_000 });
    const lesOffres = net(await c.locator('#abo-offres').innerText());
    expect(lesOffres).not.toMatch(/\bcaisses?\b/i);
    expect(lesOffres).not.toContain('Un changement annoncé'); // le seul annoncé parlait des caisses
    await cliquer(c.locator('#abo-plus > summary'));
    expect(await c.locator('#abo-plus li').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.option))).toEqual(['etablissement', 'salarie', 'module_paie', 'module_compta']);
    expect(net(await c.locator('#abo-plus .abo-plus-tete p').innerText())).toMatch(/^Un établissement ou un salarié de plus/);
    await c.screenshot({ path: path.join(RACINE, 'dist/photos', 'abonnement-sans-caisse.png'), fullPage: true });
    await fermer(c);
    // Retiré avant sa date : il quitte la grille ; le journal dit sur quoi, de quoi à quoi.
    await cliquer(venir.getByRole('button', { name: 'Retirer avant sa date : Complet' }));
    const r = p.locator('[role="dialog"]');
    expect(net(await r.locator('.c-dialogue-sous').innerText())).toBe(`À venir : Complet, à partir du ${enFrancais(plusTot)} : 3 caisses comprises`);
    await r.locator('textarea').fill('Caisses repoussées');
    await cliquer(r.getByRole('button', { name: 'Retirer ce changement', exact: true }));
    await expect.poll(() => r.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => venir.count(), { timeout: 10_000 }).toBe(0);
    await p.goto(`${serveur.adresse}/console/#/journal`);
    const auJournal = (motif: string) => p.locator('tr').filter({ hasText: motif }).first().innerText().then(net).catch(() => '');
    await expect.poll(() => auJournal('Trois caisses en Complet'), { timeout: 15_000 })
      .toContain(`Changement de contenu préparé Complet : caisses comprises « Trois caisses en Complet » 2 caisses comprises → 3 caisses comprises à partir du ${enFrancais(plusTot)}`);
    expect(await auJournal('Caisses repoussées'))
      .toContain(`Changement de contenu retiré Complet : caisses comprises « Caisses repoussées » 3 caisses comprises à partir du ${enFrancais(plusTot)} → 2 caisses comprises`);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('les remises : préparées avec leur aperçu, retirées avant leur date ; un groupe se déclare depuis la fiche, le client lit sa remise', async () => {
    const p = await console_(jD);
    const plusTot = plusJours(aujourdhuiATunis(), 30);
    const enFrancais = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
    const section = p.locator('section[aria-labelledby="rg-remises"]');
    // Les deux remises du jour : leur taux, leur durée.
    expect(net(await section.locator('li[data-code="groupe"]').innerText())).toMatch(/^Groupe 20 % Dès la deuxième société d'un même groupe ; la première abonnée paie le prix normal\./);
    expect(net(await section.locator('li[data-code="cabinet"]').innerText())).toMatch(/^Venu par son cabinet 20 % pendant 12 mois Un cabinet tenait son dossier avant son premier paiement ; .*\.$/);
    // Préparer : celle du cabinet, 25 % pendant 6 mois. Le taux et la date ne bougent pas quand la durée apparaît.
    await cliquer(section.getByRole('button', { name: 'Changer une remise…' }));
    const f = p.locator('[role="dialog"]');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe('Écris le nouveau taux : l\'aperçu dira ce qui change.');
    const place = async () => [(await f.getByLabel('Taux (%)').boundingBox())?.y, (await f.getByLabel('À partir du').boundingBox())?.y];
    const avant = await place();
    await f.getByLabel('La remise', { exact: true }).selectOption('cabinet');
    expect(await place()).toEqual(avant);
    // Choisir n'est pas taper : la durée part vide (celle d'aujourd'hui, en indication).
    expect(await f.getByLabel('Durée (mois)').inputValue()).toBe('');
    expect(await f.getByLabel('Durée (mois)').getAttribute('placeholder')).toBe('12');
    await f.getByLabel('Taux (%)').fill('25');
    // (1.390.480) La molette, sur la case qu'on vient de remplir, n'en change jamais le nombre : elle quitte la case. Se lit au curseur aussi : un navigateur sur
    // deux change le nombre à la molette, et l'essai ne voyait rien dans l'autre.
    const taux = async () => [await f.getByLabel('Taux (%)').inputValue(), await f.getByLabel('Taux (%)').evaluate((x) => x === document.activeElement)];
    // En haut de la fenêtre, la molette vers le haut : rien ne défile, la case reste sous la souris (un navigateur qui fait défiler d'abord visait la case suivante : vu
    // sur GitHub, le 29/12/2026).
    await f.evaluate((e) => { e.scrollTop = 0; });
    await f.getByLabel('Taux (%)').hover();
    expect([await f.evaluate((e) => e.scrollTop), ...await taux()]).toEqual([0, '25', true]);
    for (const pas of [-120, -120]) { await p.mouse.wheel(0, pas); await p.waitForTimeout(60); }
    await expect.poll(taux).toEqual(['25', false]);
    await f.getByLabel('Durée (mois)').fill('6');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe(`Remise du cabinet : 20 % pendant 12 mois → 25 % pendant 6 mois Elle vaudra pour les clients venus par leur cabinet, sur chaque période qui commence à partir du ${enFrancais(plusTot)}, dans la durée comptée depuis leur première période payée.`);
    expect(await f.getByLabel('À partir du').inputValue()).toBe(plusTot);
    await f.locator('textarea').fill('Vingt-cinq pour cent, six mois');
    await cliquer(f.getByRole('button', { name: 'Préparer ce changement', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // À venir : à côté de la remise, et dans la colonne de droite avec qui l'a préparé et pourquoi.
    await expect.poll(() => section.locator('li[data-code="cabinet"] .c-of-bientot').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe(`→ 25 % pendant 6 mois le ${enFrancais(plusTot)}`);
    const venir = p.locator(`.c-of-venir li[data-cle="remise-cabinet-${plusTot}"]`);
    expect(net(await venir.innerText()))
      .toMatch(new RegExp(`^Le ${enFrancais(plusTot)}, dans 30 jours Remise du cabinet 25 % pendant 6 mois au lieu de 20 % pendant 12 mois Préparé par Amira Réglages, aujourd'hui, \\d\\d:\\d\\d : « Vingt-cinq pour cent, six mois » Retirer…$`));
    // Une remise déjà préparée : l'aperçu le dit, et le bouton attend.
    await cliquer(section.getByRole('button', { name: 'Changer une remise…' }));
    await f.getByLabel('La remise', { exact: true }).selectOption('cabinet');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe(`Un changement de cette remise est déjà préparé, à partir du ${enFrancais(plusTot)} : retire-le avant d'en préparer un autre.`);
    expect(await f.getByRole('button', { name: 'Préparer ce changement', exact: true }).isDisabled()).toBe(true);
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    // Retiré avant sa date ; le journal dit sur quoi, de quoi à quoi.
    await cliquer(venir.getByRole('button', { name: 'Retirer avant sa date : Remise du cabinet' }));
    await f.locator('textarea').fill('Remise repoussée');
    await cliquer(f.getByRole('button', { name: 'Retirer ce changement', exact: true }));
    await expect.poll(() => venir.count(), { timeout: 10_000 }).toBe(0);
    await p.goto(`${serveur.adresse}/console/#/journal`);
    const auJournal = (motif: string) => p.locator('tr').filter({ hasText: motif }).first().innerText().then(net).catch(() => '');
    await expect.poll(() => auJournal('Vingt-cinq pour cent, six mois'), { timeout: 15_000 })
      .toContain(`Changement de remise préparé La remise du cabinet « Vingt-cinq pour cent, six mois » 20 % pendant 12 mois → 25 % pendant 6 mois à partir du ${enFrancais(plusTot)}`);
    expect(await auJournal('Remise repoussée'))
      .toContain(`Changement de remise retiré La remise du cabinet « Remise repoussée » 25 % pendant 6 mois à partir du ${enFrancais(plusTot)} → 20 % pendant 12 mois`);

    // Un groupe : la seconde société de Lina, depuis sa fiche. Le Studio a payé le premier : il garde le prix normal.
    const atelier = String((await api('POST', '/entreprises', jClient, { raisonSociale: 'Atelier Lina Réglages' })).corps.id);
    await admin.query(`insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, apres) values ($1, 'paye', 'exploitation', 'paiement des essais', '{"debut": "2026-01-01"}')`, [ent]);
    await p.goto(`${serveur.adresse}/console/#/clients/${atelier}?onglet=abonnement`);
    const carte = p.locator('section[aria-labelledby="fiche-groupe"]');
    await expect.poll(() => carte.locator('.c-gr-remise').innerText().then(net).catch(() => ''), { timeout: 15_000 })
      .toBe('Aucune remise sur sa prochaine facture Elle n\'est dans aucun groupe, et aucune remise de cabinet ne court sur cette période : celle-ci ne vaut que pour la première année d\'une société venue par son cabinet.');
    expect(net(await carte.locator('.c-gr-voisines').innerText())).toBe('Les autres sociétés de Lina Réglages, dans aucun groupe : Studio Lina Réglages');
    await cliquer(carte.getByRole('button', { name: 'Créer un groupe' }));
    expect(await f.locator('.c-gr-cases input[type="checkbox"]').evaluateAll((e) => e.map((x) => [(x as HTMLInputElement).checked, (x as HTMLInputElement).disabled])))
      .toEqual([[true, true], [true, false]]);
    // L'aperçu, avant le geste : la première abonnée d'abord, au prix normal.
    await expect.poll(() => f.locator('.c-gr-apercu li').allInnerTexts().then((t) => t.map(net)), { timeout: 10_000 })
      .toEqual(['Studio Lina Réglages Première période payée : 01/01/2026 Prix normal', 'Atelier Lina Réglages cette fiche Pas encore abonnée −20 %']);
    await f.getByLabel('Nom du groupe').fill('Les ateliers de Lina');
    await f.locator('textarea').fill('Les deux sociétés de Lina');
    await cliquer(f.getByRole('button', { name: 'Créer le groupe', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => carte.locator('.c-gr-remise').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe('−20 % sur sa prochaine facture Remise de groupe (Les ateliers de Lina) : Studio Lina Réglages, la première société abonnée du groupe, paie le prix normal.');
    // Le client de l'Atelier lit sa remise et pourquoi, au-dessus des offres.
    const c = await client(atelier);
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await expect.poll(() => c.locator('#abo-remise').innerText().then(net).catch(() => ''), { timeout: 15_000 })
      .toBe('−20 % sur ta prochaine facture Remise de groupe (Les ateliers de Lina) : la première société abonnée du groupe paie le prix normal, les suivantes ont la remise. Elle porte sur tout le hors taxes de la facture, l\'offre et ce qui s\'ajoute. Les prix ci-dessous sont ceux d\'avant la remise.');
    await fermer(c);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 150_000);

  it('une règle de l\'abonnement : la grâce se change à la souris, avec son aperçu ; le client et le journal la disent', async () => {
    const p = await console_(jD);
    const ligne = p.locator('.c-of-regle[data-code="grace"]');
    expect(net(await ligne.innerText())).toBe('La grâce 7 jours Après l\'échéance, tout marche encore. Ensuite tout se lit, s\'imprime et s\'exporte : jamais de données en otage. Changer…');
    expect(net(await p.locator('.c-of-regle[data-code="relances"] .c-of-valeur').innerText())).toBe('15 jours, 7 jours et la veille');
    // Sa raison se déplie au bas de la page, avec celles des autres règles.
    await cliquer(p.locator('.c-of-pli > summary'));
    const raison = p.locator('.c-of-pli li', { hasText: 'La grâce' });
    expect(net(await raison.innerText())).toBe('La grâce « Cadrage 07 (27/09/2026) : sept jours de grâce après l\'échéance, où tout marche encore » Règle de départ');
    await cliquer(ligne.getByRole('button', { name: 'Changer la grâce…' }));
    const f = p.locator('[role="dialog"]');
    // Ce qu'on lit en ouvrant : la règle d'aujourd'hui, qui ne changerait rien ; le bouton attend une autre valeur.
    expect(await f.getByLabel('La grâce, en jours').inputValue()).toBe('7');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe('C\'est déjà la règle d\'aujourd\'hui : rien ne changerait.');
    expect(await f.getByRole('button', { name: 'Poser cette règle', exact: true }).isDisabled()).toBe(true);
    const motifAvant = (await f.locator('textarea').boundingBox())?.y;
    // Hors des bornes : l'aperçu le dit à sa place, sans rien pousser.
    await f.getByLabel('La grâce, en jours').fill('45');
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toBe('La grâce compte de 0 à 30 jours : écris un nombre entier.');
    await f.getByLabel('La grâce, en jours').fill('10');
    expect(net(await f.locator('.c-rg-prix-zone').innerText()))
      .toMatch(/^7 jours de grâce → 10 jours de grâce 10 jours de grâce après l'échéance, où tout marche encore\. (Aucune entreprise n'est en grâce aujourd'hui|Une entreprise est en grâce aujourd'hui : elle garde la sienne|\d+ entreprises sont en grâce aujourd'hui : elles gardent la leur)$/);
    expect((await f.locator('textarea').boundingBox())?.y).toBe(motifAvant);
    await f.locator('textarea').fill('Dix jours pour la rentrée');
    await cliquer(f.getByRole('button', { name: 'Poser cette règle', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => ligne.locator('.c-of-valeur').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('10 jours');
    expect(net(await raison.innerText())).toMatch(/^La grâce « Dix jours pour la rentrée » Posée par Amira Réglages, aujourd'hui, \d\d:\d\d$/);
    // La frise la dit aussi.
    expect(net(await p.locator('.c-of-frise li[data-forme="echeance"]').innerText())).toBe('L\'échéance Tout marche encore 10 jours');
    expect(net(await p.locator('.c-of-frise li[data-forme="lecture"] b').innerText())).toBe('11 jours après');
    // Les relances aussi (par l'API) : dix jours et trois jours.
    expect((await api('POST', '/console/reglages/regle', jD, { code: 'relances', jours: [3, 10], motif: 'Dix jours puis trois' })).statut).toBe(200);
    // Le client lit les deux dans « Ton abonnement » : son échéance tombe après la règle.
    const c = await client();
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await expect.poll(() => c.locator('#abonnement-panel .abo-etapes').innerText().then(net).catch(() => ''), { timeout: 15_000 })
      .toContain('10 jours de grâce Après l\'échéance, tout marche encore.');
    expect(net(await c.locator('#abonnement-panel .abo-etapes').innerText())).toContain('Les rappels Un e-mail 10 jours et 3 jours avant l\'échéance.');
    await fermer(c);
    // Le journal : quelle règle, de quoi à quoi.
    await p.goto(`${serveur.adresse}/console/#/journal`);
    await expect.poll(() => p.locator('tr').filter({ hasText: 'Dix jours pour la rentrée' }).first().innerText().then(net).catch(() => ''), { timeout: 15_000 })
      .toContain('Règle de l\'abonnement changée La grâce après l\'échéance « Dix jours pour la rentrée » 7 jours → 10 jours');
    // Retour à la règle de départ pour la suite.
    expect((await api('POST', '/console/reglages/regle', jD, { code: 'grace', jours: [7], motif: 'retour aux sept jours' })).statut).toBe(200);
    expect((await api('POST', '/console/reglages/regle', jD, { code: 'relances', jours: [15, 7, 1], motif: 'retour aux trois relances' })).statut).toBe(200);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('la relecture d\'une règle : la fenêtre nomme la règle, l\'avis se choisit, et la carte dit qui l\'a relue', async () => {
    const p = await console_(jD, 'regles');
    const carte = p.locator('.c-rf-regle').filter({ hasText: CODE });
    expect(net(await carte.locator('.c-rf-etat').innerText())).toBe('À relire Noter une relecture…');
    // Sa source se déplie, et dit que personne ne l'a relue.
    await cliquer(carte.locator('summary'));
    expect(net(await carte.locator('details').innerText())).toBe('Sa source « Une règle d\'essai : à vérifier avec un comptable » Personne ne l\'a encore relue.');
    await cliquer(carte.getByRole('button', { name: `Noter la relecture : ${CODE}` }));
    const f = p.locator('[role="dialog"]');
    // Une règle qu'on ne sait pas nommer se dit par son code, une seule fois.
    expect(net(await f.locator('.c-dialogue-sous').innerText())).toBe(CODE);
    // Les choix commencent par une majuscule, comme tout libellé.
    expect(await f.locator('select option').allInnerTexts()).toEqual(['Juste telle quelle', 'À corriger']);
    await f.locator('input').first().fill('Mehdi Gharbi, cabinet pilote');
    await f.locator('select').selectOption('a_corriger');
    await f.locator('textarea').first().fill('Vérifie l\'article cité.');
    await f.locator('textarea').last().fill('relue au téléphone');
    await cliquer(f.getByRole('button', { name: 'Noter la relecture', exact: true }));
    await expect.poll(() => f.count()).toBe(0);
    await expect.poll(async () => net(await carte.locator('.c-rf-etat').innerText())).toBe('À corriger Noter une relecture…');
    await expect.poll(async () => net(await carte.innerText())).toMatch(/Relue le \d\d\/\d\d\/\d{4} par Mehdi Gharbi, cabinet pilote : à corriger\. Noté par Amira Réglages\./);
    expect(net(await carte.innerText())).toContain('« Vérifie l\'article cité. »');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('un refus dans une longue fenêtre se lit au-dessus des boutons, et le champ refusé reste à l\'écran', async () => {
    const p = await console_(jD, 'messages', 1440, 760);
    await cliquer(p.getByRole('button', { name: 'Écrire un message…' }));
    const f = p.locator('[role="dialog"]');
    await f.locator('textarea').first().fill('Court');
    await f.locator('textarea').last().fill('un motif');
    await cliquer(f.getByRole('button', { name: 'Afficher le message', exact: true }));
    const alerte = f.locator('.c-alerte-danger');
    await expect.poll(() => alerte.count()).toBe(1);
    // La fenêtre défile : sans quoi l'essai ne prouverait rien.
    expect(await f.evaluate((d) => d.scrollHeight - d.clientHeight)).toBeGreaterThan(100);
    const lisible = async (champ: ReturnType<Page['locator']>) => f.evaluate((d, [a, c]) => {
      const cadre = d.getBoundingClientRect(), pied = (d.querySelector('.c-dialogue-pied') as HTMLElement).getBoundingClientRect();
      const r = (a as HTMLElement).getBoundingClientRect(), x = (c as HTMLElement).getBoundingClientRect();
      const dessous = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return { refusVu: r.top >= cadre.top && r.bottom <= pied.top + 0.5 && !!dessous && (a as HTMLElement).contains(dessous),
        champVu: x.top >= cadre.top && x.bottom <= r.top + 0.5, focus: document.activeElement === c };
    }, [await alerte.elementHandle(), await champ.elementHandle()] as const);
    // Le texte, en haut : la phrase du refus reste au-dessus du pied, le champ au-dessus d'elle, le curseur dedans.
    expect(await lisible(f.locator('textarea').first())).toEqual({ refusVu: true, champVu: true, focus: true });
    expect(net(await alerte.innerText())).toContain('dix à deux cent quarante caractères');
    // Le jour de fin, plus bas : même chose.
    await f.locator('textarea').first().fill('La relance automatique des devis arrive bientôt.');
    await f.locator('input[type="date"]').last().fill(plusJours(aujourdhuiATunis(), 40));
    await cliquer(f.getByRole('button', { name: 'Afficher le message', exact: true }));
    await expect.poll(async () => net(await alerte.innerText())).toContain('trente jours au plus');
    expect(await lisible(f.locator('input[type="date"]').last())).toEqual({ refusVu: true, champVu: true, focus: true });
    // Le motif, tout en bas, refusé pendant qu'on regarde le haut de la fenêtre : il vient à l'écran, au-dessus du refus.
    await f.locator('input[type="date"]').last().fill(plusJours(aujourdhuiATunis(), 7));
    await f.locator('textarea').last().fill('ok');
    await f.evaluate((d) => { d.scrollTop = 0; });
    // Un clic de souris, à l'endroit du bouton, comme un humain : le clic d'un sélecteur ferait d'abord défiler la
    // fenêtre jusqu'au bouton (collé en bas, il « est » à la fin du corps), et le motif serait déjà à l'écran.
    const bouton = await f.getByRole('button', { name: 'Afficher le message', exact: true }).boundingBox();
    if (!bouton) throw new Error('le bouton « Afficher le message » n\'est pas à l\'écran');
    await p.mouse.click(bouton.x + bouton.width / 2, bouton.y + bouton.height / 2);
    await expect.poll(async () => net(await alerte.innerText())).toContain('motif');
    expect(await f.evaluate((d) => d.scrollTop)).toBeGreaterThan(0);
    expect(await lisible(f.locator('textarea').last())).toEqual({ refusVu: true, champVu: true, focus: true });
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('écrire, remplacer, retirer : le bandeau du client suit ; « Plus tard » garde la place, un message neuf reparaît', async () => {
    const p = await console_(jD, 'messages');
    await ecrire(p, 'La relance automatique des devis arrive dans SkanFact.', 'nouveaute', 'annonce de la relance');
    // (1.390.494) Sous les messages, la même page range les nouveautés allumées : le message affiché est le premier cadre, à lui.
    await expect.poll(async () => net(await p.locator(AFFICHE).innerText())).toContain('La relance automatique des devis arrive dans SkanFact.');
    // Qui l'a écrit et pourquoi, sans point derrière les deux-points ; et pas encore de message passé.
    expect(net(await p.locator(AFFICHE).innerText())).toMatch(/Écrit par Amira Réglages, aujourd'hui, \d\d:\d\d : « annonce de la relance »$/);
    expect(net(await p.locator('main').innerText())).toContain('Aucun message passé : celui d\'au-dessus est le premier.');
    // La pastille de l'onglet se lit aussi sans la voir (1.111.0, recette du 22/10/2026 : un « 1 » caché, rien à sa place).
    expect(net(await p.locator('.c-onglets a[aria-current="page"]').textContent() ?? '')).toBe('Messages aux clients1un message affiché en ce moment');
    let c = await client();
    const bandeau = c.locator('#view > .sk-message');
    await expect.poll(() => bandeau.count(), { timeout: 20_000 }).toBe(1);
    expect(await bandeau.getAttribute('class')).toContain('sk-message-nouveaute');
    expect(net(await bandeau.innerText())).toMatch(/^Nouveauté La relance automatique des devis arrive dans SkanFact\. Plus tard$/);
    // « Plus tard » : la place reste, avec sa phrase ; le titre de la page ne bouge pas sous le curseur.
    const titre = c.locator('#view .page-head h1');
    const avant = await titre.boundingBox();
    await cliquer(bandeau.locator('.sk-message-plus-tard'));
    expect(await bandeau.getAttribute('class')).toContain('sk-message-cache');
    expect(net(await bandeau.innerText())).toBe('Message caché sur cet appareil : un nouveau message reparaîtra.');
    expect((await titre.boundingBox())?.y).toBe(avant?.y);
    // À la page suivante, plus rien ; et toujours rien au rechargement (le choix est gardé sur l'appareil).
    await c.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
    await expect.poll(() => c.locator('#view .page-head h1').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await c.waitForTimeout(1_000);
    expect(await bandeau.count()).toBe(0);
    // Un message neuf (une maintenance) remplace le premier : il reparaît, dans le bleu de l'information.
    await ecrire(p, 'Maintenance dimanche de 22 h à 23 h : SkanFact sera indisponible.', 'maintenance', 'la maintenance');
    await c.reload();
    await expect.poll(() => bandeau.count(), { timeout: 20_000 }).toBe(1);
    expect(await bandeau.getAttribute('class')).toContain('sk-message-maintenance');
    expect(net(await bandeau.innerText())).toContain('Maintenance prévue Maintenance dimanche');
    await expect.poll(async () => net(await p.locator('.c-table').innerText())).toMatch(/La relance automatique des devis.*Remplacé le/);
    // Les jours d'un message passé sont ceux qui étaient prévus : la colonne le dit, à côté de la façon dont il est parti.
    // (Le texte des cellules, pas leur rendu : la feuille de style met les en-têtes en capitales.)
    expect((await p.locator('.c-table thead th').allTextContents()).map(net)).toEqual(['Sorte', 'Le message', 'Prévu', 'Comment il est parti']);
    // (1.383.7, issue 5, CONSOLE-19) le titre et le libellé suivent l'état : un message qui n'a pas encore paru est « à
    // venir », et c'est ce que les clients « verront ».
    expect(net(await p.locator('#rg-message').innerText())).toBe('Le message affiché en ce moment');
    expect(net(await p.locator('.c-rg-actuel .c-champ-libelle').first().innerText())).toBe('Ce que voient les clients');
    await admin.query("update plateforme.message_clients set du = du + 10, au = au + 10 where retire_le is null");
    await p.reload();
    await expect.poll(async () => net(await p.locator('#rg-message').innerText().catch(() => '')), { timeout: 15_000 }).toBe('Le message à venir');
    expect(net(await p.locator('.c-rg-actuel .c-champ-libelle').first().innerText())).toBe('Ce que verront les clients');
    await admin.query("update plateforme.message_clients set du = du - 10, au = au - 10 where retire_le is null");
    await p.reload();
    await expect.poll(async () => net(await p.locator('#rg-message').innerText().catch(() => '')), { timeout: 15_000 }).toBe('Le message affiché en ce moment');
    // Retiré : il disparaît de l'application, et la console le range dans les messages passés, avec son motif.
    await cliquer(p.getByRole('button', { name: 'Le retirer maintenant…' }));
    const f = p.locator('[role="dialog"]');
    expect(net(await f.locator('.c-champ-aide').last().innerText())).toMatch(/^Pourquoi le retirer avant le \d\d\/\d\d\/\d{4}\.$/);
    await f.locator('textarea').fill('maintenance reportée');
    await cliquer(f.getByRole('button', { name: 'Retirer', exact: true }));
    await expect.poll(async () => net(await p.locator('.c-table').innerText())).toMatch(/Retiré le .*« maintenance reportée »/);
    await fermer(c);
    c = await client();
    await c.waitForTimeout(1_500);
    expect(await c.locator('#view > .sk-message').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(c);
    await fermer(p);
  }, 120_000);

  it('un message pour les clients en essai (0139, C63) : la fenêtre dit combien il en atteint ; l\'entreprise en essai le voit, sa diffusion se compte ; l\'abonnée ne le voit pas', async () => {
    // Une seconde entreprise du même client, abonnée Complet : le message ne la vise pas.
    const abonnee = String((await api('POST', '/entreprises', jClient, { raisonSociale: 'Studio Lina Abonnée' })).corps.id);
    await admin.query(`update plateforme.abonnement set paye_jusqu_au = current_date + 100, offre = 'complet', periodicite = 'annuel' where entreprise = $1`, [abonnee]);
    const portee = (await api('GET', '/console/reglages', jD)).corps.portee as Record<string, number>;
    const p = await console_(jD, 'messages');
    await cliquer(p.getByRole('button', { name: 'Écrire un message…' }));
    const f = p.locator('[role="dialog"]');
    // Chaque public dit, avant le geste, combien d'entreprises il atteint aujourd'hui (le compte du serveur).
    const qui = f.getByLabel('À qui', { exact: true });
    expect((await qui.locator('option').allTextContents()).map(net)).toEqual([
      `Tous les clients · ${portee.tous}`, `Les clients en essai · ${portee.essai}`, `Les abonnés Essentiel · ${portee.essentiel}`,
      `Les abonnés Complet · ${portee.complet}`, `Les clients en retard de paiement · ${portee.en_retard}`, `Les clients en lecture seule · ${portee.lecture_seule}`]);
    await qui.selectOption('essai');
    const aide = p.locator(`[id="${await qui.getAttribute('aria-describedby')}"]`);
    expect(net(await aide.innerText())).toMatch(new RegExp(`^${portee.essai === 1 ? 'Une entreprise' : `${portee.essai} entreprises`} aujourd'hui, d'après l'état de`));
    await cliquer(f.getByRole('button', { name: 'Annuler', exact: true }));
    await expect.poll(() => f.count()).toBe(0);
    await ecrire(p, 'Ton essai : découvre la relance automatique des devis.', 'nouveaute', 'pour les essais', 'essai');
    const actuel = p.locator(AFFICHE);
    await expect.poll(async () => net(await actuel.innerText())).toContain('Pour les clients en essai');
    expect(net(await actuel.locator('.c-rg-diffusion').innerText())).toBe('Pas encore vu : aucune entreprise ne l\'a affiché');
    // L'entreprise en essai le voit ; « Plus tard » le cache ; l'abonnée ne le voit pas.
    const c = await client();
    const bandeau = c.locator('#view > .sk-message');
    await expect.poll(() => bandeau.count(), { timeout: 20_000 }).toBe(1);
    // Montré : l'application le dit dès qu'il paraît, avant tout « Plus tard ».
    const vus = async (caches: boolean) => (await admin.query(`select count(*)::int n from plateforme.message_diffusion d join plateforme.message_clients m on m.id = d.message
      where m.texte like 'Ton essai%' and (d.cache_le is not null) = $1`, [caches])).rows[0]?.n;
    await expect.poll(() => vus(false), { timeout: 10_000 }).toBe(1);
    await cliquer(bandeau.locator('.sk-message-plus-tard'));
    await expect.poll(() => vus(true), { timeout: 10_000 }).toBe(1);
    const autre = await client(abonnee);
    await expect.poll(() => autre.locator('#view .page-head h1').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await autre.waitForTimeout(1_500);
    expect(await autre.locator('#view > .sk-message').count()).toBe(0);
    // La console : vu dans une entreprise, caché dans une — jamais par qui.
    await p.reload();
    await expect.poll(async () => net(await p.locator('.c-rg-actuel .c-rg-diffusion').innerText().catch(() => '')), { timeout: 15_000 })
      .toBe('Vu dans une entreprise · une l\'a caché par « Plus tard »');
    expect((await admin.query('select count(*)::int n from plateforme.message_diffusion d join plateforme.message_clients m on m.id = d.message where m.texte like $1', ['Ton essai%'])).rows[0]?.n).toBe(1);
    expect(erreurs).toEqual([]);
    await fermer(autre);
    await fermer(c);
    await fermer(p);
  }, 120_000);

  it('les nouveautés : allumée pour une entreprise par son numéro, éteinte ; ouverte à tous, refermée ; le journal la nomme', async () => {
    const [salle, banque] = NOUVEAUTES as [typeof NOUVEAUTES[0], typeof NOUVEAUTES[0]];
    const numero = String((await admin.query('select plateforme.numero_texte($1) n', [ent])).rows[0]?.n);
    const p = await console_(jD, 'nouveautes');
    const bloc = p.locator(`[data-nouveaute="${salle.code}"]`);
    expect(net(await bloc.innerText())).toContain('Allumée pour personne');
    await cliquer(bloc.getByRole('button', { name: 'Allumer pour une entreprise…' }));
    const f = p.getByRole('dialog');
    await f.getByLabel('Son numéro de client').fill('Studio Lina Réglages');
    await f.getByLabel('Motif', { exact: true }).fill('Volontaire pour essayer');
    await cliquer(f.getByRole('button', { name: 'Allumer', exact: true }));
    // Un nom n'est pas un numéro : refusé sur sa case, sans rien envoyer.
    await expect.poll(async () => net(await f.locator('.c-alerte').innerText())).toMatch(/numéro de client, comme « E-0012 »/);
    await f.getByLabel('Son numéro de client').fill(numero.toLowerCase());
    await cliquer(f.getByRole('button', { name: 'Allumer', exact: true }));
    await expect.poll(() => f.count()).toBe(0);
    await expect.poll(async () => net(await bloc.innerText())).toContain('1 entreprise volontaire');
    expect(net(await bloc.locator('tbody tr').innerText())).toMatch(new RegExp(`Studio Lina Réglages ${numero}.*allumée par Amira Réglages.*« Volontaire pour essayer »`));
    // Le menu compte ce que des clients voient de plus : un message, s'il y en a un, et cette nouveauté.
    await expect.poll(async () => net(await p.locator('.c-onglets [aria-current="page"]').textContent() ?? '')).toMatch(/^Messages aux clients ?(1|2un message affiché en ce moment, )une nouveauté allumée$/);
    expect((await api('GET', `/entreprises/${ent}/nouveautes`, jClient)).corps.nouveautes).toEqual([salle.code]);
    // L'éteindre : la ligne s'en va ; le client ne l'a plus.
    await cliquer(bloc.getByRole('button', { name: 'Éteindre pour Studio Lina Réglages' }));
    await f.getByLabel('Motif', { exact: true }).fill('Elle préfère attendre');
    await cliquer(f.getByRole('button', { name: 'Éteindre', exact: true }));
    await expect.poll(async () => net(await bloc.innerText())).toContain('Allumée pour personne');
    expect((await api('GET', `/entreprises/${ent}/nouveautes`, jClient)).corps.nouveautes).toEqual([]);
    // L'ouvrir à tous : la fenêtre dit qu'aucune volontaire ne la garde à la refermeture ; tout le monde la voit.
    const autre = p.locator(`[data-nouveaute="${banque.code}"]`);
    await cliquer(autre.getByRole('button', { name: 'L\'ouvrir à tous…' }));
    expect(net(await f.innerText())).toContain('On la referme d\'un geste.');
    await f.getByLabel('Motif', { exact: true }).fill('Essayée trois semaines');
    await cliquer(f.getByRole('button', { name: 'L\'ouvrir à tous', exact: true }));
    await expect.poll(async () => net(await autre.innerText())).toMatch(/Ouverte à toutes les entreprises.*Ouverte à tous depuis le .*, par Amira Réglages : « Essayée trois semaines »/);
    expect((await api('GET', `/entreprises/${ent}/nouveautes`, jClient)).corps.nouveautes).toEqual([banque.code]);
    await cliquer(autre.getByRole('button', { name: 'La refermer…' }));
    expect(net(await f.innerText())).toContain('Aucune entreprise volontaire ne la garde');
    await f.getByLabel('Motif', { exact: true }).fill('Un défaut trouvé');
    await cliquer(f.getByRole('button', { name: 'La refermer', exact: true }));
    await expect.poll(async () => net(await autre.innerText())).toContain('Allumée pour personne');
    // Le journal nomme la nouveauté, et l'entreprise quand elle s'allume pour elle.
    await p.goto(`${serveur.adresse}/console/#/journal`);
    const ligne = p.locator('tr', { hasText: 'Nouveauté éteinte pour une entreprise' }).filter({ hasText: 'Studio Lina Réglages' }).first();
    await expect.poll(async () => net(await ligne.innerText()), { timeout: 20_000 }).toContain('La caisse en salle');
    expect(net(await p.locator('tr', { hasText: 'Nouveauté refermée' }).filter({ hasText: 'Un défaut trouvé' }).first().innerText()))
      .toContain('La nouveauté « Le rapprochement bancaire »');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('un écran qui tombe n\'emporte que lui : la barre reste, l\'écran dit quoi faire, un autre écran s\'ouvre', async () => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jD);
    const p = await cx.newPage();
    const tombees: string[] = [];
    p.on('pageerror', (e) => tombees.push(e.message));
    // Une offre que l'écran ne connaît pas fait lever le texte du catalogue pendant le rendu de la grille.
    await p.route('**/v1/console/reglages', async (r) => {
      const rep = await r.fetch();
      const j = await rep.json() as { grille: { offre: string }[] };
      if (j.grille[0]) j.grille[0].offre = 'or';
      await r.fulfill({ response: rep, json: j });
    });
    await p.goto(`${serveur.adresse}/console/#/reglages`);
    await expect.poll(async () => net(await p.locator('.c-page .c-ferme h1').innerText().catch(() => '')), { timeout: 20_000 }).toBe('Cet écran n\'a pas pu s\'afficher');
    expect(await p.locator('.c-cote').isVisible()).toBe(true);
    expect(await p.getByRole('button', { name: 'Recharger', exact: true }).count()).toBe(1);
    await p.locator('.c-cote a[href="#/paiements"]').click();
    await expect.poll(() => p.locator('.c-page .c-ferme').count()).toBe(0);
    await expect.poll(() => p.locator('.c-page h1').count()).toBeGreaterThan(0);
    expect(tombees).toEqual([]);
    await cx.close();
  }, 60_000);

  it('le support lit les réglages, sans aucun geste', async () => {
    const p = await console_(jS);
    expect(net(await p.locator('.c-alerte-info').first().innerText())).toMatch(/^Réservé à la direction\./);
    // Il lit les prix, les règles et leurs raisons ; rien ne s'y change.
    expect(net(await p.locator('tr[data-ligne="mensuel"]').innerText())).toBe('Au mois, hors taxes 39,000 DT 69,000 DT');
    expect(await p.locator('.c-of button').count()).toBe(0);
    await p.goto(`${serveur.adresse}/console/#/reglages?onglet=regles`);
    await expect.poll(() => p.locator('.c-rf-regle').count()).toBeGreaterThan(0);
    expect(await p.locator('.c-rf .c-au-fil button').count()).toBe(0);
    await p.goto(`${serveur.adresse}/console/#/reglages?onglet=messages`);
    await expect.poll(async () => net(await p.locator('main').innerText())).toContain('Les messages passés');
    expect(await p.getByRole('button', { name: 'Écrire un message…' }).count()).toBe(0);
    await p.goto(`${serveur.adresse}/console/#/reglages?onglet=nouveautes`);
    await expect.poll(() => p.locator('[data-nouveaute]').count()).toBe(2);
    expect(await p.locator('[data-nouveaute] button').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('les formats officiels : chaque format, sa version et ce qui reste À VÉRIFIER ; une pièce retenue se compte sur l\'onglet et se dit en couleur', async () => {
    // Une facture du client, écrite, signée, puis retenue (son compte TTN manque) : posée par la base comme l'émission et
    // la signature l'écrivent (0049 à 0051).
    const uid = (await admin.query('select utilisateur from socle.membre where entreprise = $1 limit 1', [ent])).rows[0].utilisateur;
    const tiers = (await admin.query('insert into socle.tiers (entreprise, raison_sociale) values ($1, \'Client retenu\') returning id', [ent])).rows[0].id;
    const piece = (await admin.query(`insert into ventes.piece (entreprise, type, tiers, date_piece, echeance, net_a_payer, cree_par)
      values ($1, 'facture', $2, current_date, current_date, 100, $3) returning id`, [ent, tiers, uid])).rows[0].id;
    await admin.query(`insert into ventes.efacture (piece, entreprise, nom, xml, empreinte, version, ecrit_le, ecrit_par)
      values ($1, $2, 'TEIF_retenue.xml', '<TEIF/>', $3, $4, now(), $5)`, [piece, ent, 'a'.repeat(64), versionTeif(), uid]);
    const demande = (await admin.query(`insert into ventes.signature_demande (entreprise, pieces, identifiant, session, statut, cree_le, cree_par)
      values ($1, $2, 'essai', 'essai', 'signee', now(), $3) returning id`, [ent, [piece], uid])).rows[0].id;
    await admin.query(`insert into ventes.efacture_signee (piece, entreprise, xml, empreinte, demande, signe_le, signe_par)
      values ($1, $2, '<TEIF/>', $3, $4, now(), $5)`, [piece, ent, 'b'.repeat(64), demande, uid]);
    await admin.query(`insert into ventes.envoi_ttn (piece, entreprise, statut, prochain_essai, motif, cree_le, cree_par)
      values ($1, $2, 'a_envoyer', now(), $3, now(), $4)`, [piece, ent, JSON.stringify({ cle: 'efacture.ttn_sans_compte', valeurs: {} }), uid]);

    const p = await console_(jD);
    // Le menu compte ce qui demande un geste chez un client (d'autres fichiers de tests en posent peut-être aussi).
    const onglet = p.locator('.c-lieux a', { hasText: 'Formats officiels' });
    await expect.poll(async () => Number(/(\d+)/.exec(net(await onglet.innerText()))?.[1] ?? 0)).toBeGreaterThanOrEqual(1);
    await cliquer(onglet);
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/reglages?onglet=formats');
    const lignes = p.locator('.c-ff-format'), de = (code: string) => p.locator(`.c-ff-format[data-code="${code}"]`);
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBe(9);
    // Rangés par où on en est : ce qui demande un geste d'abord ; la version du fichier vient du code qui l'écrit.
    expect(await p.locator('.c-ff-groupe').evaluateAll((e) => e.map((x) => [(x as HTMLElement).dataset.groupe, [...x.querySelectorAll<HTMLElement>('.c-ff-format')].map((f) => f.dataset.code)]))).toEqual([
      ['geste', ['ttn']], ['en_place', ['teif', 'cnss', 'liasse', 'ecritures']], ['simule', ['signature']], ['sans_ecran', ['tej', 'employeur']], ['pas_encore', ['caisse']]]);
    expect(net(await de('teif').innerText())).toContain(`TEIF ${versionTeif()}`);
    // Ce qui reste À VÉRIFIER se déplie sur sa ligne, pour chaque format sauf l'export des écritures.
    expect(await lignes.evaluateAll((e) => e.filter((x) => (x.querySelector('details')?.textContent ?? '').includes('À VÉRIFIER')).map((x) => (x as HTMLElement).dataset.code))).toEqual(['ttn', 'teif', 'cnss', 'liasse', 'signature', 'tej', 'employeur', 'caisse']);
    await cliquer(de('ecritures').locator('summary'));
    expect(net(await de('ecritures').locator('details').innerText())).toBe('Vérifié contre quoi Vérifié contre L\'aller-retour du tableur : ce qui revient refait le livre.');
    // L'envoi à la TTN : la pièce retenue en couleur d'alerte, où aller, et ce serveur qui n'a pas l'adresse de la TTN.
    const ttn = de('ttn');
    expect(net(await ttn.locator('.c-ff-mal').first().innerText())).toMatch(/^(Une retenue chez son entreprise|\d+ retenues chez leur entreprise)/);
    expect(await p.locator('.c-ff-groupe[data-groupe="geste"] .c-en-tete a').getAttribute('href')).toBe('#/service/travaux');
    expect(net(await ttn.innerText())).toContain('Ce serveur n\'a pas l\'adresse de la TTN : les pièces signées attendent.');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('1.388.69 et 1.388.70 : les modules — le titulaire seul les change, en cartes, avec ce qui va se passer ; les autres lisent', async () => {
    // Amira pilote les modules (le titulaire, 0226) ; Leïla, aussi à la direction, lit la page sans geste.
    const tit = (await admin.query('select e.titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [adresses['Amira Réglages']])).rows[0];
    if (!tit?.titulaire) await designerTitulaire(admin, adresses['Amira Réglages'] ?? '', 'essai des réglages à la souris');
    const p = await console_(jD, `modules&entreprise=${ent}`);
    expect(net(await p.locator('#rg-modules').innerText())).toBe('Les modules de Studio Lina Réglages');
    // Le résumé, au-dessus du tableau : les états qu'elle a, et chaque module compté une fois (1.390.494 : un « 0 » par état absent ne disait rien).
    const comptes = (await p.locator('.c-mod-resume li b').allInnerTexts()).map(Number);
    expect(comptes.every((n) => n > 0)).toBe(true);
    expect(comptes.reduce((a, b) => a + b, 0)).toBe(await p.locator('.c-mod-table tbody tr').count());
    const ligne = p.locator('.c-mod-table tbody tr').filter({ hasText: 'Stock' });
    await ligne.getByRole('button', { name: 'Changer…' }).click();
    const f = p.getByRole('dialog');
    // Rien de changé : « Enregistrer » reste éteint, et l'état d'aujourd'hui est marqué.
    expect(await f.getByRole('button', { name: 'Enregistrer' }).isDisabled()).toBe(true);
    expect(await f.locator('.c-mod-carte-on .c-mod-actuel').count()).toBe(1);
    await f.locator('.c-mod-carte').filter({ hasText: 'Fermé' }).click();
    // Le message aux clients (la maintenance), avec ce qu'ils verront.
    await f.getByLabel('Message aux clients (facultatif)').fill('Le stock revient vers 14 h, après une correction.');
    expect(net(await f.locator('.c-mod-apercu').innerText())).toContain('Cette partie est en pause — Le stock revient vers 14 h');
    // Ce qui va se passer, avant le geste.
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toMatch(/Stock passe de « .+ » à « fermé ».*Pour Studio Lina Réglages seulement.*disparaît du menu/s);
    await f.getByRole('button', { name: 'Enregistrer' }).click();
    expect(net(await f.innerText())).toContain('motif');
    await f.getByLabel('Motif', { exact: true }).fill('Un défaut grave dans le stock');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-fenetre.png') });
    await f.getByRole('button', { name: 'Enregistrer' }).click();
    await f.waitFor({ state: 'detached', timeout: 10_000 });
    await expect.poll(async () => net(await ligne.innerText())).toMatch(/Fermé.*Un défaut grave dans le stock.*« Le stock revient vers 14 h, après une correction. »/);
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-modules.png') });
    // Le support lit la page, sans bouton « Changer… » ; pour toutes, l'exception se lit dans le volet du module.
    const q = await console_(jS, `modules&entreprise=${ent}`);
    expect(await q.getByRole('button', { name: 'Changer…' }).count()).toBe(0);
    await q.evaluate(() => { location.hash = '#/versions?module=stock'; });
    await expect.poll(async () => net(await q.locator('section[aria-labelledby="vm-exc"]').innerText().catch(() => '')), { timeout: 15_000 }).toBe('Les exceptions Studio Lina Réglages Fermé');
    await fermer(q);
    // Une autre personne de la direction lit aussi, et la page nomme le titulaire.
    const jL = await membre('Leïla Réglages', 'direction');
    const l = await console_(jL, `modules&entreprise=${ent}`);
    expect(await l.getByRole('button', { name: 'Changer…' }).count()).toBe(0);
    expect(net(await l.locator('#rg-modules').locator('xpath=ancestor::section').innerText())).toContain('seul le titulaire de la console (Amira Réglages)');
    await l.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-lecture.png') });
    await fermer(l);
    // Retirer l'exception : « comme tout le monde ».
    await ligne.getByRole('button', { name: 'Changer…' }).click();
    await f.locator('.c-mod-carte').filter({ hasText: 'Comme tout le monde' }).click();
    await f.getByLabel('Motif', { exact: true }).fill('Corrigé');
    await f.getByRole('button', { name: 'Enregistrer' }).click();
    await f.waitFor({ state: 'detached', timeout: 10_000 });
    expect((await admin.query('select count(*)::int n from plateforme.module_etat where entreprise = $1', [ent])).rows[0].n).toBe(0);
    // (1.388.71) L'historique : les deux changements, du plus récent au plus ancien ; le dernier se reprend d'un clic.
    const h = p.locator('.c-mod-histo tbody tr');
    await expect.poll(() => h.count()).toBeGreaterThanOrEqual(2);
    expect(net(await h.nth(0).innerText())).toMatch(/Stock.*Studio Lina Réglages.*Fermé.*Réglage du serveur.*Corrigé/);
    expect(net(await h.nth(1).innerText())).toMatch(/Réglage du serveur.*Fermé.*Le stock revient vers 14 h.*Un défaut grave dans le stock/);
    expect(await h.nth(1).getByRole('button', { name: 'Revenir à l\'état d\'avant…' }).count()).toBe(0);
    await h.nth(0).getByRole('button', { name: 'Revenir à l\'état d\'avant…' }).click();
    const rf = p.getByRole('dialog');
    expect(net(await rf.locator('.c-al-ce-qui-va').innerText())).toContain('Le message d\'avant revient : « Le stock revient vers 14 h, après une correction. »');
    await rf.getByLabel('Motif', { exact: true }).fill('Finalement le défaut n\'est pas corrigé');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-retour.png') });
    await rf.getByRole('button', { name: 'Revenir à l\'état d\'avant', exact: true }).click();
    await rf.waitFor({ state: 'detached', timeout: 10_000 });
    expect((await admin.query('select etat, message from plateforme.module_etat where entreprise = $1', [ent])).rows).toEqual([{ etat: 'ferme', message: 'Le stock revient vers 14 h, après une correction.' }]);
    await p.locator('#rg-modules-histo').scrollIntoViewIfNeeded();
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-historique.png') });
    await admin.query('delete from plateforme.module_etat where entreprise = $1', [ent]);
    // (1.388.72) Une maintenance programmée : demain à 22 h, pendant 1 heure, avec son message ; puis l'annuler.
    await p.reload();
    await p.locator('.c-mod-table').waitFor();
    await ligne.getByRole('button', { name: 'Changer…' }).click();
    await f.locator('.c-mod-carte').filter({ hasText: 'Fermé' }).click();
    await f.getByText('À une date', { exact: true }).click();
    const demain = new Date(Date.now() + 86_400_000);
    const jour = `${demain.getFullYear()}-${String(demain.getMonth() + 1).padStart(2, '0')}-${String(demain.getDate()).padStart(2, '0')}`;
    await f.getByLabel('À partir du').fill(`${jour}T22:00`);
    await f.getByText('1 heure', { exact: true }).click();
    await f.getByLabel('Message aux clients (facultatif)').fill('Le stock se met à jour ce soir de 22 h à 23 h.');
    // L'heure tapée est celle de l'ordinateur ; la console l'écrit à l'heure de Tunis (le navigateur du test est en UTC).
    const aTunis = (d: Date) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Africa/Tunis', hour: '2-digit', minute: '2-digit' }).format(d);
    const h1 = aTunis(new Date(`${jour}T22:00`)), h2 = aTunis(new Date(new Date(`${jour}T22:00`).getTime() + 3_600_000));
    const va = net(await f.locator('.c-al-ce-qui-va').innerText());
    expect(va).toContain(`à ${h1} seulement ; d'ici là, il reste « ouvert »`);
    expect(va).toContain(`à ${h2} ; ensuite il revient de lui-même à « ouvert »`);
    await f.getByLabel('Motif', { exact: true }).fill('Mise à jour du stock');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-programme.png') });
    await f.getByRole('button', { name: 'Enregistrer' }).click();
    await f.waitFor({ state: 'detached', timeout: 10_000 });
    // Le module reste ouvert d'ici là ; le changement programmé se lit sous son état, et s'annule.
    await expect.poll(async () => net(await ligne.innerText())).toMatch(new RegExp(`Ouvert.*Programmé : à partir du .* à ${h1}, Fermé jusqu'au .* à ${h2}`, 'i'));
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-programme-liste.png') });
    await ligne.getByRole('button', { name: 'Annuler…' }).click();
    const af = p.getByRole('dialog');
    await af.getByLabel('Motif', { exact: true }).fill('Reportée à la semaine prochaine');
    await af.getByRole('button', { name: 'Annuler le changement programmé' }).click();
    await af.waitFor({ state: 'detached', timeout: 10_000 });
    expect((await admin.query('select count(*)::int n from plateforme.module_etat where entreprise = $1', [ent])).rows[0].n).toBe(0);
    // (1.388.73) « Bêta (volontaires) » : l'entreprise s'est déclarée volontaire ; la fenêtre dit qui l'aura.
    await admin.query('update socle.entreprise set volontaire_beta = now() where id = $1', [ent]);
    await p.reload();
    await p.locator('.c-mod-table').waitFor();
    await ligne.getByRole('button', { name: 'Changer…' }).click();
    await f.locator('.c-mod-carte').filter({ hasText: 'Bêta (volontaires)' }).click();
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toContain('est volontaire : elle l\'aura tout de suite, en bêta');
    await f.getByLabel('Motif', { exact: true }).fill('Bêta du stock chez les volontaires');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-volontaires.png') });
    await f.getByRole('button', { name: 'Enregistrer' }).click();
    await f.waitFor({ state: 'detached', timeout: 10_000 });
    expect((await admin.query('select etat from plateforme.module_etat where entreprise = $1', [ent])).rows[0]?.etat).toBe('volontaires');
    await admin.query('delete from plateforme.module_etat where entreprise = $1', [ent]);
    await admin.query('update socle.entreprise set volontaire_beta = null where id = $1', [ent]);
    // (1.388.74) L'ouverture progressive se pose pour tout le monde (elle n'est pas proposée pour une seule entreprise).
    await ligne.getByRole('button', { name: 'Changer…' }).click();
    expect(await f.locator('.c-mod-carte').filter({ hasText: 'Progressif' }).count()).toBe(0);
    await f.getByRole('button', { name: 'Annuler' }).click();
    await f.waitFor({ state: 'detached', timeout: 10_000 });
    await p.getByRole('link', { name: 'Voir pour toutes les entreprises' }).click();
    await expect.poll(async () => net(await p.locator('h1').innerText())).toBe('Versions et modules');
    const immos = p.locator('.c-vm-table tr[data-module="immos"]');
    await immos.getByRole('button', { name: 'Gestes : Immobilisations' }).click();
    await immos.locator('.c-menu-liste button').filter({ hasText: 'Changer l\'état…' }).click();
    await f.locator('.c-mod-carte').filter({ hasText: 'Progressif' }).click();
    await f.locator('.c-mod-parts label').filter({ hasText: '25 %' }).click();
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toMatch(/l'aur(a|ont) à 25 %|ne l'aura encore à 25 %/);
    await f.getByLabel('Motif', { exact: true }).fill('Ouverture douce des immobilisations');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-progressif.png') });
    await f.getByRole('button', { name: 'Enregistrer' }).click();
    await f.waitFor({ state: 'detached', timeout: 10_000 });
    try {
      expect((await admin.query(`select etat, part from plateforme.module_etat where module = 'immos' and entreprise is null`)).rows).toEqual([{ etat: 'progressif', part: 25 }]);
      await expect.poll(async () => net(await immos.innerText())).toContain('Progressif 25 %');
      await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-modules-progressif-liste.png') });
    } finally {
      await admin.query(`delete from plateforme.module_etat where module = 'immos' and entreprise is null`);
    }
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 150_000);

  it('1.388.75 : la lecture seule générale — posée dans la console, le client lit, son enregistrement est refusé avec l\'heure du retour, puis levée', async () => {
    const tit = (await admin.query('select e.titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [adresses['Amira Réglages']])).rows[0];
    if (!tit?.titulaire) await designerTitulaire(admin, adresses['Amira Réglages'] ?? '', 'essai des réglages à la souris');
    // Une entreprise neuve, créée avant (créer une entreprise est un enregistrement, que la lecture seule refuserait).
    const neuve = String((await api('POST', '/entreprises', jClient, { raisonSociale: 'Atelier lecture seule' })).corps.id);
    const p = await console_(jD, 'pilotage');
    await p.locator('#rg-lecture-seule').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#rg-lecture-seule-etat').innerText())).toBe('Ouvert Le site est ouvert : les clients lisent et enregistrent normalement.');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-pilotage.png') });
    await cliquer(p.getByRole('button', { name: 'Mettre en lecture seule…' }));
    const f = p.getByRole('dialog');
    // Ce qui va se passer est dit avant le geste ; la durée choisie (2 h) se lit dans la première ligne, et l'aperçu suit.
    await f.getByText('2 h', { exact: true }).click();
    await f.locator('textarea').first().fill('Nous déplaçons vos données vers un serveur plus rapide.');
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toMatch(/^Ce qui va se passer Tout de suite, et jusqu'au .+ : le site revient de lui-même à cette heure, même si personne ne le lève\. Les clients et les cabinets lisent tout/);
    expect(net(await f.locator('.c-mod-bandeau').innerText())).toMatch(/^Lecture seule Jusqu'à .+ : tu peux tout consulter, mais rien ne s'enregistre pour l'instant\. Nous déplaçons vos données vers un serveur plus rapide\.$/);
    // Sans motif : le refus le dit, rien ne part.
    await cliquer(f.getByRole('button', { name: 'Mettre en lecture seule', exact: true }));
    expect(net(await f.locator('.c-alerte, [role="alert"]').last().innerText())).toMatch(/motif/i);
    await f.locator('textarea').last().fill('Migration de la base vers le nouveau disque');
    await f.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-pilotage-fenetre.png') });
    await cliquer(f.getByRole('button', { name: 'Mettre en lecture seule', exact: true }));
    await expect.poll(async () => net(await p.locator('#rg-lecture-seule-etat').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Lecture seule Le site est en lecture seule jusqu'au .+ : les clients lisent, et chaque enregistrement leur est refusé avec l'heure du retour\. Posée le .+ par Amira Réglages · Migration de la base vers le nouveau disque\. « Nous déplaçons vos données vers un serveur plus rapide\. » Lever la lecture seule…$/);
    // Le bouton « Mettre en lecture seule… » disparaît tant qu'elle court ; le journal de la console la nomme.
    expect(await p.getByRole('button', { name: 'Mettre en lecture seule…' }).count()).toBe(0);
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-pilotage-en-cours.png') });

    // Le client, sur une entreprise neuve (le premier chargement enregistre son dossier : refusé, sans fenêtre d'alarme) :
    // le bandeau orange en haut de chaque page, sans « Plus tard » ; il lit ses pages.
    const c = await client(neuve);
    const bandeau = c.locator('#view > .sk-message');
    await expect.poll(() => bandeau.count(), { timeout: 20_000 }).toBe(1);
    // L'application enregistre son dossier au premier chargement : refusé, ce n'est pas une panne — aucune fenêtre
    // « Rien n'a été enregistré », une phrase calme qui dit que ce qui est à l'écran est gardé et repartira seul.
    await expect.poll(async () => net(await c.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^SkanFact est en lecture seule jusqu'à .+ : ce qui est à l'écran est gardé, et l'application l'enregistre d'elle-même dès la fin, tant qu'elle reste ouverte\.$/);
    expect(await c.locator('#modal-root .modal').count()).toBe(0);
    expect(await bandeau.getAttribute('class')).toContain('sk-message-lecture');
    expect(net(await bandeau.innerText())).toMatch(/^Lecture seule Jusqu'à .+ : tu peux tout consulter, mais rien ne s'enregistre pour l'instant\. Nous déplaçons vos données vers un serveur plus rapide\.$/);
    expect(await bandeau.locator('.sk-message-plus-tard').count()).toBe(0);
    await c.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'v10-lecture-seule-bandeau.png') });
    // Il essaie d'enregistrer (une case des Paramètres) : le refus dit pourquoi et jusqu'à quand ; la case revient à sa place.
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await c.locator('#set-tabs [data-tab="affichage"]').click();
    const caseVol = c.locator('#vol-beta');
    await caseVol.waitFor({ timeout: 10_000 });
    // Le bandeau reste en haut des Paramètres (une page en deux temps l'emportait).
    expect(await c.locator('#view > .sk-message.sk-message-lecture').count()).toBe(1);
    const avant = await caseVol.isChecked();
    await c.locator('#p-volontaire').scrollIntoViewIfNeeded();
    await c.locator('#vol-beta-libelle').click();
    await expect.poll(async () => net(await c.locator('#vol-beta-dit').innerText()), { timeout: 10_000 }).toMatch(/^SkanFact est en lecture seule jusqu'à .+ : tu peux tout consulter, mais rien ne s'enregistre pour l'instant\. Réessaie après .+\. Nous déplaçons vos données vers un serveur plus rapide\.$/);
    expect(await caseVol.isChecked()).toBe(avant);
    await c.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'v10-lecture-seule-refus.png') });

    // Lever : la console demande un motif, le site rouvre, le client enregistre de nouveau.
    await cliquer(p.getByRole('button', { name: 'Lever la lecture seule…' }));
    const g = p.getByRole('dialog');
    expect(net(await g.innerText())).toContain('La lever rouvre l\'enregistrement aux clients tout de suite.');
    await g.locator('textarea').fill('Migration finie plus tôt que prévu');
    await cliquer(g.getByRole('button', { name: 'Lever maintenant' }));
    await expect.poll(async () => net(await p.locator('#rg-lecture-seule-etat').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Ouvert/);
    // (1.388.85) Deux historiques à l'écran (la lecture seule, la version minimale) : on lit celui de SA section.
    expect(net(await p.locator('section[aria-labelledby="rg-lecture-seule"] .c-pil-histo').innerText())).toMatch(/Levée le .+ par Amira Réglages.*Migration de la base vers le nouveau disque/);
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-pilotage-levee.png') });
    await c.waitForTimeout(5_500);
    await c.locator('#vol-beta-libelle').click();
    await expect.poll(async () => net(await c.locator('#vol-beta-dit').innerText()), { timeout: 10_000 }).toMatch(/^C'est noté/);
    await c.reload();
    await expect.poll(() => c.locator('#view .page-head h1').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await c.waitForTimeout(1_000);
    expect(await c.locator('#view > .sk-message.sk-message-lecture').count()).toBe(0);
    // Le support lit la page, sans aucun geste.
    const s2 = await console_(jS, 'pilotage');
    await s2.locator('#rg-lecture-seule').waitFor({ timeout: 15_000 });
    expect(await s2.getByRole('button', { name: 'Mettre en lecture seule…' }).count()).toBe(0);
    expect(net(await s2.locator('section[aria-labelledby="rg-lecture-seule"]').innerText())).toContain('seul le titulaire de la console (Amira Réglages) pilote le site');
    expect(erreurs).toEqual([]);
    await fermer(s2);
    await fermer(c);
    await fermer(p);
    await admin.query("delete from plateforme.lecture_seule where motif = 'Migration de la base vers le nouveau disque'");
  }, 120_000);

  it('1.388.76 : la version minimale — imposée dans la console, un onglet resté sur l\'ancien code voit le bandeau, son enregistrement est refusé avec « Recharger la page », puis retirée', async () => {
    const tit = (await admin.query('select e.titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [adresses['Amira Réglages']])).rows[0];
    if (!tit?.titulaire) await designerTitulaire(admin, adresses['Amira Réglages'] ?? '', 'essai des réglages à la souris');
    // Une entreprise neuve : son premier chargement enregistre son dossier, c'est l'enregistrement que l'ancien écran tente.
    const neuve = String((await api('POST', '/entreprises', jClient, { raisonSociale: 'Atelier version minimale' })).corps.id);
    const neuve2 = String((await api('POST', '/entreprises', jClient, { raisonSociale: 'Atelier version ancienne' })).corps.id);
    const p = await console_(jD, 'pilotage');
    const section = p.locator('section[aria-labelledby="rg-version-minimale"]');
    await section.waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#rg-version-minimale-etat').innerText())).toBe('Aucun minimum Aucun minimum : chaque écran enregistre, quelle que soit sa version.');
    const enLigne = (/Version en ligne : (\d+\.\d+\.\d+)/.exec(net(await section.innerText())) ?? [])[1] ?? '';
    expect(enLigne).toMatch(/^\d+\.\d+\.\d+$/);
    await section.scrollIntoViewIfNeeded();
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-version.png') });
    await cliquer(section.getByRole('button', { name: 'Imposer la version en ligne…' }));
    const f = p.getByRole('dialog');
    expect(net(await f.locator('h2').first().innerText())).toBe(`Imposer la version ${enLigne}`);
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toMatch(new RegExp(`^Ce qui va se passer Un onglet ouvert avant la ${enLigne.replace(/\./g, '\\.')} voit un bandeau « Recharger la page », à sa prochaine page\\. Tant qu'il n'a pas rechargé`));
    await f.locator('textarea').first().fill('Elle corrige le calcul de la retenue à la source.');
    expect(net(await f.locator('.c-mod-bandeau').innerText())).toMatch(/^Correction importante Une correction importante est en ligne : recharge la page pour continuer d'enregistrer\. Elle corrige le calcul de la retenue à la source\.\s?Recharger la page$/);
    // Sans motif : refusé, rien ne part.
    await cliquer(f.getByRole('button', { name: `Imposer la ${enLigne}`, exact: true }));
    expect(net(await f.locator('.c-alerte, [role="alert"]').last().innerText())).toMatch(/motif/i);
    await f.locator('textarea').last().fill('Correction de la retenue à la source');
    await f.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-version-fenetre.png') });
    await cliquer(f.getByRole('button', { name: `Imposer la ${enLigne}`, exact: true }));
    await expect.poll(async () => net(await p.locator('#rg-version-minimale-etat').innerText().catch(() => '')), { timeout: 15_000 })
      .toMatch(new RegExp(`^Imposée Les écrans plus anciens que la ${enLigne.replace(/\./g, '\\.')} rechargent avant d'enregistrer\\. Imposée le .+ par Amira Réglages · Correction de la retenue à la source\\. « Elle corrige le calcul de la retenue à la source\\. » Retirer ce minimum…$`));
    // Le bouton disparaît tant que la version en ligne est imposée.
    expect(await section.getByRole('button', { name: 'Imposer la version en ligne…' }).count()).toBe(0);
    await section.scrollIntoViewIfNeeded();
    await p.screenshot({ animations: 'disabled', fullPage: true, path: path.join(RACINE, 'dist/photos', 'console-reglages-version-imposee.png') });

    // Le client, un onglet resté sur l'ancien code (la marque de sa page dit 1.0.0) : le bandeau, et la fenêtre qui
    // explique le refus de son premier enregistrement, avec « Recharger la page ».
    const c = await client(neuve);
    await c.context().addInitScript(() => {
      if (sessionStorage.getItem('essai.ancien') !== '1') return;
      const poser = () => { const m = document.querySelector('meta[name="skanfact-code"]'); if (m && m.getAttribute('content') !== '1.0.0 · ancien') m.setAttribute('content', '1.0.0 · ancien'); };
      new MutationObserver(poser).observe(document, { childList: true, subtree: true });
    });
    await c.evaluate(() => sessionStorage.setItem('essai.ancien', '1'));
    // Une seconde entreprise neuve, ouverte dans cet onglet « ancien » : son premier chargement enregistre son dossier.
    await c.goto(`${serveur.adresse}/v10/?e=${neuve2}#/dashboard`);
    // L'enregistrement du dossier au chargement, refusé : une seule fenêtre, qui dit la vérité et propose de recharger.
    const fen = c.locator('#modal-root .modal').filter({ hasText: 'Une correction importante est en ligne' });
    await expect.poll(() => fen.count(), { timeout: 20_000 }).toBe(1);
    expect(await c.locator('#modal-root .modal').count()).toBe(1);
    expect(net(await fen.innerText())).toMatch(/^Une correction importante est en ligne Une correction importante de SkanFact vient d'être mise en ligne : recharge la page pour continuer\. Rien n'a été enregistré.+Elle corrige le calcul de la retenue à la source\. Recharger installe la version corrigée ; refais ensuite ton dernier geste, il n'a pas été enregistré\. Plus tard Recharger la page$/);
    await c.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'v10-version-refus.png') });
    await cliquer(fen.getByRole('button', { name: 'Plus tard' }));
    await expect.poll(() => fen.count(), { timeout: 5_000 }).toBe(0);
    // Le bandeau, en haut de chaque page, sans « Plus tard ».
    const bandeau = c.locator('#view > .sk-message');
    await expect.poll(() => bandeau.count(), { timeout: 20_000 }).toBe(1);
    expect(net(await bandeau.innerText())).toBe('Correction importante Une correction importante est en ligne : recharge la page pour continuer d\'enregistrer. Elle corrige le calcul de la retenue à la source. Recharger la page');
    expect(await bandeau.locator('.sk-message-plus-tard').count()).toBe(0);
    await c.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'v10-version-bandeau.png') });
    // Un geste qui enregistre (une case des Paramètres) : le refus le dit sur place, la case revient à sa place.
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await c.locator('#set-tabs [data-tab="affichage"]').click();
    const caseVol = c.locator('#vol-beta');
    await caseVol.waitFor({ timeout: 10_000 });
    const avant = await caseVol.isChecked();
    await c.locator('#p-volontaire').scrollIntoViewIfNeeded();
    await c.locator('#vol-beta-libelle').click();
    await expect.poll(async () => net(await c.locator('#vol-beta-dit').innerText()), { timeout: 10_000 }).toMatch(/^Une correction importante de SkanFact vient d'être mise en ligne : recharge la page pour continuer\. Rien n'a été enregistré/);
    expect(await caseVol.isChecked()).toBe(avant);
    expect(await c.locator('#view > .sk-message[data-message^="version-"]').count()).toBe(1);
    // « Recharger la page » du bandeau : la page se recharge sur le code du jour, le bandeau part, l'enregistrement passe.
    await c.evaluate(() => sessionStorage.setItem('essai.ancien', '0'));
    await Promise.all([c.waitForEvent('load'), cliquer(c.locator('#view > .sk-message .sk-message-recharger'))]);
    await expect.poll(() => c.locator('#view .page-head h1').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await c.waitForTimeout(1_500);
    expect(await c.locator('#view > .sk-message[data-message^="version-"]').count()).toBe(0);
    expect(await c.locator('#modal-root .modal').count()).toBe(0);

    // Retirer : la console demande un motif ; l'historique garde les deux gestes.
    await cliquer(section.getByRole('button', { name: 'Retirer ce minimum…' }));
    const g = p.getByRole('dialog');
    expect(net(await g.innerText())).toContain(`la ${enLigne} est imposée. Retirer ce minimum laisse de nouveau enregistrer les écrans plus anciens, sans recharger.`.replace(/^l/, 'L'));
    await g.locator('textarea').fill('Tous les postes ont rechargé');
    await cliquer(g.getByRole('button', { name: 'Retirer le minimum' }));
    await expect.poll(async () => net(await p.locator('#rg-version-minimale-etat').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Aucun minimum/);
    expect(net(await section.locator('.c-pil-histo').innerText())).toMatch(new RegExp(`Minimum retiré Tous les postes ont rechargé.*La ${enLigne.replace(/\./g, '\\.')} imposée Correction de la retenue à la source`));
    // Le support lit la section, sans aucun geste.
    const s2 = await console_(jS, 'pilotage');
    const sec2 = s2.locator('section[aria-labelledby="rg-version-minimale"]');
    await sec2.waitFor({ timeout: 15_000 });
    expect(await sec2.getByRole('button').count()).toBe(0);
    expect(net(await sec2.innerText())).toContain('seul le titulaire de la console (Amira Réglages) pilote le site');
    expect(erreurs).toEqual([]);
    await fermer(s2);
    await fermer(c);
    await fermer(p);
    await admin.query("delete from plateforme.version_minimale where motif in ('Correction de la retenue à la source', 'Tous les postes ont rechargé')");
  }, 150_000);

  it('1.388.77 : les réglages à distance — un délai changé dans la console, son historique, une valeur hors des bornes refusée, puis le retour à l\'origine', async () => {
    const tit = (await admin.query('select e.titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [adresses['Amira Réglages']])).rows[0];
    if (!tit?.titulaire) await designerTitulaire(admin, adresses['Amira Réglages'] ?? '', 'essai des réglages à la souris');
    await admin.query("delete from plateforme.reglage_distant where motif like 'Essai réglage%'");
    const p = await console_(jD, 'pilotage');
    const section = p.locator('section[aria-labelledby="rg-reglages-distants"]');
    await section.waitFor({ timeout: 15_000 });
    await section.scrollIntoViewIfNeeded();
    // Les six réglages, en deux familles, chacun avec sa valeur d'origine ; aucun changement encore.
    expect(await section.locator('tr[data-reglage]').count()).toBe(6);
    const ligne = section.locator('tr[data-reglage="connexion.lien_minutes"]');
    expect(net(await ligne.innerText())).toMatch(/^Lien « mot de passe oublié » .+ 30 minutes valeur d'origine/);
    // (1.388.85) La base est partagée par tout le lancement, et le journal ne s'efface pas : la recette de la console y
    // pose un geste « réglages à distance ». La phrase « aucun changement » ne se dit que s'il n'y en a aucun.
    const passes = Number((await admin.query("select count(*) n from plateforme.geste_console where geste = 'reglages.distant'")).rows[0]?.n ?? 0);
    if (passes === 0) expect(net(await section.innerText())).toContain('Aucun réglage n\'a encore été changé : tous ont leur valeur d\'origine.');
    else expect(await section.locator('.c-pil-histo').count()).toBe(1);
    expect(net(await section.locator('.c-pil-textes').innerText())).toBe('Les textes qu\'on lit chez les clients se changent dans les messages aux clients, sans nouvelle version non plus : ouvrir « Messages aux clients »');
    // La colonne Valeur commence au même endroit dans les deux familles.
    const gauches = await section.locator('.c-pil-reglages thead th:nth-child(2)').evaluateAll((ths) => ths.map((th) => Math.round(th.getBoundingClientRect().left)));
    expect(new Set(gauches).size).toBe(1);
    await section.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-distants.png') });

    // Changer : la fenêtre dit ce qui va se passer (de 30 à 45 minutes) ; hors des bornes, le refus le dit et rien ne part.
    await cliquer(ligne.getByRole('button', { name: 'Changer : lien « mot de passe oublié »' }));
    const f = p.getByRole('dialog');
    const valeur = f.getByLabel('Nouvelle valeur');
    await valeur.fill('999');
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toContain('La valeur tient entre 10 minutes et 240 minutes.');
    await f.locator('textarea').fill('Essai réglage : les clients ouvrent le mail le lendemain');
    await cliquer(f.getByRole('button', { name: 'Changer le réglage' }));
    expect(net(await f.locator('[role="alert"]').last().innerText())).toMatch(/entre 10 minutes et 240 minutes/);
    await valeur.fill('45');
    // Le refus se lisait pour 999 : corrigée, la valeur l'efface.
    expect(await f.locator('[role="alert"]').count()).toBe(0);
    expect(net(await f.locator('.c-al-ce-qui-va').innerText())).toMatch(/^Ce qui va se passer De 30 minutes à 45 minutes\. Les prochains liens envoyés valent cette durée/);
    await f.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-distants-fenetre.png') });
    await cliquer(f.getByRole('button', { name: 'Changer le réglage' }));
    await expect.poll(async () => net(await ligne.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/45 minutes Changé le .+ par Amira Réglages · d'origine : 30 minutes Changer…$/);
    expect(net(await section.locator('.c-pil-histo').innerText())).toMatch(/Amira Réglages Lien « mot de passe oublié » De 30 minutes à 45 minutes Essai réglage : les clients ouvrent le mail le lendemain/);
    const lu = (await admin.query("select valeur from plateforme.reglage_distant where cle = 'connexion.lien_minutes'")).rows[0];
    expect(lu?.valeur).toBe(45);
    await section.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-reglages-distants-change.png') });

    // Le support lit la page, sans aucun geste.
    const s2 = await console_(jS, 'pilotage');
    const sect2 = s2.locator('section[aria-labelledby="rg-reglages-distants"]');
    await sect2.waitFor({ timeout: 15_000 });
    expect(await sect2.getByRole('button', { name: /^Changer/ }).count()).toBe(0);
    expect(net(await sect2.innerText())).toContain('45 minutes');
    await fermer(s2);

    // Revenir à l'origine : un choix de la même fenêtre ; la ligne redit « valeur d'origine ».
    await cliquer(ligne.getByRole('button', { name: 'Changer : lien « mot de passe oublié »' }));
    const g = p.getByRole('dialog');
    await g.getByText('Revenir à l\'origine (30 minutes)').click();
    expect(await g.getByLabel('Nouvelle valeur').count()).toBe(0);
    await g.locator('textarea').fill('Essai réglage : retour');
    await cliquer(g.getByRole('button', { name: 'Revenir à l\'origine' }));
    await expect.poll(async () => net(await ligne.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/30 minutes valeur d'origine/);
    expect(net(await section.locator('.c-pil-histo').innerText())).toMatch(/De 45 minutes à 30 minutes, l'origine Essai réglage : retour/);
    expect(erreurs).toEqual([]);
    await fermer(p);
    await admin.query("delete from plateforme.reglage_distant where motif like 'Essai réglage%'");
  }, 120_000);

  it('1.388.78 : les droits par offre — le titulaire retire le stock d\'Essentiel à une date, le client le lit sur sa carte, le support lit sans geste, puis retiré', async () => {
    const tit = (await admin.query('select e.titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [adresses['Amira Réglages']])).rows[0];
    if (!tit?.titulaire) await designerTitulaire(admin, adresses['Amira Réglages'] ?? '', 'essai des réglages à la souris');
    const plusTot = plusJours(aujourdhuiATunis(), 30);
    const enFrancais = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
    const p = await console_(jD, 'pilotage');
    const section = p.locator('section[aria-labelledby="rg-droits"]');
    await section.waitFor({ timeout: 15_000 });
    await section.scrollIntoViewIfNeeded();
    // Quatre modules réglables, puis les trois qui sont toujours compris, avec leur raison ; chaque ligne dit les deux offres.
    expect(await section.locator('tbody tr').evaluateAll((e) => e.map((x) => (x as HTMLElement).dataset.module)))
      .toEqual(['paie', 'compta', 'stock', 'pilotage', 'ventes', 'achats', 'declarations']);
    const ligne = async (m: string) => net(await section.locator(`tr[data-module="${m}"]`).innerText());
    expect(await ligne('paie')).toMatch(/^La paie Non comprise, elle s'achète seule depuis la fiche de l'entreprise\. Achetée seule Comprise Changer…$/);
    expect(await ligne('stock')).toBe('Le stock Non compris, ce qui existe se lit et rien de nouveau ne s\'y crée. Compris Compris Changer…');
    expect(await ligne('pilotage')).toBe('La trésorerie et les affaires Non comprises, ce qui existe se lit et rien de nouveau ne s\'y crée. Comprises Comprises Changer…');
    expect(await ligne('achats')).toBe('Achats et fournisseurs Une offre ne ferme jamais une case de déclaration : sans les achats, la TVA récupérable disparaîtrait. Compris Compris Toujours');
    // Les colonnes des deux offres commencent au même endroit sur toutes les lignes.
    const gauches = await section.locator('tbody tr td:nth-child(2)').evaluateAll((tds) => tds.map((td) => Math.round(td.getBoundingClientRect().left)));
    expect(new Set(gauches).size).toBe(1);
    const gaucheEssentiel = await section.locator('thead th:nth-child(2)').evaluate((th) => Math.round(th.getBoundingClientRect().left));
    await section.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-droits-offre.png') });

    // « Changer… » sur le stock : la fenêtre part du stock d'Essentiel, et propose l'autre état (non compris).
    await cliquer(section.getByRole('button', { name: 'Changer le stock dans une offre' }));
    const f = p.getByRole('dialog');
    expect(await f.getByLabel('L\'offre', { exact: true }).inputValue()).toBe('essentiel');
    expect(await f.getByLabel('Ce qui change', { exact: true }).inputValue()).toBe('stock');
    const etat = f.getByLabel('Le stock', { exact: true });
    expect(await etat.inputValue()).toBe('0');
    expect(await etat.locator('option').allInnerTexts().then((t) => t.map(net))).toEqual(['Compris dans l\'offre', 'Non compris : fermé']);
    expect(net(await f.locator('.c-rg-prix-zone').innerText())).toMatch(/^Essentiel : le stock compris → le stock non compris /);
    expect(await f.locator('[role="alert"], .c-alerte').filter({ hasText: 'titulaire' }).count()).toBe(0);
    await f.locator('textarea').fill('Essai droits : le stock dans Complet seulement');
    await f.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-droits-offre-fenetre.png') });
    await cliquer(f.getByRole('button', { name: 'Préparer ce changement', exact: true }));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // À venir dans la case d'Essentiel, et dans la grille de l'onglet Prix (la même).
    await expect.poll(() => section.locator('tr[data-module="stock"] td[data-offre="essentiel"]').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe(`Compris → non compris le ${enFrancais(plusTot)}`);
    // La grille ne se recompose pas : la colonne d'Essentiel commence où elle commençait.
    expect(await section.locator('thead th:nth-child(2)').evaluate((th) => Math.round(th.getBoundingClientRect().left))).toBe(gaucheEssentiel);
    await section.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-droits-offre-avenir.png') });

    // Le client le lit sur la carte d'Essentiel ; Complet, inchangé.
    const c = await client();
    await c.evaluate(() => { location.hash = '#/parametres'; });
    await cliquer(c.locator('#set-tabs [data-tab="abonnement"]'));
    await expect.poll(() => c.locator('.abo-offre[data-offre="essentiel"] .abo-avenir').allInnerTexts().then((t) => t.map(net)).catch(() => []), { timeout: 15_000 })
      .toEqual([`À partir du ${enFrancais(plusTot)} : le stock n'est plus compris.`]);
    expect(net(await c.locator('.abo-offre[data-offre="complet"] .abo-avenir-rien').innerText())).toBe('Aucun changement annoncé.');
    await fermer(c);

    // Le support lit la grille, sans « Changer… », et la phrase dit qui la change.
    const s2 = await console_(jS, 'pilotage');
    const sect2 = s2.locator('section[aria-labelledby="rg-droits"]');
    await sect2.waitFor({ timeout: 15_000 });
    expect(await sect2.getByRole('button', { name: /^Changer/ }).count()).toBe(0);
    expect(net(await sect2.innerText())).toContain('Seul le titulaire de la console change les modules d\'une offre ; tu les lis ici.');
    await fermer(s2);

    // Retiré avant sa date, depuis « Offres et prix » : la case d'Essentiel ne dit plus rien à venir.
    await p.goto(`${serveur.adresse}/console/#/reglages`);
    const venir = p.locator('.c-of-venir li[data-cle^="contenu-essentiel-stock-"]');
    await venir.waitFor({ timeout: 15_000 });
    await cliquer(venir.getByRole('button', { name: 'Retirer avant sa date : Essentiel' }));
    const r = p.locator('[role="dialog"]');
    await r.locator('textarea').fill('Essai droits : fini');
    await cliquer(r.getByRole('button', { name: 'Retirer ce changement', exact: true }));
    await expect.poll(() => venir.count(), { timeout: 10_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('1.388.79 : les adresses de la console — le titulaire la limite à son adresse, le support lit sans geste, une autre adresse est refusée en le disant, la commande du serveur la rouvre', async () => {
    const tit = (await admin.query('select e.titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [adresses['Amira Réglages']])).rows[0];
    if (!tit?.titulaire) await designerTitulaire(admin, adresses['Amira Réglages'] ?? '', 'essai des réglages à la souris');
    await admin.query('delete from plateforme.adresse_console');
    const p = await console_(jD, 'pilotage');
    const section = p.locator('section[aria-labelledby="rg-adresses-console"]');
    await section.waitFor({ timeout: 15_000 });
    await section.scrollIntoViewIfNeeded();
    // Sans adresse : la console s'ouvre de partout ; la page dit d'où l'on parle, et propose de s'y limiter.
    const ici = net(await section.locator('.c-pil-ici').innerText());
    expect(ici).toMatch(/^Ton adresse en ce moment (127\.0\.0\.1|::1|::ffff:127\.0\.0\.1) La console s'ouvre de partout$/);
    expect(net(await section.innerText())).toContain('Aucune adresse : la console s\'ouvre de partout.');
    expect(await section.getByRole('button', { name: 'Ajouter une adresse…' }).count()).toBe(0);
    await section.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-adresses.png') });

    // « Limiter à mon adresse actuelle… » : la fenêtre porte déjà l'adresse, dit ce qui va se passer et la commande de secours.
    await cliquer(section.getByRole('button', { name: 'Limiter à mon adresse actuelle…' }));
    const f = p.getByRole('dialog');
    const plage = f.getByLabel('Adresse ou plage');
    const monIp = await plage.inputValue();
    expect(ici).toContain(monIp);
    await f.getByLabel('Nom', { exact: true }).fill('Bureau');
    const va = net(await f.locator('.c-al-ce-qui-va').innerText());
    expect(va).toMatch(/^Ce qui va se passer Dès l'enregistrement, la console ne s'ouvre plus que depuis cette adresse\./);
    expect(va).toContain('node base/equipe.ts adresses-ouvrir « motif »');
    // Sans motif : refusé sur sa case, rien ne part.
    await cliquer(f.getByRole('button', { name: 'Ajouter cette adresse' }));
    expect(net(await f.locator('[role="alert"]').last().innerText())).toMatch(/trois caractères/);
    await f.locator('textarea').fill('Essai adresse : la console depuis le bureau seulement');
    // Le refus se lisait pour le motif vide : tapé, le motif l'efface.
    expect(await f.locator('[role="alert"]').count()).toBe(0);
    await f.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-adresses-fenetre.png') });
    await cliquer(f.getByRole('button', { name: 'Ajouter cette adresse' }));
    const ligne = section.locator(`tr[data-adresse="${monIp}"]`);
    await expect.poll(async () => net(await ligne.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/C'est la tienne en ce moment Bureau « Essai adresse : la console depuis le bureau seulement » .+ Amira Réglages Retirer…$/);
    expect(net(await section.locator('.c-pil-ici').innerText())).toMatch(/Dans la liste$/);
    expect(net(await section.locator('.c-pil-histo').innerText())).toMatch(/Amira Réglages Adresse ajoutée .+ Essai adresse : la console depuis le bureau seulement/);
    expect(await section.getByRole('button', { name: 'Ajouter une adresse…' }).count()).toBe(1);
    await section.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-adresses-liste.png') });

    // Le support lit la liste, sans aucun geste.
    const s2 = await console_(jS, 'pilotage');
    const sect2 = s2.locator('section[aria-labelledby="rg-adresses-console"]');
    await sect2.waitFor({ timeout: 15_000 });
    expect(await sect2.getByRole('button', { name: /^(Ajouter|Retirer|Limiter)/ }).count()).toBe(0);
    expect(net(await sect2.innerText())).toContain('seul le titulaire de la console (Amira Réglages) pilote le site');
    await fermer(s2);

    // L'adresse change (une box changée) : la session déjà ouverte est refusée, et l'écran dit pourquoi et comment rouvrir.
    await admin.query("update plateforme.adresse_console set plage = '10.9.8.7/32'");
    await p.reload();
    await expect.poll(async () => net(await p.locator('body').innerText().catch(() => '')), { timeout: 20_000 })
      .toMatch(/La console ne s'ouvre pas depuis cette adresse \(.+\) : son titulaire l'a limitée à ses connexions\./);
    expect(net(await p.locator('body').innerText())).toContain('node base/equipe.ts adresses-ouvrir');
    await p.screenshot({ animations: 'disabled', path: path.join(RACINE, 'dist/photos', 'console-adresses-refusee.png') });

    // La commande du serveur rouvre la console ; la page le dit dans l'historique.
    expect(await ouvrirAdresses(admin, 'Essai adresse : la box a changé')).toBe(1);
    const q = await console_(jD, 'pilotage');
    const sect3 = q.locator('section[aria-labelledby="rg-adresses-console"]');
    await sect3.waitFor({ timeout: 15_000 });
    expect(net(await sect3.locator('.c-pil-histo').innerText())).toMatch(/Depuis le serveur Rouverte depuis le serveur 10\.9\.8\.7 Essai adresse : la box a changé .+ Adresse ajoutée (127\.0\.0\.1|::1) Essai/);

    // Retirer la dernière : la fenêtre dit que la console s'ouvre de nouveau de partout.
    await admin.query(`insert into plateforme.adresse_console (plage, nom, motif, le) values ($1::inet, 'Bureau', 'Essai adresse', now())`, [monIp]);
    await q.reload();
    const sect4 = q.locator('section[aria-labelledby="rg-adresses-console"]');
    await sect4.waitFor({ timeout: 15_000 });
    await cliquer(sect4.getByRole('button', { name: `Retirer l'adresse ${monIp}` }));
    const g = q.getByRole('dialog');
    expect(net(await g.locator('.c-al-ce-qui-va').innerText())).toContain('C\'est la dernière : la liste est vide, et la console s\'ouvre de nouveau de partout.');
    await g.locator('textarea').fill('Essai adresse : retour à l\'ouverture');
    await cliquer(g.getByRole('button', { name: 'Retirer cette adresse' }));
    await expect.poll(async () => net(await sect4.innerText().catch(() => '')), { timeout: 15_000 }).toContain('Aucune adresse : la console s\'ouvre de partout.');
    expect(net(await sect4.locator('.c-pil-histo').innerText())).toMatch(/Adresse retirée .+ Essai adresse : retour à l'ouverture/);
    expect(erreurs).toEqual([]);
    await fermer(q);
    await fermer(p);
    await admin.query('delete from plateforme.adresse_console');
  }, 120_000);

  it('au téléphone : aucun onglet ne déborde', async () => {
    for (const onglet of ['', 'regles', 'formats', 'messages', 'nouveautes', `modules&entreprise=${ent}`]) {
      const p = await console_(jD, onglet, 390, 844);
      expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), onglet || 'prix').toBeLessThanOrEqual(0);
      if (!onglet) {
        // Les deux offres côte à côte : Complet se lit sans faire défiler le tableau.
        const complet = p.locator('.c-of-grille tr[data-quoi="caisses"] td[data-offre="complet"]');
        const boite = await complet.boundingBox();
        expect(boite && boite.x + boite.width).toBeLessThanOrEqual(390);
        expect(net(await complet.innerText())).toMatch(/^2/);
      }
      await fermer(p);
    }
    // Un tableau plus large que le téléphone défile dans son cadre : la page, elle, ne part pas de côté. Et le titre caché de sa dernière colonne, écrit pour les
    // lecteurs d'écran, tient à ce cadre : accroché à la page, il l'élargissait.
    const p = await console_(jD, 'pilotage', 320, 640), cadre = p.locator('.c-defile', { has: p.locator('.c-pil-reglages') }).first();
    expect(await cadre.evaluate((x) => x.scrollWidth - x.clientWidth)).toBeGreaterThan(40);
    expect(await p.evaluate(() => { scrollTo(300, 0); return scrollX; })).toBe(0);
    expect(await cadre.evaluate((x) => (x.querySelector('.c-cache') as HTMLElement | null)?.offsetParent === x)).toBe(true);
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 60_000);
});
