// L'accueil du matin et le cadre de la console, à la souris, au clavier et au téléphone (1.390.473 ; docs/console.md) :
//   - une ligne se reporte et se confie sans quitter l'accueil ; reportée, elle attend à part et se remet ;
//   - écrire à un client s'ouvre ici même, avec un message qui dit vrai : un essai fini n'est pas « en fin d'essai » ;
//   - au clavier : les flèches, Entrée, R et C ; jamais dans une saisie ni sous une fenêtre ;
//   - seul dans l'équipe, rien à confier : ni le geste, ni sa touche ;
//   - le menu déplie la rubrique où l'on est, la recherche et l'état du service sont en haut de chaque page ;
//   - au téléphone, une ligne se lit et se touche en entier.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('l\'accueil du matin, dans le nouveau cadre', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-accueil-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36);
  const noms = { neuve: `Menuiserie Neuve ${k}`, finie: `Meubles Finis ${k}`, urgente: `Clinique Pressée ${k}` };
  let jD = '', jS = '', idS = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `accueil-${role}-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de l\'accueil à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    const c = await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) });
    return { jeton: String(c.corps.jeton), id: String((await api('GET', '/moi', jeton)).corps.id) };
  };
  const ouvrir = async (jeton: string, o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; avant?: (p: Page) => Promise<void> } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await o.avant?.(p);
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/'}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const ligne = (p: Page, nom: string) => p.locator('.c-au-ligne', { hasText: nom });
  const choix = (p: Page, nom: string) => p.locator('.c-menu-liste button', { hasText: nom });
  // Ce que le menu compte à côté d'« Aujourd'hui » : les lignes de la liste, les reportées n'y sont plus.
  const compte = (p: Page) => p.locator('.c-nav a[href="#/"] .c-nav-compte').first().evaluate((x) => Number(/\d+/.exec(x.textContent ?? '')?.[0] ?? 0));

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = (await membre('Amira Matin', 'direction')).jeton;
    ({ jeton: jS, id: idS } = await membre('Sami Soutien', 'support'));
    const email = `accueil-cliente-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Khaled Ouni', motDePasse: MDP });
    const jC = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const id: Record<string, string> = {};
    for (const [cle, raisonSociale] of Object.entries(noms)) id[cle] = String((await api('POST', '/entreprises', jC, { raisonSociale })).corps.id);
    // L'une finit son essai après-demain sans avoir rien créé ; l'autre l'a fini il y a trois jours ; la troisième a une demande urgente.
    const jour = `(now() at time zone 'Africa/Tunis')::date`;
    await admin.query(`update plateforme.abonnement set essai_jusqu_au = ${jour} + 2 where entreprise = $1`, [id.neuve]);
    await admin.query(`update plateforme.abonnement set essai_jusqu_au = ${jour} - 3 where entreprise = $1`, [id.finie]);
    const d = (await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite) select $1, m.utilisateur, 'application', 'La caisse est arrêtée', now(), 'urgente' from socle.membre m where m.entreprise = $1 returning id, demandeur`, [id.urgente])).rows[0];
    await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, \'client\', $2, \'Bonjour\', now())', [d.id, d.demandeur]);
  }, 180_000);
  afterAll(async () => {
    await admin.query('delete from plateforme.console_tache');
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  // Chaque essai part d'une liste où rien n'est reporté ni confié : l'un ne laisse rien au suivant. (1.390.480) Une demande de support reportée par un autre fichier (la
  // base est partagée) se lit aussi dans « Reportées » : elle revient d'abord dans la file.
  beforeEach(async () => {
    await admin.query('delete from plateforme.console_tache');
    await admin.query('update plateforme.demande_support set reportee_au = null, reportee_le = null, reportee_par = null, reportee_motif = null where reportee_au is not null');
  });

  it('une ligne se reporte sans quitter l\'accueil : elle attend dans « Reportées », et se remet ; une date trop loin se refuse', async () => {
    const p = await ouvrir(jS), neuve = ligne(p, noms.neuve);
    await neuve.waitFor({ timeout: 20_000 });
    // Ce qui empêche quelqu'un de travailler est en tête, et ne se reporte pas : pas d'horloge.
    expect(net(await p.locator('.c-au-groupe', { has: ligne(p, noms.urgente) }).locator('h2').innerText())).toMatch(/^Maintenant \d+$/);
    expect(await ligne(p, noms.urgente).locator('.c-au-report button').count()).toBe(0);
    expect(net(await neuve.locator('.c-au-ou').innerText())).toMatch(/^Fin de l'essai /);
    const avant = await p.locator('.c-au-ligne').count();
    expect(await compte(p)).toBe(avant);
    await cliquer(neuve.locator('.c-au-horloge'));
    // Dans l'ordre du calendrier : le samedi, « lundi prochain » vient avant « dans 3 jours » ; le vendredi et le dimanche, lundi est déjà l'un des deux autres.
    const semaine = new Date(`${new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' })}T00:00:00Z`).getUTCDay();
    const jours = [...new Map([[(8 - semaine) % 7 || 7, 'Lundi prochain'], [1, 'Demain'], [3, 'Dans 3 jours']])].sort(([a], [b]) => a - b).map(([, nom]) => nom);
    expect((await p.locator('.c-menu-liste button b').allInnerTexts()).map(net)).toEqual([...jours, 'Un autre jour…']);
    await cliquer(choix(p, 'Demain'));
    await expect.poll(() => neuve.count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => compte(p)).toBe(avant - 1);
    await cliquer(p.locator('.c-pilule', { hasText: 'Reportées' }));
    expect(net(await neuve.locator('.c-au-ou').innerText())).toBe('Revient demain');
    // Un autre jour : trente au plus ; au-delà, la case le dit et rien ne part.
    await cliquer(neuve.locator('.c-au-horloge'));
    await cliquer(choix(p, 'Un autre jour…'));
    const f = p.getByRole('dialog');
    await f.locator('input[type=date]').fill('2099-01-01');
    await cliquer(f.getByRole('button', { name: 'Reporter', exact: true }));
    await expect.poll(() => f.locator('.c-alerte').innerText().then(net).catch(() => '')).toMatch(/^Choisis un jour après aujourd'hui, au plus tard le /);
    await expect.poll(() => f.locator('.c-champ-faute input[type=date]').count()).toBe(1);
    await p.keyboard.press('Escape');
    await cliquer(p.locator('.c-dialogue-question .c-btn:not(.c-btn-principal)'));
    await expect.poll(() => f.count()).toBe(0);
    await cliquer(neuve.getByRole('button', { name: 'Remettre', exact: true }));
    // La dernière reportée partie, le filtre rend la main à « Tout » : jamais une liste vide sous un filtre qui n'existe plus.
    await expect.poll(() => p.locator('.c-au-ligne').count(), { timeout: 15_000 }).toBe(avant);
    expect([await neuve.count(), await p.locator('.c-pilule', { hasText: 'Reportées' }).count(), await compte(p)]).toEqual([1, 0, avant]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('confiée, elle porte un visage et se retrouve dans « À moi » de cette personne ; la direction voit qui fait quoi', async () => {
    const p = await ouvrir(jD), finie = ligne(p, noms.finie);
    await finie.waitFor({ timeout: 20_000 });
    await cliquer(finie.locator('.c-au-qui button'));
    await cliquer(choix(p, 'Sami Soutien'));
    await expect.poll(() => finie.locator('.c-au-qui button').getAttribute('title'), { timeout: 15_000 }).toBe('Confiée à Sami Soutien');
    expect(net(await finie.locator('.c-au-visage').innerText())).toBe('SS');
    const sami = p.locator('.c-au-equipe li', { hasText: 'Sami Soutien' });
    expect(net(await sami.innerText())).toMatch(/Une ligne à régler/);
    // Le même visage, de la même couleur, des deux côtés.
    const teinte = (c: string | null) => /c-au-teinte-\d/.exec(c ?? '')?.[0];
    expect(teinte(await finie.locator('.c-au-visage').getAttribute('class'))).toBe(teinte(await sami.locator('.c-au-visage').getAttribute('class')));
    await fermer(p);
    const s = await ouvrir(jS);
    await cliquer(s.locator('.c-pilule', { hasText: 'À moi' }));
    expect((await s.locator('.c-au-ligne .c-ligne-titre').allInnerTexts()).map(net)).toEqual([noms.finie]);
    await cliquer(s.locator('.c-au-qui button'));
    await cliquer(choix(s, 'À personne'));
    await expect.poll(() => s.locator('.c-pilule', { hasText: 'À moi' }).count(), { timeout: 15_000 }).toBe(0);
    expect((await admin.query('select confiee_a from plateforme.console_tache where confiee_a = $1', [idS])).rows).toEqual([]);
    await fermer(s);
  }, 90_000);

  // (1.390.480) Vu la nuit du 29/12 sur GitHub : trente collègues, et « Confier à » dépassait de l'écran sans pouvoir défiler.
  it('une équipe plus haute que l\'écran : « Confier à » reste dans la fenêtre, et ses derniers noms s\'atteignent à la molette comme aux flèches', async () => {
    const equipe = (await admin.query<{ id: string }>(`insert into socle.utilisateur (email, nom) select 'rang-' || n || '-${k}@exemple.tn', 'Zohra Rang ' || lpad(n::text, 2, '0') || ' ${k}' from generate_series(1, 30) n returning id`)).rows.map((x) => x.id);
    await admin.query(`insert into plateforme.equipe (utilisateur, role) select u, 'support' from unnest($1::uuid[]) u`, [equipe]);
    const p = await ouvrir(jD), finie = ligne(p, noms.finie), menu = p.locator('.c-menu-liste'), dernier = menu.locator('button').last();
    const dans = () => menu.evaluate((m) => { const r = m.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight && m.scrollHeight > m.clientHeight; });
    const vu = () => dernier.evaluate((b) => { const r = b.getBoundingClientRect(), m = (b.closest('.c-menu-liste') as HTMLElement).getBoundingClientRect(); return r.top >= m.top && r.bottom <= m.bottom; });
    await finie.waitFor({ timeout: 20_000 });
    await cliquer(finie.locator('.c-au-qui button'));
    await expect.poll(dans).toBe(true);
    const page = await p.evaluate(() => window.scrollY);
    // Aux flèches : « Fin » mène au dernier nom, « Début » ramène au premier, et la page derrière n'a pas bougé.
    await p.keyboard.press('End');
    expect([await vu(), await dernier.evaluate((b) => b === document.activeElement)]).toEqual([true, true]);
    await p.keyboard.press('Home');
    expect([await vu(), await menu.evaluate((m) => m.scrollTop < 12)]).toEqual([false, true]);
    // À la molette, puis au clic.
    await menu.hover();
    await p.mouse.wheel(0, 4000);
    await expect.poll(vu).toBe(true);
    expect(await p.evaluate(() => window.scrollY)).toBe(page);
    const nom = net(await dernier.locator('b').innerText());
    await cliquer(dernier);
    await expect.poll(async () => net(await finie.locator('.c-au-qui button').getAttribute('title') ?? ''), { timeout: 15_000 }).toBe(`Confiée à ${nom}`);
    await admin.query('delete from plateforme.console_tache');
    await admin.query('update plateforme.equipe set actif = false, retire_le = now() where utilisateur = any($1)', [equipe]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('écrire à un client s\'ouvre sur l\'accueil, et son message dit vrai : son essai est fini, il ne « touche pas à sa fin »', async () => {
    const p = await ouvrir(jS), finie = ligne(p, noms.finie);
    await finie.waitFor({ timeout: 20_000 });
    expect(net(await finie.innerText())).toMatch(/Essai fini le \d+(er)? \S+ sans offre payée\./);
    await cliquer(finie.getByRole('button', { name: 'Écrire', exact: true }));
    const f = p.getByRole('dialog');
    await expect.poll(() => f.locator('textarea').inputValue().catch(() => ''), { timeout: 15_000 }).toMatch(/^Bonjour Khaled,\n\nTon essai de SkanFact est fini\./);
    expect(net(await f.locator('.c-dialogue-tete').innerText())).toContain(noms.finie);
    expect(await p.evaluate(() => location.hash)).toBe('#/');
    await fermer(p);
  }, 60_000);

  it('au clavier : les flèches passent d\'une ligne à l\'autre, R reporte, C confie, Entrée fait le geste ; rien dans la recherche', async () => {
    const p = await ouvrir(jS);
    await p.locator('.c-au-ligne').first().waitFor({ timeout: 20_000 });
    const ici = () => p.locator('.c-au-ici .c-ligne-titre').innerText().then(net), titres = (await p.locator('.c-au-ligne .c-ligne-titre').allInnerTexts()).map(net);
    expect(await ici()).toBe(titres[0]);
    await p.keyboard.press('ArrowDown');
    expect(await p.evaluate(() => document.activeElement?.closest('li')?.classList.contains('c-au-ici'))).toBe(true);
    const vers = titres.indexOf(noms.neuve);
    for (let i = 0; i < vers; i++) await p.keyboard.press('ArrowDown');
    expect(await ici()).toBe(noms.neuve);
    // Le bouton principal suit la ligne où l'on est : un seul, toujours.
    expect(await p.locator('.c-au-fil .c-btn-principal').count()).toBe(1);
    expect(await ligne(p, noms.neuve).locator('.c-btn-principal').count()).toBe(1);
    await p.keyboard.press('r');
    await expect.poll(() => choix(p, 'Demain').count()).toBe(1);
    await p.keyboard.press('Escape');
    await p.keyboard.press('c');
    await expect.poll(() => choix(p, 'À moi').count()).toBe(1);
    await p.keyboard.press('Escape');
    await p.keyboard.press('ArrowUp'); await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.getByRole('dialog').count(), { timeout: 15_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.getByRole('dialog').count()).toBe(0);
    // Dans la recherche, « r » s'écrit : aucun menu ne s'ouvre.
    await p.keyboard.press('Control+k');
    await p.keyboard.type('rc');
    expect(await p.locator('.c-haut input[type=search]').inputValue()).toBe('rc');
    expect(await p.locator('.c-menu-liste').count()).toBe(0);
    await fermer(p);
  }, 90_000);

  it('seul dans l\'équipe : rien à confier, ni le geste, ni sa touche, ni la carte de l\'équipe', async () => {
    const p = await ouvrir(jS, { avant: async (q) => { await q.route('**/v1/console/accueil', async (r) => { const rep = await r.fetch(), j = await rep.json() as { equipe: { id: string }[] }; j.equipe = j.equipe.filter((m) => m.id === idS); await r.fulfill({ response: rep, json: j }); }); } });
    await ligne(p, noms.neuve).waitFor({ timeout: 20_000 });
    expect([await p.locator('.c-au-qui').count(), await p.locator('#cote-equipe').count(), net(await p.locator('.c-au-touches').innerText())]).toEqual([0, 0, '↑↓Changer de ligne EntréeFaire le geste RReporter']);
    await fermer(p);
  }, 60_000);

  it('le cadre : la rubrique où l\'on est se déplie, la recherche et l\'état du service suivent ; le support lit une panne sans porte qui se refermerait', async () => {
    const t = Date.now(), demi = Array.from({ length: 48 }, (_, i) => ({ debut: new Date(t - (47 - i) * 1_800_000).toISOString(), etat: i === 40 ? 'coupure' : i > 45 ? 'perturbe' : i < 3 ? 'nonmesure' : 'bon' }));
    const pouls = (premier: boolean) => async (q: Page) => { await q.route('**/v1/console/pouls', (r) => r.fulfill({ json: { maintenant: new Date(t).toISOString(), demi, service: { etat: 'problemes', n: 2, graves: 1 }, premier: premier ? { titre: 'la TTN ne répond plus', depuis: new Date(t - 80 * 60_000).toISOString(), grave: true } : null, version: 'a'.repeat(40), numeros: { ['a'.repeat(40)]: '1.390.473' } } })); };
    const p = await ouvrir(jD, { hash: '#/service/travaux', avant: pouls(true) });
    await expect.poll(() => p.locator('.c-pouls-dit').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toBe('La TTN ne répond plus Et un autre · depuis 1 h 20 · version 1.390.473');
    expect(await p.locator('.c-pouls').getAttribute('href')).toBe('#/service');
    expect(await p.locator('.c-pouls-barres i').evaluateAll((l) => l.reduce<Record<string, number>>((s, x) => ({ ...s, [x.className]: (s[x.className] ?? 0) + 1 }), {}))).toEqual({ 'c-pouls-nonmesure': 3, 'c-pouls-bon': 42, 'c-pouls-coupure': 1, 'c-pouls-perturbe': 2 });
    expect(net(await p.locator('.c-lieux [aria-current="page"]').innerText())).toBe('Travaux et envois');
    expect((await p.locator('.c-lieux').count())).toBe(1);
    await cliquer(p.locator('.c-nav a', { hasText: 'Clients' }).first());
    await expect.poll(() => p.locator('.c-lieux a').allInnerTexts().then((x) => x.map(net))).toEqual(['Tous les clients', 'Cabinets', 'Arrivées de la semaine', 'Inscrits sans entreprise', 'Données personnelles']);
    // D'un lieu à l'autre de la même page, le menu suit l'adresse, et la liste repart de zéro.
    await cliquer(p.locator('.c-lieux a', { hasText: 'Cabinets' }));
    await expect.poll(() => p.locator('.c-lieux [aria-current="page"]').innerText().then(net)).toBe('Cabinets');
    await cliquer(p.locator('.c-lieux a', { hasText: 'Tous les clients' }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/clients');
    // La recherche, de n'importe quelle page.
    await p.keyboard.press('Control+k');
    await p.keyboard.type(noms.neuve);
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('h1').first().innerText().then(net).catch(() => ''), { timeout: 20_000 }).toBe(noms.neuve);
    expect(erreurs).toEqual([]);
    await fermer(p);
    const s = await ouvrir(jS, { avant: pouls(false) });
    await expect.poll(() => s.locator('.c-pouls-dit').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/^2 problèmes/);
    expect(await s.locator('a.c-pouls').count()).toBe(0);
    await fermer(s);
  }, 90_000);

  it('au téléphone : chaque ligne se lit en entier, ses gestes se touchent, et rien ne se chevauche', async () => {
    const p = await ouvrir(jS, { largeur: 390 });
    await ligne(p, noms.neuve).waitFor({ timeout: 20_000 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const faux = await p.locator('.c-au-ligne').evaluateAll((l) => l.flatMap((li) => {
      const b = (s: string) => li.querySelector(s)?.getBoundingClientRect(), nom = li.querySelector('.c-ligne-titre')?.textContent ?? '';
      const ou = b('.c-au-ou'), g = b('.c-au-gestes'), t = b('.c-ligne-texte'), out: string[] = [];
      if (ou && g && ou.width && ou.right > g.left && ou.bottom > g.top + 1 && g.bottom > ou.top + 1) out.push(`${nom} : l'état passe sous les gestes`);
      if (t && g && t.bottom > g.top + 1) out.push(`${nom} : la phrase touche les gestes`);
      for (const x of li.querySelectorAll('.c-au-fait .c-btn, .c-au-horloge')) if (x.getBoundingClientRect().height < 44) out.push(`${nom} : ${x.textContent} trop petit au doigt`);
      return out;
    }));
    expect(faux).toEqual([]);
    // Les touches du clavier ne se montrent pas à qui n'en a pas.
    expect(await p.locator('.c-au-touches').isVisible()).toBe(false);
    await fermer(p);
  }, 60_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien sur l\'accueil, ses menus et sa fenêtre ; en langue factice, tout vient du catalogue', async () => {
    const pret = (p: Page) => p.locator('.c-au-ligne').first().waitFor({ timeout: 20_000 });
    const horloge = async (p: Page) => { await pret(p); await cliquer(p.locator('.c-au-horloge').first()); await p.locator('.c-menu-liste').waitFor(); };
    const ECRANS: EcranConsole[] = [
      { nom: 'accueil-support', hash: '#/', geste: pret },
      { nom: 'accueil-reporter', hash: '#/', geste: horloge },
      { nom: 'accueil-confier', hash: '#/', geste: async (p) => { await pret(p); await cliquer(p.locator('.c-au-sans').first()); await p.locator('.c-menu-liste').waitFor(); } },
      // (Sur NOTRE ligne : ce qui attend maintenant, d'un autre essai, ne se reporte qu'à demain, sans fenêtre.)
      { nom: 'accueil-autre-jour', hash: '#/', geste: async (p) => { await cliquer(ligne(p, noms.neuve).locator('.c-au-horloge')); await cliquer(p.locator('.c-menu-liste button').last()); await p.getByRole('dialog').waitFor(); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(jS, { hash: e.hash, ...o }), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
