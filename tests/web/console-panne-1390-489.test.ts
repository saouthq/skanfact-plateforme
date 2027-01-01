// Une panne, une seule page, à la souris (1.390.489 ; docs/console.md ; web/console/src/ecrans/IncidentsEtAlertes.tsx et panne.ts). La TTN est branchée (une adresse qui
// ne répond pas : son facteur ne passe pas pendant l'essai). Ce que le parcours vérifie :
//   - chaque temps de la fiche se coche et se rouvre, le prochain se détache, et le fil le dit ;
//   - la TTN ne répond plus : ce qui attend se compte, et ses envois se mettent en pause d'ici, la fenêtre déjà remplie ;
//   - une autre fiche se suit après coup : la fenêtre s'ouvre le curseur sur celle qu'on suit ;
//   - une alerte devient un incident déjà rempli ; ouvert, il prend la page, et l'alerte se lit dans son fil ;
//   - les colonnes : trois, deux, puis une seule, ce qu'on fait toujours en premier ;
//   - rien en cours : la page le dit ; sans la veille, elle dit que rien n'est mesuré, jamais « Rien à signaler » ;
//   - l'instrument de la console, un incident et une alerte ouverts ensemble.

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
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const MIN = 60_000;
const PAGE = '#/service/incidents';

describe('une panne, une seule page', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-panne-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-panne-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jS = '', incident = '', ref = '', alerte = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const pret = (p: Page) => expect.poll(() => p.locator('.c-pn-service li').count(), { timeout: 20_000 }).toBe(10);
  const ouvrir = async (o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; jeton?: string; ailleurs?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [o.jeton ?? jD, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? PAGE}`);
    if (!o.ailleurs) await pret(p);
    return p;
  };
  const fermer = async (p: Page) => { expect(erreurs).toEqual([]); await p.context().close(); };
  const fenetre = (p: Page) => p.getByRole('dialog');
  const toast = async (p: Page) => { await expect.poll(() => p.locator('#c-toast.c-montre').count()).toBe(1); return net(await p.locator('#c-toast').innerText()); };
  const temps = (p: Page, n: number) => p.locator(`.c-pn-pas li[data-temps="${n}"]`);
  const fil = (p: Page) => p.locator('.c-pn-fil li').first().innerText().then(net);

  const maintenant = Math.floor(Date.now() / MIN) * MIN;
  const t = (min: number) => new Date(maintenant - min * MIN).toISOString();
  const noter = (min: number, problemes: unknown, envois: unknown[] = []) => admin.query('select plateforme.noter_veille($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)', [JSON.stringify({
    minute: t(min), repond: true, charge: 0.4, memoire: 40, processeurs: 2, disques: [{ point: '/var', pourcent: 62 }], version: 'aaaaaaa', certificat: null, archiveLe: null,
    destinataires: { courriel: { a: 'e•••@•••.tn', pret: true }, sms: null }, regles: { pannes: { etat: 'calme', part: 0, n: 252 }, temps: { etat: 'calme', p95: 82, lectures: 400 } },
  }), JSON.stringify(problemes), '[]', JSON.stringify(envois)]);

  beforeAll(async () => {
    await admin.connect();
    await admin.query('update plateforme.demande_support set incident = null where incident is not null');
    await admin.query('delete from plateforme.service_suite; delete from plateforme.service_incident_point; delete from plateforme.service_incident; delete from plateforme.pause_partenaire');
    await admin.query('truncate plateforme.service_fermeture, plateforme.service_maintenance');
    await admin.query('truncate plateforme.service_releve, plateforme.service_alerte, plateforme.service_envoi, plateforme.service_sourdine, plateforme.service_demande, plateforme.service_minute');
    // La copie hors de la machine est en retard depuis une heure et demie : une alerte grave, dite une fois.
    const hors = { 'hors-machine': { titre: 'la copie hors de la machine est en retard de 90 minutes', grave: true, regle: 'hors-machine', faire: 'f', depuis: t(90),
      etapes: [{ texte: 'Sur le serveur, l\'état de la copie :', code: 'sudo systemctl status skanfact-hors-machine' }] } };
    await noter(90, hors, [{ le: t(90), sorte: 'nouveau', cle: 'hors-machine', titre: 'hors-machine', depuis: t(90), grave: true, courriel: true, sms: null }]);
    await noter(1, hors);
    alerte = String((await admin.query('select id from plateforme.service_alerte')).rows[0]?.id);
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille,
      SKANFACT_TTN: 'http://127.0.0.1:9', SKANFACT_TTN_MS: '3600000' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const membre = async (qui: string, nom: string, role: 'direction' | 'support') => {
      const email = `console-panne-${qui}-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
      const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
      const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
      await ajouterALEquipe(admin, email, role, 'essai de la page des pannes');
      const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
      return { email, jeton, console: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
    };
    const { email, jeton, console: cle } = await membre('direction', 'Amira Essai', 'direction');
    jD = cle; jS = (await membre('support', 'Nour Essai', 'support')).console;
    // Trois factures attendent la TTN depuis six heures : des envois sans leur pièce, seuls leur état et leur date se lisent ici.
    const id = String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0]?.id);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Menuiserie de la Panne' })).corps.id);
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    await admin.query('delete from ventes.envoi_ttn where statut in (\'a_envoyer\', \'deposee\')');
    await admin.query(`insert into ventes.envoi_ttn (piece, entreprise, statut, prochain_essai, cree_le, cree_par)
      select gen_random_uuid(), $1, 'a_envoyer', now() + interval '1 hour', now() - interval '6 hours', $2 from generate_series(1, 3)`, [ent, id]);
    await admin.query('commit');
    incident = String((await api('POST', '/console/service/incidents', jD, { titre: 'les factures ne partent plus vers la TTN', gravite: 'majeur', fiche: 'partenaire', public: null, motif: 'la file grossit' })).corps.id);
    ref = String((await admin.query('select plateforme.ref_incident($1) r', [incident])).rows[0]?.r);
  }, 180_000);
  afterAll(async () => {
    await admin.query('delete from plateforme.pause_partenaire');
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  }, 60_000);
  beforeEach(() => { fs.writeFileSync(veille, JSON.stringify({ problemes: {} })); fs.utimesSync(veille, new Date(), new Date()); });   // (l'heure de l'essai, même quand il se joue à une autre date)

  it('chaque temps de la fiche se coche et se rouvre ; le prochain se détache, le fil le dit, et la page rechargée s\'en souvient', async () => {
    const p = await ouvrir();
    expect(net(await p.locator('.c-pn-bandeau h2').innerText())).toBe('Les factures ne partent plus vers la TTN');
    const compte = () => p.locator('.c-pn-faire .c-pn-droite').innerText().then(net);
    expect([await compte(), await temps(p, 1).getAttribute('aria-current')]).toEqual(['0 sur 4', 'step']);
    await cliquer(temps(p, 1).getByRole('button', { name: '« Contenir » est fait' }));
    await expect.poll(compte).toBe('1 sur 4');
    expect(net(await temps(p, 1).innerText())).toMatch(/^Contenir Fait par Amira Essai à \d\d:\d\d\. Rouvrir$/);
    expect(await temps(p, 2).getAttribute('aria-current')).toBe('step');
    await expect.poll(() => fil(p)).toMatch(/^\d\d:\d\d Amira Essai a fini « Contenir »$/);
    // Le quatrième ne se coche pas : il se fait en clôturant.
    expect(await temps(p, 4).getByRole('button').count()).toBe(0);
    expect(net(await temps(p, 4).innerText())).toContain('Se fait en clôturant l\'incident.');
    await p.reload(); await pret(p);
    expect(await compte()).toBe('1 sur 4');
    await cliquer(temps(p, 1).getByRole('button', { name: 'Rouvrir « Contenir »' }));
    await expect.poll(compte).toBe('0 sur 4');
    expect(await temps(p, 1).getAttribute('aria-current')).toBe('step');
    await expect.poll(() => fil(p)).toMatch(/Amira Essai a rouvert « Contenir »$/);
    // Publier, c'est « Dire » : le temps se fait tout seul, et ne se rouvre qu'en retirant le message.
    await cliquer(p.getByRole('button', { name: 'Dire où on en est…' }));
    await fenetre(p).locator('textarea').fill('El Fatoora ne répond plus. Tes factures partiront seules.');
    await cliquer(fenetre(p).getByRole('button', { name: 'Publier', exact: true }));
    await expect.poll(() => temps(p, 2).innerText().then(net), { timeout: 10_000 }).toMatch(/^Dire Publié par Amira Essai à \d\d:\d\d\.$/);
    expect(net(await p.locator('.c-pn-annonce').innerText())).toBe('Incident majeur El Fatoora ne répond plus. Tes factures partiront seules.');
    await fermer(p);
  }, 60_000);

  it('la TTN ne répond plus : ce qui attend se compte, et ses envois se mettent en pause d\'ici, la fenêtre déjà remplie ; repris, la ligne s\'en va', async () => {
    const p = await ouvrir();
    const touche = p.locator('.c-pn-touche .c-pn-chiffres-2 > div').nth(1);
    expect(net(await touche.locator('dd').innerText())).toBe('3');
    expect(net(await touche.locator('dt').innerText())).toMatch(/^factures attendent la TTN d'une entreprise, la plus ancienne (hier )?à \d\d:\d\d$/);
    const pauses = temps(p, 1).locator('.c-pn-pauses');
    expect((await pauses.getByRole('button').allInnerTexts()).map(net)).toEqual(['Une heure', '4 heures', 'Un jour']);
    await cliquer(pauses.getByRole('button', { name: '4 heures', exact: true }));
    const f = fenetre(p);
    // La durée touchée est déjà choisie, et le motif dit pourquoi : il ne reste qu'à confirmer.
    expect(await f.getByRole('button', { name: '4 heures', exact: true }).getAttribute('aria-pressed')).toBe('true');
    expect(await f.getByLabel('Motif', { exact: true }).inputValue()).toBe(`${ref} : Les factures ne partent plus vers la TTN`);
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    expect(await toast(p)).toMatch(/en pause jusqu'(à \d\d:\d\d|au \d{1,2}(?:er)? \S+ à \d\d:\d\d)/);
    const posee = (await admin.query('select partenaire, motif, extract(epoch from jusqu_au - le)::int as secondes from plateforme.pause_partenaire where levee_le is null')).rows;
    expect(posee).toEqual([{ partenaire: 'ttn', motif: `${ref} : Les factures ne partent plus vers la TTN`, secondes: 14_400 }]);
    await expect.poll(() => temps(p, 1).locator('.c-pn-pause').innerText().then(net).catch(() => '')).toMatch(/^Les envois à la TTN sont en pause jusqu'.*\. Les reprendre…$/);
    expect(await pauses.count()).toBe(0);
    await cliquer(temps(p, 1).getByRole('button', { name: 'Les reprendre…' }));
    await f.getByLabel('Motif', { exact: true }).fill('la TTN répond de nouveau');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => temps(p, 1).locator('.c-pn-pause').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => pauses.count()).toBe(1);
    await fermer(p);
  }, 60_000);

  it('une autre fiche se suit après coup : la fenêtre s\'ouvre le curseur sur celle qu\'on suit ; ses temps sont à elle, et y revenir retrouve les premiers', async () => {
    await api('POST', `/console/service/incidents/${incident}/temps`, jD, { temps: 3, fait: true });
    const p = await ouvrir();
    const compte = () => p.locator('.c-pn-faire .c-pn-droite').innerText().then(net), titre = () => p.locator('.c-pn-fiche').innerText().then(net);
    expect(await compte()).toBe('2 sur 4');
    await cliquer(p.getByRole('button', { name: 'Suivre une autre fiche…' }));
    const f = fenetre(p);
    await expect.poll(() => p.evaluate(() => { const e = document.activeElement; return e instanceof HTMLInputElement && e.type === 'radio' && e.checked ? e.closest('label')?.querySelector('b')?.textContent ?? '' : 'ailleurs'; })).toBe('Un partenaire ne répond plus');
    // Aux flèches, comme n'importe quel choix ; la carte choisie se voit.
    await p.keyboard.press('ArrowDown');
    await expect.poll(() => f.locator('.c-mod-carte-on b').innerText().then(net)).toBe('Un chiffre faux chez des clients');
    await cliquer(f.getByText('La base est abîmée', { exact: true }));
    await cliquer(f.getByRole('button', { name: 'Suivre cette fiche' }));
    await expect.poll(titre).toBe('D\'après la fiche « la base est abîmée ».');
    await expect.poll(() => fil(p)).toMatch(/Amira Essai suit la fiche « la base est abîmée »$/);
    // « Dire » reste fait : le message est toujours sur la page d'état ; « Réparer » était celui de l'autre fiche. Les envois de la TTN n'ont rien à faire ici.
    expect(await compte()).toBe('1 sur 4');
    expect(await p.locator('.c-pn-pauses').count()).toBe(0);
    await cliquer(p.getByRole('button', { name: 'Suivre une autre fiche…' }));
    await cliquer(f.getByText('Un partenaire ne répond plus', { exact: true }));
    await cliquer(f.getByRole('button', { name: 'Suivre cette fiche' }));
    await expect.poll(compte).toBe('2 sur 4');
    await fermer(p);
  }, 60_000);

  it('un incident et une alerte ensemble : une rangée, un clic change de sujet ; l\'adresse le nomme, « Retour » revient au premier', async () => {
    const p = await ouvrir();
    const rangee = p.locator('.c-pn-sujets a');
    expect((await rangee.allInnerTexts()).map(net)).toEqual([expect.stringMatching(/^Incident Les factures ne partent plus vers la TTN \d+ min$/), expect.stringMatching(/^Alerte La copie hors de la machine est en retard de 90 minutes 1 h 3\d$/)]);
    expect(await rangee.nth(0).getAttribute('aria-current')).toBe('true');
    await cliquer(rangee.nth(1));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`${PAGE}?sujet=${alerte}`);
    await expect.poll(() => p.locator('.c-pn-bandeau h2').innerText().then(net)).toBe('La copie hors de la machine est en retard de 90 minutes');
    // Un seul bouton principal, celui du sujet qu'on lit.
    expect((await p.locator('main .c-btn-principal').allInnerTexts()).map(net)).toEqual(['Prendre en charge…']);
    // Le premier SMS n'est pas réglé : le rappel ne le promet pas ; et c'est la première fois.
    expect(net(await p.locator('.c-pn-futur').innerText())).toMatch(/Prochain rappel Toutes les 6 heures tant qu'elle dure, par e-mail\.$/);
    expect(net(await p.locator('.c-pn-lisent .c-fc-bloc-tete').innerText())).toBe('Ce qui est en jeu Première fois en 30 jours');
    await p.goBack();
    await expect.poll(() => p.locator('.c-pn-bandeau h2').innerText().then(net)).toBe('Les factures ne partent plus vers la TTN');
    // L'adresse d'une alerte réglée entre-temps : la page montre ce qui reste, jamais du vide.
    await p.goto(`${serveur.adresse}/console/${PAGE}?sujet=01900000-0000-7000-8000-000000000000`);
    await pret(p);
    expect(net(await p.locator('.c-pn-bandeau h2').innerText())).toBe('Les factures ne partent plus vers la TTN');
    await fermer(p);
  }, 60_000);

  it('un incident ouvert se voit d\'où qu\'on soit : en haut de chaque page, au menu, sur l\'accueil, à l\'onglet ; le support le lit, sans porte', async () => {
    const haut = (q: Page) => q.locator('.c-pouls-dit').innerText().then(net).catch(() => ''), DIT = /^Les factures ne partent plus vers la TTN Incident majeur · depuis /;
    const p = await ouvrir({ hash: '#/clients', ailleurs: true });
    await expect.poll(() => haut(p), { timeout: 20_000 }).toMatch(DIT);
    expect([await p.locator('.c-pouls').getAttribute('href'), await p.locator('.c-pouls-t-grave').count()]).toEqual([`${PAGE}?sujet=${incident}`, 1]);
    expect(await p.locator('.c-nav a[href="#/service"] .c-nav-compte-grave').innerText().then(net)).toMatch(/^1 /);
    // L'accueil : la première chose de la journée.
    await cliquer(p.locator('.c-nav a').first());
    const ligne = p.locator('.c-au-ligne').first();
    await expect.poll(() => ligne.locator('.c-ligne-titre').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/^Les factures ne partent plus vers la TTN/);
    // Le premier essai l'a publié sur la page d'état ; joué seul, celui-ci le trouve encore tu.
    const publie = (await admin.query('select public is not null p from plateforme.service_incident where id = $1', [incident])).rows[0]?.p as boolean;
    expect(net(await ligne.locator('.c-ligne-desc').innerText())).toBe(`Incident majeur, ${ref}. ${publie ? 'Les clients le lisent sur la page d\'état' : 'Rien n\'est encore dit aux clients'}.`);
    expect(net(await p.locator('.c-au-groupe h2').first().innerText())).toMatch(/^Maintenant /);
    // Ce qui ne se reporte pas ne le propose pas ; le geste mène à lui, et l'onglet compte l'incident et l'alerte.
    await cliquer(ligne.getByRole('link', { name: 'Voir l\'incident' }));
    await pret(p);
    expect(await p.evaluate(() => location.hash)).toBe(`${PAGE}?sujet=${incident}`);
    expect(net(await p.locator('.c-onglet-n').first().innerText())).toBe('2');
    await fermer(p);
    const s = await ouvrir({ hash: '#/support', ailleurs: true, jeton: jS });
    await expect.poll(() => haut(s), { timeout: 20_000 }).toMatch(DIT);
    expect(await s.locator('a.c-pouls').count()).toBe(0);
    await fermer(s);
  }, 90_000);

  it('des clients le sentent : l\'alerte devient un incident déjà rempli ; ouvert, il suit la fiche de sa règle, et l\'alerte se lit dans son fil', async () => {
    const p = await ouvrir({ hash: `${PAGE}?sujet=${alerte}` });
    expect(net(await p.locator('.c-pn-aussi').innerText())).toBe('Si des clients le sentent, ouvre un incident : il suit la fiche « une sauvegarde manque ou est en retard ». En faire un incident… Lire la fiche');
    await cliquer(p.getByRole('button', { name: 'En faire un incident…' }));
    const f = fenetre(p);
    // Des espaces ordinaires : ce qui part d'un champ s'enregistre tel quel.
    expect(await f.getByLabel('Ce qui se passe', { exact: true }).inputValue()).toBe('La copie hors de la machine est en retard de 90 minutes');
    expect(await f.getByLabel('La fiche réflexe', { exact: true }).inputValue()).toBe('sauvegarde');
    expect(await f.getByRole('button', { name: 'Majeur', exact: true }).getAttribute('aria-pressed')).toBe('true');
    expect(await f.getByLabel('Motif', { exact: true }).inputValue()).toBe('L\'alerte « La copie hors de la machine est en retard de 90 minutes ».');
    await cliquer(f.getByRole('button', { name: 'Ouvrir l\'incident' }));
    await expect.poll(() => p.locator('.c-pn-sujets a[data-sujet="incident"]').count(), { timeout: 10_000 }).toBe(2);
    // Le menu le sait aussitôt : il se relit toutes les minutes, et disait encore l'ancien compte.
    await expect.poll(() => p.locator('.c-nav a[href="#/service"] .c-nav-compte').innerText().then(net), { timeout: 10_000 }).toMatch(/^2 /);
    const { id } = (await admin.query("select id from plateforme.service_incident where fiche = 'sauvegarde' and clos_le is null")).rows[0] as { id: string };
    try {
      await cliquer(p.locator(`.c-pn-sujets a[href="${PAGE}?sujet=${id}"]`));
      await expect.poll(() => p.locator('.c-pn-fiche').innerText().then(net)).toBe('D\'après la fiche « une sauvegarde manque ou est en retard ».');
      // Ce que la veille a dit avant l'ouverture, dans le même fil que ce qu'on fait.
      expect((await p.locator('.c-pn-fil .c-hi-dit').allInnerTexts()).map(net)).toEqual(['Amira Essai a ouvert l\'incident', 'L\'alerte part E-mail remis', expect.stringMatching(/^La veille voit le problème/)]);
      // Les envois de la TTN ne se proposent qu'à la fiche d'un partenaire ; ce qui attend se compte quand même.
      expect(await p.locator('.c-pn-pauses').count()).toBe(0);
      expect(net(await p.locator('.c-pn-touche').innerText())).toContain('factures attendent la TTN');
    } finally {
      await api('POST', `/console/service/incidents/${id}/clore`, jD, { fin: new Date().toISOString(), effet: 'Aucun effet chez un client.', cause: 'Un essai de la page.', change: 'Rien à changer.', suites: [], motif: 'compte rendu écrit' });
    }
    await fermer(p);
  }, 60_000);

  it('trois colonnes sur un écran large, deux sur un plus petit, une seule sur une tablette debout et au téléphone : ce qu\'on fait reste le premier, rien ne déborde', async () => {
    const places: Record<number, string> = {};
    for (const largeur of [1440, 1200, 1024, 820, 390]) {
      const p = await ouvrir({ largeur });
      places[largeur] = await p.evaluate(() => {
        const r = (s: string) => document.querySelector(s)?.getBoundingClientRect() ?? new DOMRect();
        const [f, m, c] = [r('.c-pn-trois > .c-pn-faire'), r('.c-pn-trois > .c-pn-milieu'), r('.c-pn-trois > .c-pn-cote')];
        const cote = (x: DOMRect, y: DOMRect) => (y.left >= x.right - 1 && y.top < x.bottom ? 'à côté' : y.top >= x.bottom - 1 ? 'dessous' : 'mêlés');
        const sort = [...document.querySelectorAll<HTMLElement>('.c-pn *')].filter((e) => e.offsetParent && !e.closest('.c-onglets, .c-sv-onglets, .c-al-commande, .c-cache') && e.getBoundingClientRect().right > document.documentElement.clientWidth + 1);
        return `${cote(f, m)}, ${cote(m, c)}, ${document.documentElement.scrollWidth - document.documentElement.clientWidth <= 0 && !sort.length ? 'tient' : `déborde : ${sort.slice(0, 3).map((e) => e.className).join(' ; ')}`}`;
      });
      await fermer(p);
    }
    expect(places).toEqual({ 1440: 'à côté, à côté, tient', 1200: 'à côté, à côté, tient', 1024: 'à côté, dessous, tient', 820: 'dessous, dessous, tient', 390: 'dessous, dessous, tient' });
  }, 90_000);

  it('l\'instrument de la console, un incident et une alerte ouverts ensemble : en clair et en sombre, à l\'ordinateur et au téléphone, en langue factice', async () => {
    const fen = async (p: Page) => { await fenetre(p).waitFor(); };
    const A = `${PAGE}?sujet=${alerte}`;
    const ECRANS: EcranConsole[] = [
      { nom: 'panne-incident', hash: PAGE },
      { nom: 'panne-alerte', hash: A },
      { nom: 'panne-pause', hash: PAGE, geste: async (p) => { await cliquer(p.locator('.c-pn-pauses button').nth(1)); await fen(p); } },
      { nom: 'panne-suivre', hash: PAGE, geste: async (p) => { await cliquer(p.locator('.c-pn-faire .c-pn-liens button').last()); await fen(p); } },
      { nom: 'panne-prendre', hash: A, geste: async (p) => { await cliquer(p.locator('.c-pn-bandeau-gestes button').last()); await fen(p); } },
      { nom: 'panne-en-faire-un', hash: A, geste: async (p) => { await cliquer(p.locator('.c-pn-aussi button').first()); await fen(p); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir({ hash: e.hash, ...o }), photos: path.join(RACINE, 'dist/photos') });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 300_000);

  it('rien en cours : la page le dit ; la veille muette ou absente, elle ne dit jamais « Rien à signaler »', async () => {
    await api('POST', `/console/service/incidents/${incident}/clore`, jD, { fin: new Date().toISOString(), effet: 'Trois factures ont attendu six heures.', cause: 'La TTN était en panne.', change: 'La pause se pose d\'ici.', suites: [], motif: 'compte rendu écrit' });
    await admin.query('update plateforme.service_alerte set fin = now() where fin is null');
    const p = await ouvrir();
    const dit = () => p.locator('.c-pn-rien h2').innerText().then(net);
    expect(await dit()).toBe('Rien à signaler');
    expect(await p.locator('main .c-btn-principal').count()).toBe(0);
    expect(net(await p.locator('.c-pn-lignes').innerText())).toMatch(/^Ce qui vient Aucune maintenance annoncée\. Maintenances La dernière fois (Les factures ne partent plus vers la TTN|La copie hors de la machine est en retard de 90 minutes) .*, pendant .* Tout ce qui s'est passé Les suites à tenir /);
    // Le dernier relevé de la veille a quarante minutes : elle se tait.
    fs.utimesSync(veille, new Date(Date.now() - 40 * MIN), new Date(Date.now() - 40 * MIN));
    await p.reload(); await pret(p);
    expect(await dit()).toBe('Aucun incident ouvert');
    expect(net(await p.locator('.c-alerte-danger').innerText())).toMatch(/^La veille ne répond plus depuis /);
    expect(net(await p.locator('.c-pn-service .c-fc-bloc-tete').innerText())).toBe('Tout le service Rien de mesuré');
    // Un serveur sans veille.
    fs.rmSync(veille);
    await p.reload(); await pret(p);
    expect(await dit()).toBe('Aucun incident ouvert');
    expect(net(await p.locator('.c-pn-rien p').innerText())).toBe('Sans la veille, rien n\'est mesuré : une panne ne se verrait pas d\'ici.');
    await fermer(p);
  }, 60_000);
});
