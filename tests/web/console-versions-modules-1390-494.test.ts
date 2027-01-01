// « Versions et modules », en une page, à la souris (1.390.494 ; docs/console.md ; web/console/src/ecrans/VersionsEtModules.tsx et versions-modules.ts).
// L'état du suiveur s'écrit à côté de la veille, comme lui l'écrit. Ce que le parcours vérifie :
//   - la version d'avant, celle en ligne et la prochaine en tête, chacune avec ce qu'elle dit et son geste ;
//   - la courbe des pannes, coupée à la mise en ligne, et les chiffres de sa bulle ;
//   - ouvrir un module à une part : qui l'aurait en plus, un motif, le geste, puis le dernier geste annulé ;
//   - « Plus tard… » reprend la part et le motif déjà tapés ;
//   - les anciennes adresses (les modules des réglages, les nouveautés) mènent où ils sont ; une entreprise garde sa page ;
//   - le support lit les modules, la technique les versions ;
//   - l'instrument de la console, et au téléphone le volet prend la page puis la rend.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe, titulaire as designerTitulaire } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const sha = (c: string) => c.repeat(40).slice(0, 40);
const [A, B, C] = ['a', 'b', 'c'].map(sha) as [string, string, string];
const MODULE = 'pieces';
type Ouverture = { total: number; volontaires: number; tranches: { a: number; n: number; noms: { id: string; nom: string }[] }[] };

describe('versions et modules, en une page', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-vm-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-vm-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jS = '', jT = '', ent = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const ouvrir = async (o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; jeton?: string; pret?: string; pire?: string[]; nom?: string; avant?: (p: Page) => Promise<unknown> } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [o.jeton ?? jD, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    // Ce que le serveur dit de la version en ligne, avec ces raisons-là de la regarder.
    if (o.pire) await p.route(/\/console\/service\/versions(\?|$)/, async (r) => { const x = await r.fetch(), d = await x.json() as { effets: { pire: string[] }[] }; if (d.effets[0]) d.effets[0].pire = o.pire ?? []; await r.fulfill({ response: x, json: d }); });
    // Chaque entreprise du volet, avec ce nom devant le sien.
    if (o.nom) await p.route(/\/console\/modules\/[a-z]+\/ouverture(\?|$)/, async (r) => { const x = await r.fetch(), d = await x.json() as Ouverture; for (const t of d.tranches) for (const n of t.noms) n.nom = `${o.nom} ${n.nom}`; await r.fulfill({ response: x, json: d }); });
    await o.avant?.(p);
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/versions'}`);
    await p.locator(o.pret ?? '.c-vm-table tbody tr, .c-vm-volet dl, .c-vm-volet .c-vm-qui').first().waitFor({ state: 'attached', timeout: 20_000 });
    return p;
  };
  const fermer = async (p: Page) => { expect(erreurs).toEqual([]); await p.context().close(); };
  const fenetre = (p: Page) => p.getByRole('dialog');
  const volet = (p: Page) => p.locator('.c-vm-volet');
  const lire = (p: Page, sel: string) => p.locator(sel).first().innerText({ timeout: 1000 }).then(net).catch(() => '');
  const ouverture = async () => (await api('GET', `/console/modules/${MODULE}/ouverture`, jD)).corps as unknown as Ouverture;
  const combien = (o: Ouverture, a: number) => o.tranches.filter((t) => t.a <= a).reduce((s, t) => s + t.n, 0);
  const poser = async (corps: Record<string, unknown>) => { const r = await api('POST', '/console/modules', jD, { module: MODULE, entreprise: null, motif: 'mise en place de l\'essai', ...corps }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };

  beforeAll(async () => {
    await admin.connect();
    await admin.query('delete from plateforme.service_consigne');
    await admin.query('delete from plateforme.module_etat where module = any($1)', [[MODULE, 'stock', 'paie']]);
    // Un incident, des mesures ou des demandes au support laissés par un autre essai feraient dire « à regarder » à la version en ligne : on part d'un service calme.
    await admin.query('delete from plateforme.service_suite; delete from plateforme.service_incident_point; delete from plateforme.service_incident');
    await admin.query("delete from plateforme.service_heure where heure > now() - interval '9 days'");
    await admin.query("begin; set local session_replication_role = replica; update plateforme.demande_support set ouverte_le = ouverte_le - interval '20 days' where ouverte_le > now() - interval '9 days'; commit");
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    const t = (min: number) => new Date(Date.now() - min * 60_000).toISOString();
    fs.mkdirSync(path.join(path.dirname(veille), 'public'), { recursive: true });
    // B en ligne depuis trente heures, A avant elle, C prête à partir, un contrôle sur deux.
    fs.writeFileSync(path.join(path.dirname(veille), 'public', 'etat.json'), JSON.stringify({
      version: B, installeeLe: t(30 * 60), regardeLe: t(1), derniere: C, verification: 'toutes', echec: null, taches: [],
      commits: [{ version: C, titre: 'L\'impression des tickets sur la seconde caisse', le: t(20), verification: 'vert', preuves: 'en_cours' },
        { version: B, titre: 'La remise des avoirs', le: t(31 * 60) }, { version: A, titre: 'Les relances', le: t(6 * 24 * 60) }],
      installations: [{ version: B, debut: t(30 * 60 + 2), fin: t(30 * 60), ok: true, etape: null, retour: false }, { version: A, debut: t(5 * 24 * 60 + 2), fin: t(5 * 24 * 60), ok: true, etape: null, retour: false }],
      consignes: null, numeros: { [A]: '1.4.0', [B]: '1.4.1', [C]: '1.5.0' },
    }));
    // Trois jours de demandes : deux pour mille en panne avant la mise en ligne, une pour deux mille après.
    const seaux = Array.from({ length: 47 }, (_, i) => (i === 12 ? 2000 : 0));
    for (let h = 0; h < 72; h += 1) {
      await admin.query(`insert into plateforme.service_heure (heure, exemplaire, sorte, n, pannes, seaux) values (date_trunc('hour', now()) - $1 * interval '1 hour', 'vm-web', 'lecture', 2000, $2, $3)
        on conflict (heure, exemplaire, sorte) do update set n = 2000, pannes = excluded.pannes`, [h, h > 30 ? 4 : 1, seaux]);
    }
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const membre = async (qui: string, nom: string, role: 'direction' | 'support' | 'technique') => {
      const email = `console-vm-${qui}-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
      const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
      const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
      await ajouterALEquipe(admin, email, role, 'essai de versions et modules');
      const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
      return { email, jeton, console: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
    };
    const amira = await membre('direction', 'Amira Essai', 'direction');
    // Elle pilote les modules : le titulaire (0226), une seule personne à la fois.
    if (!(await admin.query('select titulaire from plateforme.equipe e join socle.utilisateur u on u.id = e.utilisateur where u.email = $1', [amira.email])).rows[0]?.titulaire) await designerTitulaire(admin, amira.email, 'essai de versions et modules');
    jD = amira.console; jS = (await membre('support', 'Nour Essai', 'support')).console; jT = (await membre('technique', 'Sami Essai', 'technique')).console;
    // Douze vraies entreprises : leurs rangs sont ce qu'ils sont, l'écran se compare à ce que dit le serveur.
    for (const nom of ['Librairie Alyssa', 'Pâtisserie Amande', 'Garage Belvédère', 'Imprimerie Médina', 'Épicerie Fine Zitoun', 'Textile Carthage Mode', 'Menuiserie du Lac', 'Pharmacie Ennasr', 'Atelier Jasmin', 'Quincaillerie Salem', 'Café des Arts', 'Optique Marsa']) {
      ent = String((await api('POST', '/entreprises', amira.jeton, { raisonSociale: nom })).corps.id);
    }
  }, 240_000);
  afterAll(async () => {
    await admin.query('delete from plateforme.service_consigne');
    await admin.query('delete from plateforme.module_etat where module = any($1)', [[MODULE, 'stock', 'paie']]);
    await admin.query('delete from plateforme.service_heure where exemplaire = \'vm-web\'');
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  }, 60_000);
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('en tête, la version d\'avant, celle en ligne et la prochaine : ce qu\'elles disent, et revenir en arrière d\'ici', async () => {
    const p = await ouvrir();
    const v = p.locator('.c-vm-v');
    expect(net(await v.nth(0).innerText())).toMatch(/^Avant v1\.4\.0 En ligne du \S+ \d+ au \S+ \d+ Y revenir…$/);
    expect(net(await v.nth(1).innerText())).toMatch(/^En ligne v1\.4\.1 Depuis .+, moins de pannes Se porte bien$/);
    expect(net(await v.nth(2).innerText())).toBe('La prochaine v1.5.0 L\'impression des tickets sur la seconde caisse 1 contrôle passé sur 2 Retenir… Geler les mises en ligne…');
    expect(await p.locator('.c-vm-num').first().getAttribute('title')).toBe(A);
    await cliquer(v.nth(0).getByRole('button', { name: 'Y revenir…' }));
    expect(net(await fenetre(p).locator('h2, h1').first().innerText())).toBe('Revenir à v1.4.0');
    await p.keyboard.press('Escape');
    await expect.poll(() => fenetre(p).count()).toBe(0);
    await fermer(p);
  }, 90_000);

  // (1.390.517) D'un seul tenant, la phrase passait sur « La prochaine ».
  it('une version à regarder dit toutes ses raisons, dans sa colonne', async () => {
    for (const largeur of [1440, 1100, 390]) {
      const p = await ouvrir({ largeur, pire: ['pannes', 'lenteur', 'incidents', 'demandes'] });
      const etat = p.locator('.c-vm-v-ici .c-vm-etat');
      expect(net(await etat.innerText())).toBe('À regarder : plus de pannes, plus lente, un incident majeur, plus de demandes');
      const reste = await etat.evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return (e.closest('.c-vm-v')?.getBoundingClientRect().right ?? 0) - Math.max(...[...r.getClientRects()].map((x) => x.right)); });
      expect(reste, String(largeur)).toBeGreaterThanOrEqual(0);
      await fermer(p);
    }
  }, 90_000);

  it('la part des pannes se coupe à la mise en ligne, et sa bulle dit les chiffres', async () => {
    // Entre minuit et une heure à Tunis, le point en cours a commencé la veille, et aucun minuit n'est encore à taire : ici, on est toujours le jour du dernier point.
    let dernier = '';
    const p = await ouvrir({ avant: (q) => q.route('**/v1/console/service/versions', async (r) => {
      const x = await r.fetch(), d = await x.json() as { courbe: { points: { debut: string }[] } };
      dernier = d.courbe.points.at(-1)?.debut ?? '';
      await r.fulfill({ response: x, json: { ...d, aujourdhui: new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Tunis' }).format(new Date(dernier)) } });
    }) });
    const c = p.locator('.c-vm-pannes');
    expect(net(await c.locator('.c-courbe-marque').last().innerText())).toMatch(/^Mise en ligne, \S+ \d+ à \d\d:\d\d$/);
    // Deux tracés, l'un avant, l'autre après, et ils se touchent : le premier finit où le second commence.
    const [avant, apres] = await c.locator('.c-tracer').evaluateAll((l) => l.map((x) => (x.getAttribute('d') ?? '').match(/[ML][\d.]+ [\d.]+/g) ?? []));
    expect(avant?.length).toBeGreaterThan(5);
    expect(apres?.length).toBeGreaterThan(5);
    expect(avant?.at(-1)?.slice(1)).toBe(apres?.[0]?.slice(1));
    await c.locator('.c-courbe-trace').focus();
    await p.keyboard.press('Home');
    expect(net(await c.locator('.c-bulle').innerText())).toMatch(/^\S+ \d+, de \d\d:\d\d à \d\d:\d\d Pannes [\d ]+ sur [\d ]+ Part des demandes 0,\d+ %$/i);
    // Le bout de l'axe se lit : « maintenant » vaut pour aujourd'hui, dont le nom, trop près de lui, l'aurait fait taire le matin.
    expect(await c.locator('.c-courbe-axe > .c-axe-fin').evaluateAll((l) => l.map((x) => [x.textContent, getComputedStyle(x).visibility]))).toEqual([['maintenant', 'visible']]);
    const aujourdhui = new Intl.DateTimeFormat('fr-FR', { weekday: 'short', day: 'numeric', timeZone: 'Africa/Tunis' }).format(new Date(dernier));
    expect((await c.locator('.c-courbe-axe > span').allTextContents()).map(net)).not.toContain(net(aujourdhui));
    await p.unrouteAll({ behavior: 'ignoreErrors' });
    await fermer(p);
  }, 90_000);

  it('ouvrir un module à une part : qui l\'aurait en plus, le motif, le geste ; et le dernier geste s\'annule', async () => {
    await poser({ etat: 'progressif', part: 10 });
    const o = await ouverture(), de = combien(o, 10), vers = combien(o, 50), plus = vers - de;
    expect(plus, 'douze entreprises et plus : la moitié en a toujours de nouvelles').toBeGreaterThan(0);
    const p = await ouvrir();
    const ligne = p.locator(`.c-vm-table tr[data-module="${MODULE}"]`);
    // Il attend une décision : son volet s'ouvre de lui-même.
    await expect.poll(() => lire(p, '.c-vm-volet h2')).toBe('Autres pièces');
    expect(net(await ligne.innerText())).toMatch(/^Autres pièces Proformas, bons, contrats récurrents Progressif 10 %/);
    await expect.poll(() => lire(p, '.c-vm-phrase')).toMatch(de === 0 ? /^Personne ne l'a encore$/ : de === 1 ? /^Une entreprise l'a$/ : new RegExp(`^${de} entreprises l'ont$`));
    await volet(p).getByRole('radio', { name: '50 %' }).check({ force: true });
    const phrase = await lire(p, '.c-vm-phrase');
    // Personne ne l'avait : on ne parle pas de garder « les mêmes », on dit qui l'aura.
    expect(phrase).toBe(de ? `De ${de} à ${vers} entreprise${vers === 1 ? '' : 's'}. Ce sont toujours les mêmes, on en ajoute ${plus === 1 ? 'une' : plus} :` : vers === 1 ? 'Une entreprise l\'aura :' : `${vers} entreprises l'auront :`);
    const gagnent = o.tranches.filter((t) => t.a > 10 && t.a <= 50).flatMap((t) => t.noms.map((x) => x.nom));
    const vus = (await volet(p).locator('.c-vm-gagne').allInnerTexts()).map(net);
    expect(vus.length).toBeLessThanOrEqual(5);
    expect(vus.slice(0, plus > 5 ? 4 : 5)).toEqual(gagnent.slice(0, plus > 5 ? 4 : 5));
    if (plus > 5) expect(vus.at(-1)).toBe(plus - 4 === 1 ? '1 autre' : `${plus - 4} autres`);
    // Sans motif, le geste se refuse et rien ne part.
    const geste = volet(p).getByRole('button', { name: 'Ouvrir à 50 %' });
    await cliquer(geste);
    await expect.poll(() => volet(p).locator('.c-alerte-danger').count()).toBe(1);
    expect((await ouverture()).total).toBe(o.total);
    await volet(p).getByLabel('Pourquoi ce geste').fill('six jours sans un seul échec');
    await cliquer(geste);
    await expect.poll(() => ligne.innerText().then(net), { timeout: 15_000 }).toMatch(/Progressif 50 %/);
    const g = (await admin.query("select motif, apres from plateforme.geste_console where geste = 'modules.etat' and apres ->> 'module' = $1 order by le desc limit 1", [MODULE])).rows[0] as { motif: string; apres: { etat: string; part: number } };
    expect([g.motif, g.apres.etat, g.apres.part]).toEqual(['six jours sans un seul échec', 'progressif', 50]);
    // Le dernier geste s'annule du même endroit : on revient à 10 %.
    await cliquer(volet(p).getByRole('button', { name: 'Annuler le dernier geste…' }));
    await fenetre(p).locator('textarea').fill('trop vite');
    await cliquer(fenetre(p).getByRole('button', { name: 'Revenir à l\'état d\'avant', exact: true }));
    await expect.poll(() => ligne.innerText().then(net), { timeout: 15_000 }).toMatch(/Progressif 10 %/);
    await fermer(p);
  }, 120_000);

  it('« Plus tard… » reprend la part et le motif déjà tapés ; fermer le volet rend toute la place', async () => {
    await poser({ etat: 'progressif', part: 10 });
    const p = await ouvrir({ hash: `#/versions?module=${MODULE}` });
    // Ouvert par son adresse, il est à droite du reste, en haut : on choisit et on lit sans défiler.
    const [corps, cote] = await p.evaluate(() => ['.c-vm-corps', '.c-vm-volet'].map((s) => { const r = document.querySelector(s)?.getBoundingClientRect(); return { gauche: Math.round(r?.left ?? 0), droite: Math.round(r?.right ?? 0), haut: Math.round(r?.top ?? 0) }; }));
    expect(cote?.gauche).toBeGreaterThanOrEqual((corps?.droite ?? 0) - 1);
    expect(cote?.haut).toBe(corps?.haut);
    await volet(p).getByRole('radio', { name: '25 %' }).check({ force: true });
    await volet(p).getByLabel('Pourquoi ce geste').fill('après la paie du mois');
    await cliquer(volet(p).getByRole('button', { name: 'Plus tard…' }));
    const f = fenetre(p);
    await f.waitFor();
    expect(await f.locator('input[name="etat-module"]:checked').inputValue()).toBe('progressif');
    expect(net(await f.locator('.c-mod-parts .c-mod-seg-on').innerText())).toMatch(/^25 %/);
    expect(net(await f.locator('.c-mod-quand .c-mod-seg-on').first().innerText())).toBe('À une date');
    expect(await f.locator('textarea').last().inputValue()).toBe('après la paie du mois');
    // Rien de tapé dans la fenêtre : elle se ferme tout de suite, et le volet garde ce qu'on y avait mis.
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    expect(await volet(p).getByLabel('Pourquoi ce geste').inputValue()).toBe('après la paie du mois');
    await cliquer(volet(p).locator('.c-vm-fermer'));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/versions');
    await fermer(p);
  }, 90_000);

  it('les anciennes adresses mènent où les modules et les nouveautés sont ; une entreprise garde la page de ses exceptions', async () => {
    const p = await ouvrir({ hash: '#/reglages?onglet=modules' });
    expect(await lire(p, 'h1')).toBe('Versions et modules');
    expect(net(await p.locator('.c-nav [aria-current="page"]').innerText())).toBe('Vue d\'ensemble');
    await p.evaluate((e) => { location.hash = `#/reglages?onglet=modules&entreprise=${e}`; }, ent);
    await expect.poll(() => lire(p, '#rg-modules'), { timeout: 15_000 }).toBe('Les modules d’Optique Marsa');
    expect(await p.locator('.c-vm-trois').count()).toBe(0);
    await p.evaluate(() => { location.hash = '#/reglages?onglet=nouveautes'; });
    await expect.poll(() => lire(p, 'h1'), { timeout: 15_000 }).toBe('Messages aux clients');
    await p.locator('#rg-nouveautes').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('.c-nav [aria-current="page"]').innerText())).toMatch(/^Messages aux clients/);
    // « Annoncer une nouveauté » ouvre le message à écrire, une fois.
    await p.evaluate(() => { location.hash = '#/versions'; });
    await cliquer(p.getByRole('link', { name: 'Annoncer une nouveauté' }));
    await expect.poll(() => fenetre(p).count(), { timeout: 15_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await expect.poll(() => fenetre(p).count()).toBe(0);
    await fermer(p);
  }, 90_000);

  it('chacun lit ce que son rôle ouvre : le support, les modules sans les gestes ; la technique, les versions', async () => {
    const s = await ouvrir({ jeton: jS, hash: `#/versions?module=${MODULE}` });
    expect(await lire(s, 'h1')).toBe('Modules');
    expect(await s.locator('.c-vm-trois').count()).toBe(0);
    await volet(s).locator('.c-vm-phrase').waitFor({ timeout: 15_000 });
    expect(await s.getByRole('radio').count()).toBe(0);
    expect(await s.locator('.c-vm-table .c-menu-btn').count()).toBe(0);
    expect(await s.getByRole('link', { name: 'Annoncer une nouveauté' }).count()).toBe(0);
    expect(await volet(s).innerText()).not.toMatch(/Pannes/);
    await fermer(s);
    const t = await ouvrir({ jeton: jT, pret: '.c-vm-v-ici b' });
    expect(await lire(t, 'h1')).toBe('Versions');
    expect(await t.locator('.c-vm-v').count()).toBe(3);
    expect(await t.locator('.c-vm-table').count()).toBe(0);
    expect((await t.locator('.c-lieux a').allInnerTexts()).map(net)).toEqual(['Vue d\'ensemble', 'Toutes les versions']);
    await fermer(t);
  }, 90_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien ; en langue factice, tout vient du catalogue', async () => {
    await poser({ etat: 'progressif', part: 10 });
    // Une volontaire, une exception et un changement prévu : chaque ligne qui n'existe que là se mesure aussi.
    await admin.query('update socle.entreprise set volontaire_beta = now() where id = $1', [ent]);
    await poser({ module: 'stock', entreprise: ent, etat: 'beta' });
    await poser({ module: 'paie', etat: 'beta', debut: new Date(Date.now() + 86_400_000).toISOString() });
    const choisir = async (p: Page) => { await p.locator('.c-vm-crans input').nth(3).check({ force: true }); };
    const ECRANS: EcranConsole[] = [
      { nom: 'versions-modules', hash: '#/versions' },
      { nom: 'versions-modules-volet', hash: `#/versions?module=${MODULE}`, geste: choisir },
      { nom: 'versions-modules-exception', hash: '#/versions?module=stock' },
      { nom: 'modules-entreprise', hash: `#/versions?entreprise=${ent}` },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, photos: path.join(RACINE, 'dist/photos'),
      ouvrir: (e, o) => ouvrir({ hash: e.hash, largeur: o.largeur, ...(o.theme ? { theme: o.theme } : {}), ...(o.factice ? { factice: true } : {}), pret: e.nom === 'modules-entreprise' ? '#rg-modules' : e.nom === 'versions-modules' ? '.c-vm-table tbody tr' : '.c-vm-crans' }) });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 300_000);

  // (1.390.526) Un nom d'un seul mot élargissait le volet au lieu de se couper : la page débordait de vingt-cinq points à 1 440.
  it('une entreprise au nom très long se coupe sur sa ligne : le volet garde sa largeur', async () => {
    await poser({ etat: 'progressif', part: 10 });
    for (const largeur of [1440, 1180, 390]) {
      const p = await ouvrir({ largeur, hash: `#/versions?module=${MODULE}`, nom: 'Société DistributionAlimentaireInternationaleDuSahel' });
      const noms = volet(p).locator('.c-vm-noms a');
      // À 10 %, il se peut que personne ne l'ait encore : on passe d'abord à la moitié.
      await volet(p).getByRole('radio', { name: '50 %' }).check({ force: true });
      await volet(p).locator('.c-vm-gagne a').first().waitFor({ timeout: 15_000 });
      expect(await p.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)), String(largeur)).toBe(0);
      const mesures = await noms.evaluateAll((l) => l.map((x) => ({ coupe: x.scrollWidth > x.clientWidth, sort: Math.round(x.getBoundingClientRect().right - (x.closest('.c-vm-qui')?.getBoundingClientRect().right ?? 0)) })));
      expect(mesures.length).toBeGreaterThan(1);
      expect(mesures.every((x) => x.coupe), `${largeur} : chaque nom se coupe`).toBe(true);
      expect(Math.max(...mesures.map((x) => x.sort)), String(largeur)).toBeLessThan(0);
      await p.unrouteAll({ behavior: 'ignoreErrors' });
      await fermer(p);
    }
  }, 120_000);

  it('au téléphone : une ligne par module, le volet prend la page, et « Les modules » la rend ; rien ne déborde', async () => {
    const p = await ouvrir({ largeur: 390 });
    const deborde = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await deborde()).toBeLessThanOrEqual(0);
    // Celle en ligne d'abord, puis les deux autres.
    const y = await p.locator('.c-vm-v').evaluateAll((l) => l.map((x) => x.getBoundingClientRect().top));
    expect(y[1]).toBeLessThan(y[0] ?? 0);
    // « Se porte bien » s'aligne sous sa phrase ; un nom sur deux lignes (la facture électronique) ne passe pas sur ce qu'il fait.
    const gauches = await p.locator('.c-vm-v-ici > :is(.c-vm-dit, .c-vm-etat)').evaluateAll((l) => l.map((x) => Math.round(x.getBoundingClientRect().left)));
    expect(gauches).toHaveLength(2);
    expect(new Set(gauches).size).toBe(1);
    const noms = await p.locator('.c-vm-nom a').evaluateAll((l) => l.map((x) => { const [a, b] = [...x.children].map((y) => y.getBoundingClientRect()); return Math.round((b?.top ?? 0) - (a?.bottom ?? 0)); }));
    expect(noms.length).toBeGreaterThan(5);
    expect(noms.filter((e) => e < -1)).toEqual([]);
    expect(await volet(p).isVisible()).toBe(false);
    await p.locator(`.c-vm-table tr[data-module="${MODULE}"] a`).tap().catch(() => p.locator(`.c-vm-table tr[data-module="${MODULE}"] a`).click());
    await volet(p).locator('.c-vm-crans').waitFor({ timeout: 15_000 });
    expect(await p.locator('.c-vm-corps').isVisible()).toBe(false);
    expect(await deborde()).toBeLessThanOrEqual(0);
    // Chaque cran se touche au pouce.
    const crans = await p.locator('.c-vm-crans label').evaluateAll((l) => l.map((x) => { const r = x.getBoundingClientRect(); return [r.width, r.height]; }));
    expect(crans).toHaveLength(6);
    for (const [l, h] of crans) { expect(l).toBeGreaterThanOrEqual(44); expect(h).toBeGreaterThanOrEqual(44); }
    await volet(p).getByRole('link', { name: 'Les modules' }).click();
    await expect.poll(() => p.locator('.c-vm-corps').isVisible()).toBe(true);
    await fermer(p);
  }, 90_000);
});
