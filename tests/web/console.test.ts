// La console de l'équipe SkanFact, à la souris (Console 1 ; docs/console.md ; serveur/console ; web/console). Ce que le
// parcours vérifie, écran ET serveur :
//   - l'entrée en deux étapes, le mot de passe puis le code du téléphone ; un membre sans code en place est refusé avec
//     la raison, sans qu'aucun champ ne soit montré faux (son mot de passe était bon) ;
//   - l'accueil : le plus urgent en haut (le problème grave du service), ses filtres ; chaque chiffre du
//     tableau du matin ouvre la liste qu'il compte, du même nombre — les inscriptions de la semaine comprises, avec un
//     filtre qui se voit et se retire ;
//   - la fiche d'un client : « Prolonger l'essai », l'aperçu calculé au serveur, un motif exigé, puis l'essai prolongé
//     dans la base, son histoire (le motif, l'auteur) et sa ligne au journal ;
//   - le support : de 7 à 30 jours ; hors des bornes, l'aperçu le dit À SA PLACE (le motif ne bouge pas sous la souris),
//     un clic à côté ne ferme pas la fenêtre ; après son geste, la pastille d'« Aujourd'hui » se recompte, et le menu des
//     gestes, vide, n'est plus le bouton principal ;
//   - la technique : l'accueil et le service seulement ; « Clients » lui dit que ce n'est pas son rôle ;
//   - les abonnements : chaque carte ouvre la liste qu'elle compte, du même nombre (C3) ;
//   - les cabinets : passer d'un onglet à l'autre ne déplace pas les onglets ; la liste compte ce que la fiche montre ;
//     sa fiche mène à ses dossiers filtrés, et « Tous » les rend ; la fiche d'un client mène à son cabinet ; une
//     adresse qui ne mène à aucun cabinet le dit, et mène à la liste ;
//   - en clair et en sombre, à l'ordinateur (1440) et au téléphone (390) : l'instrument de rendu ne trouve rien, l'écran
//     des alertes du service et la fenêtre d'une sourdine compris (de vraies alertes, posées par la porte de la veille) ;
//     en langue factice, chaque texte vient du catalogue ;
//   - le service des écrans de l'application ne garde jamais la console.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { LISTE_GESTES_CONSOLE } from '../../serveur/console/gestes.ts';
import { jourEtMoisCourt } from '../../web/console/src/temps.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
// Le texte d'un écran, ses espaces (fines, insécables, retours) ramenées à une seule.
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const jourCourt = (iso: string) => iso.split('-').reverse().join('/');

type Membre = { email: string; prenom: string; nom: string; secret: string; appli: string };

describe('la console de l\'équipe, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-veille-')), 'veille.json');
  const aujourdhui = aujourdhuiATunis();
  const erreurs: string[] = [];
  let n = 0;

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Un compte SkanFact, avec ou sans son code d'application ; dans l'équipe si on lui donne un rôle (par l'outil de
  // l'exploitation, comme le premier membre se pose).
  const membre = async (prenom: string, role: 'direction' | 'support' | 'technique', avecCode = true): Promise<Membre> => {
    const email = `console-web-${prenom.toLowerCase()}-${Date.now()}-${++n}@exemple.tn`;
    const nom = `${prenom} Essai`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = avecCode ? /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '' : '';
    await ajouterALEquipe(admin, email, role, 'essai de la console à la souris');
    return { email, prenom, nom, secret, appli: jeton };
  };
  const code = (m: Membre) => codeTotp(depuisBase32(m.secret), Date.now());
  // Le jeton de la console d'un membre, par l'API (l'entrée à la souris se vérifie une fois, plus bas).
  const jetonConsole = async (m: Membre) => {
    const r = await api('POST', '/console/connexion', undefined, { email: m.email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    const c = await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: code(m) });
    return String(c.corps.jeton);
  };
  // Une personne inscrite et connectée à l'application : son adresse et son jeton.
  const personne = async (sorte: string) => {
    const email = `console-web-${sorte}-${Date.now()}-${++n}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: `${sorte} ${n}`, motDePasse: MDP });
    return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton) };
  };
  const inscrite = async (sorte: string) => (await personne(sorte)).jeton;
  const exiger = (r: { statut: number; corps: Record<string, unknown> }, statut: number) => {
    if (r.statut !== statut) throw new Error(`attendu ${statut}, reçu ${r.statut} : ${JSON.stringify(r.corps)}`);
    return r.corps;
  };
  // Une entreprise inventée, et l'état de son abonnement posé comme le temps l'aurait fait.
  const entreprise = async (nom: string, essaiDans: number, autre: { payeDans?: number; offre?: 'essentiel' | 'complet'; emise?: boolean } = {}) => {
    const jeton = await inscrite('proprio');
    const id = String((await api('POST', '/entreprises', jeton, { raisonSociale: nom })).corps.id);
    // Une facture émise aujourd'hui : sans pièce émise, la fiche ne dessine pas ses douze mois, et rien ne les mesure.
    if (autre.emise) {
      await api('GET', `/entreprises/${id}/dossier-v10`, jeton);
      const client = { id: 'c1', name: 'Chantier Ennasr', address: 'Ennasr 2, Ariana' };
      await api('POST', `/entreprises/${id}/dossier-v10`, jeton, { changements: [{ collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client }] });
      const r = await api('POST', `/entreprises/${id}/dossier-v10/emettre`, jeton, { document: { id: 'f0', type: 'facture', number: '', status: 'brouillon', date: aujourdhui, clientId: 'c1', createdAt: 1,
        lines: [{ label: 'Ciment gris 50 kg', description: '', qty: 1, unit: 'sac', unitPrice: 25, vatRate: 19 }], discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [] },
      client, revision: null, rang: 0, netAPayer: '29.750' });
      if (r.statut !== 200) throw new Error(`la facture du jeu n'est pas émise : ${JSON.stringify(r.corps)}`);
    }
    // Le jour de Tunis, celui de l'écran et du serveur — jamais `current_date`, le jour de la base (en UTC) : entre minuit et
    // une heure à Tunis, ils diffèrent d'un jour, et chaque date attendue tombait à côté.
    await admin.query(`update plateforme.abonnement set essai_jusqu_au = $6::date + $2::int,
        paye_jusqu_au = case when $3::int is null then null else $6::date + $3::int end, offre = $4, periodicite = $5 where entreprise = $1`,
    [id, essaiDans, autre.payeDans ?? null, autre.offre ?? null, autre.offre ? 'annuel' : null, aujourdhui]);
    return id;
  };
  // Le nombre d'organisations de la liste des clients, tel que sa phrase le dit : « 61 organisations », « Une organisation ».
  const totalClients = async (q: Page) => {
    const t = net(await q.locator('.c-liste-resume b').first().innerText());
    return Number(/^(\d+) /.exec(t)?.[1] ?? (/^une /i.test(t) ? 1 : Number.NaN));
  };
  // Une page de la console, à une largeur, un thème et une langue, avec la session d'un membre.
  const ouvrir = async (jeton: string | null, hash: string, o: { largeur?: number; theme?: 'clair' | 'sombre'; factice?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR' });
    await cx.addInitScript(([j, t]) => {
      if (j) sessionStorage.setItem('skanfact.console.jeton', j);
      if (t) localStorage.setItem('skanfact.console.theme', t);
    }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${hash}`);
    await expect.poll(() => p.locator('h1').first().innerText().catch(() => ''), { timeout: 20_000 }).not.toBe('');
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  // Daté de l'instant : la page juge la veille muette à l'âge de ce fichier, et à une autre date que celle de la machine (`.github/horloge`) il gardait la vraie.
  const ecrire = (problemes: Record<string, unknown>) => { fs.writeFileSync(veille, JSON.stringify({ problemes })); fs.utimesSync(veille, new Date(), new Date()); };
  // Ce que la veille voit à l'instant (son fichier) : deux problèmes qu'aucune alerte de la base ne porte encore.
  const PROBLEMES = {
    disque: { titre: 'Le disque est plein à 82 %', grave: false, faire: 'Libère de la place avant 90 %.', depuis: new Date(Date.now() - 3 * 3600_000).toISOString() },
    sauvegarde: { titre: 'La copie hors machine de cette nuit n\'est pas arrivée', grave: true, faire: 'Relance la sauvegarde, puis vérifie la copie.', depuis: new Date(Date.now() - 40 * 60_000).toISOString() },
  };

  // Un cabinet inventé : son associé (le code du téléphone en place, son rôle l'exige), un dossier qu'il tient, un client
  // qui lui a donné son mandat, un autre qui le lui propose.
  const cabinetSeul = async (nom: string) => {
    const associe = await inscrite('associe');
    exiger(await api('POST', '/moi/code', associe, { methode: 'application' }), 200);
    return { associe, cab: exiger(await api('POST', '/cabinets', associe, { nom }), 201) };
  };
  const cabinetAvecDossiers = async (nom: string) => {
    const { associe, cab } = await cabinetSeul(nom);
    // Une collaboratrice invitée, qui accepte : l'équipe compte deux personnes.
    const collab = await personne('collaboratrice');
    const invitation = exiger(await api('POST', `/cabinets/${String(cab.id)}/invitations`, associe, { email: collab.email, role: 'revision' }), 201);
    exiger(await api('POST', '/invitations/accepter', collab.jeton, { jeton: invitation.jeton }), 200);
    const id = String(cab.id);
    const tenu = String(exiger(await api('POST', `/cabinets/${id}/dossiers`, associe, { raisonSociale: 'Cordonnerie de la Console' }), 201).entreprise);
    const client = await inscrite('proprio');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Librairie de la Console' })).corps.id);
    const mandat = String(exiger(await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.code) }), 201).mandat);
    exiger(await api('POST', `/cabinets/${id}/mandats/${mandat}/accepter`, associe), 200);
    const attente = await inscrite('proprio');
    const entAttente = String((await api('POST', '/entreprises', attente, { raisonSociale: 'Pressing de la Console' })).corps.id);
    exiger(await api('POST', `/entreprises/${entAttente}/mandat`, attente, { codeCabinet: String(cab.code) }), 201);
    return { id, nom, client: ent, tenu };
  };

  let direction: Membre, support: Membre, technique: Membre, sansCode: Membre;
  let essaiCalme = '', essaiSupport = '', enLecture = '', abonnee = '', aFacturer = '';
  let cabinet: Awaited<ReturnType<typeof cabinetAvecDossiers>>;

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    ecrire(PROBLEMES);
    // Les alertes du service, par la porte de la veille : une grave et une à regarder, leurs étapes, ce qui est parti, et
    // qui est prévenu (masqué). Les tables du service sont communes à la base de test : on part de tables vides.
    await admin.query('truncate plateforme.service_releve, plateforme.service_alerte, plateforme.service_envoi, plateforme.service_sourdine, plateforme.service_demande');
    await admin.query('delete from plateforme.service_suite; delete from plateforme.service_incident_point; delete from plateforme.service_incident');
    // Une seule heure, lue au début : relue à chaque appel, elle pourrait changer de minute en route.
    const maintenant = Date.now();
    const il = (min: number) => new Date(Math.floor(maintenant / 60_000) * 60_000 - min * 60_000).toISOString();
    await admin.query('select plateforme.noter_veille($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)', [
      JSON.stringify({ minute: il(1), repond: true, charge: 0.4, memoire: 40, processeurs: 2, disques: [{ point: '/var', pourcent: 82 }], version: 'abcdef1', certificat: null, archiveLe: null,
        destinataires: { courriel: { a: 'e•••@•••.tn', pret: true }, sms: { a: '+216 •• ••• 456', pret: false } }, regles: { pannes: { etat: 'calme', part: 0, n: 40 }, temps: { etat: 'trop_peu', p95: null, lectures: 4 } } }),
      JSON.stringify({
        'hors-machine': { titre: 'la copie hors de la machine est en retard de 90 minutes', grave: true, regle: 'hors-machine', faire: 'f', depuis: il(90),
          etapes: [{ texte: 'Sur le serveur, l\'état de la copie :', code: 'sudo systemctl status skanfact-hors-machine' }, { texte: 'La procédure : docs/mise-en-ligne.md, I.' }] },
        'disque:/var': { titre: 'le disque /var est plein à 82 %', grave: false, regle: 'disques', faire: 'f', depuis: il(180),
          etapes: [{ texte: 'Libère de la place. Ce qui le remplit :', code: 'sudo du -xhd1 /var | sort -h | tail -n 8' }] },
      }), '[]',
      JSON.stringify([{ le: il(90), sorte: 'nouveau', cle: 'hors-machine', titre: 't', depuis: il(90), grave: true, courriel: true, sms: false }]),
    ]);
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
    direction = await membre('Amira', 'direction');
    support = await membre('Karim', 'support');
    technique = await membre('Youssef', 'technique');
    sansCode = await membre('Salma', 'technique', false);
    // Arrivée il y a plus de sept jours : elle ne pose plus son code à la connexion (0118), la console le refuse.
    await admin.query(`update plateforme.equipe set ajoute_le = now() - interval '8 days' where utilisateur = (select id from socle.utilisateur where email = $1)`, [sansCode.email]);
    essaiCalme = await entreprise('Quincaillerie de la Console', 2);
    essaiSupport = await entreprise('Boulangerie du Support', 2);
    enLecture = await entreprise('Pharmacie en Lecture Seule', -9);
    // En grâce : son échéance est passée, et nos factures y répondent (14b).
    aFacturer = await entreprise('Menuiserie à Facturer', -3);
    // Inscrite il y a plus d'une semaine : hors de la tuile « Inscriptions », pour que retirer son filtre se voie.
    const ancienne = await entreprise('Clinique Abonnée', -200, { payeDans: 160, offre: 'complet', emise: true });
    abonnee = ancienne;
    await admin.query('update socle.entreprise set cree_le = cree_le - interval \'200 days\' where id = $1', [ancienne]);
    cabinet = await cabinetAvecDossiers('Cabinet de la Console');
    // Un second cabinet, sans dossier : la recherche a quelque chose à écarter.
    await cabinetSeul('Fiduciaire Témoin');
    // Un geste du journal qui nomme un code sans espace (une nouveauté) : au téléphone, il passe à la ligne (vu le
    // 23/10/2026 : « banque_mvkqjt4n53w6 », laissé par un autre test, débordait de l'écran).
    await admin.query(`insert into plateforme.geste_console (qui, role, geste, motif, avant, apres)
      select id, 'direction', 'reglages.nouveaute_ouverte', 'Ouverte à toutes les entreprises', null, '{"nouveaute": "banque_releves_importes_mvkqjt4n53w6"}'::jsonb
        from socle.utilisateur where email = $1`, [direction.email]);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  });
  // La veille écrit chaque minute : sans elle, au bout de cinq minutes, la console la dirait silencieuse.
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('l\'entrée : le mot de passe puis le code du téléphone ; sans code en place, la raison, et aucun champ montré faux', async () => {
    const p = await ouvrir(null, '#/');
    expect(net(await p.locator('h1').first().innerText())).toBe('Se connecter à la console');
    // Sans code du téléphone : refusé avec sa raison, « Ton compte » entre guillemets, et le mot de passe n'est pas faux.
    await p.getByLabel('Ton adresse e-mail', { exact: true }).fill(sansCode.email);
    await p.getByLabel('Ton mot de passe', { exact: true }).fill(MDP);
    await cliquer(p.getByRole('button', { name: 'Continuer', exact: true }));
    const refus = p.locator('.c-alerte-danger');
    await expect.poll(() => refus.innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/code du téléphone/);
    expect(await refus.innerText()).toContain('«\u202fTon compte\u202f»');
    expect(await p.locator('.c-champ-faute').count()).toBe(0);
    // La direction : le mot de passe, puis le code de son application, et la console s'ouvre à son nom.
    await p.getByLabel('Ton adresse e-mail', { exact: true }).fill(direction.email);
    await cliquer(p.getByRole('button', { name: 'Continuer', exact: true }));
    await p.getByLabel('Le code', { exact: true }).fill(code(direction));
    await cliquer(p.getByRole('button', { name: 'Ouvrir la console', exact: true }));
    await expect.poll(() => p.locator('h1').first().innerText(), { timeout: 15_000 }).toBe(`Bonjour ${direction.prenom}`);
    await expect.poll(() => p.locator('.c-trace').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Chaque geste est tracé, à ton nom.');
    await fermer(p);
  }, 60_000);

  it('l\'accueil : le plus urgent en haut, ses filtres, et chaque chiffre ouvre la liste qu\'il compte', async () => {
    // Les relances parties pour d'autres essais, à l'heure de maintenant (tests/abonnement/abonnement.test.ts), ne sont pas
    // celles de cet accueil (vu le 19/10/2026, selon l'ordre des essais).
    await admin.query('delete from plateforme.relance_abonnement where partie_le >= now() - interval \'2 days\'');
    const p = await ouvrir(await jetonConsole(direction), '#/');
    const decider = p.locator('.c-decider .c-ligne-decision');
    await expect.poll(() => decider.count(), { timeout: 15_000 }).toBeGreaterThan(1);
    // Le problème grave du service est en tête, dans « Maintenant » ; la première ligne porte le seul bouton principal de la liste. Un incident majeur, qui passe devant,
    // peut venir d'un autre fichier d'essais joué en même temps sur la même base (console-versions).
    const premiers = p.locator('.c-au-groupe').first(), copie = premiers.locator('.c-ligne-decision', { hasText: 'La copie hors machine de cette nuit n\'est pas arrivée' });
    await expect.poll(() => copie.count(), { timeout: 15_000 }).toBe(1);
    const devant = (await premiers.locator('.c-ligne-decision').allInnerTexts()).map(net);
    expect(devant.slice(0, devant.findIndex((x) => x.includes('La copie hors machine'))).filter((x) => !/Incident (majeur|critique)/.test(x))).toEqual([]);
    expect(net(await premiers.locator('h2').innerText())).toMatch(/^Maintenant \d+$/);
    expect(net(await copie.locator('.c-au-ou-mal').innerText())).toMatch(/^Depuis /);
    expect(await p.locator('.c-au-fil .c-btn-principal').count()).toBe(1);
    expect(await decider.first().locator('.c-btn-principal').count()).toBe(1);
    // À côté, ce que le serveur a fait seul depuis hier : aucune relance ici.
    expect(net(await p.locator('section[aria-labelledby="cote-seul"]').innerText())).not.toContain('Relance à');
    // Le filtre « Clients » ne garde que les clients.
    await cliquer(p.locator('.c-decider .c-pilule', { hasText: 'Clients' }));
    await expect.poll(async () => (await decider.allInnerTexts()).some((x) => x.includes('La copie hors machine'))).toBe(false);
    // Un chiffre d'à côté, et la liste qu'il ouvre : le même nombre.
    const totalDe = totalClients;
    const ongletDe = async (q: Page) => Number(net(await q.locator('.c-lc-onglet[data-onglet="lecture_seule"][aria-pressed="true"] b').innerText({ timeout: 1_000 })));
    for (const [mot, adresse, compte] of [['Lecture seule', '#/abonnements?vue=lecture_seule', ongletDe], ['cette semaine', 'nouvelles=1', totalDe]] as const) {
      await p.goto(`${serveur.adresse}/console/#/`);
      const lien = p.locator('section[aria-labelledby="cote-clients"] a', { hasText: mot });
      await expect.poll(() => lien.count(), { timeout: 15_000 }).toBe(1);
      const valeur = Number(/\d+/.exec(net(await lien.innerText()))?.[0]);
      await cliquer(lien);
      await expect.poll(() => p.evaluate(() => location.hash)).toContain(adresse);
      await expect.poll(() => compte(p).catch(() => NaN), { timeout: 15_000 }).toBe(valeur);
    }
    // Le filtre des inscriptions se voit, et se retire : la liste revient à toutes les entreprises.
    const nouvelles = await totalDe(p);
    await cliquer(p.getByRole('button', { name: 'Retirer ce filtre', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).not.toContain('nouvelles');
    await expect.poll(() => totalDe(p).catch(() => NaN), { timeout: 15_000 }).toBeGreaterThan(nouvelles);
    await fermer(p);
    void enLecture;
  }, 90_000);

  it('les clients : chaque vue du métier ouvre la liste qu\'elle compte ; chaque ligne dit son échéance et ce qu\'elle rapporte ; le tri suit l\'adresse', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/clients');
    const onglet = (cle: string) => p.locator(`.c-lc-onglet[data-onglet="${cle}"]`);
    await expect.poll(() => onglet('tous').getAttribute('aria-pressed'), { timeout: 15_000 }).toBe('true');
    // Les onglets se comptent avec la liste : on attend qu'ils soient lus avant de les croire.
    const nDe = (cle: string) => onglet(cle).locator('b').innerText().then(Number);
    await expect.poll(() => nDe('tous'), { timeout: 15_000 }).toBeGreaterThan(0);
    await expect.poll(() => totalClients(p).catch(() => Number.NaN), { timeout: 15_000 }).toBe(await nDe('tous'));
    // Les deux essais qui finissent dans deux jours sans une pièce sont à appeler ; la cordonnerie que tient le cabinet est à convertir. Chaque onglet, et chaque
    // choix de « Plus », ouvre une liste, lue au serveur pour lui, qui compte ce qu'il annonçait ; choisi dans « Plus », il devient un onglet.
    for (const [cle, vue, nom] of [['a_appeler', 'a_appeler', null], ['arrivees', 'arrivees', 'Arrivées'], ['tenus', 'tenus', 'Tenus à convertir'], ['tous', null, null]] as const) {
      if (nom) await cliquer(p.getByRole('button', { name: 'D\'autres façons de ranger les clients', exact: true }));
      const cible = nom ? p.locator('.c-menu-liste button', { hasText: nom }) : onglet(cle);
      const n = nom ? Number(/\((\d+)\)$/.exec(net(await cible.locator('b').innerText()))?.[1]) : await nDe(cle);
      expect(n).toBeGreaterThan(cle === 'a_appeler' ? 1 : 0);
      const lue = p.waitForResponse((r) => r.url().includes('/console/entreprises?') && (vue ? r.url().includes(`vue=${vue}`) : !r.url().includes('vue=')));
      await cliquer(cible);
      await lue;
      await expect.poll(() => totalClients(p).catch(() => Number.NaN), { timeout: 15_000 }).toBe(n);
      expect(await onglet(cle).getAttribute('aria-pressed')).toBe('true');
      await expect.poll(() => nDe(cle)).toBe(n);
      expect(await p.locator('.c-lc-onglet[aria-pressed="true"]').count()).toBe(1);
      expect(await p.evaluate(() => location.hash)).toBe(vue ? `#/clients?vue=${vue}` : '#/clients');
      // Les arrivées (0127) : la colonne de l'usage devient celle de l'arrivée — ses cinq points, son jour, et la marche qui vient dite en mots (la couleur n'est
      // jamais seule).
      if (cle === 'arrivees') {
        expect((await p.locator('.c-table-clients thead').innerText()).toLocaleLowerCase('fr')).toContain('son arrivée');
        const premiere = p.locator('.c-table-clients tbody tr').first();
        expect(await premiere.locator('.c-ar-point').count()).toBe(5);
        expect(net(await premiere.locator('.c-cl-usage').innerText())).toMatch(/^Jour \d+ (.+ d'ici le \d{2}\/\d{2}|.+ : \d+ j de retard|Arrivée complète)$/);
      }
    }
    // La clinique abonnée : son renouvellement dans 160 jours, et 690 DT hors taxes par an au prix du jour. La pharmacie
    // en lecture seule n'a plus d'échéance : la colonne État dit depuis quand, et la date n'est écrite qu'une fois.
    // (La base des tests est commune : chaque ligne se trouve par la recherche, jamais par son rang.)
    const ligne = async (nom: string) => {
      await p.locator('.c-liste-outils').getByRole('searchbox').fill(nom);
      const l = p.locator('.c-table-clients tbody tr', { hasText: nom });
      await expect.poll(() => p.locator('.c-table-clients tbody tr').count().then(async (n) => n === 1 && await l.count() === 1), { timeout: 15_000 }).toBe(true);
      return l;
    };
    const clinique = await ligne('Clinique Abonnée');
    expect(net(await clinique.locator('.c-cl-echeance').innerText())).toBe(`${net(jourEtMoisCourt(plusJours(aujourdhui, 160)))} Dans 160 j`);
    expect(await clinique.locator('.c-cl-echeance time').getAttribute('title')).toBe(jourCourt(plusJours(aujourdhui, 160)));
    expect(net(await clinique.locator('.c-cl-par-an').innerText())).toBe('690,000 DT');
    // Ce que rapporte la liste : la clinique seule, abonnée à l'année au Complet ; au pied, de quand datent ses chiffres (C65 : le calcul que l'équipe partage).
    expect(net(await p.locator('.c-liste-resume').innerText())).toBe('Une organisation, dont un abonnement qui se renouvelle : 690,000 DT hors taxes par an');
    expect(net(await p.locator('.c-lc-calcul').innerText())).toMatch(/^Chiffres de \d\d:\d\d Actualiser$/);
    const pharmacie = await ligne('Pharmacie en Lecture Seule');
    const hier = net(jourEtMoisCourt(plusJours(aujourdhui, -1)));
    expect(net(await pharmacie.locator('.c-cl-echeance').innerText())).toBe('—');
    expect(net(await pharmacie.locator('.c-cl-etat').innerText())).toBe(`Lecture seule Depuis le ${hier}`);
    expect(net(await pharmacie.innerText()).split(hier).length).toBe(2);
    const quincaillerie = await ligne('Quincaillerie de la Console');
    expect(net(await quincaillerie.innerText()).split(net(jourEtMoisCourt(plusJours(aujourdhui, 2)))).length).toBe(2);
    await p.locator('.c-liste-outils').getByRole('searchbox').fill('');
    // Le tri par échéance : la plus proche d'abord, et l'adresse le garde.
    await p.locator('.c-tri select').selectOption('echeance');
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/clients?tri=echeance');
    const dates = () => p.locator('.c-cl-echeance time').evaluateAll((x) => x.map((t) => (t as HTMLTimeElement).dateTime));
    await expect.poll(async () => { const d = await dates(); return d.length > 1 && d.every((x, i) => i === 0 || (d[i - 1] ?? '') <= x); }, { timeout: 15_000 }).toBe(true);
    await fermer(p);
  }, 90_000);

  it('à risque (1.40.0) : un abonné qui résilie s\'y range, sa carte compte la liste, la colonne de l\'usage dit son signe en mots, sa fiche le redit', async () => {
    await admin.query('update plateforme.abonnement set resilie_le = $2::date where entreprise = $1', [abonnee, aujourdhui]);
    try {
      const p = await ouvrir(await jetonConsole(direction), '#/clients?vue=a_risque');
      const carte = p.locator('.c-lc-onglet[data-onglet="a_risque"]');
      await expect.poll(() => carte.getAttribute('aria-pressed'), { timeout: 15_000 }).toBe('true');
      await expect.poll(() => carte.locator('b').innerText().then(Number), { timeout: 15_000 }).toBeGreaterThan(0);
      await expect.poll(() => totalClients(p).catch(() => Number.NaN), { timeout: 15_000 }).toBe(Number(await carte.locator('b').innerText()));
      await p.locator('.c-liste-outils').getByRole('searchbox').fill('Clinique Abonnée');
      const l = p.locator('.c-table-clients tbody tr', { hasText: 'Clinique Abonnée' });
      await expect.poll(() => p.locator('.c-table-clients tbody tr').count().then(async (n) => n === 1 && await l.count() === 1), { timeout: 15_000 }).toBe(true);
      expect((await p.locator('.c-table-clients thead').innerText()).toLocaleLowerCase('fr')).toContain('ses signes de départ');
      expect(net(await l.locator('.c-cl-usage').innerText())).toMatch(/^Résiliation demandée (Aucune pièce|Une pièce|\d+ pièces) en 30 j, \d+ avant$/);
      await fermer(p);
      const f = await ouvrir(await jetonConsole(direction), `#/clients/${abonnee}`);
      const sante = f.locator('section[aria-labelledby="fiche-risque"]');
      await expect.poll(() => sante.locator('.c-fc-bloc-tete .c-fc-vu').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('À surveiller');
      expect((await sante.locator('.c-fc-signes > li b').allInnerTexts()).map(net)).toEqual(['Résiliation demandée']);
      await fermer(f);
    } finally {
      await admin.query('update plateforme.abonnement set resilie_le = null where entreprise = $1', [abonnee]);
    }
  }, 90_000);

  it('(issue 5, CONSOLE-8) une entreprise à l\'abonnement offert : le menu des gestes dit pourquoi paiement, prolongation et suspension ont disparu', async () => {
    const ent = await entreprise('Librairie Offerte de la Console', 20);
    await admin.query('update plateforme.abonnement set offert = true where entreprise = $1', [ent]);
    const p = await ouvrir(await jetonConsole(direction), `#/clients/${ent}`);
    await cliquer(p.locator('.c-menu > button'));
    await expect.poll(() => p.locator('.c-menu-note').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/offert.*Retire l.offre/);
    expect(await p.locator('.c-menu-liste button', { hasText: 'Prolonger l\'essai' }).count()).toBe(0);
    await p.context().close();
  }, 90_000);

  it('la fiche : prolonger un essai, avec l\'aperçu du serveur et un motif ; la base, l\'histoire et le journal le disent', async () => {
    const p = await ouvrir(await jetonConsole(direction), `#/clients/${essaiCalme}`);
    // Inscrite aujourd'hui : sa fiche dit son arrivée (0127) — le premier jour, cinq marches dans l'ordre, l'inscription
    // franchie ce jour, la suivante attendue à sa date.
    const arrivee = p.locator('section[aria-labelledby="fiche-arrivee"]');
    await expect.poll(() => arrivee.locator('.c-carte-coin').innerText().then((t) => net(t).toLocaleLowerCase('fr')).catch(() => ''), { timeout: 15_000 }).toBe('jour 1 sur 30');
    expect((await arrivee.locator('.c-ar-marches > li b').allInnerTexts()).map((t) => net(t).toLocaleLowerCase('fr')))
      .toEqual(['inscription', 'premier passage', 'première pièce', 'première facture émise', 'abonnement payé']);
    expect(net(await arrivee.locator('.c-ar-marches > li').first().innerText())).toContain(`franchie le ${jourCourt(aujourdhui)}`);
    const finAvant = plusJours(aujourdhui, 2);
    await cliquer(p.locator('.c-menu > button'));
    await cliquer(p.locator('.c-menu-liste button', { hasText: 'Prolonger l\'essai' }));
    const fenetre = p.getByRole('dialog');
    await expect.poll(() => fenetre.count()).toBe(1);
    // L'aperçu : la fin d'après, calculée par le serveur (30 jours par défaut pour la direction).
    const apres = jourCourt(plusJours(finAvant, 30));
    await expect.poll(() => fenetre.locator('.c-apercu').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain(apres);
    // Sans motif : refusé, et le curseur va au motif.
    await cliquer(fenetre.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => fenetre.locator('.c-alerte-danger').innerText().catch(() => '')).toMatch(/motif/i);
    expect(await p.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
    await fenetre.getByLabel('Motif', { exact: true }).fill('Le client attend son comptable');
    await cliquer(fenetre.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => p.locator('#c-toast').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('C\'est fait : essai prolongé.');
    await expect.poll(() => fenetre.count()).toBe(0);
    // La base, puis son histoire, sur la même page (1.390.475) : le geste, qui l'a fait, et son motif, en tête.
    const lu = (await admin.query('select essai_jusqu_au::text j from plateforme.abonnement where entreprise = $1', [essaiCalme])).rows[0] as { j: string };
    expect(lu.j).toBe(plusJours(finAvant, 30));
    const premier = p.locator('.c-hi-fait').first();
    await expect.poll(() => premier.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain(`Essai prolongé, par ${direction.nom}`);
    expect(net(await premier.innerText())).toContain('Le client attend son comptable');
    // Le journal de la console : la même ligne, avec son motif.
    await p.goto(`${serveur.adresse}/console/#/journal?entreprise=${essaiCalme}`);
    const ligne = p.locator('.c-table-journal tbody tr:not(.c-table-jour)').first();
    await expect.poll(() => ligne.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('Le client attend son comptable');
    expect(net(await ligne.innerText())).toContain('Essai prolongé');
    await p.screenshot({ path: path.join(PHOTOS, 'console-journal.png'), fullPage: true });
    await fermer(p);
  }, 90_000);

  it('l\'issue de l\'arrivée (l\'audit 1.42.0 A06) : passé trente jours la carte reste ; le support la clôt avec son motif, la direction la rouvre', async () => {
    const ent = await entreprise('Atelier Sans Suite', -8);
    await admin.query('update socle.entreprise set cree_le = cree_le - interval \'40 days\' where id = $1', [ent]);
    const p = await ouvrir(await jetonConsole(support), `#/clients/${ent}`);
    const carte = p.locator('section[aria-labelledby="fiche-arrivee"]');
    await expect.poll(() => carte.locator('.c-carte-coin').innerText().then((t) => net(t).toLocaleLowerCase('fr')).catch(() => ''), { timeout: 15_000 }).toBe('jour 41 · après les 30 jours');
    await cliquer(carte.getByRole('button', { name: 'Clore son arrivée…' }));
    const fenetre = p.getByRole('dialog');
    await expect.poll(() => fenetre.count()).toBe(1);
    // Ce qui va se passer se lit avant le geste ; sans motif, refusé, et le curseur va au motif.
    expect(net(await fenetre.innerText())).toContain('Son arrivée sort de la vue « arrivées »');
    await cliquer(fenetre.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => fenetre.locator('.c-alerte-danger').innerText().catch(() => '')).toMatch(/motif/i);
    expect(await p.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
    await fenetre.getByLabel('Motif', { exact: true }).fill('Il a choisi un autre logiciel');
    await cliquer(fenetre.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => p.locator('#c-toast').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('C\'est fait : arrivée close.');
    await expect.poll(() => carte.locator('.c-carte-coin').innerText().then((t) => net(t).toLocaleLowerCase('fr')).catch(() => ''), { timeout: 10_000 }).toBe('close');
    expect(net(await carte.innerText())).toContain(`Son arrivée a été close le ${jourCourt(aujourdhui)} par ${support.nom}`);
    expect(net(await carte.innerText())).toContain('« Il a choisi un autre logiciel »');
    // Elle n'est plus dans la vue « arrivées ».
    const vue = (await api('GET', '/console/entreprises?vue=arrivees&q=atelier%20sans%20suite&limite=50', await jetonConsole(support))).corps.lignes as unknown[];
    expect(vue).toEqual([]);
    await p.screenshot({ path: path.join(PHOTOS, 'console-arrivee-close.png'), fullPage: true });
    await fermer(p);
    // La direction la rouvre : la carte des marches revient.
    const d = await ouvrir(await jetonConsole(direction), `#/clients/${ent}`);
    const carteD = d.locator('section[aria-labelledby="fiche-arrivee"]');
    await cliquer(carteD.getByRole('button', { name: 'Rouvrir son arrivée…' }));
    const f2 = d.getByRole('dialog');
    await f2.getByLabel('Motif', { exact: true }).fill('Il revient : rendez-vous demain');
    await cliquer(f2.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => carteD.locator('.c-carte-coin').innerText().then((t) => net(t).toLocaleLowerCase('fr')).catch(() => ''), { timeout: 10_000 }).toBe('jour 41 · après les 30 jours');
    expect(await carteD.locator('.c-ar-marches > li').count()).toBe(5);
    await fermer(d);
  }, 90_000);

  it('nos factures : la direction désigne l\'entreprise SkanFact ; une échéance passée répond par SA facture, préparée sur son aperçu, puis à émettre', async () => {
    // Le timbre d'un dinar, que cette base peut laisser vide ; et l'entreprise SkanFact, que les autres fichiers peuvent
    // avoir désignée : on part sans elle.
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await admin.query('delete from plateforme.facture_abonnement');
    await admin.query('delete from plateforme.editeur');
    // (1.82.0) Sans entreprise à elle, la carte dit de la créer dans l'application, et mène à l'application.
    const avant = await ouvrir(await jetonConsole(direction), '#/reglages?onglet=factures');
    const versApp = avant.locator('section[aria-labelledby="rg-factures"] a.c-btn');
    await expect.poll(() => versApp.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Ouvrir l\'application');
    expect(await versApp.getAttribute('href')).toBe('/');
    await fermer(avant);
    const editeur = String((await api('POST', '/entreprises', direction.appli, { raisonSociale: 'SkanFact Éditions SARL' })).corps.id);
    const p = await ouvrir(await jetonConsole(direction), '#/reglages');
    const carte = p.locator('section[aria-labelledby="rg-factures"]');
    await cliquer(carte.getByRole('button', { name: /^Désigner l.entreprise SkanFact/ }));
    const fenetre = p.getByRole('dialog');
    await expect.poll(() => fenetre.count()).toBe(1);
    // (1.390.471) Rien n'est choisi d'avance : la présélection avait failli désigner une entreprise d'essai.
    expect(await fenetre.locator('select').first().inputValue()).toBe('');
    await fenetre.locator('select').first().selectOption(editeur);
    await fenetre.getByLabel('Motif', { exact: true }).fill('Nos factures naissent ici');
    await cliquer(fenetre.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => carte.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain('SkanFact Éditions SARL');
    // Une échéance passée : le vert de « Ce qui attend » est SA facture, plus « Noter un paiement reçu ».
    await p.goto(`${serveur.adresse}/console/#/clients/${aFacturer}?onglet=factures`);
    const vert = p.locator('.c-fiche-attend .c-btn-principal');
    await expect.poll(() => vert.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Préparer sa facture/);
    await cliquer(vert);
    const f = p.getByRole('dialog');
    // L'aperçu, calculé par le moteur de l'entreprise SkanFact : 690 HT, 19 % de TVA, le timbre — avant le geste.
    await expect.poll(() => f.locator('.c-fa-net').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain('822,100 DT');
    await f.getByLabel('Motif', { exact: true }).fill('Fin d\'essai : abonnement annuel');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    // Préparée : le vert dit l'étape d'après, dans SkanFact, à côté de la console ; on n'en prépare pas une seconde.
    await expect.poll(() => vert.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Émettre sa facture dans SkanFact');
    expect(await vert.getAttribute('target')).toBe('_blank');
    const factures = p.locator('section[aria-labelledby="fiche-factures"]');
    await expect.poll(() => factures.locator('.c-fa-liste > li').first().innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain('À émettre');
    expect(await factures.getByRole('button', { name: /Préparer la facture/ }).count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'console-nos-factures.png'), fullPage: true });
    await fermer(p);
  }, 90_000);

  it('le support : de 7 à 30 jours, dit à sa place ; un clic à côté ne ferme pas la fenêtre ; la pastille se recompte', async () => {
    const p = await ouvrir(await jetonConsole(support), `#/clients/${essaiSupport}`);
    // Le support ne voit que ses écrans : « Aujourd'hui », les clients (dépliés ici : on est chez l'un d'eux), le support, les
    // abonnements, et « Équipe et journal », où il lit son compte (1.24.0, C40) et ses propres gestes (0114) ; pas le service.
    expect((await p.locator('.c-nav a').allInnerTexts()).map(net)).toEqual(expect.arrayContaining(['Clients', 'Tous les clients', 'Cabinets', 'Abonnements', 'Équipe et journal']));
    expect((await p.locator('.c-nav a').allInnerTexts()).map(net).some((t) => /Service/.test(t))).toBe(false);
    // La pastille d'« Aujourd'hui » : le menu en porte une seconde (le Support) dès qu'une demande attend — les tests d'avant
    // en laissent dans la même base.
    const pastille = p.locator('.c-nav a').filter({ hasText: 'Aujourd\'hui' }).locator('.c-nav-compte');
    // Son nombre, puis la phrase qui le dit aux lecteurs d'écran (1.390.473).
    const comptees = () => pastille.innerText().then((t) => Number(/^\d+/.exec(t)?.[0] ?? 0)).catch(() => 0);
    await expect.poll(comptees, { timeout: 15_000 }).toBeGreaterThan(0);
    const avant = await comptees();
    // Ce qui attend pour ce client : la ligne d'« À décider » qui le nomme, sans son nom (c'est sa fiche), avec le geste
    // qui y répond en vert — le seul vert de la fiche ; le menu des gestes ne l'est jamais.
    const attend = p.locator('.c-fiche-attend li');
    await expect.poll(() => attend.count(), { timeout: 10_000 }).toBe(1);
    expect(net(await attend.innerText())).toContain('Un essai qui finit sans avoir servi');
    expect(net(await attend.innerText())).not.toContain('Boulangerie du Support');
    expect(await p.locator('main .c-btn-principal').count()).toBe(1);
    expect(await attend.locator('.c-btn-principal').count()).toBe(1);
    await cliquer(p.locator('.c-menu > button'));
    // (1.383.8, issue 5, CONSOLE-10) « Noter un appel… » est aussi dans le menu de la fiche, comme dans celui de la liste ; et la demande reçue (1.390.475).
    expect(await p.locator('.c-menu-liste button').allInnerTexts()).toEqual(['Prolonger l\'essai…', 'Noter un appel…', 'Noter une demande reçue…']);
    await cliquer(p.locator('.c-menu-liste button', { hasText: 'Prolonger l\'essai' }));
    const fenetre = p.getByRole('dialog');
    const motif = fenetre.getByLabel('Motif', { exact: true });
    await expect.poll(() => fenetre.locator('.c-apercu').count(), { timeout: 10_000 }).toBe(1);
    const yAvant = (await motif.boundingBox())?.y ?? -1;
    // 45 jours : hors des bornes du support. L'aperçu le dit à sa place, le motif ne bouge pas, le geste est éteint.
    await fenetre.getByLabel('Nombre de jours', { exact: true }).fill('45');
    await expect.poll(() => fenetre.locator('.c-apercu-refus').innerText().then(net).catch(() => '')).toBe('De 7 à 30 jours pour le support : au-delà, c\'est la direction qui prolonge.');
    expect(Math.abs(((await motif.boundingBox())?.y ?? 0) - yAvant)).toBeLessThan(2);
    expect(await fenetre.locator('.c-dialogue-pied .c-btn-principal').isDisabled()).toBe(true);
    // Un clic à côté de la fenêtre : elle reste, avec ce qu'on a tapé.
    await p.mouse.click(8, 450);
    expect(await fenetre.count()).toBe(1);
    expect(await fenetre.getByLabel('Nombre de jours', { exact: true }).inputValue()).toBe('45');
    // 14 jours, un motif : le geste se fait.
    await fenetre.getByLabel('Nombre de jours', { exact: true }).fill('14');
    await expect.poll(() => fenetre.locator('.c-apercu').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain(jourCourt(plusJours(aujourdhui, 16)));
    await motif.fill('Le client attend son comptable');
    await cliquer(fenetre.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(0);
    // L'essai sans usage de la semaine n'est plus à décider : la pastille se recompte, et la fiche ne le dit plus.
    await expect.poll(comptees, { timeout: 15_000 }).toBe(avant - 1);
    await expect.poll(() => p.locator('.c-fiche-attend').count(), { timeout: 10_000 }).toBe(0);
    // Un second « prolonger » n'est plus permis au support : le menu le dit, et n'est plus le bouton principal.
    await expect.poll(() => p.locator('.c-menu > button').getAttribute('class'), { timeout: 10_000 }).not.toContain('c-btn-principal');
    await cliquer(p.locator('.c-menu > button'));
    // Il lui reste de quoi noter (1.383.8) : aucun geste d'abonnement, et la phrase qui dit pourquoi.
    expect(await p.locator('.c-menu-liste button').allInnerTexts()).toEqual(['Noter un appel…', 'Noter une demande reçue…']);
    expect(net(await p.locator('.c-menu-note').innerText())).toMatch(/une fois par entreprise/);
    await fermer(p);
  }, 90_000);

  it('le journal : qui se choisit d\'un clic ; chaque geste porte sa sorte ; l\'avant barré, puis l\'après ; un jour se dit comme on le dit', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/journal');
    const lignes = p.locator('.c-table-journal tbody tr:not(.c-table-jour)');
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBeGreaterThan(0);
    // Le jour d'aujourd'hui se nomme « Aujourd'hui · mardi 13 octobre », sans l'année du jour.
    expect(net(await p.locator('.c-table-jour').first().innerText())).toMatch(/^Aujourd'hui · \S+ \d{1,2}(er)? \S+( (un geste|\d+ gestes))?$/);
    // La prolongation de la fiche : la sorte « Abonnements », la fin d'essai d'avant barrée, puis la nouvelle.
    const prolongation = lignes.filter({ hasText: 'Essai prolongé' }).first();
    expect(net(await prolongation.locator('.c-jr-famille').innerText())).toBe('Abonnements');
    expect(await prolongation.locator('.c-changes del').count()).toBeGreaterThan(0);
    expect(net(await prolongation.locator('.c-changes').innerText())).toMatch(/^Essai jusqu'au : \d\d\/\d\d\/\d{4} → \d\d\/\d\d\/\d{4}, Jours ajoutés : \d+$/);
    // Qui se choisit d'un clic : seulement les gestes de ce membre, et son nom le dit.
    const pilule = p.locator('.c-jr-personnes button', { hasText: support.nom });
    const lue = p.waitForResponse((r) => r.url().includes('/console/journal?') && r.url().includes('qui='));
    await cliquer(pilule);
    await lue;
    await expect.poll(() => pilule.getAttribute('aria-pressed')).toBe('true');
    await expect.poll(async () => {
      const qui = await p.locator('.c-jr-qui-cellule').allInnerTexts();
      return qui.length > 0 && qui.every((t) => t.includes(support.nom));
    }, { timeout: 15_000 }).toBe(true);
    await fermer(p);
  }, 90_000);

  it('l\'équipe : ce que chaque rôle ouvre vient des gestes du serveur ; le menu d\'une ligne s\'ouvre entier, même au bas de l\'écran', async () => {
    const jeton = await jetonConsole(direction);
    // L'attendu vient de la liste des gestes elle-même, jamais de ce que la route en rend : c'est la route qu'on éprouve.
    const lu = { droits: LISTE_GESTES_CONSOLE.filter((g) => g.code !== 'console.session') };
    const p = await ouvrir(jeton, '#/equipe');
    const droits = p.locator('.c-eq-droits tbody tr');
    await expect.poll(() => droits.count(), { timeout: 15_000 }).toBe(lu.droits.length);
    // Rangés par familles, repliées (1.390.518) : on les ouvre toutes pour lire chaque geste.
    for (const pli of await p.locator('.c-eq-famille > summary').all()) await cliquer(pli);
    // Une ligne par geste du serveur ; un « oui » là où le rôle l'a, un tiret sinon — et la nuance du
    // support (prolonger un essai ; offrir un mois, 0113 ; le journal, ses propres gestes, 0114) à la place du « oui ».
    for (const d of lu.droits) {
      const cellules = p.locator(`.c-eq-droits tr[data-droit="${d.code}"] td`);
      for (const [j, r] of (['direction', 'support', 'technique'] as const).entries()) {
        const t = net(await cellules.nth(j + 1).innerText());
        if (!d.roles.includes(r)) expect(t).toBe('—');
        else if (d.code === 'console.abonnement.prolonger' && r === 'support') expect(t).toContain('une fois par entreprise');
        else if (d.code === 'console.abonnement.offrir_mois' && r === 'support') expect(t).toContain('Un par entreprise sur douze mois');
        else if (d.code === 'console.accueil.voir' && r !== 'direction') expect(t).toContain('Ses lignes');
        else if (d.code === 'console.journal.voir' && r === 'support') expect(t).toContain('Ses propres gestes');
        else expect(t).toBe('Oui');
      }
    }
    // Le menu de la ligne du support, amenée au bas d'un écran bas : il s'ouvre entier, rien ne le coupe (la carte du
    // tableau coupait le menu ouvert vers le haut).
    await p.setViewportSize({ width: 1440, height: 640 });
    const ligne = p.locator('.c-eq-membres tbody tr', { hasText: support.nom });
    const bouton = ligne.locator('.c-menu-btn');
    await bouton.evaluate((e) => { const r = e.getBoundingClientRect(); window.scrollBy(0, r.bottom - window.innerHeight + 10); });
    await cliquer(bouton);
    const liste = p.locator('.c-menu-liste');
    await expect.poll(() => liste.count()).toBe(1);
    await p.waitForTimeout(150);
    const entier = await liste.evaluate((m) => {
      const r = m.getBoundingClientRect();
      const coins = [[r.left + 6, r.top + 6], [r.right - 6, r.top + 6], [r.left + 6, r.bottom - 6], [r.right - 6, r.bottom - 6]];
      return r.top >= 0 && r.bottom <= window.innerHeight && coins.every(([x, y]) => m.contains(document.elementFromPoint(x ?? 0, y ?? 0)));
    });
    expect(entier).toBe(true);
    // « Ses gestes au journal » mène au journal de cette personne.
    await cliquer(liste.getByRole('button', { name: /ses gestes au journal/i }));
    await expect.poll(() => p.evaluate(() => location.hash)).toMatch(/^#\/journal\?qui=[0-9a-f-]{36}$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('la technique : l\'accueil et le service seulement ; les clients ne sont pas dans son rôle', async () => {
    const jeton = await jetonConsole(technique);
    const p = await ouvrir(jeton, '#/clients');
    expect(net(await p.locator('h1').first().innerText())).toBe('Cet écran n\'est pas dans ton rôle');
    // (1.383.6, issue 5, CONSOLE-15) le refus est une carte : qui ouvre l'écran, à qui demander, et le bouton du retour.
    const ferme = p.locator('.c-ferme');
    expect(net(await ferme.innerText())).toMatch(/Cet écran s.ouvre à la direction et le support\. Si tu en as besoin pour ton travail, demande à la direction\./);
    expect(await ferme.locator('a.c-btn-principal').getAttribute('href')).toBe('#/');
    // « Équipe » lui ouvre son propre compte (1.24.0, C40) ; ni les clients, ni le journal.
    // (1.384.1) l'entrée dit ce qu'elle ouvre : « Ton compte », pas « Équipe ».
    expect((await p.locator('.c-nav a').allInnerTexts()).map(net)).toContain('Ton compte');
    expect((await p.locator('.c-nav a').allInnerTexts()).map(net)).not.toContain('Équipe');
    expect((await p.locator('.c-nav a').allInnerTexts()).map(net).some((t) => /Clients|Journal/.test(t))).toBe(false);
    await p.goto(`${serveur.adresse}/console/#/service`);
    // Ce qui ne va pas, les deux alertes et ce que la veille vient de voir : la technique lit la même page que la direction.
    const graves = p.locator('.c-vs-sujet[data-sorte="vu"]');
    await expect.poll(() => graves.count(), { timeout: 15_000 }).toBe(2);
    expect(net(await graves.filter({ hasText: 'La copie hors machine' }).innerText())).toMatch(/^La copie hors machine de cette nuit n'est pas arrivée Si ça dure, une alerte part toute seule\. Vu à l'instant /);
    expect(await p.locator('.c-vs-sujet[data-sorte="alerte"]').count()).toBe(2);
    // Le serveur aussi : aucun client pour la technique.
    expect((await api('GET', '/console/entreprises', jeton)).statut).toBe(403);
    await fermer(p);
  }, 60_000);

  it('l\'en-tête du service : l\'alerte la plus urgente une fois, avec ce qu\'elle change, puis en une ligne ; la pause ; Ctrl K mène aux clients', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service');
    // (1.390.521) Une ligne par alerte ouverte, la grave d'abord : ce qu'elle change pour les clients, depuis quand, qui s'en occupe ; et le seul bouton principal.
    const sujets = p.locator('.c-vs-sujet'), vus = p.locator('.c-vs-sujet[data-sorte="vu"]');
    await expect.poll(() => p.locator('.c-vs-sujet[data-sorte="alerte"]').count(), { timeout: 15_000 }).toBe(2);
    expect(net(await sujets.first().innerText())).toMatch(/^La copie hors de la machine est en retard de 90 minutes Tout est intact sur le serveur ; .+ serait perdu avec lui\. Alerte grave Depuis (?:hier à )?\d\d:\d\d, il y a 1 h 3\d Personne ne s'en occupe encore Voir l'alerte$/);
    expect(await p.locator('.c-page .c-btn-principal').count()).toBe(1);
    expect(await sujets.first().locator('.c-btn-principal').count()).toBe(1);
    // Ce que la veille voit et qu'aucune alerte ne porte encore se dit à part, sans page où aller ; ce qui EST une alerte ouverte ne se redit pas.
    expect(await vus.count()).toBe(2);
    expect(await vus.locator('a').count()).toBe(0);
    expect(net(await p.locator('.c-vs-etat').innerText())).toMatch(/^4 choses à regarder, dont 2 graves La veille a regardé /);
    ecrire({ 'hors-machine': { titre: 'la copie hors de la machine est en retard', grave: true, faire: 'f', depuis: new Date().toISOString() } });
    try {
      await p.reload();
      await expect.poll(() => sujets.count(), { timeout: 15_000 }).toBe(2);
      expect(await vus.count()).toBe(0);
    } finally { ecrire(PROBLEMES); }
    // Sur une autre vue, la même alerte en une ligne, qui mène à sa page ; la page des alertes ne la redit pas.
    await p.goto(`${serveur.adresse}/console/#/service/sauvegardes`);
    const ligne = p.locator('.c-sv-bandeau');
    await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(1);
    await cliquer(ligne.getByRole('link', { name: 'Voir l\'alerte', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/service/incidents?sujet=alerte');
    await expect.poll(() => p.locator('.c-pn-bandeau h2').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('La copie hors de la machine est en retard de 90 minutes');
    expect(await ligne.count()).toBe(0);
    // La pause : l'écran le dit, et « Reprendre » le rend en direct.
    await cliquer(p.getByRole('button', { name: 'Pause', exact: true }));
    expect(net(await p.locator('.c-sv-direct-texte').innerText())).toMatch(/^En pause · relu à \d\d:\d\d$/);
    await cliquer(p.getByRole('button', { name: 'Reprendre', exact: true }));
    expect(net(await p.locator('.c-sv-direct-texte').innerText())).toMatch(/^En direct · /);
    // (1.390.473) La recherche des clients est en haut de chaque page ; Ctrl K y pose le curseur, d'où qu'on soit.
    expect(await p.locator('.c-haut').count()).toBe(1);
    await p.keyboard.press('Control+k');
    await expect.poll(() => p.evaluate(() => document.activeElement?.matches('.c-haut input[type="search"]') ?? false)).toBe(true);
    await fermer(p);
  }, 90_000);

  // (1.390.473) Les vues du service sont dépliées dans le menu, sous leur rubrique : c'est lui qui ne doit pas bouger.
  it('les vues du service ne bougent pas dans le menu : ni d\'une vue à l\'autre, ni pendant qu\'une vue se lit', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service');
    const vues = p.locator('.c-lieux a');
    // Le compte des alertes ouvertes se lit sur sa rubrique ; la rangée d'onglets, elle, ne sert plus qu'au téléphone.
    await expect.poll(() => p.locator('.c-rubrique-nom .c-nav-compte-grave').count(), { timeout: 15_000 }).toBe(1);
    expect(await p.locator('.c-sv-onglets').isVisible()).toBe(false);
    const place = () => p.evaluate(() => [...document.querySelectorAll('.c-lieux a')]
      .map((x) => { const q = x.getBoundingClientRect(); return `${Math.round(q.left)}:${Math.round(q.top * 10) / 10}`; }).join(' '));
    const depart = await place();
    expect(await vues.count()).toBe(6);
    // Chaque vue se lit lentement : le menu se mesure pendant la lecture, puis une fois la vue lue.
    await p.route('**/v1/console/service**', async (x) => { await new Promise((ok) => setTimeout(ok, 700)); await x.continue(); });
    for (let i = 1; i < 6; i++) {
      const lue = p.waitForResponse((x) => x.url().includes('/v1/console/service'));
      await cliquer(vues.nth(i));
      await expect.poll(() => vues.nth(i).getAttribute('aria-current')).toBe('page');
      expect(await place(), `pendant la lecture de la vue ${i + 1}`).toBe(depart);
      await lue;
      await p.waitForTimeout(300);
      expect(await place(), `la vue ${i + 1}, lue`).toBe(depart);
    }
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  // (1.390.473) Sur une tablette et au téléphone, le menu est refermé : les vues restent en onglets, sous le titre, et ne
  // bougent pas davantage. Seul leur défilement change : la vue ouverte s'y amène.
  it.each([820, 390])('les vues du service en onglets, à %i points, ne bougent pas : ni d\'une vue à l\'autre, ni pendant qu\'une vue se lit', async (largeur) => {
    const p = await ouvrir(await jetonConsole(direction), '#/service', { largeur });
    const onglets = p.locator('.c-sv-onglets a');
    // Le compte des alertes ouvertes est sur son onglet : c'est lui qui pousserait ses voisins s'il s'effaçait.
    await expect.poll(() => p.locator('.c-sv-onglets .c-onglet-n').count(), { timeout: 15_000 }).toBe(1);
    expect(await p.locator('.c-sv-onglets').isVisible()).toBe(true);
    const place = () => p.evaluate(() => { const r = document.querySelector('.c-sv-onglets'); return [...document.querySelectorAll('.c-sv-onglets a')]
      .map((x) => { const q = x.getBoundingClientRect(); return `${Math.round(q.left + (r?.scrollLeft ?? 0))}:${Math.round((q.top + scrollY) * 10) / 10}`; }).join(' '); });
    // La rangée elle-même (son trait, sous les onglets) tient toute la largeur, sur chaque vue.
    const rangee = () => p.locator('.c-sv-onglets').evaluate((x) => { const q = x.getBoundingClientRect(); return [Math.round(q.left), Math.round(q.width)]; });
    const depart = await place(), combien = await onglets.count(), entiere = await rangee();
    // (1.390.494) Six : les versions ont rejoint les modules, dans leur page à elles.
    expect(combien).toBe(6);
    // Une seule rangée ; sur la tablette, elle se lit en entier sans défiler.
    expect(new Set(depart.split(' ').map((x) => x.split(':')[1])).size).toBe(1);
    if (largeur === 820) expect(await p.locator('.c-sv-onglets').evaluate((x) => x.scrollWidth - x.clientWidth)).toBeLessThanOrEqual(0);
    // C'est la rangée qui défile, jamais la page.
    const deborde = () => p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(await deborde()).toBeLessThanOrEqual(0);
    await p.route('**/v1/console/service**', async (x) => { await new Promise((ok) => setTimeout(ok, 700)); await x.continue(); });
    for (let i = 1; i < combien; i++) {
      const lue = p.waitForResponse((x) => x.url().includes('/v1/console/service'));
      await cliquer(onglets.nth(i));
      await expect.poll(() => onglets.nth(i).getAttribute('aria-current')).toBe('page');
      expect(await place(), `pendant la lecture de l'onglet ${i + 1}`).toBe(depart);
      await lue;
      await p.waitForTimeout(300);
      expect(await place(), `l'onglet ${i + 1}, lu`).toBe(depart);
      expect(await rangee(), `la rangée, à l'onglet ${i + 1}`).toEqual(entiere);
      expect(await deborde(), `la page de l'onglet ${i + 1}`).toBeLessThanOrEqual(0);
      // Le titre dit la vue où l'on est, comme son onglet (sans son compte).
      const onglet = net(await onglets.nth(i).evaluate((x) => [...x.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join('')));
      expect(net(await p.locator('h1').first().innerText()), `le titre de l'onglet ${i + 1}`).toBe(onglet);
    }
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('les abonnements : chaque carte ouvre la liste qu\'elle compte, du même nombre', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/abonnements');
    // Les lignes montrées : au plus une page de cinquante ; au-delà, le pied dit combien il y en a en tout.
    const compte = async () => { const pied = await p.locator('.c-liste-pied').count() ? net(await p.locator('.c-liste-pied > span').first().innerText()) : ''; return pied ? Number(/sur (\d+)/.exec(pied)?.[1]) : p.locator('.c-ec-ligne').count(); };
    // La liste d'arrivée est celle de « À venir » : elle compte ce que dit son onglet.
    const onglet = (v: string) => p.locator(`.c-lc-onglet[data-onglet="${v}"]`), nombre = async (v: string) => Number(net(await onglet(v).locator('b').innerText()));
    await expect.poll(() => onglet('avenir').getAttribute('aria-pressed'), { timeout: 15_000 }).toBe('true');
    await expect.poll(() => p.locator('.c-ec-ligne').count(), { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await compte()).toBe(await nombre('avenir'));
    // Chaque autre onglet : sa liste, lue au serveur pour CETTE vue, compte ce que l'onglet annonçait.
    for (const v of ['essai', 'actif', 'en_retard', 'lecture_seule', 'hors']) {
      const n = await nombre(v);
      const lue = p.waitForResponse((r) => r.url().includes(`/console/abonnements?vue=${v}&`));
      await cliquer(onglet(v));
      await lue;
      if (n) { await expect.poll(() => p.locator('.c-ec-liste').getAttribute('data-vue'), { timeout: 15_000 }).toBe(v); expect(await compte(), v).toBe(n); }
      else await expect.poll(() => p.locator('.c-vide').count(), { timeout: 15_000 }).toBe(1);
      expect(await onglet(v).getAttribute('aria-pressed')).toBe('true');
      expect(await p.evaluate(() => location.hash)).toBe(`#/abonnements?vue=${v}`);
    }
    // Ce qui revient chaque année vit à côté de la liste, une seule fois.
    expect(net(await p.locator('.c-ec-annee').innerText())).toMatch(/^Ce qui revient chaque année [\d ]+,\d{3} DT hors taxes, remises déduites /);
    await fermer(p);
  }, 90_000);

  it('les cabinets : une ligne de la liste des clients, comptée comme sa fiche ; la fiche d\'un client mène à son cabinet', async () => {
    // L'ancienne adresse de la liste des cabinets ouvre la liste des clients, filtrée sur eux : une seule liste, où un cabinet
    // est une ligne comme les autres (la maquette Clients).
    const p = await ouvrir(await jetonConsole(support), '#/cabinets');
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toBe('#/clients?type=cabinets');
    const lignes = p.locator('.c-table-clients tbody tr');
    await p.locator('.c-liste-outils').getByRole('searchbox').fill(cabinet.nom);
    await expect.poll(() => lignes.count().then(async (n) => n === 1 && net(await lignes.first().innerText()).includes(cabinet.nom)), { timeout: 15_000 }).toBe(true);
    // Ses dossiers comptés comme sa fiche les compte : un client abonné, un dossier qu'il tient ; deux personnes.
    expect(net(await lignes.first().locator('.c-cl-abo').innerText())).toBe('Gratuit Un dossier tenu');
    expect(net(await lignes.first().locator('.c-cl-usage').innerText())).toBe('2 dossiers 2 collaborateurs');
    // Sa fiche compte la même chose que la liste : à droite, chaque place nomme ses derniers dossiers et mène à sa liste, filtrée.
    await cliquer(lignes.first().getByRole('link', { name: cabinet.nom, exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/cabinets/${cabinet.id}`);
    const places = p.locator('section[aria-labelledby="fiche-dossiers"] .c-cab-place');
    await expect.poll(async () => (await places.allInnerTexts()).map(net), { timeout: 15_000 }).toEqual([expect.stringMatching(/^Clients abonnés 1 Librairie de la Console /), expect.stringMatching(/^Dossiers tenus 1 Cordonnerie de la Console /), expect.stringMatching(/^En attente 1 /)]);
    await cliquer(places.getByRole('link', { name: 'Dossiers tenus', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/cabinets/${cabinet.id}?onglet=dossiers&place=tenu`);
    const liste = p.locator('section[aria-labelledby="cab-dossiers"]'), pilules = liste.locator('.c-pilule'), dossiers = liste.locator('.c-cab-dossiers li');
    // Arrivée filtrée : la place allumée, une ligne, et chaque place dit combien elle en a.
    await expect.poll(() => dossiers.count(), { timeout: 15_000 }).toBe(1);
    expect((await pilules.allInnerTexts()).map(net)).toEqual(['Tous 3', 'Clients abonnés 1', 'Dossiers tenus 1', 'En attente 1']);
    expect(await pilules.nth(2).getAttribute('aria-pressed')).toBe('true');
    expect(net(await dossiers.first().innerText())).toContain('Cordonnerie de la Console');
    // La liste ouverte, une autre place d'à côté : la liste la suit.
    await cliquer(places.getByRole('link', { name: 'Clients abonnés', exact: true }));
    await expect.poll(async () => (await dossiers.allInnerTexts()).map(net), { timeout: 15_000 }).toEqual([expect.stringContaining('Librairie de la Console')]);
    expect(await pilules.nth(1).getAttribute('aria-pressed')).toBe('true');
    // « Tous » les rend ; une place filtre à elle seule.
    await cliquer(pilules.first());
    await expect.poll(() => dossiers.count()).toBe(3);
    expect(await pilules.nth(2).getAttribute('aria-pressed')).toBe('false');
    await cliquer(pilules.nth(3));
    await expect.poll(() => dossiers.count()).toBe(1);
    await cliquer(pilules.first());
    await expect.poll(() => dossiers.count()).toBe(3);
    // La fiche du client nomme son cabinet, et y mène.
    await cliquer(dossiers.filter({ hasText: 'Librairie de la Console' }).getByRole('link', { name: 'Librairie de la Console', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/clients/${cabinet.client}`);
    const carteCabinet = p.locator('section[aria-labelledby="fiche-cabinets"]');
    await expect.poll(() => carteCabinet.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('avec son mandat depuis le');
    expect(net(await carteCabinet.innerText())).toContain(cabinet.nom);
    await cliquer(carteCabinet.getByRole('link', { name: cabinet.nom, exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/cabinets/${cabinet.id}`);
    // Le dossier tenu : son cabinet se lit au même endroit, et y mène aussi.
    await p.goto(`${serveur.adresse}/console/#/clients/${cabinet.tenu}`);
    await expect.poll(() => p.locator('section[aria-labelledby="fiche-cabinets"] .c-fc-gens a').first().getAttribute('href').catch(() => ''), { timeout: 15_000 }).toBe(`#/cabinets/${cabinet.id}`);
    // Une adresse qui ne mène à aucun cabinet : la phrase, et le chemin vers la liste (pas « Réessayer »).
    await p.goto(`${serveur.adresse}/console/#/cabinets/00000000-0000-4000-8000-000000000000`);
    await expect.poll(() => p.locator('.c-vide').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('Aucun cabinet à cette adresse');
    expect(await p.getByRole('button', { name: 'Réessayer' }).count()).toBe(0);
    await cliquer(p.getByRole('link', { name: 'Voir les cabinets', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/clients?type=cabinets');
    await fermer(p);
  }, 90_000);

  it('toutes les pages, en clair et en sombre, à l\'ordinateur et au téléphone : l\'instrument ne trouve rien ; en langue factice, tout vient du catalogue', async () => {
    const jeton = await jetonConsole(direction);
    // Le registre des règles, que cette base laisse vide : une règle que la console ne sait pas nommer (son code, sa
    // valeur, sa source sont des données) et deux relectures, la dernière avec ce que le comptable en a dit. Sans elle,
    // l'onglet se mesure vide, et ce qu'il montre d'une règle ne se mesurait que si un autre fichier en avait posé une.
    const regle = String((await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      values ('essai.console_instrument', '250', '2024-01-01', 'Une règle de l''instrument : à vérifier avec un comptable') returning id`)).rows[0]?.id);
    for (const dit of ['Lue sans remarque.', 'Vérifie l\'article cité.']) {
      exiger(await api('POST', `/console/reglages/regles/${regle}/relire`, jeton, { reluePar: 'Mehdi Gharbi, cabinet pilote', avis: 'a_corriger', dit, motif: 'relue au téléphone' }), 201);
    }
    // Un encaissé du mois long (1 234 567,890 DT, un paiement reçu hors de la plateforme, à l'entreprise SkanFact désignée
    // plus haut) : son chiffre se mesure dans sa tuile, à chaque largeur (vu le 14/10/2026 : il débordait au téléphone).
    const editeur = String((await admin.query('select entreprise from plateforme.editeur')).rows[0]?.entreprise ?? '');
    expect(editeur).not.toBe('');
    await admin.query(`insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres) values ($1, 'paye', 'exploitation', 'reçu ailleurs', null, $2)`,
      [editeur, JSON.stringify({ facture: 'F-INSTRUMENT', montant: '1234567890', moyen: 'virement', le: aujourdhuiATunis(), editeur })]);
    const ECRANS: EcranConsole[] = [
      { nom: 'accueil', hash: '#/' },
      { nom: 'clients', hash: '#/clients' },
      { nom: 'fiche', hash: `#/clients/${enLecture}` },
      // Une fiche qui a émis : ses douze mois se dessinent, et se mesurent.
      { nom: 'fiche-emises', hash: `#/clients/${abonnee}` },
      { nom: 'fiche-cabinet-client', hash: `#/clients/${cabinet.client}` },
      // Nos factures (14b) : une facture à émettre sur sa fiche, et la fenêtre qui en prépare une, avec son aperçu.
      { nom: 'fiche-factures', hash: `#/clients/${aFacturer}?onglet=factures` },
      { nom: 'facture-preparer', hash: `#/clients/${enLecture}?onglet=abonnement`, geste: async (p) => { await cliquer(p.locator('.c-fiche-attend .c-btn-principal')); await p.locator('.c-fa-net').waitFor(); } },
      { nom: 'abonnements', hash: '#/abonnements' },
      { nom: 'abonnements-essai', hash: '#/abonnements?vue=essai' },
      // Les paiements de nos factures et les coûts du mois (C30).
      { nom: 'paiements', hash: '#/paiements' },
      // Nos factures : celles de l'entreprise SkanFact, la TTN, leur paiement (C31).
      { nom: 'nos-factures', hash: '#/nos-factures' },
      { nom: 'cabinets', hash: '#/clients?type=cabinets' },
      { nom: 'cabinet', hash: `#/cabinets/${cabinet.id}` },
      { nom: 'geste', hash: `#/clients/${enLecture}`, geste: async (p) => { await cliquer(p.locator('.c-menu > button')); await cliquer(p.locator('.c-menu-liste button').first()); await p.getByRole('dialog').waitFor(); } },
      { nom: 'journal', hash: '#/journal' },
      { nom: 'equipe', hash: '#/equipe' },
      { nom: 'service', hash: '#/service' },
      { nom: 'alertes', hash: '#/service/alertes' },
      { nom: 'sauvegardes', hash: '#/service/sauvegardes' },
      { nom: 'performances', hash: '#/service/performances' },
      { nom: 'travaux', hash: '#/service/travaux' },
      { nom: 'securite', hash: '#/service/securite' },
      // Les incidents et les versions, dans l'état de cette base (le plus souvent rien d'ouvert, aucun suiveur) ; leurs
      // états pleins se mesurent dans leurs propres parcours (console-incidents, console-versions), par le même instrument.
      { nom: 'incidents', hash: '#/service/incidents' },
      { nom: 'incident-ouvrir', hash: '#/service/incidents', geste: async (p) => { await cliquer(p.locator('.c-pn-barre > button')); await p.getByRole('dialog').waitFor(); } },
      { nom: 'versions', hash: '#/service/versions' },
      // Les réglages, chacun de leurs onglets : le tableau des formats officiels compte, au téléphone, en cartes.
      { nom: 'reglages', hash: '#/reglages' },
      { nom: 'reglages-regles', hash: '#/reglages?onglet=regles' },
      { nom: 'reglages-formats', hash: '#/reglages?onglet=formats' },
      { nom: 'reglages-messages', hash: '#/reglages?onglet=messages' },
      { nom: 'remise', hash: '#/service/sauvegardes', geste: async (p) => { await cliquer(p.locator('.c-sg-remises .c-en-tete button')); await p.getByRole('dialog').waitFor(); } },
      { nom: 'sourdine', hash: '#/service/alertes', geste: async (p) => { await cliquer(p.locator('.c-pn-bandeau-gestes button').first()); await p.getByRole('dialog').waitFor(); } },
    ];
    const { faux, vus } = await mesurerLaConsole({
      ecrans: ECRANS,
      ouvrir: (e, o) => ouvrir(e.sansSession ? null : jeton, e.hash, o),
      // Le menu n'existe qu'au téléphone ; l'entrée, sans session, se lit en langue factice.
      telephone: [{ nom: 'menu', hash: '#/', geste: async (p) => { await cliquer(p.locator('.c-menu-tel')); } }],
      factice: [{ nom: 'entree', hash: '#/', sansSession: true }],
      photos: PHOTOS,
    });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4 + 2);
    expect(erreurs).toEqual([]);
  }, 400_000);

  // (1.352.1) La fiche d'un cabinet lit tous ses dossiers d'un coup : cent soixante lignes faisaient dix écrans. Ils se
  // feuillettent, avec le pied des autres listes ; filtrer revient à la première page.
  it('la fiche d\'un grand cabinet : ses dossiers se feuillettent, vingt-cinq par page, et un filtre repart de la première', async () => {
    const { associe, cab: grand } = await cabinetSeul('Grand Cabinet de la Console');
    for (let k = 0; k < 30; k++) exiger(await api('POST', `/cabinets/${String(grand.id)}/dossiers`, associe, { raisonSociale: `Dossier tenu n° ${String(k + 1).padStart(2, '0')}` }), 201);
    const p = await ouvrir(await jetonConsole(support), `#/cabinets/${String(grand.id)}?onglet=dossiers`);
    const dossiers = p.locator('section[aria-labelledby="cab-dossiers"] .c-cab-dossiers li');
    const pied = p.locator('section[aria-labelledby="cab-dossiers"] .c-liste-pied');
    await expect.poll(() => dossiers.count(), { timeout: 15_000 }).toBe(25);
    const tenus = p.locator('section[aria-labelledby="cab-dossiers"] .c-pilule').filter({ hasText: 'Dossiers tenus' });
    expect(net(await tenus.innerText())).toBe('Dossiers tenus 30');
    expect(net(await pied.locator('span').first().innerText())).toBe('lignes 1 à 25 sur 30');
    expect(await pied.getByRole('button', { name: 'Précédente', exact: true }).isDisabled()).toBe(true);
    await cliquer(pied.getByRole('button', { name: 'Suivante', exact: true }));
    await expect.poll(() => dossiers.count()).toBe(5);
    expect(net(await pied.locator('span').first().innerText())).toBe('lignes 26 à 30 sur 30');
    expect(await pied.getByRole('button', { name: 'Suivante', exact: true }).isDisabled()).toBe(true);
    // Une place filtre la liste : on repart de sa première page, pas de la deuxième d'une autre liste.
    await cliquer(tenus);
    await expect.poll(() => dossiers.count()).toBe(25);
    expect(net(await pied.locator('span').first().innerText())).toBe('lignes 1 à 25 sur 30');
    await fermer(p);
  }, 90_000);

  // (1.380.0 ; 0220) Demandé par Skander le 17/11/2026 : les gestes sur l'abonnement d'UN cabinet, à la souris.
  it('la fiche d\'un cabinet : la direction lui donne dix dossiers gratuits, puis le suspend et le reprend ; le support lit sans geste', async () => {
    const { associe, cab } = await cabinetSeul('Cabinet de l\'Alpha Console');
    for (const nom of ['Alpha A', 'Alpha B', 'Alpha C', 'Alpha D']) exiger(await api('POST', `/cabinets/${String(cab.id)}/dossiers`, associe, { raisonSociale: nom }), 201);
    const p = await ouvrir(await jetonConsole(direction), `#/cabinets/${String(cab.id)}`);
    const abo = p.locator('section[aria-labelledby="fiche-abonnement"] dl'), menu = p.getByRole('button', { name: 'Gestes', exact: true }), geste = (quoi: string) => p.locator('.c-menu-liste button').filter({ hasText: quoi });
    await expect.poll(() => abo.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Dossiers tenus 4 Gratuits Les 3 premiers Payants 1 Prix d'un dossier 60,000 DT HT par an/);
    // Dix dossiers gratuits : la fenêtre dit ce que le geste change, refuse un nombre illisible et un motif absent.
    await cliquer(menu); await cliquer(geste('Dossiers gratuits…'));
    const fenetre = p.getByRole('dialog');
    await expect.poll(() => fenetre.count()).toBe(1);
    expect(net(await fenetre.innerText())).toContain('Une facture déjà émise ne change pas : le geste vaut pour la suite.');
    expect(net(await fenetre.innerText())).toContain('Pour tout le monde aujourd\'hui : 3');
    await fenetre.getByLabel('Dossiers gratuits', { exact: true }).fill('dix');
    await cliquer(fenetre.getByRole('button', { name: 'Changer', exact: true }));
    await expect.poll(() => fenetre.getByRole('alert').innerText().then(net).catch(() => '')).toContain('Le nombre s\'écrit en chiffres');
    await fenetre.getByLabel('Dossiers gratuits', { exact: true }).fill('10');
    await cliquer(fenetre.getByRole('button', { name: 'Changer', exact: true }));
    await expect.poll(() => fenetre.getByRole('alert').innerText().then(net).catch(() => '')).toContain('Le motif demande trois caractères au moins');
    await fenetre.getByLabel('Motif', { exact: true }).fill('Alpha test : dix dossiers');
    await cliquer(fenetre.getByRole('button', { name: 'Changer', exact: true }));
    await expect.poll(() => fenetre.count(), { timeout: 15_000 }).toBe(0);
    // La fiche se relit : ce qu'il a reçu, plus aucun dossier payant, le geste et son motif dans son histoire, et « Revenir aux gratuits de tous ».
    await expect.poll(() => abo.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Dossiers tenus 4 Gratuits Les 10 premiers au lieu de 3 Payants 0 /);
    await expect.poll(() => p.locator('.c-hi-fait').first().innerText().then(net).catch(() => '')).toMatch(/ lui a donné 10 dossiers gratuits Alpha test : dix dossiers$/);
    await cliquer(menu);
    expect(await geste('Revenir aux gratuits de tous').count()).toBe(1);
    await p.keyboard.press('Escape');
    expect((await admin.query('select gratuits from plateforme.faveur_cabinet where cabinet = $1', [String(cab.id)])).rows[0].gratuits).toBe(10n);
    // Suspendre (le geste du danger), puis reprendre : l'en-tête le dit, le geste change.
    await cliquer(menu); await cliquer(geste('Suspendre…'));
    await fenetre.getByLabel('Motif', { exact: true }).fill('Essai de la suspension');
    await cliquer(fenetre.getByRole('button', { name: 'Suspendre', exact: true }));
    await expect.poll(() => p.locator('.c-fc-tete .c-titre-ligne').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('Lecture seule Suspendu : dossiers tenus en lecture seule depuis le');
    await cliquer(menu); await cliquer(geste('Reprendre'));
    await fenetre.getByLabel('Motif', { exact: true }).fill('Essai fini');
    await cliquer(fenetre.getByRole('button', { name: 'Reprendre', exact: true }));
    await expect.poll(() => p.locator('.c-fc-tete .c-titre-ligne').innerText().then(net).catch(() => ''), { timeout: 15_000 }).not.toContain('Suspendu');
    await cliquer(menu);
    expect(await geste('Suspendre…').count()).toBe(1);
    await fermer(p);
    // Le support lit la même chose, sans aucun geste sur son abonnement.
    const q = await ouvrir(await jetonConsole(support), `#/cabinets/${String(cab.id)}?onglet=abonnement`);
    const lue = q.locator('section[aria-labelledby="cab-abonnement"]');
    await expect.poll(() => lue.count(), { timeout: 15_000 }).toBe(1);
    expect(await q.locator('.c-cab-gestes button').count()).toBe(0);
    expect(net(await lue.innerText())).toContain('Les gestes sur l\'abonnement d\'un cabinet sont réservés à la direction.');
    await fermer(q);
  }, 120_000);

  it('le service des écrans de l\'application ne garde jamais la console', async () => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    const p = await cx.newPage();
    await p.goto(`${serveur.adresse}/`);
    await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
    // La console visitée sous le service des écrans : ni sa page, ni ses fichiers ne se gardent.
    await p.goto(`${serveur.adresse}/console/`);
    await expect.poll(() => p.locator('h1').first().innerText().catch(() => ''), { timeout: 20_000 }).not.toBe('');
    await p.goto(`${serveur.adresse}/`);
    await expect.poll(() => p.evaluate(() => !!navigator.serviceWorker.controller), { timeout: 20_000 }).toBe(true);
    const gardes = await p.evaluate(async () => {
      const cles: string[] = [];
      for (const nom of await caches.keys()) for (const r of await (await caches.open(nom)).keys()) cles.push(new URL(r.url).pathname);
      return cles;
    });
    expect(gardes.length).toBeGreaterThan(0);
    expect(gardes.filter((c) => c === '/console' || c.startsWith('/console/'))).toEqual([]);
    await cx.close();
  }, 60_000);
});
