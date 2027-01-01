// « Toutes les versions » (docs/console.md C27, C64 et § 1.390.526 ; web/console/src/ecrans/Versions.tsx), dans tous ses états et pour ses deux rôles :
//  - ce qui attend quelqu'un d'abord : la version qui va moins bien, avec le chemin du retour ; ce qui arrête les mises en ligne ; l'entretien raté, un redémarrage ;
//  - un jour calme, rien de tout cela : la page tient en un écran ;
//  - une ligne par mise en ligne, avec ce qu'elle a changé ; huit lignes, les autres d'un geste ;
//  - un gel se lève d'où il se pose ; les consignes ne se montrent que s'il y en a ;
//  - la fenêtre du retour dit combien de fois la base a changé depuis ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// La page est la vraie ; la réponse du serveur se retouche pour choisir l'état. (Les mots, seuls, dans tests/console/mises-en-ligne-1390-526.test.ts ; la page sur
// de vraies mises en ligne, de vraies mesures et de vraies consignes, dans console-versions.test.ts.)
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
import type { Consigne, Effet, Ligne, Tache, Versions } from '../../web/console/src/mises-en-ligne.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
// La réponse porte son heure : 11:20 à Tunis, le 14 octobre. Les phrases disent la même chose à toute heure.
const AUJ = '2026-10-14', MAINTENANT = '2026-10-14T10:20:00.000Z';
const ilYA = (heures: number) => new Date(Date.parse(MAINTENANT) - heures * 3_600_000).toISOString();
const sha = (n: number) => String(n).padStart(4, '0').repeat(10);
type Role = Versions['role'];

describe('toutes les versions, dans la console (1.390.526)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-526-')), veille = path.join(dossier, 'veille.json');
  const erreurs: string[] = [];
  const jetons: Record<Role, string> = { direction: '', technique: '' };

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Une personne de l'équipe et sa session de console.
  const equipier = async (role: Role, nom: string) => {
    const email = `s526-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des versions');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  type Retouche = (d: Versions) => Versions;
  const ouvrir = async (o: { role?: Role; largeur?: number; doigt?: boolean; retouche?: Retouche } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jetons[o.role ?? 'direction']);
    const p = await cx.newPage(), retouche = o.retouche ?? chargee;
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.route(/\/v1\/console\/service\/versions$/, async (r) => { const reponse = await r.fetch(); await r.fulfill({ response: reponse, json: retouche(await reponse.json() as Versions) }); });
    await p.goto(`${serveur.adresse}/console/#/service/versions`);
    await p.locator('.c-ve .c-vs-etat').waitFor({ timeout: 20_000 });
    return p;
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const textes = (p: Page, s: string) => p.locator(s).allInnerTexts().then((l) => l.map(net));
  const histoire = (p: Page) => p.locator('.c-ve-histoire'), lignes = (p: Page) => p.locator('.c-ve-ligne'), fenetre = (p: Page) => p.getByRole('dialog'), etat = (p: Page) => p.locator('.c-vs-etat').innerText().then(net);
  const quitter = async (p: Page) => { await p.keyboard.press('Escape'); await expect.poll(() => fenetre(p).count()).toBe(0); };

  // ── La réponse, retouchée : douze mises en ligne en cinq jours, dont une échouée et une qui a mal été ──
  const TITRES = ['Deux réparations pour la tablette couchée', 'Reprendre ses biens depuis un tableur', 'Le support peut modifier un dossier, avec l\'accord du client', 'Trois corrections de saisie', 'La fiche d\'un client, en une page',
    'Un e-mail à l\'équipe quand quelque chose attend', 'Les constats', 'La semaine se remplit au doigt', 'Le calendrier des congés', 'La paie en trois étapes', 'Les échéances du mois', 'Les livres'];
  const HEURES = [7, 13.5, 52, 55, 63, 74, 85, 88, 92, 98, 110, 113], version = (k: number) => sha(516 - k);
  const ligne = (k: number, plus: Partial<Ligne> = {}): Ligne => ({
    version: version(k), le: ilYA(HEURES[k] ?? 0), dureeS: 32, ok: true, etape: null, retour: false, migrations: [], sansReponse: 0, statut: k ? 'remplacee' : 'en_service', remplaceePar: k ? version(k - 1) : null, source: 'suiveur', ...plus,
  });
  const effet = (k: number, plus: Partial<Effet> = {}): Effet => ({
    version: version(k), debut: ilYA(HEURES[k] ?? 0), fin: MAINTENANT, jours: 1, requetes: 1000 * (k + 1), pannes: 0, part: 0, p95: 300, incidents: [], demandes: 0, clients: 0, pire: [], ...plus,
  });
  const consigne = (plus: Partial<Consigne>): Consigne => ({
    id: '00000000-0000-7000-8000-00000000000a', sorte: 'gel', version: null, quitte: null, jusquAu: null, motif: 'les déclarations du mois', par: 'Anis Trabelsi', le: ilYA(3), enVigueur: false, faiteLe: null, faiteOk: null,
    faiteRaison: null, leveeLe: null, leveePar: null, leveeMotif: null, ...plus,
  });
  const tache = (numero: string, titre: string, etatDe: Tache['etat'], plus: Partial<Tache> = {}): Tache => ({ numero, nom: `${numero}-x.sh`, titre, etat: etatDe, reprisePar: null, le: '2026-10-05T09:00:00.000Z', sortie: null, ...plus });
  const MAL = { pannes: 62, part: 0.012, p95: 400, demandes: 4, clients: 4, pire: ['pannes', 'lenteur'] } satisfies Partial<Effet>;
  const calme: Retouche = (d) => {
    const direction = d.role === 'direction', rangs = TITRES.map((_, k) => k), ok = rangs.filter((k) => k !== 3).slice(0, 10);
    return {
      ...d, maintenant: MAINTENANT, aujourdhui: AUJ, numeros: Object.fromEntries(rangs.map((k) => [version(k), `1.390.${516 - k}`])), titres: Object.fromEntries(rangs.map((k) => [version(k), TITRES[k] ?? ''])), dansLeDepot: rangs.map(version),
      suiveur: { version: version(0), installeeLe: ilYA(7), regardeLe: ilYA(1 / 60), derniere: version(0), verification: 'aucune', echec: null, consignesLues: ilYA(1 / 60), consignesIllisibles: null, plan: 'suivre' },
      historique: rangs.map((k) => ligne(k, k === 3 ? { ok: false, statut: 'echouee', etape: 'installation', sansReponse: null, remplaceePar: null } : k === 2 ? { migrations: [334], sansReponse: 1 } : k === 5 ? { migrations: [331, 332] } : {})),
      effets: ok.map((k) => { const e = effet(k, k === 5 ? MAL : k === 1 ? { demandes: 5, clients: 2 } : {}); return direction ? e : { ...e, demandes: null, clients: null }; }),
      avant: { version: version(1), le: ilYA(13.5), possible: true }, prochaine: null, consignes: [], migrations: [{ numero: 337, nom: 'monnaies', le: ilYA(30) }],
      taches: [tache('0001', 'la sauvegarde de chaque nuit, restaurée à part et comptée', 'passee'), tache('0002', 'les outils que le serveur appelle', 'reprise', { reprisePar: '0006', sortie: 'code 141' }), tache('0006', 'les outils que la 0002 a posés répondent', 'passee')],
      machine: { systeme: 'Ubuntu 24.04.5 LTS', node: 'v22.23.5', postgres: '16.15', correctifs: ilYA(20), redemarrage: null },
    };
  };
  const chargee: Retouche = (d) => {
    const c = calme(d), incident = { id: '00000000-0000-7000-8000-000000000001', annee: 2026, numero: 7, titre: 'Des factures qui ne partent plus vers la TTN', gravite: 'majeur' as const, ouvertLe: ilYA(4) };
    return {
      ...c, effets: c.effets.map((e, k) => (k ? e : { ...e, pannes: 60, part: 0.0152, p95: 400, incidents: [incident], pire: ['pannes', 'lenteur', 'incidents'] })),
      suiveur: c.suiveur && { ...c.suiveur, verification: 'toutes' }, numeros: { ...c.numeros, [sha(517)]: '1.390.517' }, titres: { ...c.titres, [sha(517)]: 'La page « Croissance » de la console, refaite' },
      prochaine: { version: sha(517), titre: 'La page « Croissance » de la console, refaite', le: ilYA(0.7), verification: 'vert', preuves: 'en_cours', etat: 'attend_preuves', nombre: 3 },
      consignes: [consigne({ enVigueur: true, jusquAu: ilYA(-22) }), consigne({ id: '00000000-0000-7000-8000-00000000000b', sorte: 'retour', version: version(5), quitte: version(4), motif: 'les notes d\'un client ne se gardaient pas', le: ilYA(62), faiteLe: ilYA(61.9), faiteOk: true, leveeLe: ilYA(40), leveePar: 'Abderrahmane Ben Mustapha' })],
      taches: [...c.taches, tache('0008', 'revenir à n\'importe quelle minute des trente-cinq derniers jours, et une copie hors de la machine', 'echouee', { sortie: 'Job for skanfact-restauration.service failed because the control process exited with error code.' })],
      machine: { ...c.machine, redemarrage: { depuis: ilYA(194), paquets: 8 } },
    };
  };

  beforeAll(async () => {
    await admin.connect();
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jetons.direction = await equipier('direction', 'Abderrahmane Ben Mustapha');
    jetons.technique = await equipier('technique', 'Anis Trabelsi');
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('ce qui attend quelqu\'un : la version qui va moins bien en tête, avec le chemin du retour ; le premier geste seul est le bouton principal', async () => {
    const p = await ouvrir(), regards = p.locator('[data-regard]');
    expect(await etat(p)).toBe('3 choses à regarder Une version qui va moins bien, une tâche d\'entretien ratée, un redémarrage attendu.');
    expect(await textes(p, '[data-regard]')).toEqual([
      'La v1.390.516 va moins bien que celle d\'avant Plus de pannes (1,52 % contre 0 %), plus lente (400 ms contre 300 ms), un incident majeur. Revenir à v1.390.515…',
      'La tâche d\'entretien 0008 a échoué : revenir à n\'importe quelle minute des trente-cinq derniers jours, et une copie hors de la machine Ce qu\'elle devait poser sur le serveur n\'y est pas. Elle ne se rejoue pas : une prochaine version doit la reprendre. Le 5 oct., 10:00 Job for skanfact-restauration.service failed because the control process exited with error code.',
      'Le serveur attend un redémarrage 8 corrections du système ne prennent effet qu\'à ce moment-là. SkanFact se coupe le temps qu\'il revienne : préviens d\'abord, et choisis une heure calme. Demandé le 6 oct., 09:20 sudo reboot Copier Prévoir une maintenance',
    ]);
    expect(await textes(p, '.c-ve .c-btn-principal')).toEqual(['Revenir à v1.390.515…']);
    expect(await regards.nth(0).locator('.c-urgent').count()).toBe(1);
    // La maintenance s'annonce sur sa page.
    await cliquer(regards.getByRole('link', { name: 'Prévoir une maintenance', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/service/incidents?vue=preparer');
    await p.goBack();
    await cliquer(regards.getByRole('button', { name: 'Revenir à v1.390.515…', exact: true }));
    await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(/^Revenir à v1\.390\.515 Reprendre ses biens depuis un tableur /);
    await quitter(p);
    await fermer(p);
    // Ce qui arrête les mises en ligne : les deux mènent à l'alerte, le premier en bouton principal.
    const q = await ouvrir({ retouche: (d) => { const c = calme(d); return { ...c, suiveur: c.suiveur && { ...c.suiveur, regardeLe: ilYA(15), echec: { version: version(3), etape: 'démarrage', message: 'Error: listen EADDRINUSE', le: ilYA(16) } } }; } });
    expect(await etat(q)).toBe('2 choses à regarder Les mises en ligne arrêtées, une mise en ligne échouée.');
    expect(await q.locator('[data-regard] .c-btn').evaluateAll((l) => l.map((e) => [(e.textContent ?? '').trim(), e.getAttribute('href'), e.classList.contains('c-btn-principal')]))).toEqual([['Voir l\'alerte', '#/service/incidents?sujet=alerte', true], ['Voir l\'alerte', '#/service/incidents?sujet=alerte', false]]);
    expect(net(await q.locator('.c-ve-prochaine > p').innerText())).toBe('Rien n\'attendait à la dernière recherche, hier à 20:20.');
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('un jour calme : rien à regarder, pas de consigne, et la page tient en un écran', async () => {
    const p = await ouvrir({ retouche: calme });
    expect(await etat(p)).toBe('Rien à regarder La v1.390.516 se porte bien, en ligne depuis 04:20.');
    expect([await p.locator('.c-ve-regards').count(), await p.locator('.c-ve-consignes').count(), await p.locator('.c-ve .c-btn-principal').count()]).toEqual([0, 0, 0]);
    expect(net(await p.locator('.c-ve-prochaine').innerText())).toBe('La prochaine version Rien n\'attend : celle en ligne est la dernière. Dernière recherche à 11:19. Geler les mises en ligne…');
    expect(net(await p.locator('.c-ve-entretien').innerText())).toBe('L\'entretien du serveur Voir les tâches 3 tâches, chacune jouée une fois à l\'arrivée d\'une version : 2 réussies, une ratée puis reprise par une autre.');
    expect(await p.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1050);
    expect(erreurs).toEqual([]);
    await fermer(p);
    // Un serveur qui n'écrit pas son état : ni vert ni rouge, et rien n'est inventé à la place.
    const q = await ouvrir({ retouche: (d) => ({ ...calme(d), suiveur: null, historique: [], effets: [], avant: null, taches: [], titres: {}, numeros: {}, dansLeDepot: [] }) });
    expect(await etat(q)).toMatch(/^Non mesuré Ce serveur n'écrit pas l'état de ses mises en ligne/);
    expect([await q.locator('.c-vs-etat .c-au-ou-calme').count(), await q.locator('.c-ve-histoire').count(), await q.locator('.c-ve-entretien').count(), await q.locator('.c-ve-gestes').count()]).toEqual([1, 0, 0, 0]);
    expect(net(await q.locator('.c-ve-prochaine').innerText())).toBe('La prochaine version Sans l\'état du serveur, on ne sait pas ce qui vient.');
    await fermer(q);
  }, 60_000);

  it('une ligne par mise en ligne, avec ce qu\'elle a changé ; huit lignes, les autres d\'un geste', async () => {
    const p = await ouvrir();
    expect(net(await histoire(p).locator('.c-en-tete').innerText())).toBe('Les mises en ligne Les 12 dernières, une a échoué.');
    expect(await textes(p, '.c-ve-ligne')).toEqual([
      'v1.390.516 En ligne Deux réparations pour la tablette couchée Aujourd\'hui, 04:20 Depuis 7 h Moins bien qu\'avant 1 000 requêtes 1,52 % en panne 95 % sous 400 ms Incident 2026-007, majeur : Des factures qui ne partent plus vers la TTN',
      'v1.390.515 Reprendre ses biens depuis un tableur Hier, 21:50 Pendant 6 h 30 2 000 requêtes Aucune en panne 95 % sous 300 ms 5 demandes au support, de 2 clients Y revenir…',
      'v1.390.514 Le support peut modifier un dossier, avec l\'accord du client Le 12 oct., 07:20 Pendant 1 j 14 h 3 000 requêtes Aucune en panne 95 % sous 300 ms Une minute sans réponse à son arrivée. La base a changé : 0334. Y revenir…',
      'v1.390.513 Trois corrections de saisie Le 12 oct., 04:20 N\'a pas pu se mettre en ligne Arrêtée à l\'étape « installation » ; celle d\'avant a continué de tourner.',
      'v1.390.512 La fiche d\'un client, en une page Le 11 oct., 20:20 Pendant 11 h 5 000 requêtes Aucune en panne 95 % sous 300 ms Y revenir…',
      'v1.390.511 Un e-mail à l\'équipe quand quelque chose attend Le 11 oct., 09:20 Pendant 11 h Plus de pannes (1,20 % contre 0 %), plus lente (400 ms contre 300 ms) 6 000 requêtes 4 demandes au support La base a changé : 0331, 0332. Y revenir…',
      'v1.390.510 Les constats Le 10 oct., 22:20 Pendant 11 h 7 000 requêtes Aucune en panne 95 % sous 300 ms Y revenir…',
      'v1.390.509 La semaine se remplit au doigt Le 10 oct., 19:20 Pendant 3 h 8 000 requêtes Aucune en panne 95 % sous 300 ms Y revenir…',
    ]);
    // Trois marques, et elles seules : celle qui tourne et va moins bien en rouge, l'échouée en rouge, celle d'avant qui a mal été en orange.
    expect(await lignes(p).evaluateAll((l) => l.flatMap((e, k) => [...e.querySelectorAll('.c-ve-effet .c-au-ou')].map((m) => `${k} ${[...m.classList].find((c) => /^c-au-ou-/.test(c)) ?? ''}`)))).toEqual(['0 c-au-ou-mal', '3 c-au-ou-mal', '5 c-au-ou-attend']);
    expect(await lignes(p).nth(0).locator('a').getAttribute('href')).toBe('#/service/incidents?sujet=00000000-0000-7000-8000-000000000001');
    await cliquer(histoire(p).getByRole('button', { name: 'Voir les 4 autres', exact: true }));
    await expect.poll(() => lignes(p).count()).toBe(12);
    // Au-delà des dix dernières, la base n'a plus leurs mesures : la ligne se tait, elle n'invente rien.
    expect(net(await lignes(p).last().innerText())).toBe('v1.390.505 Les livres Le 9 oct., 18:20 Pendant 3 h Y revenir…');
    await cliquer(histoire(p).getByRole('button', { name: 'En voir moins', exact: true }));
    await expect.poll(() => lignes(p).count()).toBe(8);
    expect(erreurs).toEqual([]);
    await fermer(p);
    // Une seule de plus se montre, plutôt qu'un bouton pour elle.
    const q = await ouvrir({ retouche: (d) => { const c = calme(d); return { ...c, historique: c.historique.slice(0, 9) }; } });
    expect([await lignes(q).count(), await histoire(q).locator('.c-vs-suite').count()]).toEqual([9, 0]);
    await fermer(q);
  }, 60_000);

  it('revenir en arrière : la fenêtre dit combien de fois la base a changé depuis ; une version retenue ne se propose plus', async () => {
    const p = await ouvrir({ retouche: calme });
    const dit = async (nom: string) => {
      await cliquer(histoire(p).getByRole('button', { name: nom, exact: true }));
      await expect.poll(() => fenetre(p).count()).toBe(1);
      const l = (await fenetre(p).locator('.c-al-ce-qui-va li').allInnerTexts()).map(net);
      await quitter(p);
      return l;
    };
    expect(await dit('Revenir à v1.390.515')).toEqual(['SkanFact remet la v1.390.515 en ligne à son prochain passage, dans les deux minutes.',
      'La v1.390.516 est retenue, avec les versions d\'avant elle : seule une plus récente pourra la remplacer.', 'La base ne recule pas ; elle n\'a pas changé depuis cette version.']);
    expect((await dit('Revenir à v1.390.512'))[2]).toBe('La base ne recule pas : elle a changé une fois depuis, et cette version ne connaît pas ce changement.');
    expect((await dit('Revenir à v1.390.510'))[2]).toBe('La base ne recule pas : elle a changé 3 fois depuis, et cette version ne connaît pas ces changements.');
    await fermer(p);
    const q = await ouvrir({ retouche: (d) => ({ ...calme(d), consignes: [consigne({ sorte: 'retenue', version: version(1), enVigueur: true })] }) });
    expect(await lignes(q).evaluateAll((l) => l.slice(0, 3).map((e) => e.querySelectorAll('button').length))).toEqual([0, 0, 1]);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('la prochaine et ses contrôles ; un gel se lève d\'où il se pose ; les consignes, celle qui tient d\'abord', async () => {
    const p = await ouvrir(), prochaine = p.locator('.c-ve-prochaine');
    expect(net(await prochaine.innerText())).toBe('La prochaine version v1.390.517 La page « Croissance » de la console, refaite Envoyée aujourd\'hui, 10:38 Vérification de l\'envoi réussie Preuves en cours Se mettra en ligne après les preuves '
      + '2 autres, plus anciennes, attendent aussi : la plus récente qui est prête passe la première. Retenir… Lever le gel…');
    expect(await prochaine.locator('.c-ve-etapes .c-au-ou').evaluateAll((l) => l.map((e) => [...e.classList].find((c) => /^c-au-ou-/.test(c))))).toEqual(['c-au-ou-bon', 'c-au-ou-bon', 'c-au-ou-attend', 'c-au-ou-calme']);
    expect(net(await p.locator('.c-ve-consignes .c-en-tete').innerText())).toBe('Les consignes SkanFact les a lues à 11:19.');
    expect(await textes(p, '.c-ve-consigne')).toEqual([
      'Mises en ligne gelées jusqu\'au 15 oct. à 09:20 En vigueur « les déclarations du mois » Par Anis Trabelsi, aujourd\'hui, 08:20 Lever…',
      'Retour à v1.390.511, en quittant v1.390.512 Levée « les notes d\'un client ne se gardaient pas » Par Anis Trabelsi, le 11 oct., 21:20 Faite le 11 oct., 21:26 Levée par Abderrahmane Ben Mustapha, le 12 oct., 19:20',
    ]);
    for (const [bouton, attendu] of [[prochaine.getByRole('button', { name: 'Lever le gel…', exact: true }), /^Lever le gel /], [p.locator('.c-ve-consigne[data-tient] button'), /^Lever le gel /], [prochaine.getByRole('button', { name: 'Retenir…', exact: true }), /^Retenir v1\.390\.517 La page « Croissance »/]] as const) {
      await cliquer(bouton);
      await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(attendu);
      await quitter(p);
    }
    expect(erreurs).toEqual([]);
    await fermer(p);
    // Retenue, elle ne se retient pas deux fois ; et sans gel, on peut geler.
    const q = await ouvrir({ retouche: (d) => { const c = chargee(d); return { ...c, consignes: [], prochaine: c.prochaine && { ...c.prochaine, etat: 'retenue', nombre: 1 } }; } });
    expect(await textes(q, '.c-ve-prochaine button')).toEqual(['Geler les mises en ligne…']);
    expect(net(await q.locator('.c-ve-etapes li').last().innerText())).toBe('Retenue : on attend la suivante');
    expect(await q.locator('.c-ve-prochaine .c-au-note').count()).toBe(0);
    await fermer(q);
  }, 60_000);

  it('l\'entretien se déplie : la plus récente d\'abord, la cause de celle qui a raté ; et le serveur, à côté', async () => {
    const p = await ouvrir(), taches = p.locator('.c-ve-tache');
    expect(await taches.count()).toBe(0);
    await cliquer(p.locator('.c-ve-entretien').getByRole('button', { name: 'Voir les tâches', exact: true }));
    await expect.poll(() => taches.count()).toBe(4);
    expect(await textes(p, '.c-ve-tache')).toEqual([
      '0008 Revenir à n\'importe quelle minute des trente-cinq derniers jours, et une copie hors de la machine Job for skanfact-restauration.service failed because the control process exited with error code. Ratée le 5 oct.',
      '0006 Les outils que la 0002 a posés répondent Réussie le 5 oct.', '0002 Les outils que le serveur appelle Ratée le 5 oct., reprise par la 0006', '0001 La sauvegarde de chaque nuit, restaurée à part et comptée Réussie le 5 oct.',
    ]);
    expect(await taches.evaluateAll((l) => l.map((e) => [...(e.querySelector('.c-au-ou')?.classList ?? [])].find((c) => /^c-au-ou-/.test(c)) ?? null))).toEqual(['c-au-ou-mal', null, 'c-au-ou-calme', null]);
    await cliquer(p.locator('.c-ve-entretien').getByRole('button', { name: 'Replier', exact: true }));
    await expect.poll(() => taches.count()).toBe(0);
    expect(net(await p.locator('.c-ve-serveur').innerText())).toBe('Le serveur Système Ubuntu 24.04.5 LTS Node v22.23.5 PostgreSQL 16.15 Dernier changement de la base N° 0337, hier, 05:20 Corrections du système Posées toutes seules, hier, 15:20 Redémarrage Attendu');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('la technique fait tout ce que fait la direction ici ; les demandes au support, elle ne les voit pas', async () => {
    const p = await ouvrir({ role: 'technique' });
    expect(net(await lignes(p).nth(1).innerText())).toBe('v1.390.515 Reprendre ses biens depuis un tableur Hier, 21:50 Pendant 6 h 30 2 000 requêtes Aucune en panne 95 % sous 300 ms Y revenir…');
    expect(net(await histoire(p).innerText())).not.toContain('support,');
    expect([await p.locator('.c-ve .c-btn-principal').count(), await p.locator('.c-ve-prochaine button').count(), await p.locator('.c-ve-consigne[data-tient] button').count()]).toEqual([1, 2, 1]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('toutes les versions en entier, de 1 440 à 320 points, tout déplié, pour les deux rôles : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mauvais: string[] = [];
    for (const [largeur, role] of [[1440, 'direction'], [1366, 'technique'], [1280, 'direction'], [1200, 'direction'], [1181, 'technique'], [1024, 'direction'], [861, 'direction'], [768, 'technique'], [701, 'direction'], [600, 'direction'], [390, 'direction'], [360, 'technique'], [320, 'direction']] as const) {
      const p = await ouvrir({ largeur, role, doigt: largeur <= 1024 });
      await cliquer(histoire(p).getByRole('button', { name: 'Voir les 4 autres', exact: true }));
      await cliquer(p.locator('.c-ve-entretien').getByRole('button', { name: 'Voir les tâches', exact: true }));
      await expect.poll(async () => [await lignes(p).count(), await p.locator('.c-ve-tache').count()]).toEqual([12, 4]);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-courbe, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          // La rangée des onglets défile : elle seule a le droit d'être plus large qu'elle-même.
          if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-ve .c-sv-entete-titre, .c-ve .c-en-tete, .c-vs-etat, .c-vs-sujet, .c-vs-sujet-texte, .c-ve-ligne, .c-ve-quoi, .c-ve-quand, .c-ve-effet, .c-ve-effet > p, .c-ve-consigne, .c-ve-tache, .c-ve-etapes, .c-ve-gestes, .c-ve-serveur dl > div, .c-au-carte')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Une version, ce qu'elle a changé et une tâche se lisent au large : jamais une colonne d'un mot.
        for (const n of document.querySelectorAll('.c-ve-quoi, .c-ve-effet, .c-ve-tache > div')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 190) f.push(`à l'étroit (${l}) : « ${dit(n)} »`); }
        // Le chemin du retour reste au bout de sa ligne, à la même place d'une ligne à l'autre.
        const droites = new Set([...document.querySelectorAll('.c-ve-ligne > .c-lien-bouton')].map((b) => Math.round(b.getBoundingClientRect().right)));
        if (droites.size > 1) f.push(`les retours ne s'alignent pas : ${[...droites].join(', ')}`);
        for (const b of document.querySelectorAll('.c-ve-ligne > .c-lien-bouton')) {
          const r = b.getBoundingClientRect(), q = b.parentElement?.querySelector('.c-ve-quoi')?.getBoundingClientRect(), y = (r.top + r.bottom) / 2;
          if (!q || y < q.top || y > q.bottom) f.push(`le retour n'est pas en face de sa version : « ${dit(b.parentElement ?? b)} »`);
        }
        // Les colonnes tombent l'une sous l'autre, qu'une ligne ait son retour ou non.
        for (const c of ['.c-ve-quand', '.c-ve-effet']) { const x = new Set([...document.querySelectorAll(`.c-ve-ligne > ${c}`)].map((e) => Math.round(e.getBoundingClientRect().left))); if (x.size > 1) f.push(`${c} en escalier : ${[...x].join(', ')}`); }
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-ve :is(a, button)')) {
          if (e.offsetParent && !e.closest('.c-courbe') && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        }
        return f;
      }, largeur <= 860);
      mauvais.push(...fautes.map((x) => `à ${largeur} (${role}) : ${x}`));
      await fermer(p);
    }
    expect(mauvais).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
