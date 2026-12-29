// La liste des clients, à la souris (docs/console.md C32 ; la maquette Clients ; web/console/src/ecrans/Clients.tsx).
// Ce que le parcours vérifie :
//   - les pages : « 1–25 sur 27 organisations », les numéros, la page 2, et la taille d'une page qui se choisit ; aucun nom coupé, de 1 280 à 1 440 ;
//   - le menu « … » d'une ligne : les gestes que le serveur permet à ce rôle, ce qui détruit séparé d'un trait, et pour
//     le support ce qu'il ne fait pas et qui le fait ;
//   - un geste lancé du menu ouvre sa fenêtre SUR la liste (l'adresse ne bouge pas), et la ligne dit ce qu'il a changé ;
//   - « Exporter… » n'existe que pour la direction.
// Plusieurs clients à la fois : console-lots-1390-478.test.ts.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { moisCourt } from '../../web/console/src/temps.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
// Un nom que seules les entreprises de ce parcours portent : la recherche les isole des autres essais de la base.
const MARQUE = `Pagination Clients ${Date.now().toString(36)}`;

describe('la liste des clients, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-clients-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-clients-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jS = '', jC = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `console-clients-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la liste des clients à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const ouvrir = async (jeton: string, hash: string) => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${hash}`);
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const recherche = `#/clients?q=${encodeURIComponent(MARQUE)}`;
  const ligne = (p: Page, nom: string) => p.locator('.c-table-clients tbody tr', { has: p.getByText(nom, { exact: true }) });

  beforeAll(async () => {
    await admin.connect();
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await membre('Amira Clients', 'direction');
    jS = await membre('Karim Clients', 'support');
    // 27 entreprises à l'essai d'une même propriétaire : une page de 25, et deux sur la seconde.
    const email = `proprio-clients-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Proprio Clients', motDePasse: MDP });
    jC = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    for (let i = 1; i <= 27; i++) expect((await api('POST', '/entreprises', jC, { raisonSociale: `${MARQUE} ${String(i).padStart(2, '0')}` })).statut).toBe(201);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  });

  it('les pages : la première, les numéros, la seconde, et la taille d\'une page', async () => {
    const p = await ouvrir(jD, recherche);
    await expect.poll(async () => net(await p.locator('.c-liste-resume b').first().innerText()), { timeout: 15_000 }).toBe('27 organisations');
    expect(await p.locator('.c-table-clients tbody tr').count()).toBe(25);
    expect(net(await p.locator('.c-cl-taille').innerText())).toMatch(/^1–25 sur 27 organisations/);
    expect(await p.locator('.c-cl-num').allInnerTexts()).toEqual(['1', '2']);
    expect(await p.locator('.c-cl-num[aria-current="page"]').innerText()).toBe('1');
    await cliquer(p.getByRole('button', { name: 'Aller à la page 2' }));
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 15_000 }).toBe(2);
    expect(net(await p.locator('.c-cl-taille').innerText())).toMatch(/^26–27 sur 27 organisations/);
    expect(await p.getByRole('button', { name: 'Suivante' }).isDisabled()).toBe(true);
    // Cinquante par page : tout tient, plus de numéros.
    await p.locator('.c-cl-taille select').selectOption('50');
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 15_000 }).toBe(27);
    expect(await p.locator('.c-cl-num').count()).toBe(0);
    // Quelle que soit la largeur : rien ne sort de la page, « … » reste à l'écran, un nom de trente lettres se lit en entier, et une ligne reste une ligne.
    for (const largeur of [1440, 1366, 1280, 1100, 1024, 820]) {
      await p.setViewportSize({ width: largeur, height: 900 });
      const vu = await p.locator('.c-table-clients').evaluate((x) => {
        const page = document.documentElement, lignes = [...x.querySelectorAll('tbody tr')], noms = [...x.querySelectorAll<HTMLElement>('.c-cellule-nom b')], menu = lignes[0]?.querySelector('.c-menu-btn')?.getBoundingClientRect();
        return { deborde: page.scrollWidth - page.clientWidth, menu: menu ? page.clientWidth - menu.right : -1, coupes: noms.filter((n) => n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 1).length,
          haute: Math.max(...lignes.map((l) => l.getBoundingClientRect().height)) };
      });
      expect(vu.deborde, `à ${largeur}, la page déborde`).toBeLessThanOrEqual(0);
      expect(vu.menu, `à ${largeur}, « … » sort de l'écran`).toBeGreaterThanOrEqual(0);
      expect(vu.coupes, `à ${largeur}, des noms coupés`).toBe(0);
      expect(vu.haute, `à ${largeur}, une ligne trop haute`).toBeLessThanOrEqual(76);
    }
    await p.setViewportSize({ width: 1440, height: 900 });
    // (1.383.3, CONSOLE-17) l'entrée « Clients » du menu remet la liste entière : la recherche ne reste pas dans la case.
    // Partie de « #/clients » tout court : c'est là que le routeur ne voyait pas la recherche tapée (l'adresse suit sans le prévenir).
    await p.locator('.c-lieux a[href="#/clients"]').click();
    await expect.poll(() => p.locator('.c-liste-outils .c-recherche input[type=search]').inputValue(), { timeout: 10_000 }).toBe('');
    await p.locator('.c-liste-outils .c-recherche input[type=search]').fill('zzzqqq-introuvable');
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toContain('q=zzzqqq-introuvable');
    await p.locator('.c-lieux a[href="#/clients"]').click();
    await expect.poll(() => p.locator('.c-liste-outils .c-recherche input[type=search]').inputValue(), { timeout: 10_000 }).toBe('');
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 15_000 }).toBeGreaterThan(0);
    await fermer(p);
  }, 90_000);

  it('le menu d\'une ligne : les gestes permis, ce qui détruit après un trait ; un geste s\'ouvre sur la liste et la ligne le dit', async () => {
    // Triée par nom : prolongé, l'essai devient moins urgent et descendrait à la page suivante dans l'ordre de l'urgence.
    const p = await ouvrir(jD, `${recherche}&tri=nom`);
    const nom = `${MARQUE} 03`;
    const adresse = new URL(p.url()).hash;
    await cliquer(ligne(p, nom).locator('.c-menu-btn'));
    const menu = p.locator('.c-menu-liste');
    await expect.poll(() => menu.count(), { timeout: 10_000 }).toBe(1);
    // Les gestes de l'abonnement, nos échanges, ce qui détruit, l'accès : chaque famille après un trait (la maquette Clients).
    expect((await menu.locator('button b').allInnerTexts()).map(net)).toEqual(['Prolonger l\'essai…', 'Sur sa fiche…', 'Noter un appel…', 'Écrire au contact…', 'Passer en lecture seule…',
      'Demander l\'accès au dossier…', 'Ranger avec les organisations de test…']);
    // (1.383.8, issue 5, CONSOLE-10) ce que la fiche propose en plus est nommé ici, et mène à la fiche.
    expect(net(await menu.locator('button', { hasText: 'Sur sa fiche…' }).locator('.c-menu-action > span').innerText())).toMatch(/^Noter un paiement reçu, .*offrir l.abonnement/i);
    expect((await menu.locator('button.c-menu-trait b').allInnerTexts()).map(net)).toEqual(['Noter un appel…', 'Passer en lecture seule…', 'Demander l\'accès au dossier…', 'Ranger avec les organisations de test…']);
    // « Passer en lecture seule » détruit : il est dit en rouge ; pas de note pour la direction.
    expect(await menu.locator('button.c-menu-danger b').innerText()).toBe('Passer en lecture seule…');
    expect(await menu.locator('.c-menu-note').count()).toBe(0);
    await cliquer(menu.getByRole('button', { name: /Prolonger l'essai/ }));
    const fenetre = p.locator('.c-dialogue');
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(1);
    // La fenêtre est celle de la fiche, posée sur la liste : l'adresse reste celle de la liste.
    expect(new URL(p.url()).hash).toBe(adresse);
    await fenetre.locator('input[type="number"]').fill('7');
    await fenetre.locator('textarea').fill('Il finit la saisie de son stock');
    await cliquer(fenetre.getByRole('button', { name: 'Prolonger l\'essai' }));
    await expect.poll(() => p.locator('.c-dialogue').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(async () => net(await ligne(p, nom).locator('.c-cl-abo').innerText()), { timeout: 15_000 }).toMatch(/ Prolongé de 7 jours$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('noter un appel depuis le menu : la fenêtre s\'ouvre sur la liste, puis la fiche dit le dernier échange et la note', async () => {
    const p = await ouvrir(jS, recherche);
    const nom = `${MARQUE} 07`;
    await cliquer(ligne(p, nom).locator('.c-menu-btn'));
    await cliquer(p.locator('.c-menu-liste').getByRole('button', { name: /Noter un appel/ }));
    const fenetre = p.locator('.c-dialogue');
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(1);
    // On s'est parlé, sans rien écrire : la fenêtre le refuse et montre le champ.
    await cliquer(fenetre.getByRole('button', { name: 'Ranger la note' }));
    await expect.poll(async () => net(await fenetre.locator('.c-alerte').innerText()), { timeout: 10_000 }).toMatch(/deux lignes/);
    await fenetre.locator('textarea').fill('Il veut une démonstration de la caisse');
    await cliquer(fenetre.getByRole('button', { name: 'Ranger la note' }));
    await expect.poll(() => p.locator('.c-dialogue').count(), { timeout: 15_000 }).toBe(0);
    // Sa fiche : son histoire s'ouvre sur cet appel (1.390.475), avec qui, ce qui s'est passé, et ses mots dessous.
    await cliquer(ligne(p, nom).getByRole('link', { name: nom, exact: true }));
    const dernier = p.locator('.c-hi-fait').first();
    await expect.poll(async () => net(await dernier.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^\d{2}:\d{2} Karim Clients a appelé, on s'est parlé Il veut une démonstration de la caisse$/);
    expect(net(await dernier.locator('.c-hi-mots').innerText())).toBe('Il veut une démonstration de la caisse');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('(issue 5, CONSOLE-4) l\'usage du mois : une entreprise qui a des brouillons n\'est pas en alerte ; une qui n\'a rien créé l\'est', async () => {
    const ent = String((await admin.query('select id from socle.entreprise where raison_sociale = $1', [`${MARQUE} 08`])).rows[0].id);
    const proprio = String((await admin.query('select utilisateur from socle.membre where entreprise = $1 limit 1', [ent])).rows[0].utilisateur);
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into ventes.piece (entreprise, type, statut, tiers, date_piece, cree_par) values ($1, 'facture', 'brouillon', gen_random_uuid(), current_date, $2)`, [ent, proprio]);
    await admin.query('commit');
    // Les déclencheurs étaient coupés : on refait le compte, comme une restauration.
    await admin.query('select socle.recompter_pieces($1)', [ent]);
    const usage = async (nom: string) => {
      const p = await ouvrir(jD, `#/clients?q=${encodeURIComponent(nom)}`);
      const cellule = ligne(p, nom).locator('td.c-cl-usage > span').first();
      const r = { texte: net(await cellule.innerText()), alerte: ((await cellule.getAttribute('class')) || '').includes('c-cl-proche') };
      await fermer(p);
      return r;
    };
    // Des brouillons : elle a servi, aucune pièce émise ce mois-ci n'est pas une alerte.
    const brouillons = await usage(`${MARQUE} 08`);
    expect(brouillons.texte).toBe('Aucune pièce');
    expect(brouillons.alerte).toBe(false);
    // Rien créé du tout : l'alerte reste.
    expect((await usage(`${MARQUE} 10`)).alerte).toBe(true);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('« Pièces émises » d\'une entreprise née ce mois-ci ne montre que son mois ; née avant, ses mois d\'avant aussi, jamais un mois d\'avant son inscription', async () => {
    const aujourdhui = aujourdhuiATunis(), mois = (n: number) => { const k = Number(aujourdhui.slice(0, 4)) * 12 + Number(aujourdhui.slice(5, 7)) - 1 - n; return moisCourt(`${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`); };
    // Une facture émise aujourd'hui chez chacune : sans pièce, le bloc dit une phrase, et aucun mois.
    for (const n of ['05', '06']) {
      const ent = String((await admin.query('select id from socle.entreprise where raison_sociale = $1', [`${MARQUE} ${n}`])).rows[0].id);
      const client = { id: 'c1', name: 'Chantier Ennasr', address: 'Ennasr 2, Ariana' };
      await api('GET', `/entreprises/${ent}/dossier-v10`, jC);
      await api('POST', `/entreprises/${ent}/dossier-v10`, jC, { changements: [{ collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client }] });
      const r = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jC, { document: { id: 'f0', type: 'facture', number: '', status: 'brouillon', date: aujourdhui, clientId: 'c1', createdAt: 1,
        lines: [{ label: 'Ciment gris 50 kg', description: '', qty: 1, unit: 'sac', unitPrice: 25, vatRate: 19 }], discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [] },
      client, revision: null, rang: 0, netAPayer: '29.750' });
      expect(r.statut).toBe(200);
    }
    const p = await ouvrir(jS, recherche);
    // Née ce mois-ci : le mois d'avant n'existe pas pour elle.
    await cliquer(ligne(p, `${MARQUE} 05`).getByRole('link', { name: `${MARQUE} 05`, exact: true }));
    const bloc = p.locator('section[aria-labelledby="fiche-pieces"]'), colonnes = async () => (await bloc.locator('.c-fc-mois li').allInnerTexts()).map(net);
    await expect.poll(colonnes, { timeout: 15_000 }).toEqual([`1 ${mois(0)}`]);
    expect(net(await bloc.innerText())).toMatch(/^Pièces émises 1 sur douze mois /);
    // Née trois mois plus tôt : ses mois d'avant se lisent aussi, à zéro.
    await admin.query(`update socle.entreprise set cree_le = cree_le - interval '3 months' where raison_sociale = $1`, [`${MARQUE} 06`]);
    await p.goto(`${serveur.adresse}/console/${recherche}`);
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await cliquer(ligne(p, `${MARQUE} 06`).getByRole('link', { name: `${MARQUE} 06`, exact: true }));
    await expect.poll(colonnes, { timeout: 15_000 }).toEqual([`0 ${mois(3)}`, `0 ${mois(2)}`, `0 ${mois(1)}`, `1 ${mois(0)}`]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('la sortie d\'un client (0131) : la direction l\'ouvre sur sa fiche ; la carte dit ce qui reste ; « Il est parti » attend le remboursement ; le support ne la voit pas', async () => {
    const nom = `${MARQUE} 09`;
    const p = await ouvrir(jD, recherche);
    await cliquer(ligne(p, nom).getByRole('link', { name: nom, exact: true }));
    const carte = p.locator('section[aria-labelledby="fiche-sortie"]');
    await expect.poll(() => carte.count(), { timeout: 15_000 }).toBe(1);
    // Tant qu'aucune sortie n'est ouverte, sa carte reste repliée au bas de la colonne (1.390.475) ; en cours, elle passe au milieu de la page.
    expect(await carte.isVisible()).toBe(false);
    await cliquer(p.locator('.c-fc-rares > summary'));
    await cliquer(carte.getByRole('button', { name: 'Ouvrir sa sortie…' }));
    const fenetre = p.locator('.c-dialogue');
    // Sans sa cause : refusé, et la fenêtre le dit.
    await cliquer(fenetre.getByRole('button', { name: 'Ouvrir la sortie' }));
    await expect.poll(async () => net(await fenetre.locator('.c-alerte').innerText()), { timeout: 10_000 }).toBe('Choisis pourquoi il s\'en va.');
    await cliquer(fenetre.getByRole('radio', { name: 'Le prix' }));
    await fenetre.locator('textarea').fill('Trop cher pour une seule caisse');
    await cliquer(fenetre.getByRole('button', { name: 'Ouvrir la sortie' }));
    await expect.poll(() => p.locator('.c-dialogue').count(), { timeout: 15_000 }).toBe(0);
    // La carte en cours : ce qu'il dit, ses étapes ; « Il est parti… » éteint, et la carte dit pourquoi.
    await expect.poll(async () => net(await carte.locator('h2').innerText().catch(() => '')), { timeout: 15_000 }).toBe('Sortie en cours');
    expect(await p.locator('.c-fc-fil section[aria-labelledby="fiche-sortie"]').count()).toBe(1);
    expect(net(await carte.locator('.c-so-dit p').innerText())).toBe('Trop cher pour une seule caisse');
    expect((await carte.locator('.c-so-etapes b').allInnerTexts()).map(net)).toEqual(['Le contrat', 'Ses données', 'Le remboursement', 'La conservation']);
    const partir = carte.getByRole('button', { name: 'Il est parti…' });
    expect(await partir.isDisabled()).toBe(true);
    expect(net(await carte.locator('.c-reprise-note').innerText())).toBe('Pour le dire parti, il reste à régler : le remboursement.');
    // Rendu, avec son montant et son jour, mais pas encore noté dans SkanFact (0138, l'audit 1.42.0 A04) : l'étape le dit
    // (le montant une fois avec sa devise), et « Il est parti… » reste éteint.
    await cliquer(carte.getByRole('button', { name: 'Régler…' }));
    await cliquer(fenetre.getByRole('radio', { name: 'Rendu', exact: true }));
    await fenetre.getByLabel('La référence', { exact: true }).fill('VIR-2026-0901');
    await fenetre.getByLabel('Le montant rendu', { exact: true }).fill('12,500');
    await fenetre.locator('textarea').fill('Rendu par virement');
    await cliquer(fenetre.getByRole('button', { name: 'Noter le remboursement' }));
    await expect.poll(() => p.locator('.c-dialogue').count(), { timeout: 15_000 }).toBe(0);
    const etape = carte.locator('.c-so-etapes li', { hasText: 'Le remboursement' });
    await expect.poll(async () => net(await etape.innerText().catch(() => '')), { timeout: 15_000 })
      .toMatch(/^Le remboursement Rendu : 12,500 DT le \d{2}\/\d{2}\/\d{4} \(VIR.2026.0901\), déclaré .+ ; pas encore noté dans SkanFact/);
    expect(await partir.isDisabled()).toBe(true);
    // Puis rien à rendre, avec son motif ; « Il est parti… » s'allume, en principal.
    await cliquer(carte.getByRole('button', { name: 'Changer…' }));
    await cliquer(fenetre.getByRole('radio', { name: 'Rien à rendre', exact: true }));
    await fenetre.locator('textarea').fill('Essai gratuit : rien à rendre');
    await cliquer(fenetre.getByRole('button', { name: 'Noter : rien à rendre' }));
    await expect.poll(() => p.locator('.c-dialogue').count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => partir.isEnabled(), { timeout: 15_000 }).toBe(true);
    expect(await partir.getAttribute('class')).toContain('c-btn-principal');
    // Il part sans avoir pris ses données : la fenêtre l'avertit avant le geste ; close, la carte dit jusqu'à quand on les garde.
    await cliquer(partir);
    await expect.poll(async () => net(await fenetre.locator('.c-alerte-attention').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Il n'a pas téléchargé ses données/);
    await fenetre.locator('textarea').fill('Il part à la fin de son essai');
    await cliquer(fenetre.getByRole('button', { name: 'Clore : il est parti' }));
    await expect.poll(async () => net(await carte.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/Parti le \d{2}\/\d{2}\/\d{4} ; dernier jour de son contrat : le \d{2}\/\d{2}\/\d{4}\. Ses données sont gardées, en lecture seule, jusqu'au \d{2}\/\d{2}\/\d{4}\./);
    const adresse = p.url();
    await fermer(p);
    // Le support : ni la carte, ni le geste.
    const s = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await s.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jS);
    const ps = await s.newPage();
    await ps.goto(adresse);
    await expect.poll(async () => net(await ps.locator('h1').first().innerText().catch(() => '')), { timeout: 15_000 }).toBe(nom);
    await expect.poll(() => ps.locator('.c-hi-fait').count(), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await ps.locator('section[aria-labelledby="fiche-sortie"], .c-fc-rares').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await s.close();
  }, 90_000);

  it('le support : prolonger et demander l\'accès, la note de ce qui revient à la direction ; jamais l\'export', async () => {
    const p = await ouvrir(jS, recherche);
    expect(await p.locator('.c-entete-actions').count()).toBe(0);
    await cliquer(ligne(p, `${MARQUE} 05`).locator('.c-menu-btn'));
    const menu = p.locator('.c-menu-liste');
    await expect.poll(() => menu.count(), { timeout: 10_000 }).toBe(1);
    expect((await menu.locator('button b').allInnerTexts()).map(net)).toEqual(['Prolonger l\'essai…', 'Noter un appel…', 'Écrire au contact…', 'Demander l\'accès au dossier…']);
    expect(net(await menu.locator('.c-menu-note').innerText())).toBe('Le support prolonge un essai, une fois par entreprise, et offre un mois, un sur douze mois ; changer d\'offre, prolonger une grâce, réactiver, résilier : la direction.');
    await fermer(p);
    // La direction, elle, l'a, en haut à droite.
    const d = await ouvrir(jD, recherche);
    expect(net(await d.locator('.c-entete-actions').innerText())).toBe('Exporter…');
    await fermer(d);
  }, 90_000);

  it('au clavier, comme sur le Mac : le menu se parcourt aux flèches, la fenêtre nomme son client, les pastilles se cochent aux flèches', async () => {
    const p = await ouvrir(jD, `${recherche}&tri=nom`);
    const nom = `${MARQUE} 09`;
    const bouton = ligne(p, nom).locator('.c-menu-btn');
    // Son nom lu dit le client : une valeur que le catalogue ne remplit pas resterait entre accolades.
    expect(await bouton.getAttribute('aria-label')).toBe(`Les gestes pour ${nom}`);
    const auClavier = () => p.evaluate(() => (document.activeElement?.querySelector('b')?.textContent ?? document.activeElement?.getAttribute('aria-label') ?? '').trim());
    await cliquer(bouton);
    // Ouvert, le menu prend le clavier sur son premier choix ; les flèches, Début et Fin le parcourent ; le dernier
    // mène au premier.
    await expect.poll(auClavier, { timeout: 10_000 }).toBe('Prolonger l\'essai…');
    await p.keyboard.press('ArrowDown');
    expect(await auClavier()).toBe('Sur sa fiche…');
    await p.keyboard.press('End');
    expect(await auClavier()).toBe('Ranger avec les organisations de test…');
    await p.keyboard.press('ArrowDown');
    expect(await auClavier()).toBe('Prolonger l\'essai…');
    await p.keyboard.press('ArrowUp');
    expect(await auClavier()).toBe('Ranger avec les organisations de test…');
    // Échap le ferme et rend le clavier à son bouton ; Entrée le rouvre.
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('.c-menu-liste').count(), { timeout: 10_000 }).toBe(0);
    expect(await auClavier()).toBe(`Les gestes pour ${nom}`);
    await p.keyboard.press('Enter');
    await expect.poll(auClavier, { timeout: 10_000 }).toBe('Prolonger l\'essai…');
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('ArrowDown');
    expect(await auClavier()).toBe('Noter un appel…');
    await p.keyboard.press('Enter');
    // La fenêtre nomme le client au-dessus de son titre : ouverte d'une liste, elle ne laisse rien deviner.
    const fenetre = p.locator('.c-dialogue');
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(1);
    expect(await fenetre.locator('.c-dialogue-pour').textContent()).toBe(nom);
    // Les pastilles : la touche Tab entre sur la cochée, les flèches cochent la voisine (la première mène à la dernière).
    await p.keyboard.press('Shift+Tab');
    const cochee = () => p.evaluate(() => [document.activeElement?.textContent ?? '', document.activeElement?.getAttribute('aria-checked') ?? '']);
    expect(await cochee()).toEqual(['On s\'est parlé', 'true']);
    await p.keyboard.press('ArrowRight');
    expect(await cochee()).toEqual(['Pas de réponse', 'true']);
    await p.keyboard.press('ArrowLeft');
    await p.keyboard.press('ArrowLeft');
    expect(await cochee()).toEqual(['Message laissé', 'true']);
    expect(await fenetre.locator('[role="radio"][aria-checked="true"]').count()).toBe(1);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('.c-dialogue').count(), { timeout: 10_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  // (0225) Les organisations de test : la direction range une entreprise d'essai à part (elle sort de la liste), la
  // retrouve dans « Organisations de test rangées à part », et la remet ; le support ne le peut pas.
  it('ranger une organisation d\'essai avec les tests, la retrouver, la remettre ; le support ne le peut pas', async () => {
    const marque = `Essai rangé ${Date.now().toString(36)}`;
    const email = `proprio-test-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Proprio Essai', motDePasse: MDP });
    const jC = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jC, { raisonSociale: marque })).corps.id);
    // Le support : le serveur refuse le geste.
    expect((await api('POST', `/console/entreprises/${ent}/test`, jS, { motif: 'compte de test' })).statut).toBe(403);
    const p = await ouvrir(jD, `#/clients?q=${encodeURIComponent(marque)}`);
    await cliquer(ligne(p, marque).locator('.c-menu-btn'));
    await cliquer(p.locator('.c-menu-liste').getByRole('button', { name: /Ranger avec les organisations de test/ }));
    const fenetre = p.locator('.c-dialogue');
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(1);
    // Sans motif : refusé, et rien ne bouge.
    await cliquer(fenetre.getByRole('button', { name: 'Ranger avec les tests' }));
    await expect.poll(async () => net(await fenetre.innerText()), { timeout: 5_000 }).toMatch(/motif/i);
    await fenetre.locator('textarea').fill('Compte créé pour essayer la plateforme');
    await cliquer(fenetre.getByRole('button', { name: 'Ranger avec les tests' }));
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => ligne(p, marque).count(), { timeout: 15_000 }).toBe(0);
    // La liste à part la nomme, et la remet.
    await cliquer(p.getByRole('button', { name: /Organisations de test rangées à part/ }));
    const liste = p.locator('.c-dialogue');
    await expect.poll(async () => net(await liste.innerText()), { timeout: 10_000 }).toContain(marque);
    await cliquer(liste.locator('li', { hasText: marque }).getByRole('button', { name: 'Remettre dans la liste' }));
    await expect.poll(async () => net(await p.locator('.c-dialogue').innerText()), { timeout: 10_000 }).toContain('Remettre');
    await p.locator('.c-dialogue textarea').fill('Finalement un vrai client');
    await cliquer(p.locator('.c-dialogue').getByRole('button', { name: 'Remettre dans la liste' }));
    await expect.poll(() => ligne(p, marque).count(), { timeout: 15_000 }).toBe(1);
    // Le journal garde les deux gestes, avec leur motif.
    const j = await admin.query('select geste, motif from plateforme.geste_console where entreprise = $1 order by le', [ent]);
    expect(j.rows.map((r) => r.geste)).toEqual(['clients.test_classee', 'clients.test_remise']);
    await fermer(p);
  }, 90_000);

  // (1.390.247, 0256) Un essai qui a émis : l'avertissement et sa case se lisent AVANT le geste ; sans la case, refusé.
  // Et un cabinet de test : son menu le range, il sort de la liste.
  it('ranger un essai qui a émis (case à cocher) et un cabinet de test', async () => {
    const marque = `Essai émis ${Date.now().toString(36)}`;
    const email = `proprio-emis-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Proprio Essai', motDePasse: MDP });
    const jC = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jC, { raisonSociale: marque })).corps.id);
    const qui = (await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id as string;
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into ventes.piece (entreprise, type, statut, tiers, date_piece, emise_le, numero, numero_texte, copie, empreinte, net_a_payer, cree_par)
      values ($1, 'facture', 'emise', gen_random_uuid(), current_date, now(), 1, 'FAC-1', '{}'::jsonb, repeat('a', 64), 1180, $2)`, [ent, qui]);
    await admin.query('commit');
    const nomCab = `Cabinet émis ${Date.now().toString(36)}`;
    const cab = String((await api('POST', '/cabinets', jC, { nom: nomCab })).corps.id);
    const p = await ouvrir(jD, `#/clients?q=${encodeURIComponent(marque)}&frais=1`);
    await cliquer(ligne(p, marque).locator('.c-menu-btn'));
    await cliquer(p.locator('.c-menu-liste').getByRole('button', { name: /Ranger avec les organisations de test/ }));
    const fenetre = p.locator('.c-dialogue');
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(1);
    await fenetre.locator('textarea').fill('Compte créé pour essayer la plateforme');
    // La liste (calcul partagé) peut ne pas encore savoir qu'elle a émis : le serveur le dit, l'avertissement apparaît.
    if (!/Elle a émis une pièce/.test(net(await fenetre.innerText()))) await cliquer(fenetre.getByRole('button', { name: 'Ranger avec les tests' }));
    await expect.poll(async () => net(await fenetre.innerText()), { timeout: 10_000 }).toContain('Elle a émis une pièce ou reçu un règlement.');
    await cliquer(fenetre.getByRole('button', { name: 'Ranger avec les tests' }));
    await expect.poll(async () => net(await fenetre.innerText()), { timeout: 5_000 }).toContain('Coche d\'abord la case : ces pièces étaient des essais.');
    expect((await admin.query('select 1 from plateforme.organisation_test where entreprise = $1', [ent])).rowCount).toBe(0);
    await fenetre.locator('input[type=checkbox]').check();
    await cliquer(fenetre.getByRole('button', { name: 'Ranger avec les tests' }));
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => (await admin.query('select 1 from plateforme.organisation_test where entreprise = $1', [ent])).rowCount, { timeout: 10_000 }).toBe(1);
    await fermer(p);
    // Le cabinet : son menu n'a que ce geste ; rangé, sa ligne part.
    const p2 = await ouvrir(jD, `#/clients?q=${encodeURIComponent(nomCab)}`);
    await cliquer(ligne(p2, nomCab).locator('.c-menu-btn'));
    await cliquer(p2.locator('.c-menu-liste').getByRole('button', { name: /Ranger avec les organisations de test/ }));
    const f2 = p2.locator('.c-dialogue');
    await expect.poll(async () => net(await f2.innerText().catch(() => '')), { timeout: 10_000 }).toContain('sa fiche reste lisible');
    await f2.locator('textarea').fill('Cabinet créé pour essayer');
    await cliquer(f2.getByRole('button', { name: 'Ranger avec les tests' }));
    await expect.poll(() => f2.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => ligne(p2, nomCab).count(), { timeout: 15_000 }).toBe(0);
    expect((await admin.query('select 1 from plateforme.cabinet_test where cabinet = $1', [cab])).rowCount).toBe(1);
    await fermer(p2);
  }, 120_000);
});
