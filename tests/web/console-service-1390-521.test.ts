// « Le service », vue d'ensemble (docs/console.md § 1.390.521 ; web/console/src/ecrans/VueDuService.tsx), un mois chargé puis une journée calme :
//  - ce qui ne va pas se lit d'abord, avec ce que ça change pour les clients, et chaque ligne mène à SON incident ou à SON alerte ; un seul bouton principal ;
//  - une chose surveillée s'ouvre sur ce qui est en jeu et sur la page où la lire ;
//  - ce qui s'est passé tient en huit lignes, le reste d'un geste ;
//  - rien d'ouvert, « Tout marche » ; mais jamais quand la veille s'est tue ou n'existe pas (C2) ;
//  - du grand écran au petit téléphone, rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// (Les graphiques, les périodes et une nuit en échec se jouent dans console-service.test.ts ; les mots, seuls, dans tests/console/service-en-mots-1390-521.test.ts.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { Collecte } from '../../serveur/service/collecte.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const MIN = 60_000, HEURE = 60 * MIN, JOUR = 24 * HEURE;

describe('le service de la console, vue d\'ensemble (1.390.521)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-521-')), veille = path.join(dossier, 'veille.json');
  const erreurs: string[] = [];
  let jD = '', ouvert = '';
  const maintenant = Math.floor(Date.now() / MIN) * MIN, ilYA = (ms: number) => new Date(maintenant - ms).toISOString();
  const jour = (n: number) => new Date(maintenant + HEURE - n * JOUR).toISOString().slice(0, 10);

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const inscrire = async (qui: string, nom: string) => {
    const email = `s521-${qui}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    return { email, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0]?.id) };
  };
  const ouvrir = async (o: { largeur?: number; doigt?: boolean } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jD);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/#/service`);
    await p.locator('.c-vs-brique').first().waitFor({ timeout: 20_000 });
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  // Ce que la veille écrit, à l'heure de l'essai : le serveur lit l'âge du fichier, et sous une horloge avancée l'écriture garde la vraie date.
  const laVeille = (problemes: Record<string, unknown>) => { fs.writeFileSync(veille, JSON.stringify({ problemes })); fs.utimesSync(veille, new Date(), new Date()); };
  const vider = async () => {
    await admin.query('update plateforme.demande_support set incident = null where incident is not null');
    await admin.query('delete from plateforme.service_suite; delete from plateforme.service_incident_point; delete from plateforme.service_incident');
    await admin.query(`truncate plateforme.service_fermeture, plateforme.service_maintenance, plateforme.service_minute, plateforme.service_heure, plateforme.service_route, plateforme.service_releve,
      plateforme.service_alerte, plateforme.service_nuit, plateforme.service_envoi, plateforme.service_sourdine, plateforme.service_demande`);
  };
  const etat = (p: Page) => p.locator('.c-vs-etat').innerText().then(net);

  beforeAll(async () => {
    await admin.connect();
    // Les essais partagent la base : celui-ci part de tables du service vides.
    await vider();
    laVeille({
      'disque:/var/lib/postgresql': { titre: 'le disque /var/lib/postgresql est plein à 82 %', grave: false, faire: 'Libère de la place.', depuis: ilYA(3 * JOUR) },
      certificat: { titre: 'le certificat https finit dans 9 jours', grave: false, faire: 'Relance son renouvellement.', depuis: ilYA(4 * MIN) } });
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    // Une personne de la direction, et une autre de l'équipe, au nom long, qui s'occupe déjà d'une alerte.
    const moi = await inscrire('direction', 'Amira Essai'), autre = await inscrire('technique', 'Abderrahmane Ben Mustapha');
    const jeton = String((await api('POST', '/connexion', undefined, { email: moi.email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, moi.email, 'direction', 'essai de la vue d\'ensemble du service');
    const r = await api('POST', '/console/connexion', undefined, { email: moi.email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    jD = String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);

    // Un mois de veille, une minute après l'autre : trois versions (la dernière il y a trente-huit heures), trois minutes sans réponse hier, un disque qui se remplit.
    await admin.query(`insert into plateforme.service_releve (minute, repond, charge_cent, memoire, processeurs, disques, version, certificat, archive_le, regles)
      select m, m not between $1::timestamptz - interval '26 hours' and $1::timestamptz - interval '25 hours 58 minutes', 130, 52, 4, '[{"point":"/","pourcent":41},{"point":"/var/lib/postgresql","pourcent":82}]',
        repeat(case when m < $1::timestamptz - interval '14 days' then 'a' when m < $1::timestamptz - interval '38 hours' then 'b' else 'c' end, 40), $2::date, $1::timestamptz - interval '1 minute',
        '{"pannes":{"etat":"calme","part":0.002,"n":130},"temps":{"etat":"calme","p95":160,"lectures":60}}'
      from generate_series($1::timestamptz - interval '30 days', $1::timestamptz, interval '1 minute') m`, [new Date(maintenant).toISOString(), jour(-9)]);
    // Les requêtes, par la collecte du serveur : des listes au-dessus de leur budget (300 ms), et quelques pannes.
    const collecte = new Collecte();
    for (let m = 20 * 60; m >= 5; m -= 5) for (let i = 0; i < 24; i++) collecte.noter('GET', '/moi', i === 23 && m % 200 === 0 ? 500 : 200, i % 4 ? 90 : 420, new Date(maintenant - m * MIN + i * 1000));
    await admin.query('select plateforme.noter_requetes($1, $2::jsonb)', ['essai:1', JSON.stringify(collecte.prendre())]);
    // Trente nuits : l'une sans copie hors de la machine, l'autre sans sauvegarde ni copie de base ; et un exercice de restauration.
    const le = (n: number, h: string) => `${jour(n)}T${h}:00Z`;
    for (let n = 1; n <= 30; n++) {
      await admin.query('insert into plateforme.service_nuit (jour, sauvegarde, copie_de_base, restauration) values ($1, $2, $3, $4)', [jour(n),
        JSON.stringify({ le: le(n, '01:19'), ok: n !== 9, horsMachine: { le: le(n, '01:40'), ok: n !== 4 } }), JSON.stringify({ le: le(n + 1, '23:31'), ok: n !== 9 }), n === 6 ? JSON.stringify({ le: le(6, '03:00'), ok: true }) : null]);
    }
    // Deux alertes ouvertes, deux réglées.
    const alerte = async (cle: string, regle: string, titre: string, grave: boolean, debut: string, fin: string | null) => String((await admin.query(
      'insert into plateforme.service_alerte (cle, regle, titre, grave, a_ete_grave, faire, debut, fin) values ($1, $2, $3, $4, $4, \'Regarde le serveur.\', $5, $6) returning id', [cle, regle, titre, grave, debut, fin])).rows[0]?.id);
    ouvert = await alerte('hors-machine', 'hors-machine', 'la copie hors de la machine est en retard de 70 minutes', true, ilYA(72 * MIN), null);
    const disque = await alerte('disque:/var/lib/postgresql', 'disques', 'le disque /var/lib/postgresql est plein à 82 %', false, ilYA(3 * JOUR), null);
    await admin.query('update plateforme.service_alerte set prise_par = $2, prise_le = $3, prise_motif = \'je fais de la place\' where id = $1', [disque, autre.id, ilYA(2 * JOUR)]);
    await alerte('service', 'service', 'le programme de SkanFact ne répond plus', true, ilYA(26 * HEURE), ilYA(26 * HEURE - 3 * MIN));
    await alerte('restauration', 'restauration', 'aucun exercice de restauration réussi depuis plus de 35 jours', false, ilYA(12 * JOUR), ilYA(8 * JOUR));
    await alerte('archivage', 'archivage', 'les journaux de la base ne s\'archivent plus depuis 25 minutes', true, ilYA(16 * JOUR), ilYA(16 * JOUR - 40 * MIN));
    // Un incident clos, un autre ouvert que les clients lisent ; une maintenance faite.
    const passe = await api('POST', '/console/service/incidents', jD, { titre: 'les e-mails de connexion arrivaient avec une heure de retard', gravite: 'mineur', fiche: 'partenaire', public: null, motif: 'trois appels' });
    expect([passe.statut, (await api('POST', `/console/service/incidents/${String(passe.corps.id)}/clore`, jD, { fin: new Date().toISOString(), effet: 'Des codes de connexion arrivés trop tard.', cause: 'Le relais était en maintenance.',
      change: 'Un second relais prend la suite.', suites: [], motif: 'compte rendu écrit' })).statut]).toEqual([201, 200]);
    expect((await api('POST', '/console/service/incidents', jD, { titre: 'les factures ne partent plus vers la TTN depuis la maintenance de ce matin', gravite: 'majeur', fiche: 'partenaire',
      public: 'Les factures électroniques partent avec du retard ; elles attendent en file, rien n\'est perdu.', motif: 'la file grossit' })).statut).toBe(201);
    await admin.query('update plateforme.service_incident set ouvert_le = $1 where clos_le is null', [ilYA(95 * MIN)]);
    await admin.query('insert into plateforme.service_maintenance (titre, texte, debut, fin, annoncee_le, annoncee_par) values (\'le serveur passe sur une machine plus grande\', \'SkanFact s\'\'arrête une demi-heure.\', $1, $2, $3, $4)',
      [ilYA(20 * JOUR), ilYA(20 * JOUR - 25 * MIN), ilYA(23 * JOUR), moi.id]);
    // Une autre annulée, une troisième pour dans deux jours : ni l'une ni l'autre ne s'est passée.
    await admin.query(`insert into plateforme.service_maintenance (titre, texte, debut, fin, annoncee_le, annoncee_par, annulee_le, annulee_par) values
      ('une maintenance annulée', 'SkanFact s''arrête dix minutes.', $1, $2, $3, $6, $3, $6), ('une maintenance à venir', 'SkanFact s''arrête dix minutes.', $4, $5, $3, $6, null, null)`,
      [ilYA(5 * JOUR), ilYA(5 * JOUR - 10 * MIN), ilYA(6 * JOUR), ilYA(-2 * JOUR), ilYA(-2 * JOUR - 10 * MIN), moi.id]);
  }, 180_000);
  afterAll(async () => {
    // Rien d'ouvert ne reste pour les fichiers suivants.
    await vider();
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('ce qui ne va pas d\'abord, avec ce que ça change pour les clients ; chaque ligne mène à la sienne, et une seule porte le bouton principal', async () => {
    const p = await ouvrir(), sujets = p.locator('.c-vs-sujet');
    await expect.poll(() => sujets.count()).toBe(4);
    expect(await etat(p)).toMatch(/^4 choses à regarder, dont 2 graves La veille a regardé (?:à l'instant|il y a \d min)\.$/);
    const lus = (await sujets.locator('.c-vs-sujet-texte').allInnerTexts()).map(net);
    expect(lus[0]).toMatch(/^Les factures ne partent plus vers la TTN depuis la maintenance de ce matin Les clients le lisent sur la page d'état\. Incident majeur Depuis (?:hier à )?\d\d:\d\d, il y a 1 h 3\d$/);
    expect(lus[1]).toMatch(/^La copie hors de la machine est en retard de 70 minutes .+ serait perdu avec lui\. Alerte grave Depuis (?:hier à )?\d\d:\d\d, il y a 1 h 1\d Personne ne s'en occupe encore$/);
    expect(lus[2]).toMatch(/^Le disque \/var\/lib\/postgresql est plein à 82 % .+ Alerte Depuis le \d\d\/\d\d(?:\/\d{4})? à \d\d:\d\d, il y a 3 j Abderrahmane Ben Mustapha s'en occupe$/);
    // Ce que la veille vient de voir, sans alerte encore : dit, sans bouton (il n'y a rien à ouvrir).
    expect(lus[3]).toMatch(/^Le certificat https finit dans 9 jours Si ça dure, une alerte part toute seule\. Vu à l'instant Depuis (?:hier à )?\d\d:\d\d, il y a \d min$/);
    expect(await sujets.evaluateAll((l) => l.map((e) => [...e.querySelectorAll('.c-btn')].map((b) => `${b.classList.contains('c-btn-principal') ? 'principal' : 'secondaire'} ${b.textContent.trim()}`)))).toEqual(
      [['principal Voir l\'incident'], ['secondaire Voir l\'alerte'], ['secondaire Voir l\'alerte'], []]);
    expect(await p.locator('main .c-btn-principal').count()).toBe(1);
    // Dans la liste des choses surveillées, celles qui ne vont pas sont en tête, chacune avec le titre de son alerte.
    expect(await p.locator('.c-vs-brique').evaluateAll((l) => l.map((e) => e.getAttribute('data-etat')))).toEqual(['grave', 'attention', ...Array.from({ length: 8 }, () => 'bon')]);
    expect(net(await p.locator('.c-vs-brique').first().innerText())).toBe('La copie hors de la machine : grave La copie hors de la machine est en retard de 70 minutes');
    // « Voir l'alerte » ouvre CETTE alerte, pas la première de la page.
    await cliquer(sujets.nth(1).getByRole('link', { name: 'Voir l\'alerte', exact: true }));
    await expect.poll(() => p.locator('.c-pn-bandeau h2').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('La copie hors de la machine est en retard de 70 minutes');
    expect(await p.evaluate(() => location.hash)).toBe(`#/service/incidents?sujet=${ouvert}`);
    expect(net(await p.locator('.c-pn-bandeau').innerText())).toMatch(/ Depuis (?:hier à )?\d\d:\d\d, il y a 1 h 1\d /);
    // Sur les autres pages, la même alerte tient en une ligne ; seule restée, celle d'il y a trois jours y dit son jour.
    await admin.query('update plateforme.service_alerte set fin = now() where id = $1', [ouvert]);
    try {
      await p.goto(`${serveur.adresse}/console/#/service/sauvegardes`);
      await expect.poll(() => p.locator('.c-sv-bandeau').innerText().then(net).catch(() => ''), { timeout: 15_000 })
        .toMatch(/^À regarder Le disque \/var\/lib\/postgresql est plein à 82 % depuis le \d\d\/\d\d(?:\/\d{4})? à \d\d:\d\d, il y a 3 j Voir l'alerte$/i);
    } finally { await admin.query('update plateforme.service_alerte set fin = null where id = $1', [ouvert]); }
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('une chose surveillée s\'ouvre sur ce qui est en jeu, et sur la page où la lire ; ce qui s\'est passé tient en huit lignes, le reste d\'un geste', async () => {
    const p = await ouvrir(), ligne = p.locator('.c-vs-brique[data-brique="a-la-minute"]'), bouton = ligne.locator('.c-vs-brique-nom');
    expect([await bouton.getAttribute('aria-expanded'), await ligne.locator('.c-vs-brique-plus').count()]).toEqual(['false', 0]);
    await cliquer(bouton);
    await expect.poll(() => ligne.locator('.c-vs-brique-plus').count()).toBe(1);
    expect(await bouton.getAttribute('aria-expanded')).toBe('true');
    // Les deux règles qui la tiennent, chacune avec son enjeu.
    expect(net(await ligne.locator('.c-vs-brique-plus').innerText())).toBe('Ce qui est en jeu La sauvegarde continue Sans elle, on ne revient plus à la minute près : seulement à la nuit d\'avant. '
      + 'La copie de base Sans elle, les journaux archivés ne servent à rien : la restauration à la minute ne peut pas commencer. Voir les sauvegardes Quand la veille prévient');
    await cliquer(bouton);
    await expect.poll(() => ligne.locator('.c-vs-brique-plus').count()).toBe(0);
    await cliquer(bouton);
    await cliquer(ligne.getByRole('link', { name: 'Voir les sauvegardes', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/service/sauvegardes');
    await p.goBack();

    const passe = p.locator('.c-vs-passe'), faits = passe.locator('.c-vs-fait');
    await expect.poll(() => faits.count(), { timeout: 15_000 }).toBe(8);
    const sortes = () => faits.evaluateAll((l) => l.map((e) => e.getAttribute('data-fait')));
    // Du plus récent au plus ancien : l'incident clos, l'alerte d'hier, la version, une nuit, l'exercice, l'autre nuit, l'alerte finie il y a huit jours, la version d'avant.
    const premiers = ['incident', 'alerte', 'versions', 'nuit', 'exercice', 'nuit', 'alerte', 'versions'];
    expect(await sortes()).toEqual(premiers);
    await cliquer(passe.getByRole('button', { name: 'Voir les 2 autres', exact: true }));
    await expect.poll(sortes).toEqual([...premiers, 'alerte', 'maintenance']);
    expect(net(await faits.last().innerText())).toMatch(/^Le \d\d\/\d\d(?:\/\d{4})? \d\d:\d\d Le serveur passe sur une machine plus grande Maintenance, 25 min$|^\d\d\/\d\d \d\d:\d\d Le serveur passe sur une machine plus grande Maintenance, 25 min$/);
    await cliquer(passe.getByRole('button', { name: 'En montrer moins', exact: true }));
    await expect.poll(() => faits.count()).toBe(8);
    expect(net(await passe.locator('.c-vs-suite').innerText())).toMatch(/^Voir les 2 autres \d\d nuits sur \d\d sauvegardées sans problème Nuit par nuit$/);
    // Un seul de plus que huit : il se montre, plutôt qu'un bouton « Voir les 1 autres ».
    await admin.query('delete from plateforme.service_alerte where cle = \'archivage\'');
    await p.reload();
    await expect.poll(sortes, { timeout: 15_000 }).toEqual([...premiers, 'maintenance']);
    expect(await passe.getByRole('button').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('à côté : les trente jours, ce qui est en ligne et la machine, chacun avec ce sur quoi il s\'appuie', async () => {
    const p = await ouvrir(), carte = (c: string) => p.locator(`.c-vs-${c}`).innerText().then(net);
    // Trois minutes sans réponse sur quarante-trois mille : la part, la coupure, et ce que ce chiffre ne voit pas.
    expect(await carte('trente-jours')).toMatch(/^30 derniers jours > 99,99 % \d\d\/\d\d aujourd'hui Une coupure en 30 jours : 3 min, .+\d\d:\d\d\. (?:Mesurée sur [\d ]+ des [\d ]+ minutes de la période ; les autres n'ont pas été relevées\. )?Ce chiffre est celui que le serveur voit de lui-même\. .+ sans compter\.$/);
    expect(await carte('en-ligne')).toMatch(/^En ligne Voir les versions ccccccc depuis .+\d\d:\d\d 2 mises en ligne en 30 jours$/);
    // La charge se dit sur les quatre processeurs : 1,3 travail en cours, c'est un tiers de la machine, pas 130 %.
    expect(await carte('machine')).toMatch(/^La machine Disque \/ 41 % Alerte à 75 %, grave à 90 % Disque \/var\/lib\/postgresql 82 % Alerte à 75 %, grave à 90 % La mémoire 52 % Au plus 52 % dans l'heure Le processeur 33 % Au plus 33 % dans l'heure Relevé .+\d\d:\d\d\.$/);
    // La couleur ne parle jamais seule : le disque qui se remplit le dit aussi par son alerte, dans la liste.
    expect(await p.locator('.c-vs-machine .c-sv-jauge').evaluateAll((l) => l.map((e) => /c-ton-(\w+)/.exec(e.className)?.[1]))).toEqual(['bon', 'attention', 'bon', 'bon']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  // (1.390.524) L'échelle s'arrêtait à une fois et demie le temps promis : une journée deux fois trop lente se lisait comme une journée tout juste.
  it('le temps de réponse : plus lent que promis, il se voit en entier, au-dessus du temps promis', async () => {
    const p = await ouvrir();
    await cliquer(p.locator('.c-vs-mesure[data-mesure="temps"]'));
    const trace = p.locator('.c-vs-graphe .c-courbe').first();
    await expect.poll(async () => (await trace.locator('.c-courbe-ligne').allInnerTexts()).map(net)).toEqual(['', '200 ms', '400 ms', '600 ms']);
    expect(net(await trace.locator('.c-seuil').innerText())).toBe('promis : 300 ms');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mal: string[] = [];
    for (const largeur of [1440, 1366, 1280, 1200, 1181, 1024, 861, 768, 701, 600, 390, 360, 320]) {
      const p = await ouvrir({ largeur, doigt: largeur <= 1024 });
      // Les trente jours d'une chose : à côté d'elle quand la place y est ; à l'étroit, ils attendent qu'on l'ouvre.
      const bandes = () => p.locator('.c-vs-brique').evaluateAll((l) => l.map((e) => (e.querySelector<HTMLElement>('.c-bande')?.offsetParent ? 1 : 0)).reduce<number>((s, x) => s + x, 0));
      const avant = await bandes();
      if (largeur >= 1024 ? avant !== 10 : largeur <= 600 && avant !== 0) mal.push(`à ${largeur} : ${avant} bandes montrées avant d'ouvrir`);
      await p.locator('.c-vs-brique-nom').evaluateAll((l) => { l.forEach((b) => { (b as HTMLElement).click(); }); });
      await p.locator('.c-vs-suite button').evaluateAll((l) => { l.forEach((b) => { (b as HTMLElement).click(); }); });
      await expect.poll(async () => [await p.locator('.c-vs-brique-plus').count(), await bandes(), await p.locator('.c-sv-chiffres tbody tr').count() > 0]).toEqual([10, 10, true]);
      for (const m of ['requetes', 'temps', 'pannes']) {
        await p.locator(`.c-vs-mesure[data-mesure="${m}"]`).evaluate((b) => { (b as HTMLElement).click(); });
        await expect.poll(() => p.locator('.c-vs-mesure[aria-pressed="true"]').getAttribute('data-mesure')).toBe(m);
        const fautes = await p.evaluate((tactile) => {
          const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
          const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
          for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
            if (e.closest('svg, .c-courbe, .c-barres, .c-cache') || !e.offsetParent) continue;
            const c = getComputedStyle(e);
            // Le tableau des chiffres et la rangée des onglets défilent au doigt : eux seuls ont le droit d'être plus larges qu'eux-mêmes.
            if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
          }
          const mots = (e: Element) => {
            const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
            for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
            return l;
          };
          for (const l of document.querySelectorAll('.c-vs .c-sv-entete-titre, .c-vs .c-en-tete, .c-vs-etat, .c-vs-sujet, .c-vs-sujet-sous, .c-vs-brique, .c-vs-brique-plus dl > div, .c-vs-brique-plus > p, .c-vs-mesures, .c-vs-mesure, .c-vs-graphe, .c-sv-cles, .c-vs-fait, .c-vs-suite, .c-vs .c-au-carte, .c-vs .c-au-carte-tete, .c-sv-jauge-tete')) {
            const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
            b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
              if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
            }));
          }
          // Les chiffres de l'échelle tiennent dans leur marge : ni sous le bord de la page, ni sur le tracé.
          for (const g of document.querySelectorAll<HTMLElement>('.c-vs-graphe .c-courbe-ligne > .c-num')) {
            const r = g.getBoundingClientRect(), bord = g.closest('.c-vs-activite')?.getBoundingClientRect().left ?? 0, trace = g.closest('.c-courbe-trace')?.getBoundingClientRect().left ?? 0;
            if (r.width && (r.left < bord - 0.5 || r.right > trace + 1)) f.push(`un chiffre de l'échelle hors de sa marge : « ${dit(g)} »`);
          }
          // Une chose surveillée se nomme en deux lignes au plus.
          for (const n of document.querySelectorAll('.c-vs-brique-nom .c-pn-etat')) { const h = n.getBoundingClientRect().height; if (h > 46) f.push(`un nom sur trois lignes : « ${dit(n)} »`); }
          // Au doigt, chaque chose à toucher fait 44 points de haut.
          if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-vs-brique-nom, .c-vs-mesure, .c-vs .c-pilule, .c-vs-sujet .c-btn, .c-vs-suite :is(a, button), .c-vs-brique-plus a, .c-vs-fait a')) {
            if (e.offsetParent && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
          }
          return f;
        }, largeur <= 860);
        fautes.forEach((x) => { const s = `à ${largeur} (${m}) : ${x}`; if (!mal.some((y) => y.startsWith(`à ${largeur} `) && y.endsWith(x))) mal.push(s); });
      }
      await fermer(p);
    }
    expect(mal).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);

  // En dernier : il règle tout ce qui était ouvert.
  it('rien d\'ouvert : « Tout marche », et aucun bouton principal ; mais une veille qui se tait, ou qui n\'existe pas, ne le dit jamais', async () => {
    await admin.query('update plateforme.service_alerte set fin = now() where fin is null');
    const id = String((await admin.query('select id from plateforme.service_incident where clos_le is null')).rows[0]?.id);
    expect((await api('POST', `/console/service/incidents/${id}/clore`, jD, { fin: new Date().toISOString(), effet: '214 factures ont attendu en file.', cause: 'La TTN était en maintenance.', change: 'La file se voit sur la console.', suites: [], motif: 'compte rendu écrit' })).statut).toBe(200);
    laVeille({});
    const p = await ouvrir();
    expect(await etat(p)).toMatch(/^Tout marche La veille a regardé (?:à l'instant|il y a \d min), et rien ne dépasse ses seuils\.$/);
    expect([await p.locator('.c-vs-moment').count(), await p.locator('main .c-btn-principal').count()]).toEqual([0, 0]);
    expect(net(await p.locator('.c-vs-surveille .c-en-tete').innerText())).toMatch(/^Ce que SkanFact surveille 10 sur 10 vont bien/);
    // La veille s'est tue : on ne sait plus rien, et rien n'est vert.
    const tue = new Date(Date.now() - 40 * MIN);
    fs.utimesSync(veille, tue, tue);
    await p.reload();
    await expect.poll(() => etat(p).catch(() => ''), { timeout: 15_000 }).toMatch(/^La veille ne répond plus Son dernier passage : .+ regarde le serveur\.$/);
    const etats = () => p.locator('.c-vs-brique').evaluateAll((l) => [...new Set(l.map((e) => e.getAttribute('data-etat')))]);
    expect(await etats()).toEqual(['nonmesure']);
    expect(net(await p.locator('.c-vs-surveille .c-en-tete').innerText())).toMatch(/^Ce que SkanFact surveille Rien de mesuré/);
    // Aucune veille sur ce serveur : non mesuré, et pourquoi.
    fs.rmSync(veille);
    await p.reload();
    await expect.poll(() => etat(p).catch(() => ''), { timeout: 15_000 }).toMatch(/^Non mesuré Aucune veille ne tourne sur ce serveur .+ rien n'est vert sans mesure\.$/);
    expect(await etats()).toEqual(['nonmesure']);
    expect(net(await p.locator('main').innerText())).not.toContain('Tout marche');
    laVeille({});
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);
});
