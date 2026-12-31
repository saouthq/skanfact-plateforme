// « Sauvegardes » (docs/console.md C14 et § 1.390.522 ; web/console/src/ecrans/Sauvegardes.tsx), un mois de copies :
//  - ce que la plus grave ferait perdre se lit en tête ; chaque copie est une ligne, celle qui ne va pas la première, et s'ouvre sur sa façon de faire,
//    son retard ou ses exercices, et la commande à copier ;
//  - chaque promesse dit une seule raison : ce qui la prouve, ou ce qui l'empêche ;
//  - une nuit où quelque chose a manqué se nomme ; les autres se comptent, et toutes se lisent d'un geste ;
//  - une remise dit sa minute, sa durée et qui l'a préparée ; la technique en lit le nombre, jamais le client ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche ;
//  - tout va bien, « Tout est copié » ; mais jamais quand la veille s'est tue ou n'existe pas.
// (Les mots, seuls, dans tests/console/sauvegardes-en-mots-1390-522.test.ts ; un relevé périmé, dans console-service.test.ts.)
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

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const MIN = 60_000, HEURE = 60 * MIN, JOUR = 24 * HEURE;
// Un nom et un motif où un mot est plus long que l'écran d'un téléphone : ils se coupent, ils ne poussent pas la page.
const CLIENT = 'Société DistributionAlimentaireInternationaleDuSahel', FICHIER = 'export_des_clients_du_grand_sahel_2026_corrige_final';

describe('les sauvegardes de la console (1.390.522)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-522-')), veille = path.join(dossier, 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jT = '', client = '';
  const maintenant = Math.floor(Date.now() / MIN) * MIN, ilYA = (ms: number) => new Date(maintenant - ms).toISOString();
  // La dernière nuit : sa sauvegarde date de trois heures, celle d'avant d'un jour de plus. Le jour d'une nuit est celui de Tunis.
  const nuit = (n: number, plus = 0) => ilYA(3 * HEURE + n * JOUR - plus), jourDe = (iso: string) => new Date(Date.parse(iso) + HEURE).toISOString().slice(0, 10);

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const connexion = async (email: string) => String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  // Quelqu'un de l'équipe, et sa session de console.
  const equipier = async (role: 'direction' | 'technique', nom: string) => {
    const email = `s522-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', await connexion(email), { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des sauvegardes');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const ouvrir = async (o: { jeton?: string; largeur?: number; doigt?: boolean } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', permissions: ['clipboard-read', 'clipboard-write'], ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, o.jeton ?? jD);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/#/service/sauvegardes`);
    await p.locator('.c-sg-copies .c-vs-brique').first().waitFor({ timeout: 20_000 });
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  // Ce que la veille écrit, et son relevé de la minute : la page ne croit qu'un relevé de moins de cinq minutes.
  const laVeille = () => { fs.writeFileSync(veille, JSON.stringify({ problemes: {} })); fs.utimesSync(veille, new Date(), new Date()); };
  let copies: { archivage: { enMarche: boolean }; horsMachine: { regle: boolean; attenteDepuis: string | null } } = { archivage: { enMarche: true }, horsMachine: { regle: true, attenteDepuis: ilYA(70 * MIN) } };
  const releve = async () => {
    const m = Math.floor(Date.now() / MIN) * MIN;
    await admin.query(`insert into plateforme.service_releve (minute, repond, charge_cent, memoire, processeurs, disques, version, archive_le, copies, regles) values ($1, true, 130, 52, 4, '[{"point":"/","pourcent":41}]', repeat('a', 40), $2, $3, '{}')
      on conflict (minute) do update set archive_le = excluded.archive_le, copies = excluded.copies`, [new Date(m).toISOString(), new Date(m - 40_000).toISOString(), JSON.stringify(copies)]);
  };
  const vider = () => admin.query(`truncate plateforme.service_minute, plateforme.service_heure, plateforme.service_route, plateforme.service_releve,
    plateforme.service_alerte, plateforme.service_nuit, plateforme.service_envoi, plateforme.service_sourdine, plateforme.service_demande`);
  const etat = (p: Page) => p.locator('.c-vs-etat').innerText().then(net);
  const copie = (p: Page, id: string) => p.locator(`.c-sg-copies .c-vs-brique[data-brique="${id}"]`);

  beforeAll(async () => {
    await admin.connect();
    await vider();
    laVeille();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await equipier('direction', 'Amira Essai');
    jT = await equipier('technique', 'Abderrahmane Ben Mustapha');
    // Un mois de veille ; il y a cinq heures, la copie hors de la machine a pris jusqu'à neuf minutes de retard, et depuis 70 minutes plus rien ne part.
    await admin.query(`insert into plateforme.service_releve (minute, repond, charge_cent, memoire, processeurs, disques, version, archive_le, copies, regles)
      select m, true, 130, 52, 4, '[{"point":"/","pourcent":41}]', repeat('a', 40), m - interval '40 seconds', jsonb_build_object('archivage', jsonb_build_object('enMarche', true), 'horsMachine', jsonb_build_object('regle', true,
        'attenteDepuis', case when m > $1::timestamptz - interval '70 minutes' then to_jsonb($1::timestamptz - interval '70 minutes')
          when m between $1::timestamptz - interval '309 minutes' and $1::timestamptz - interval '300 minutes' then to_jsonb($1::timestamptz - interval '309 minutes') else 'null'::jsonb end)), '{}'
      from generate_series($1::timestamptz - interval '30 days', $1::timestamptz, interval '1 minute') m`, [new Date(maintenant).toISOString()]);
    // Vingt-huit nuits : une sans copie hors de la machine, une où la sauvegarde et la copie entière ont échoué ; un exercice raté, un réussi ensuite ; et une base qui grandit, sauf une nuit.
    for (let n = 0; n < 28; n++) {
      const s = { le: nuit(n), ok: n !== 9, ...(n === 9 ? {} : { lignes: 1_500_000 - n * 4_000 - (n === 14 ? 30_000 : 0), migrations: 340 }), horsMachine: { le: nuit(n, 20 * MIN), ok: n !== 4 } };
      const e = n === 6 || n === 7 ? { le: nuit(n, 90 * MIN), ok: n === 6, secondes: n === 6 ? 1262 : 340, ...(n === 6 ? { lignes: 1_476_000, migrations: 340 } : {}) } : null;
      await admin.query('insert into plateforme.service_nuit (jour, sauvegarde, copie_de_base, restauration) values ($1, $2, $3, $4)', [jourDe(nuit(n)), JSON.stringify(s), JSON.stringify({ le: nuit(n, 15 * MIN), ok: n !== 9 }), e ? JSON.stringify(e) : null]);
    }
    await admin.query(`insert into plateforme.service_alerte (cle, regle, titre, grave, a_ete_grave, faire, debut) values ('hors-machine', 'hors-machine', 'la copie hors de la machine est en retard de 70 minutes', true, true, 'Regarde le serveur.', $1)`, [ilYA(10 * MIN)]);
    // Une entreprise au nom long, remise deux fois : la première sans l'essai qui la mesure, la seconde préparée dans la console.
    const email = `s522-client-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Sonia Essai', motDePasse: MDP });
    client = String((await api('POST', '/entreprises', await connexion(email), { raisonSociale: CLIENT })).corps.id);
    const remise = (ms: number, apres: Record<string, unknown>) => admin.query(`insert into socle.audit (instant, entreprise, geste, objet_type, objet_id, avant, apres) values ($1, $2, 'socle.entreprise.remettre', 'entreprise', $2, '{}', $3)`, [new Date(Date.now() - ms).toISOString(), client, JSON.stringify(apres)]);
    await remise(3 * JOUR, { motif: `un import doublé, ${FICHIER}`, minute: '2026-10-12 14:20', numerosRetires: [] });
    expect((await api('POST', '/console/service/remise', jD, { entreprise: client, minute: `${jourDe(nuit(1))} 14:03`, motif: 'deux cents clients effacés par erreur' })).statut).toBe(201);
    await remise(0, { motif: 'deux cents clients effacés par erreur', minute: `${jourDe(nuit(1))} 14:03`, numerosRetires: ['F-1', 'F-2'], secondes: 2537 });
  }, 180_000);
  afterAll(async () => {
    await vider();
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });
  beforeEach(async () => { laVeille(); await releve(); });

  it('ce que la plus grave ferait perdre d\'abord ; chaque copie s\'ouvre sur sa façon de faire, et la commande se copie', async () => {
    const p = await ouvrir(), lignes = p.locator('.c-sg-copies .c-vs-brique');
    expect(await etat(p)).toMatch(/^Une chose à regarder Si la machine était perdue maintenant, on perdrait les 1 h 1\d qui attendent encore\.$/);
    expect(await lignes.evaluateAll((l) => l.map((e) => [e.getAttribute('data-brique'), e.getAttribute('data-etat')]))).toEqual(
      [['hors-machine', 'grave'], ['sauvegarde', 'bon'], ['a-la-minute', 'bon'], ['restauration', 'bon'], ['verrou', 'ailleurs'], ['secours', 'ailleurs']]);
    expect(net(await p.locator('.c-sg-copies .c-en-tete').innerText())).toMatch(/^Les copies 3 sur 4 vont bien/);
    expect(net(await copie(p, 'hors-machine').innerText())).toMatch(/^La copie hors de la machine : grave Rien n'est parti depuis 1 h 1\d$/);
    expect(net(await copie(p, 'sauvegarde').innerText())).toMatch(/^La sauvegarde de la nuit : bon Faite et relue (?:aujourd'hui|hier), \d\d:\d\d ; 1 500 000 lignes comptées$/);
    // Trente jours à côté de ce que la veille mesure ; rien à côté de ce que la console ne voit pas.
    expect(await lignes.evaluateAll((l) => l.map((e) => e.querySelectorAll('.c-bande').length))).toEqual([1, 1, 1, 1, 0, 0]);
    // Les commandes ne se montrent qu'à la demande, sous la copie qu'elles concernent.
    expect(await p.locator('.c-sg-copies .c-al-commande').count()).toBe(0);
    await cliquer(copie(p, 'hors-machine').locator('.c-vs-brique-nom'));
    const plus = copie(p, 'hors-machine').locator('.c-vs-brique-plus');
    await expect.poll(() => plus.count()).toBe(1);
    expect(net(await plus.innerText())).toMatch(/^Tout ce qui est écrit part chiffré, chaque minute, chez un autre hébergeur\. Au-delà de 15 minutes de retard, la veille prévient\. Le retard de la copie hors de la machine, heure par heure /);
    // Vingt-quatre heures, et le seuil : la dernière dépasse, celle d'il y a cinq heures non.
    const barres = await plus.locator('.c-baton').evaluateAll((l) => l.map((e) => (e.classList.contains('c-baton-haut') ? 'haut' : e.classList.contains('c-baton-zero') ? 'zero' : e.classList.contains('c-baton-sans') ? 'sans' : 'bas')));
    expect([barres.length, barres.at(-1), barres.filter((x) => x === 'bas').length >= 1, barres.includes('sans')]).toEqual([24, 'haut', true, false]);
    // Le seuil se lit : son étiquette n'est pas posée sur les barres qui le dépassent.
    expect(await plus.locator('.c-seuil > span').evaluate((e) => {
      const r = e.getBoundingClientRect();
      return [e.textContent.replace(/\s+/g, ' '), [...document.querySelectorAll('.c-sg-graphe .c-baton-haut > span')].filter((b) => { const x = b.getBoundingClientRect(); return Math.min(r.right, x.right) - Math.max(r.left, x.left) > 1 && Math.min(r.bottom, x.bottom) - Math.max(r.top, x.top) > 1; }).length];
    })).toEqual(['15 min', 0]);
    const commande = plus.locator('.c-al-commande').first();
    await cliquer(commande.getByRole('button'));
    await expect.poll(() => commande.getByRole('button').innerText().then(net)).toBe('Copié');
    expect(await p.evaluate(() => navigator.clipboard.readText())).toBe(await commande.locator('code').innerText());
    // L'exercice : ses derniers résultats, le raté compris.
    await cliquer(copie(p, 'restauration').locator('.c-vs-brique-nom'));
    await expect.poll(() => p.locator('.c-sg-exercices li').allInnerTexts().then((l) => l.map(net))).toEqual([
      expect.stringMatching(/^Réussi .+\d\d:\d\d 22 min, 1 476 000 lignes$/), expect.stringMatching(/^Raté .+\d\d:\d\d 6 min$/)]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('si un malheur arrive : chaque promesse et sa seule raison ; à côté, jusqu\'où on sait revenir et la base qui grandit', async () => {
    const p = await ouvrir(), lignes = p.locator('.c-sg-malheurs tbody tr');
    expect(net(await p.locator('.c-sg-malheurs .c-en-tete').innerText())).toBe('Si un malheur arrive 2 promesses tenues sur 5');
    const lus = await lignes.evaluateAll((l) => l.map((e) => [e.getAttribute('data-promesse'), e.getAttribute('data-etat'), [...(e as HTMLTableRowElement).cells].map((c) => c.innerText.replace(/[\s\u202f\u00a0]+/g, ' ').trim())]));
    expect(lus).toEqual([
      ['programme', 'pas_encore', ['Le programme s\'arrête Une panne, une mise à jour ratée.', 'Rien', '1 min', expect.stringMatching(/^Pas encore possible (?:Aucun exemplaire|Un seul exemplaire|\d+ exemplaires).+\.$/)]],
      ['base', 'tenue', ['La base tombe Un disque, une corruption.', '1 min', '1 h', expect.stringMatching(/^Tenue Exercice du \d\d\/\d\d\/\d{4} : base remise en 22 min\.$/)]],
      ['site', 'pas_tenue', ['Le site est perdu Un incendie, l\'hébergeur qui ferme.', '5 min', '4 h', expect.stringMatching(/^Pas tenue Au pire des dernières 24 heures, la copie avait 1 h 1\d de retard\.$/)]],
      ['entreprise', 'tenue', ['Une entreprise s\'est trompée Un import qui double tout ; pour elle seule.', 'Rien', '4 h', expect.stringMatching(/^Tenue Remise du .+ : l'entreprise est revenue à sa minute en 43 min\.$/)]],
      ['rancongiciel', 'inverifiable', ['Un rançongiciel Un attaquant qui chiffre tout.', '1 j', '1 j', expect.stringMatching(/^Invérifiable d'ici Le verrou se règle chez le fournisseur .+\.$/)]],
    ]);
    const carte = (c: string) => p.locator(`.c-sg-${c}`).innerText().then(net);
    expect(await carte('revenir')).toMatch(/^Revenir en arrière .+\d\d:\d\d La plus ancienne minute où l'on sait revenir\. On garde 14 sauvegardes de nuit, et chaque changement pendant 35 jours\.$/);
    expect(await carte('calendrier')).toBe('Le calendrier La sauvegarde Chaque nuit, 03:30 La copie de base Chaque nuit, 03:45 L\'exercice Le 1er du mois, 05:00');
    // La nuit qui en a compté moins que la veille se nomme : trente mille de moins qu'attendu, quatre mille gagnées entre-temps.
    expect(await carte('base')).toMatch(/^La base 1 500 000 lignes .*108 000 de plus en 27 nuits\. La nuit du .+ en a compté 26 000 de moins que celle d'avant : si rien n'a été effacé exprès, c'est à regarder\.$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('une nuit où quelque chose a manqué se nomme, les autres se comptent comme sur la vue d\'ensemble, et toutes se lisent d\'un geste', async () => {
    const p = await ouvrir(), nuits = p.locator('.c-sg-nuits');
    expect((await nuits.locator('.c-sg-manquee').allInnerTexts()).map(net)).toEqual([
      expect.stringMatching(/^Nuit du .+ La copie n'est pas arrivée hors de la machine$/), expect.stringMatching(/^Nuit du .+ La sauvegarde a échoué ; la copie de base a échoué$/)]);
    expect(net(await nuits.locator('.c-vs-suite').innerText())).toBe('26 nuits sur 28 sauvegardées sans problème Voir les 28 nuits');
    expect(await nuits.locator('table').count()).toBe(0);
    await cliquer(nuits.getByRole('button', { name: 'Voir les 28 nuits', exact: true }));
    await expect.poll(() => nuits.locator('tbody tr').count()).toBe(28);
    expect(await nuits.locator('.c-vs-suite button').getAttribute('aria-expanded')).toBe('true');
    // La nuit de l'exercice et celle où tout a manqué, dans leurs colonnes : la marque, et le mot pour qui ne voit pas la couleur.
    const cases = (n: number) => nuits.locator('tbody tr').nth(n).locator('td').evaluateAll((l) => l.map((c) => c.textContent.replace(/[\s\u202f\u00a0]+/g, ' ').trim()));
    expect(await cases(6)).toEqual([expect.stringMatching(/^\d\d:\d\d.*réussie$/), '1 476 000', expect.stringMatching(/^\d\d:\d\d.*réussie$/), expect.stringMatching(/^\d\d:\d\d.*réussie$/), expect.stringMatching(/^\d\d:\d\d.*réussie$/)]);
    expect(await cases(9)).toEqual([expect.stringMatching(/^\d\d:\d\d.*ratée$/), '—', expect.stringMatching(/^\d\d:\d\d.*ratée$/), expect.anything(), '—']);
    await cliquer(nuits.getByRole('button', { name: 'Cacher les nuits', exact: true }));
    await expect.poll(() => nuits.locator('table').count()).toBe(0);
    // La même phrase, au même compte, sur la vue d'ensemble.
    await p.goto(`${serveur.adresse}/console/#/service`);
    await expect.poll(() => p.locator('.c-vs-passe .c-vs-suite').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/26 nuits sur 28 sauvegardées sans problème Nuit par nuit$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('une remise dit sa minute, sa durée et qui l\'a préparée ; la technique en lit le nombre, jamais le client', async () => {
    const p = await ouvrir(), miennes = p.locator('.c-sg-remise', { hasText: CLIENT });
    expect((await miennes.allInnerTexts()).map(net)).toEqual([
      expect.stringMatching(new RegExp(`^.+ ${CLIENT} deux cents clients effacés par erreur Revenue à la minute du \\d\\d/\\d\\d/\\d{4}, 14:03\\. En 43 min\\. 2 numéros retirés\\. Préparée par Amira Essai\\.$`)),
      expect.stringMatching(new RegExp(`^.+ ${CLIENT} un import doublé, ${FICHIER} Revenue à la minute du 12/10/2026, 14:20\\. Durée non mesurée : faite sans l'essai qui la mesure\\.$`))]);
    expect(await miennes.first().getByRole('link').getAttribute('href')).toBe(`#/clients/${client}`);
    // La fenêtre dit d'avance ce qui va se passer, et rend deux commandes à copier.
    await cliquer(p.getByRole('button', { name: 'Préparer une remise…', exact: true }));
    const f = p.getByRole('dialog');
    await f.waitFor();
    expect(net(await f.innerText())).toMatch(/L'essai reprend la base de la minute à côté, .+ rien ne change chez le client\./);
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    await fermer(p);

    const t = await ouvrir({ jeton: jT });
    expect(net(await t.locator('.c-sg-remises').innerText())).toMatch(/^Remettre une entreprise Une entreprise qui s'est trompée .+ puis la remise\. \d+ remises faites, la dernière .+ : la direction seule le lit$/);
    expect([await t.getByRole('button', { name: 'Préparer une remise…', exact: true }).count(), await t.locator('.c-sg-remise').count()]).toEqual([0, 0]);
    expect(net(await t.locator('body').innerText())).not.toContain(CLIENT);
    expect(erreurs).toEqual([]);
    await fermer(t);
  }, 60_000);

  it('la page entière, de 1 440 à 320 points, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mal: string[] = [];
    for (const largeur of [1440, 1366, 1280, 1200, 1181, 1024, 861, 768, 701, 600, 390, 360, 320]) {
      await releve();
      const p = await ouvrir({ largeur, doigt: largeur <= 1024 });
      await p.locator('.c-sg-copies .c-vs-brique-nom').evaluateAll((l) => { l.forEach((b) => { (b as HTMLElement).click(); }); });
      await p.locator('.c-sg-nuits .c-vs-suite button').evaluate((b) => { (b as HTMLElement).click(); });
      await expect.poll(async () => [await p.locator('.c-vs-brique-plus').count(), await p.locator('.c-sg-nuits tbody tr').count(), await p.locator('.c-al-commande').count() >= 2]).toEqual([6, 28, true]);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-courbe, .c-barres, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          // Le tableau des nuits, une commande et la rangée des onglets défilent : eux seuls ont le droit d'être plus larges qu'eux-mêmes.
          if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-sg .c-sv-entete-titre, .c-sg .c-en-tete, .c-vs-etat, .c-vs-brique, .c-vs-brique-plus, .c-sg-geste, .c-al-commande, .c-sg-exercices li, .c-sg-malheurs tr, .c-sg-malheurs :is(th, td), .c-sg-manquee, .c-sg-nuits .c-vs-suite, .c-sg-table tr, .c-sg-remise, .c-sg-remise > div, .c-sg .c-au-carte, .c-sg .c-au-carte-tete, .c-sg-calendrier dl > div')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Une copie se nomme en deux lignes au plus ; ce qu'on perd et le temps pour revenir se lisent sur une seule.
        for (const n of document.querySelectorAll('.c-vs-brique-nom .c-pn-etat')) { const h = n.getBoundingClientRect().height; if (h > 46) f.push(`un nom sur trois lignes : « ${dit(n)} »`); }
        for (const n of document.querySelectorAll('.c-sg-malheurs tbody td.c-num')) { const hauts = new Set(mots(n).map((r) => Math.round(r.top))); if (hauts.size > 1) f.push(`une durée sur deux lignes : « ${dit(n)} »`); }
        // Où on en est se lit au large : à l'étroit, sous le malheur et ses durées, jamais dans une quatrième colonne.
        for (const n of document.querySelectorAll('.c-sg-ou')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 230) f.push(`une raison à l'étroit (${l}) : « ${dit(n)} »`); }
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-sg .c-vs-brique-nom, .c-sg .c-btn, .c-sg .c-vs-suite :is(a, button), .c-sg-remise a')) {
          if (e.offsetParent && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        }
        return f;
      }, largeur <= 860);
      mal.push(...fautes.map((x) => `à ${largeur} : ${x}`));
      await fermer(p);
    }
    expect(mal).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);

  // En dernier : il règle ce qui était ouvert.
  it('tout va bien : « Tout est copié » ; mais une veille qui se tait, ou qui n\'existe pas, ne le dit jamais', async () => {
    await admin.query('update plateforme.service_alerte set fin = now() where fin is null');
    copies = { archivage: { enMarche: true }, horsMachine: { regle: true, attenteDepuis: null } };
    await releve();
    const p = await ouvrir(), etats = () => p.locator('.c-sg-copies .c-vs-brique').evaluateAll((l) => l.map((e) => e.getAttribute('data-etat')));
    expect(await etat(p)).toMatch(/^Tout est copié Si la base tombait maintenant, on perdrait une minute au plus\. La dernière sauvegarde entière : (?:aujourd'hui|hier), \d\d:\d\d\.$/);
    expect(await etats()).toEqual(['bon', 'bon', 'bon', 'bon', 'ailleurs', 'ailleurs']);
    // La copie hors de la machine n'est plus réglée : ce n'est pas une panne, c'est ce qu'on perdrait.
    copies = { archivage: { enMarche: true }, horsMachine: { regle: false, attenteDepuis: null } };
    await releve();
    await p.reload();
    await expect.poll(() => etat(p).catch(() => ''), { timeout: 15_000 }).toBe('Une chose à regarder Si la machine était perdue, tout serait perdu avec elle.');
    // Sans copie, pas de retard à dessiner.
    await cliquer(copie(p, 'hors-machine').locator('.c-vs-brique-nom'));
    await expect.poll(() => copie(p, 'hors-machine').locator('.c-vs-brique-plus').count()).toBe(1);
    expect(await copie(p, 'hors-machine').locator('.c-sg-graphe').count()).toBe(0);
    copies = { archivage: { enMarche: true }, horsMachine: { regle: true, attenteDepuis: null } };
    await releve();
    // La veille s'est tue.
    const tue = new Date(Date.now() - 40 * MIN);
    fs.utimesSync(veille, tue, tue);
    await p.reload();
    await expect.poll(() => etat(p).catch(() => ''), { timeout: 15_000 }).toMatch(/^La veille ne répond plus Son dernier passage : .+ regarde le serveur\.$/);
    // Aucune veille sur ce serveur.
    fs.rmSync(veille);
    await p.reload();
    await expect.poll(() => etat(p).catch(() => ''), { timeout: 15_000 }).toMatch(/^Non mesuré Aucune veille ne tourne sur ce serveur .+ rien n'est vert sans mesure\.$/);
    expect(net(await p.locator('main').innerText())).not.toContain('Tout est copié');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);
});
