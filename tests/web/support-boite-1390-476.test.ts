// Le support, une boîte partagée, à la souris (1.390.476 ; docs/support.md) :
//   - prendre une demande, la confier : un clic, sans fenêtre, et la conversation le dit ;
//   - la reporter à un jour : elle quitte la file, dit quand elle revient, y revient ce jour-là, et « C'est fait » la rend au client ;
//   - un client qui attend ne se fait pas oublier : demain au plus ; urgente, on lui répond d'abord ;
//   - chercher : le mot trouvé se lit sous l'objet, closes comprises ; Échap rend la file ;
//   - répondre et clore d'un seul geste ; une réponse et une note commencées ne se mélangent pas, et attendent qu'on revienne ;
//   - qui appelle se trouve par son téléphone, et la demande se note à son nom ;
//   - à côté, ce que ce client a demandé avant ; au téléphone, la liste OU la demande, et « Précédent » rend la liste ;
//   - quand quelqu'un quitte l'équipe, on choisit qui reprend ses demandes, et la conversation comme le journal le disent ;
//   - en clair, en sombre et en langue factice, l'instrument ne trouve rien dans ce qui est neuf.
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
import { jourEtMois, plusJours } from '../../web/console/src/temps.ts';
import '../../web/console/src/textes.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('le support, une boîte partagée', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-support-boite-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36), nom = `Clinique de la Boîte ${k}`, telephone = `+216${20_000_000 + (Date.now() % 70_000_000)}`;
  let amira = { id: '', jeton: '' }, nour = amira, ent = '', ines = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const inscrire = async (email: string, nomComplet: string) => {
    await api('POST', '/inscription', undefined, { email, nom: nomComplet, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    return { jeton, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0]?.id) };
  };
  const membre = async (nomComplet: string, role: 'direction' | 'support') => {
    const email = `boite-${nomComplet.split(' ')[0]?.toLowerCase()}-${k}@exemple.tn`, qui = await inscrire(email, nomComplet);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', qui.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai du support à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return { id: qui.id, jeton: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const ouvrir = async (jeton: string, hash: string, o: { largeur?: number; theme?: 'clair' | 'sombre'; factice?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${hash}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  // Une demande de la cliente, écrite il y a `heures` heures ; `repondue`, notre mot est le dernier.
  const demande = async (sujet: string, heures: number, o: { repondue?: boolean; texte?: string; urgente?: boolean; close?: boolean; suivie?: string } = {}) => {
    const le = new Date(Date.now() - heures * 3_600_000);
    const id = String((await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite, suivie_par, close_le, close_cote, close_par, close_motif)
      values ($1, $2, 'application', $3, $4, $5, $6, $7, $8, $9, $10) returning id`, [ent, ines, `${sujet} ${k}`, le, o.urgente ? 'urgente' : 'normale', o.suivie ?? null, ...(o.close ? [new Date(le.getTime() + 7_200_000), 'equipe', nour.id, 'réglé'] : [null, null, null, null])])).rows[0].id);
    const ecrire = (cote: string, texte: string, quand: Date) => admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, $2, $3, $4, $5)', [id, cote, cote === 'client' ? ines : nour.id, texte, quand]);
    await ecrire('client', o.texte ?? 'Bonjour, vous pouvez m\'aider ?', le);
    if (o.repondue) await ecrire('equipe', 'Je regarde et je vous rappelle.', new Date(le.getTime() + 60_000));
    return id;
  };
  const texte = (p: Page, s: string) => p.locator(s).innerText().then(net).catch(() => '');
  const objet = (p: Page) => texte(p, '#sp-fil-titre');
  const lue = (p: Page, sujet: string) => expect.poll(() => objet(p), { timeout: 20_000 }).toBe(`${sujet} ${k}`);
  const bande = (p: Page) => texte(p, '.c-sp-bande');
  const toast = (p: Page) => texte(p, '#c-toast');
  const faits = (p: Page) => p.locator('.c-sp-fait').allInnerTexts().then((x) => x.map(net));
  const vue = (p: Page, n: string) => p.locator('.c-sp-liste-tete .c-pilule').filter({ hasText: n });
  const ligne = (p: Page, sujet: string) => p.locator('.c-sp-ticket').filter({ hasText: `${sujet} ${k}` });
  const menu = (p: Page) => p.locator('.c-menu-liste');
  const choisir = async (p: Page, n: string | RegExp) => { await menu(p).waitFor(); await cliquer(menu(p).locator('button').filter({ hasText: n })); };
  const reporter = (p: Page) => p.getByRole('button', { name: /^Reporter : S-\d{4}$/ });
  const reponse = (p: Page) => p.locator('.c-sp-repondre textarea');

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    amira = await membre('Amira Matin', 'direction');
    nour = await membre('Nour Ayari', 'support');
    const proprietaire = await inscrire(`boite-ines-${k}@exemple.tn`, `Ines Hamdi${k}`);
    ines = proprietaire.id;
    ent = String((await api('POST', '/entreprises', proprietaire.jeton, { raisonSociale: nom, ville: 'La Marsa' })).corps.id);
    await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where id = $1', [ines, telephone]);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('prendre, confier : un clic et pas de fenêtre ; la conversation, la ligne et « À moi » le disent aussitôt', async () => {
    const id = await demande('Le cachet est flou', 3);
    const p = await ouvrir(nour.jeton, `#/support?demande=${id}`), qui = p.locator('.c-sp-qui');
    await lue(p, 'Le cachet est flou');
    expect(net(await qui.innerText())).toBe('À prendre');
    expect(await bande(p)).toMatch(/^Nouvelle Réponse visée (demain )?avant \d\d:\d\d, il reste (20 h \d+|21 h)( min)?\.$/);
    await cliquer(qui);
    await choisir(p, 'La prendre');
    await expect.poll(() => toast(p), { timeout: 10_000 }).toBe('Tu suis cette demande.');
    await expect.poll(() => qui.innerText().then(net), { timeout: 10_000 }).toMatch(/Suivie par toi$/);
    await expect.poll(() => faits(p), { timeout: 10_000 }).toEqual([expect.stringMatching(/^Nour suit la demande, à \d\d:\d\d$/)]);
    await cliquer(vue(p, 'À moi'));
    await expect.poll(() => ligne(p, 'Le cachet est flou').count()).toBe(1);
    // À quelqu'un d'autre : elle quitte « À moi », sans quitter les yeux de qui la lit.
    await cliquer(qui);
    await choisir(p, 'Amira Matin');
    await expect.poll(() => qui.innerText().then(net), { timeout: 10_000 }).toMatch(/Suivie par Amira$/);
    await expect.poll(async () => (await faits(p)).at(-1), { timeout: 10_000 }).toMatch(/^Nour l'a confiée à Amira, à \d\d:\d\d$/);
    expect([await p.getByRole('dialog').count(), await objet(p), await ligne(p, 'Le cachet est flou').count()]).toEqual([0, `Le cachet est flou ${k}`, 1]);
    // Un autre la suit : on le lit avant d'écrire.
    expect(await texte(p, '.c-sp-un-autre')).toBe('Amira suit cette demande. Tu peux répondre quand même, ou la prendre d\'abord.');
    await fermer(p);
  }, 60_000);

  it('reportée à un jour, elle quitte la file et dit quand elle revient ; ce jour-là elle est à reprendre, et « C\'est fait » la rend au client', async () => {
    const id = await demande('Le contrat à signer', 30, { repondue: true }), dix = plusJours(aujourdhuiATunis(), 10);
    const p = await ouvrir(nour.jeton, `#/support?demande=${id}`);
    await lue(p, 'Le contrat à signer');
    expect(await bande(p)).toMatch(/^Chez le client Réponse envoyée .+, pas encore lue\.$/);
    expect(await vue(p, 'Chez le client').getAttribute('aria-pressed')).toBe('true');
    const compte = async (n: string) => Number(net(await vue(p, n).locator('.c-pilule-n').innerText()));
    const [reportees, repondre] = [await compte('Reportées'), await compte('À répondre')];
    await cliquer(reporter(p));
    await choisir(p, 'Un autre jour…');
    const f = p.getByRole('dialog');
    await f.getByLabel('Elle revient le', { exact: true }).fill(dix);
    await f.getByLabel('Un mot pour l\'équipe', { exact: true }).fill('Elle attend son comptable');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => bande(p), { timeout: 10_000 }).toBe(`Reportée au ${net(jourEtMois(dix))}, par Nour. « Elle attend son comptable » La reprendre maintenant`);
    expect([await compte('Reportées'), await compte('À répondre')]).toEqual([reportees + 1, repondre]);
    await cliquer(vue(p, 'Reportées'));
    await expect.poll(() => ligne(p, 'Le contrat à signer').locator('.c-sp-ticket-etat').innerText().then(net).catch(() => '')).toMatch(/^Reportée revient le \d+/);
    // Au pied de la file, quand elles reviennent.
    await cliquer(vue(p, 'À répondre'));
    await expect.poll(() => p.locator('.c-sp-liste .c-sp-pied').allInnerTexts().then((x) => x.map(net).join(' '))).toContain('Les demandes reportées reviennent ici le jour choisi');
    // Son jour arrive : dans la file, avec le mot qu'on s'était laissé, sans attendre que le client réécrive.
    await admin.query('update plateforme.demande_support set reportee_au = $2 where id = $1', [id, aujourdhuiATunis()]);
    await p.reload();
    await expect.poll(() => ligne(p, 'Le contrat à signer').locator('.c-sp-ticket-etat').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toBe('À reprendre c\'est son jour');
    await cliquer(ligne(p, 'Le contrat à signer'));
    await expect.poll(() => bande(p), { timeout: 10_000 }).toBe(`À reprendre reportée au ${net(jourEtMois(aujourdhuiATunis()))}, par Nour. « Elle attend son comptable » C'est fait`);
    await cliquer(p.locator('.c-sp-bande button'));
    await expect.poll(() => bande(p), { timeout: 10_000 }).toMatch(/^Chez le client /);
    await expect.poll(async () => (await faits(p)).at(-1)).toMatch(/^Nour l'a reprise, à \d\d:\d\d$/);
    await fermer(p);
  }, 90_000);

  it('un client qui attend ne se fait pas oublier : à demain au plus ; urgente et sans réponse, on ne propose pas de la reporter', async () => {
    const attend = await demande('La TVA de novembre', 5), urgente = await demande('La caisse est arrêtée', 0.5, { urgente: true });
    const p = await ouvrir(nour.jeton, `#/support?demande=${attend}`);
    await lue(p, 'La TVA de novembre');
    await cliquer(reporter(p));
    await menu(p).waitFor();
    expect((await menu(p).locator('button').allInnerTexts()).map((x) => net(x).split(' ')[0])).toEqual(['Demain']);
    expect(net(await menu(p).innerText())).toContain('Ce qui attend maintenant se reporte à demain au plus.');
    await choisir(p, 'Demain');
    await expect.poll(() => toast(p), { timeout: 10_000 }).toBe('Reportée, elle reviendra demain.');
    await cliquer(ligne(p, 'La caisse est arrêtée'));
    await lue(p, 'La caisse est arrêtée');
    expect(await bande(p)).toMatch(/^Urgente Réponse visée (demain )?avant \d\d:\d\d, il reste 1 h( \d+)?( min)?\.$/);
    expect([await reporter(p).count(), await p.evaluate(() => location.hash)]).toEqual([0, `#/support?demande=${urgente}`]);
    await fermer(p);
  }, 60_000);

  it('chercher : le mot trouvé se lit sous l\'objet, closes comprises ; un numéro mène à la sienne ; Échap rend la file', async () => {
    const id = await demande('Étiquettes blanches', 400, { close: true, texte: `Depuis hier le rouleau de l'imprimante Épson${k} sort à l'envers, et rien ne s'imprime.` });
    const numero = Number((await admin.query('select numero from plateforme.demande_support where id = $1', [id])).rows[0].numero);
    const p = await ouvrir(nour.jeton, '#/support'), champ = p.locator('.c-sp-chercher input'), titre = () => texte(p, '.c-sp-tete h1');
    await expect.poll(titre, { timeout: 20_000 }).toMatch(/^À répondre \d+$/);
    await champ.fill(`epson${k}`);
    await expect.poll(titre, { timeout: 10_000 }).toBe('Résultats 1');
    const l = ligne(p, 'Étiquettes blanches');
    expect(net(await l.locator('.c-sp-ticket-mot').innerText())).toMatch(new RegExp(`^… .*l'imprimante Épson${k} sort à l'envers`));
    expect([net(await l.locator('mark').innerText()), net(await l.locator('.c-sp-ticket-etat').innerText())]).toEqual([`Épson${k}`, expect.stringMatching(/^Close le \d+/)]);
    // Aucune vue n'est la sienne : aucune ne reste allumée.
    expect(await p.locator('.c-sp-liste-tete .c-pilule[aria-pressed="true"]').count()).toBe(0);
    await cliquer(l);
    await lue(p, 'Étiquettes blanches');
    await champ.press('Escape');
    await expect.poll(() => champ.inputValue()).toBe('');
    await expect.poll(titre).toMatch(/^(À répondre|Closes) \d+$/);
    expect(await champ.evaluate((x) => x === document.activeElement)).toBe(true);
    await champ.fill(`S-${String(numero).padStart(4, '0')}`);
    await expect.poll(() => ligne(p, 'Étiquettes blanches').count(), { timeout: 10_000 }).toBe(1);
    await champ.fill(`rien-de-tel-${k}`);
    await expect.poll(titre, { timeout: 10_000 }).toBe('Résultats 0');
    await fermer(p);
  }, 60_000);

  it('une réponse et une note commencées ne se mélangent pas, et attendent qu\'on revienne ; répondre et clore se fait d\'un seul geste', async () => {
    const id = await demande('Le numéro de série', 2), autre = await demande('Une remise', 4);
    const p = await ouvrir(nour.jeton, `#/support?demande=${id}`), onglet = (n: string) => p.locator('.c-sp-onglets button').filter({ hasText: n });
    await lue(p, 'Le numéro de série');
    await reponse(p).fill('Bonjour Ines, il s\'écrit sur la ligne.');
    await cliquer(onglet('Note pour l\'équipe'));
    expect(await reponse(p).inputValue()).toBe('');
    await reponse(p).fill('Vu : son article n\'est pas suivi');
    await cliquer(ligne(p, 'Une remise'));
    await lue(p, 'Une remise');
    expect(await reponse(p).inputValue()).toBe('');
    await cliquer(ligne(p, 'Le numéro de série'));
    await lue(p, 'Le numéro de série');
    // On retrouve l'onglet qu'on tenait, et chacun ce qu'on y avait écrit.
    expect([await onglet('Note pour l\'équipe').getAttribute('aria-pressed'), await reponse(p).inputValue()]).toEqual(['true', 'Vu : son article n\'est pas suivi']);
    await cliquer(p.locator('.c-sp-repondre-pied button[type="submit"]'));
    const note = p.locator('.c-sp-msg-note');
    await expect.poll(() => note.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Nour, aujourd'hui, \d\d:\d\d, vu par l'équipe seulement Vu : son article n'est pas suivi$/);
    expect(await reponse(p).inputValue()).toBe('Bonjour Ines, il s\'écrit sur la ligne.');
    // La cliente, elle, ne lit que la réponse.
    await p.locator('.c-sp-ensuite select').selectOption('clore');
    await reponse(p).press('Control+Enter');
    await expect.poll(() => bande(p), { timeout: 10_000 }).toMatch(/^Close Aujourd'hui à \d\d:\d\d, par Nour\. « réglée avec cette réponse »$|^Close À \d\d:\d\d, par Nour\. « réglée avec cette réponse »$/);
    expect([await reponse(p).count(), net(await p.locator('.c-sp-close').innerText())]).toEqual([0, expect.stringMatching(/Rouvrir…$/)]);
    const messages = (await admin.query('select cote, texte from plateforme.message_support where demande = $1 order by ecrit_le, id', [id])).rows;
    expect(messages.map((m) => m.texte)).toEqual(['Bonjour, vous pouvez m\'aider ?', 'Bonjour Ines, il s\'écrit sur la ligne.']);
    expect((await admin.query('select close_le is not null close from plateforme.demande_support where id = any($1) order by ouverte_le', [[id, autre]])).rows.map((x) => x.close)).toEqual([false, true]);
    await fermer(p);
  }, 90_000);

  it('qui appelle se trouve par son téléphone : son nom et « Au téléphone » sont déjà choisis, et la demande notée s\'ouvre', async () => {
    // Un vendeur de la clinique appelle : la propriétaire est en tête de la liste, c'est lui qui se choisit.
    const yacine = await inscrire(`boite-yacine-${k}@exemple.tn`, `Yacine Romdhane${k}`), sien = `+216${20_000_000 + ((Date.now() + 35_000_000) % 70_000_000)}`;
    await admin.query('insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, array[\'commercial\'])', [yacine.id, ent]);
    await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where id = $1', [yacine.id, sien]);
    const p = await ouvrir(nour.jeton, '#/support');
    await cliquer(p.locator('.c-sp-plus'));
    const f = p.getByRole('dialog');
    await f.locator('input').fill(sien.slice(4));
    await expect.poll(() => f.locator('.c-sp-choisir li').first().innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain(nom);
    expect(net(await f.locator('.c-sp-choisir li').first().innerText())).toContain(`Yacine Romdhane${k}`);
    await cliquer(f.locator('.c-sp-choisir button').first());
    const listes = f.locator('select');
    await expect.poll(() => listes.count(), { timeout: 10_000 }).toBe(2);
    const choisi = (n: number) => listes.nth(n).evaluate((x) => (x as HTMLSelectElement).selectedOptions[0]?.textContent ?? '').then(net);
    expect([await choisi(0), await choisi(1)]).toEqual([`Yacine Romdhane${k} (Commercial)`, 'Au téléphone']);
    await f.getByLabel('Le sujet', { exact: true }).fill(`Son mot de passe ${k}`);
    await f.locator('textarea').fill('Elle ne retrouve plus son mot de passe.');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await lue(p, 'Son mot de passe');
    expect(await texte(p, '.c-sp-fil-sous')).toContain('au téléphone, notée par Nour');
    await fermer(p);
  }, 60_000);

  it('à côté de la conversation : où en est ce client, le mot de l\'équipe, et ce qu\'il a demandé avant, qui s\'ouvre d\'un clic', async () => {
    const id = await demande('La dernière question', 0.1), avant = await demande('Celle d\'avant', 0.2, { repondue: true });
    await api('POST', `/console/entreprises/${ent}/epingle`, nour.jeton, { texte: 'Appeler après 14 h.' });
    const p = await ouvrir(nour.jeton, `#/support?demande=${id}`), cote = p.locator('.c-sp-cote');
    await lue(p, 'La dernière question');
    expect(net(await cote.locator('.c-sp-personne').innerText())).toMatch(new RegExp(`^Propriétaire \\d\\d \\d{3} \\d{3} boite-ines-${k}@exemple\\.tn (Écrite .+ )?Appeler après 14 h\\.$`));
    expect(net(await cote.innerText())).toContain('Où en est ce client Abonnement Essai');
    const siennes = cote.locator('.c-sp-avant li'), celle = siennes.filter({ hasText: `Celle d'avant ${k}` });
    expect(await siennes.count()).toBe(3);
    expect(net(await celle.innerText())).toMatch(new RegExp(`^S-\\d{4} Celle d'avant ${k} Encore ouverte, écrite `));
    await cliquer(celle.locator('a'));
    await lue(p, 'Celle d\'avant');
    // Sa vue la suit : elle est chez le client, l'adresse le dit.
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/support?demande=${avant}&vue=client`);
    // Lue par la cliente : on n'a plus à se demander si elle a vu notre réponse.
    await admin.query('update plateforme.demande_support set lu_le = now() where id = $1', [avant]);
    await p.reload();
    await expect.poll(() => bande(p), { timeout: 20_000 }).toMatch(/^Chez le client Réponse envoyée .+, lue\.$/);
    await fermer(p);
  }, 60_000);

  it('au téléphone, la liste ou la demande, jamais les deux ; « Les demandes » et « Précédent » rendent la liste, sans rien perdre de ce qu\'on écrivait', async () => {
    await demande('Depuis mon téléphone', 6);
    const p = await ouvrir(nour.jeton, '#/support', { largeur: 390 }), liste = p.locator('.c-sp-liste'), fil = p.locator('#sp-fil');
    await expect.poll(() => ligne(p, 'Depuis mon téléphone').count(), { timeout: 20_000 }).toBe(1);
    expect([await liste.isVisible(), await fil.count()]).toEqual([true, 0]);
    await cliquer(ligne(p, 'Depuis mon téléphone'));
    await lue(p, 'Depuis mon téléphone');
    expect([await liste.isVisible(), await fil.isVisible(), await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)]).toEqual([false, true, true]);
    await reponse(p).fill('Bonjour Ines,');
    await p.goBack();
    await expect.poll(() => liste.isVisible(), { timeout: 10_000 }).toBe(true);
    expect([await fil.count(), await p.evaluate(() => location.hash)]).toEqual([0, '#/support']);
    await cliquer(ligne(p, 'Depuis mon téléphone'));
    await lue(p, 'Depuis mon téléphone');
    expect(await reponse(p).inputValue()).toBe('Bonjour Ines,');
    await cliquer(p.locator('.c-sp-retour'));
    await expect.poll(() => liste.isVisible(), { timeout: 10_000 }).toBe(true);
    await fermer(p);
  }, 60_000);

  it('un lien suivi à l\'instant où une page finit de se poser est suivi : la page n\'écrit pas son adresse par-dessus', async () => {
    const [une, deux, trois] = [await demande('Première visite', 3), await demande('Deuxième visite', 3), await demande('Troisième visite', 3)];
    const p = await ouvrir(nour.jeton, `#/support?demande=${trois}`);
    await lue(p, 'Troisième visite');
    const cdp = await p.context().newCDPSession(p);
    // Sur une machine lente, la page écrit son adresse un moment après s'être dessinée : c'est là que le clic tombait.
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 6 });
    const perdus: number[] = [];
    for (let n = 0; n < 20; n += 1) {
      const [de, vers] = n % 2 ? [une, trois] : [deux, trois];
      await p.evaluate((h) => { location.hash = `#/support?demande=${h}`; }, de);
      await p.waitForFunction((t) => document.querySelector<HTMLElement>('.c-sp-fil')?.innerText.includes(t), n % 2 ? 'Première visite' : 'Deuxième visite', { polling: 1 });
      if (n % 5) await p.waitForTimeout((n % 5) * 3);
      await p.evaluate((h) => { location.hash = `#/support?demande=${h}`; }, vers);
      const la = await p.waitForFunction(() => document.querySelector<HTMLElement>('#sp-fil-titre')?.innerText.includes('Troisième visite'), undefined, { timeout: 4_000 }).then(() => true, () => false);
      if (la) continue;
      perdus.push(n);
      await p.goto(`${serveur.adresse}/console/#/support?demande=${trois}`);
      await p.reload();
      await lue(p, 'Troisième visite');
    }
    expect(perdus).toEqual([]);
    await fermer(p);
  }, 150_000);

  it('quelqu\'un quitte l\'équipe : on choisit qui reprend ses demandes avant de le retirer ; la conversation et le journal le disent', async () => {
    const karim = await membre(`Karim Sassi${k}`, 'support');
    const une = await demande('Suivie par Karim', 2, { suivie: karim.id }), deux = await demande('Suivie aussi par Karim', 3, { suivie: karim.id });
    const p = await ouvrir(amira.jeton, '#/equipe'), rangee = p.locator('.c-eq-membres tr').filter({ hasText: `Karim Sassi${k}` }), f = p.getByRole('dialog');
    await expect.poll(() => rangee.count(), { timeout: 20_000 }).toBe(1);
    const geste = async (n: string | RegExp) => { await cliquer(rangee.locator('.c-eq-menu button').first()); await choisir(p, n); await f.waitFor(); };
    const repreneur = f.locator('select').last(), options = () => repreneur.locator('option').allInnerTexts().then((x) => x.map(net));
    // Un rôle qui répond toujours aux clients garde ses demandes ; la technique, non.
    await geste('Changer le rôle');
    await f.locator('select').first().selectOption('direction');
    expect(await f.locator('select').count()).toBe(1);
    await f.locator('select').first().selectOption('technique');
    await expect.poll(() => f.locator('select').count()).toBe(2);
    expect(net(await f.innerText())).toContain('La technique ne lit pas les demandes des clients.');
    await cliquer(f.getByRole('button', { name: 'Annuler', exact: true }));
    await geste(/^\s*Retirer/);
    expect((await f.locator('label').allInnerTexts()).map(net)).toContain('Qui reprend ses 2 demandes de support ouvertes');
    // Toi d'abord, l'équipe qui répond ensuite, et personne en dernier ; jamais lui, jamais la technique.
    const o = await options();
    expect([o[0], o.at(-1), o.includes('Nour Ayari'), o.some((x) => x.includes(`Karim Sassi${k}`))]).toEqual(['Amira Matin (toi)', 'Personne', true, false]);
    await repreneur.selectOption(nour.id);
    await f.locator('textarea').fill(`Fin de mission ${k}`);
    await cliquer(f.locator('.c-dialogue-pied .c-btn-danger'));
    await expect.poll(() => toast(p), { timeout: 10_000 }).toBe('C\'est fait : la personne est retirée de l\'équipe. Ses 2 demandes ouvertes passent à Nour Ayari.');
    expect((await admin.query('select suivie_par from plateforme.demande_support where id = any($1)', [[une, deux]])).rows).toEqual([{ suivie_par: nour.id }, { suivie_par: nour.id }]);
    // La conversation dit qui la suit ; pourquoi il est parti, c'est au journal, que la direction lit.
    await p.goto(`${serveur.adresse}/console/#/support?demande=${une}`);
    await lue(p, 'Suivie par Karim');
    expect((await faits(p)).at(-1)).toMatch(/^Amira l'a confiée à Nour : Karim ne la suit plus, à \d\d:\d\d$/);
    expect(net(await p.locator('#sp-fil').innerText())).not.toContain('Fin de mission');
    await p.goto(`${serveur.adresse}/console/#/journal`);
    const auJournal = p.locator('tr').filter({ hasText: 'Demandes changées de main' }).filter({ hasText: `Fin de mission ${k}` });
    await expect.poll(() => auJournal.locator('.c-jr-change').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/^S-\d{4} S-\d{4} À Nour Ayari$/);
    expect(await auJournal.locator('.c-jr-refs a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))).toEqual([une, deux].map((x) => `#/support?demande=${x}`));
    await fermer(p);
  }, 90_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien dans la boîte partagée ; en langue factice, tout vient du catalogue', async () => {
    const lina = await membre(`Lina Chaabane${k}`, 'support');
    const a = await demande('À reprendre', 30, { repondue: true, suivie: lina.id }), b = await demande('Reportée', 30, { repondue: true }), c = await demande('Close', 60, { close: true });
    for (const [id, au] of [[a, aujourdhuiATunis()], [b, plusJours(aujourdhuiATunis(), 5)]] as const) {
      await admin.query('update plateforme.demande_support set reportee_au = $2, reportee_le = now(), reportee_par = $3, reportee_motif = \'elle attend son comptable\' where id = $1', [id, au, nour.id]);
    }
    const pret = async (p: Page) => { await p.locator('#sp-fil-titre').waitFor({ timeout: 20_000 }); await p.locator('.c-sp-messages li').first().waitFor(); };
    const equipe = async (p: Page, rang: number) => {
      await p.locator('.c-eq-membres tbody tr').first().waitFor({ timeout: 20_000 });
      await cliquer(p.locator('.c-eq-membres tr').filter({ hasText: `Lina Chaabane${k}` }).locator('.c-eq-menu button').first());
      await menu(p).waitFor();
      await cliquer(rang < 0 ? menu(p).locator('button').last() : menu(p).locator('button').nth(rang));
      await p.getByRole('dialog').waitFor();
    };
    const ECRANS: EcranConsole[] = [
      { nom: 'boite-a-reprendre', hash: `#/support?demande=${a}`, geste: pret },
      { nom: 'boite-reportee', hash: `#/support?demande=${b}`, geste: pret },
      { nom: 'boite-close', hash: `#/support?demande=${c}`, geste: pret },
      { nom: 'boite-reporter', hash: `#/support?demande=${b}`, geste: async (p) => { await pret(p); await cliquer(p.locator('.c-sp-suivi .c-btn[aria-expanded]').nth(1)); await menu(p).waitFor(); } },
      { nom: 'boite-qui', hash: `#/support?demande=${a}`, geste: async (p) => { await pret(p); await cliquer(p.locator('.c-sp-qui')); await menu(p).waitFor(); } },
      { nom: 'equipe-retirer-releve', hash: '#/equipe', geste: async (p) => { await equipe(p, -1); await p.getByRole('dialog').locator('select').waitFor(); } },
      { nom: 'journal-releve', hash: '#/journal', geste: async (p) => { await p.locator('.c-jr-refs').first().waitFor({ timeout: 20_000 }); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(amira.jeton, e.hash, o), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
