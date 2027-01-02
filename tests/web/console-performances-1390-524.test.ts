// « Performances » (docs/console.md C15 et § 1.390.524 ; web/console/src/ecrans/Performances.tsx), dans tous ses états :
//  - ce qu'on a promis : une ligne par promesse, la plus mauvaise ouverte sur ses heures, et le temps promis en vue sans jamais couper la courbe ;
//  - la période se choisit là où on commence à lire, et l'adresse la garde ;
//  - ce qui coince porte un nom en français : cinq d'abord, les autres d'un geste ; celle qui attend l'IA n'en est pas ;
//  - combien de requêtes, contre la période d'avant tant que la base la garde ;
//  - le détail reste plié ; il se cherche sans accent, se trie et se lit par vingt-cinq, au téléphone aussi ;
//  - rien n'est vert sans une mesure ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// La page est la vraie ; la réponse du serveur se retouche pour choisir l'état. (Les mots, seuls, dans tests/console/performances-en-mots-1390-524.test.ts ;
// la page sur les mesures de la vraie collecte, dans console-service.test.ts.)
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
import type { Budget, Performances, Route } from '../../web/console/src/performances.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('les performances de la console (1.390.524)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-524-')), veille = path.join(dossier, 'veille.json');
  const erreurs: string[] = [];
  let jT = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Quelqu'un de l'équipe technique, dont c'est la page, et sa session de console.
  const technicien = async () => {
    const email = `t524-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Abderrahmane Ben Mustapha', motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, 'technique', 'essai des performances');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  type Retouche = (d: Performances) => Performances;
  const ouvrir = async (o: { largeur?: number; doigt?: boolean; retouche?: Retouche; hash?: string } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jT);
    const p = await cx.newPage(), { retouche } = o;
    p.on('pageerror', (e) => erreurs.push(e.message));
    if (retouche) await p.route(/\/v1\/console\/service\/performances\?/, async (r) => { const reponse = await r.fetch(); await r.fulfill({ response: reponse, json: retouche(await reponse.json() as Performances) }); });
    await p.goto(`${serveur.adresse}/console/${o.hash ?? '#/service/performances'}`);
    await p.locator('.c-pf-promesse').first().waitFor({ timeout: 20_000 });
    return p;
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const etat = (p: Page) => p.locator('.c-vs-etat').innerText().then(net);
  const promesse = (p: Page, id: 'liste' | 'caisse' | 'comptes') => p.locator(`.c-pf-promesse[data-promesse="${id}"]`);
  const ouvertes = (p: Page) => p.locator('.c-pf-promesse[data-ouverte]').evaluateAll((l) => l.map((e) => e.getAttribute('data-promesse')));
  const coince = (p: Page) => p.locator('.c-pf-coincent');
  const detail = (p: Page) => p.locator('.c-pf-adresses');
  const deplier = (p: Page) => cliquer(detail(p).getByRole('button', { name: 'Voir les adresses', exact: true }));
  const noms = (p: Page) => detail(p).locator('tbody th > b').allInnerTexts().then((l) => l.map(net));

  // ── La réponse, retouchée : une journée chargée. Les listes vont vite ; la caisse est tout juste dans son temps, et un peu au-dessus en fin de journée. ──
  const adresse = (r: string, nom: string | null, x: Partial<Route> = {}): Route => {
    const [methode = '', chemin = ''] = r.split(' ');
    return { route: r, methode, chemin, sorte: methode === 'GET' ? 'lecture' : 'ecriture', geste: null, nom, n: 100, pannes: 0, partPannes: 0, p50: 40, p95: 80, p99: 120, lentes: 0, ia: false, ...x };
  };
  const LONGUE = 'GET /entreprises/:entreprise/compta/ecritures/:ecriture/justificatifs/:fichier/efacture';
  const ADRESSES: Route[] = [
    adresse('POST /entreprises/:entreprise/dossier-v10', 'enregistrer des changements dans le dossier de l\'entreprise', { n: 12_200, pannes: 4, p95: 300 }),
    adresse('POST /entreprises/:entreprise/dossier-v10/ticket', 'encaisser un ticket de caisse', { n: 5800, sorte: 'caisse', p95: 250 }),
    adresse('GET /entreprises/:entreprise/dossier-v10/prochain-numero', 'voir les devis, commandes et factures', { n: 1744 }),
    adresse('POST /entreprises/:entreprise/dossier-v10/emettre', 'émettre une facture', { n: 1878, pannes: 12, p95: 500 }),
    adresse(LONGUE, 'voir les livres, la balance et le grand livre', { n: 640, sorte: 'comptes', lentes: 6, p95: 800 }),
    adresse('POST /console/entreprises/:id/test', 'ranger une organisation ou un compte d\'essai avec les organisations de test, ou l\'en sortir', { n: 44, sorte: 'console', pannes: 6 }),
    adresse('POST /entreprises/:entreprise/achats/lecture', 'lire une facture d\'achat en photo ou en PDF', { n: 31, lentes: 31, p95: 15_000, p99: 30_000, ia: true }),
    adresse('POST /pdf', null, { geste: 'compte.pdf.imprimer', n: 422, lentes: 80, p95: 1500 }),
  ];
  const mesuree = (b: Budget, etat: Budget['etat'], p95: number | null): Budget => ({ ...b, etat, p95, part: p95 === null ? null : p95 / b.budget, lectures: p95 === null ? 0 : 15_002, trop: false });
  const chargee: Retouche = (d) => {
    const serie = (s: 'lecture' | 'caisse' | 'comptes', f: (k: number, n: number) => number) => ({ total: { lectures: 15_002, p95: 200, p50: 100 },
      points: d.sortes[s].points.map((p, k, l) => ({ ...p, lectures: 40, p95: f(k, l.length), p50: 60 })) });
    return {
      ...d, routesDepuis: d.aujourdhui, routes: ADRESSES,
      budgets: d.budgets.map((b) => (b.id === 'liste' ? mesuree(b, 'bon', 100) : b.id === 'caisse' ? mesuree(b, 'attention', 200) : b.id === 'comptes' ? mesuree(b, 'attention', 800) : b)),
      sortes: { lecture: serie('lecture', () => 100), caisse: serie('caisse', (k, n) => (k > n * 0.8 ? 600 : 150)), comptes: serie('comptes', () => 800) },
      trafic: {
        points: d.trafic.points.map((p, k) => ({ ...p, n: 600, pannes: k % 40 ? 0 : 3, parMinute: 60 })), avant: d.trafic.points.map(() => ({ n: 400, pannes: 0, parMinute: 40 })),
        total: { n: 88_433, pannes: 12, partPannes: 12 / 88_433 }, totalAvant: { n: 64_082, pannes: 0, partPannes: 0 },
      },
      exemplaires: [{ nom: 'vps-1:8080', n: 1300, pannes: 0, parMinute: 22, derniere: null, silence: 0, etat: 'bon' }],
      base: { connexions: 6, maxConnexions: 100, enMemoire: 0.998, annulations: 0.0002, blocages: 2, fichiersTemporaires: 127, octetsTemporaires: 377_487_360, taille: 61_865_984, depuis: null },
    };
  };
  const plusieurs = (n: number): Route[] => Array.from({ length: n }, (_, k) => adresse(`POST /essai/${String(k).padStart(2, '0')}`, `geste d'essai ${String(k).padStart(2, '0')}`, { n: 1000 - k, lentes: 3 }));

  beforeAll(async () => {
    await admin.connect();
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jT = await technicien();
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('ce qu\'on a promis : une ligne par promesse, la plus mauvaise ouverte sur ses heures ; en ouvrir une autre la remplace', async () => {
    const p = await ouvrir({ retouche: chargee });
    expect(await etat(p)).toBe('Tout juste dans le temps promis Encaisser un ticket : 200 ms pour 95 % des requêtes ; promis : 200 ms.');
    expect(net(await p.locator('.c-pf-promesses .c-en-tete').innerText())).toBe('Ce qu\'on a promis Pour 95 % des requêtes. 1 h 24 h 7 j 30 j');
    const lignes = p.locator('.c-pf-promesse');
    expect(await lignes.evaluateAll((l) => l.map((e) => [e.getAttribute('data-promesse'), e.getAttribute('data-ton')]))).toEqual([['liste', 'bon'], ['caisse', 'attend'], ['comptes', 'attend']]);
    expect(net(await promesse(p, 'liste').innerText())).toBe('Ouvrir une liste, une fiche 100 ms Promis : 300 ms Tenu');
    // Ce que le temps mesuré prend du temps promis se voit : un tiers, tout, huit dixièmes.
    expect(await p.locator('.c-pf-jauge').evaluateAll((l) => l.map((e) => Math.round(((e.firstElementChild?.getBoundingClientRect().width ?? 0) / e.getBoundingClientRect().width) * 20) * 5))).toEqual([35, 100, 80]);
    expect(await ouvertes(p)).toEqual(['caisse']);
    const caisse = promesse(p, 'caisse');
    expect(net(await caisse.locator('.c-au-note').innerText())).toMatch(/^Le plus lent : 600 ms\. Au-dessus du temps promis pendant 4 h \d\d, sur 15 002 requêtes\.$/);
    expect(await caisse.locator('.c-pf-nom').getAttribute('aria-expanded')).toBe('true');
    await cliquer(promesse(p, 'liste').getByRole('button', { name: 'Ouvrir une liste, une fiche', exact: true }));
    await expect.poll(() => ouvertes(p)).toEqual(['liste']);
    expect(net(await promesse(p, 'liste').locator('.c-au-note').innerText())).toBe('Le plus lent : 100 ms, jamais au-dessus du temps promis, sur 15 002 requêtes.');
    // Refermée, elle ne rouvre pas la première.
    await cliquer(promesse(p, 'liste').getByRole('button', { name: 'Ouvrir une liste, une fiche', exact: true }));
    await expect.poll(() => ouvertes(p)).toEqual([]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('la courbe : le temps le plus long se voit en entier, et le temps promis s\'écrit du côté libre', async () => {
    const p = await ouvrir({ retouche: chargee }), trace = promesse(p, 'caisse').locator('.c-courbe');
    // Trois fois le temps promis : l'échelle monte jusque-là, la courbe ne s'écrase pas contre le haut.
    expect((await trace.locator('.c-courbe-ligne').allInnerTexts()).map(net)).toEqual(['', '200 ms', '400 ms', '600 ms']);
    // C'est la fin de la journée qui dépasse : l'étiquette est au début, et ne couvre pas la courbe.
    const boite = async (s: string) => { const b = await trace.locator(s).first().boundingBox(); if (!b) throw new Error(`${s} ne se voit pas`); return b; };
    const place = await boite('.c-courbe-trace'), mot = await boite('.c-seuil > span');
    expect(net(await trace.locator('.c-seuil').innerText())).toBe('promis : 200 ms');
    expect(mot.x + mot.width / 2).toBeLessThan(place.x + place.width / 3);
    // Une courbe qui ne dépasse jamais le garde à droite, là où on l'attend.
    await cliquer(promesse(p, 'comptes').locator('button.c-pf-nom'));
    await expect.poll(() => ouvertes(p)).toEqual(['comptes']);
    const droite = await promesse(p, 'comptes').locator('.c-seuil > span').boundingBox();
    expect(droite && droite.x > place.x + place.width / 2).toBe(true);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('la période se choisit en tête de la rubrique : toute la page se relit, et l\'adresse la garde', async () => {
    const demandees: string[] = [];
    const p = await ouvrir({ retouche: (d) => { demandees.push(d.periode); return chargee(d); } });
    const choisie = () => p.locator('.c-pf-promesses .c-segments [aria-pressed="true"]').innerText().then(net);
    expect(await choisie()).toBe('24 h');
    await cliquer(p.getByRole('button', { name: '7 j', exact: true }));
    await expect.poll(() => demandees.at(-1)).toBe('7j');
    expect([await choisie(), await p.evaluate(() => location.hash)]).toEqual(['7 j', '#/service/performances?periode=7j']);
    await expect.poll(() => p.locator('.c-pf-requetes .c-en-tete').innerText().then(net)).toMatch(/^Les requêtes 88 433 sur les 7 derniers jours, 38 % de plus que sur la période d'avant, jusqu'à 60 par minute\.$/);
    await p.reload();
    await expect.poll(() => choisie().catch(() => '')).toBe('7 j');
    // Revenir à la journée rend à la page son adresse courte.
    await cliquer(p.getByRole('button', { name: '24 h', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/service/performances');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('ce qui coince porte un nom et son adresse, le pire d\'abord ; une lecture par l\'IA n\'en est pas', async () => {
    const p = await ouvrir({ retouche: chargee }), lignes = coince(p).locator('.c-pf-coince');
    expect(net(await coince(p).locator('.c-en-tete').innerText())).toBe('Ce qui coince Depuis minuit');
    expect((await lignes.allInnerTexts()).map(net)).toEqual([
      'Ranger une organisation ou un compte d\'essai avec les organisations de test, ou l\'en sortir POST /console/entreprises/:id/test 6 pannes sur 44 requêtes (14 %) Trop souvent',
      'Fabriquer un PDF POST /pdf 80 sur 422 ont pris plus d\'une seconde À regarder',
      'Émettre une facture POST /entreprises/:entreprise/dossier-v10/emettre 12 pannes sur 1 878 requêtes (0,64 %) À regarder',
      `Voir les livres, la balance et le grand livre ${LONGUE} 6 sur 640 ont pris plus d'une seconde À regarder`,
      'Enregistrer des changements dans le dossier de l\'entreprise POST /entreprises/:entreprise/dossier-v10 4 pannes sur 12 200 requêtes (0,03 %) À regarder',
      'Encaisser un ticket de caisse POST /entreprises/:entreprise/dossier-v10/ticket 250 ms pour 95 %, au lieu de 200 ms À regarder',
    ]);
    // Six : toutes se montrent, plutôt qu'un bouton pour une seule de plus.
    expect(await coince(p).getByRole('button').count()).toBe(0);
    expect(net(await coince(p).locator('.c-pf-note').innerText())).toMatch(/^Une panne est une réponse que le serveur n'a pas su donner\./);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('au-delà de six, cinq d\'abord et les autres d\'un geste ; quand rien ne coince, la page le dit', async () => {
    let routes = plusieurs(8);
    const p = await ouvrir({ retouche: (d) => ({ ...chargee(d), routes }) }), lignes = coince(p).locator('.c-pf-coince');
    expect(await lignes.count()).toBe(5);
    await cliquer(coince(p).getByRole('button', { name: 'Voir les 3 autres', exact: true }));
    await expect.poll(() => lignes.count()).toBe(8);
    await cliquer(coince(p).getByRole('button', { name: 'En montrer moins', exact: true }));
    await expect.poll(() => lignes.count()).toBe(5);
    routes = [adresse('GET /entreprises/:entreprise/abonnement', 'voir l\'abonnement de l\'entreprise', { n: 6200 })];
    await p.reload();
    await expect.poll(() => coince(p).innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Ce qui coince Rien depuis minuit : aucune panne, et rien ne traîne.');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('les requêtes se comparent à la période d\'avant, ou non ; sur trente jours, elle n\'est plus gardée et la page le dit', async () => {
    const p = await ouvrir({ retouche: chargee }), bloc = p.locator('.c-pf-requetes'), comparer = bloc.getByRole('button', { name: 'Comparer à la période d\'avant', exact: true });
    expect(net(await bloc.locator('.c-en-tete').innerText())).toBe('Les requêtes 88 433 sur les dernières 24 heures, 38 % de plus que sur la période d\'avant, jusqu\'à 60 par minute.');
    expect([await comparer.getAttribute('aria-pressed'), await bloc.locator('path.c-tracer-avant').count()]).toEqual(['true', 1]);
    await cliquer(comparer);
    await expect.poll(() => bloc.locator('path.c-tracer-avant').count()).toBe(0);
    expect(await comparer.getAttribute('aria-pressed')).toBe('false');
    await fermer(p);
    const mois = await ouvrir({ hash: '#/service/performances?periode=30j', retouche: (d) => { const c = chargee(d); return { ...c, trafic: { ...c.trafic, avant: null, totalAvant: null } }; } });
    const long = mois.locator('.c-pf-requetes');
    expect(net(await long.innerText())).toContain('Sur trente jours, pas de comparaison : les mesures ne se gardent que trente-cinq jours.');
    expect(await long.getByRole('button').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(mois);
  }, 60_000);

  it('un moment mesuré entre deux trous est un point : gris sans panne, rouge avec', async () => {
    // Un serveur calme : deux moments mesurés seulement, l'un sans panne, l'autre avec.
    const p = await ouvrir({ retouche: (d) => { const c = chargee(d); return { ...c, trafic: { ...c.trafic, points: d.trafic.points.map((x, k) => ({ ...x, n: [20, 60].includes(k) ? 100 : 0, pannes: k === 60 ? 2 : 0, parMinute: [20, 60].includes(k) ? 10 : 0 })) } }; } });
    const points = p.locator('.c-pf-requetes .c-courbe-seul-pannes');
    await expect.poll(() => points.count()).toBe(2);
    const couleur = (variable: string) => p.evaluate((v) => { const x = document.createElement('i'); x.style.background = `var(${v})`; document.querySelector('.c-page')?.append(x); const c = getComputedStyle(x).backgroundColor; x.remove(); return c; }, variable);
    expect(await points.evaluateAll((l) => l.map((x) => getComputedStyle(x).backgroundColor))).toEqual([await couleur('--c-gris-2'), await couleur('--c-rouge')]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('le détail reste plié ; il se cherche sans accent et par ce que l\'adresse fait, se trie, et se lit par vingt-cinq', async () => {
    const p = await ouvrir({ retouche: (d) => ({ ...chargee(d), routes: [...ADRESSES, ...plusieurs(22)] }) });
    expect(net(await detail(p).innerText())).toBe('Le détail, adresse par adresse 30 adresses appelées depuis minuit. Voir les adresses');
    await deplier(p);
    await expect.poll(() => detail(p).locator('tbody tr').count()).toBe(25);
    // Les plus demandées d'abord ; la colonne qui trie le dit, un second clic renverse, et le nom se trie de A à Z.
    expect((await noms(p)).slice(0, 2)).toEqual(['Enregistrer des changements dans le dossier de l\'entreprise', 'Encaisser un ticket de caisse']);
    const tri = () => detail(p).locator('th[aria-sort]').evaluateAll((l) => l.map((e) => [(e.textContent ?? '').replace(/[↑↓]/g, ''), e.getAttribute('aria-sort')]));
    expect(await tri()).toEqual([['Requêtes', 'descending']]);
    await cliquer(detail(p).getByRole('button', { name: 'Trier par « Pannes »' }));
    await expect.poll(async () => (await noms(p))[0]).toBe('Émettre une facture');
    await cliquer(detail(p).getByRole('button', { name: 'Trier par « Ce qu\'on demande »' }));
    await expect.poll(tri).toEqual([['Ce qu\'on demande', 'ascending']]);
    expect((await noms(p)).slice(0, 2)).toEqual(['Émettre une facture', 'Encaisser un ticket de caisse']);
    await cliquer(detail(p).getByRole('button', { name: 'Voir les 5 suivantes', exact: true }));
    await expect.poll(() => detail(p).locator('tbody tr').count()).toBe(30);
    // Sans accent, par le nom ; puis par ce que le geste dit et que le nom court ne montre pas ; puis par l'adresse.
    const chercher = async (mot: string) => { await detail(p).getByRole('searchbox').fill(mot); };
    await chercher('preparer');
    await expect.poll(() => noms(p)).toEqual(['Préparer le numéro d\'une facture']);
    await chercher('devis');
    await expect.poll(() => noms(p)).toEqual(['Préparer le numéro d\'une facture']);
    await chercher('/pdf');
    await expect.poll(() => noms(p)).toEqual(['Fabriquer un PDF']);
    await chercher('rien-de-tel');
    await expect.poll(() => detail(p).innerText().then(net)).toContain('Aucune adresse ne correspond.');
    await cliquer(detail(p).getByRole('button', { name: 'Effacer la recherche', exact: true }));
    await expect.poll(() => detail(p).locator('tbody tr').count()).toBe(25);
    await cliquer(detail(p).locator('.c-pilule', { hasText: 'Caisse' }));
    await expect.poll(() => noms(p)).toEqual(['Encaisser un ticket de caisse']);
    // Plus lente que promis : en couleur ; celle de l'IA dit à qui est son temps, et n'est pas en couleur.
    expect(await detail(p).locator('tbody td.c-pf-mal').allInnerTexts().then((l) => l.map(net))).toEqual(['250 ms']);
    await cliquer(detail(p).locator('.c-pilule', { hasText: 'Toutes' }));
    await chercher('achats/lecture');
    await expect.poll(() => detail(p).locator('tbody tr').innerText().then(net)).toBe('Lire une facture d\'achat en photo ou en PDF POST /entreprises/:entreprise/achats/lecture Son temps est celui de l\'IA. 31 40 ms 15 s 30 s 0 31');
    expect(await detail(p).locator('tbody td.c-pf-mal').count()).toBe(0);
    await chercher('');
    await cliquer(detail(p).getByRole('button', { name: 'Cacher les adresses', exact: true }));
    await expect.poll(() => detail(p).locator('table').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('au téléphone, une adresse se lit de haut en bas : chaque nombre dit sa colonne, ce qui vaut zéro se tait, et le tri se choisit dans une liste', async () => {
    const p = await ouvrir({ largeur: 390, doigt: true, retouche: chargee });
    await deplier(p);
    const premiere = detail(p).locator('tbody tr').first();
    const nombres = () => premiere.locator('td').evaluateAll((l) => l.filter((e) => (e as HTMLElement).offsetParent).map((e) => `${getComputedStyle(e, '::before').content.replace(/"/g, '')}${e.textContent ?? ''}`.replace(/[\s\u202f\u00a0]+/g, ' ')));
    expect(await nombres()).toEqual(['Requêtes : 12 200', '50 % : 40 ms', '95 % : 300 ms', '99 % : 120 ms', 'Pannes : 4']);
    // Le nom et les nombres partent du même bord ; les têtes de colonne ne se voient pas.
    expect(new Set(await premiere.locator('th > b, td:first-of-type').evaluateAll((l) => l.map((e) => Math.round(e.getBoundingClientRect().left)))).size).toBe(1);
    expect(await detail(p).locator('thead').isVisible()).toBe(false);
    await detail(p).locator('.c-pf-trier select').selectOption({ label: 'Pannes' });
    await expect.poll(async () => (await noms(p))[0]).toBe('Émettre une facture');
    await fermer(p);
    // Sur ordinateur, les têtes de colonne trient : pas de seconde façon.
    const grand = await ouvrir({ retouche: chargee });
    await deplier(grand);
    expect([await detail(grand).locator('thead').isVisible(), await detail(grand).locator('.c-pf-trier').isVisible()]).toEqual([true, false]);
    expect(erreurs).toEqual([]);
    await fermer(grand);
  }, 60_000);

  it('à côté : la base, ce qui doit s\'y regarder en couleur, les exemplaires, et ce qu\'on ne mesure pas encore', async () => {
    const p = await ouvrir({ retouche: chargee });
    expect(net(await p.locator('.c-pf-base dl').innerText())).toBe('Connexions 6 sur 100 Lu en mémoire 99,8 % Taille 59 Mo Blocages mutuels Deux gestes qui s\'attendaient l\'un l\'autre 2 Tris faits sur le disque 360 Mo écrits faute de mémoire 127 Gestes annulés 0,02 %');
    expect(await p.locator('.c-pf-base [data-mal] dt').evaluateAll((l) => l.map((e) => [(e.firstChild?.textContent ?? ''), getComputedStyle(e).color !== getComputedStyle(document.querySelector('.c-pf-base dt') ?? e).color]))).toEqual([['Blocages mutuels', true]]);
    expect(net(await p.locator('.c-pf-exemplaires').innerText())).toBe('Les exemplaires du programme vps-1:8080 Sert 22 requêtes par minute dans la dernière heure, aucune panne. Un seul exemplaire : l\'arrêter coupe le service.');
    expect(await p.locator('.c-pf-pas-encore li b').allInnerTexts().then((l) => l.map(net))).toEqual(['La balance de tout un cabinet', 'Rattraper une journée de coupure', 'Ouvrir l\'application', 'Saisir une ligne', 'Le service vu de deux villes', 'Pourquoi une requête a été lente']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('rien n\'est vert sans une mesure : la page dit ce qu\'il lui manque, et ne montre ni courbe ni tableau vides', async () => {
    const p = await ouvrir({ retouche: (d) => {
      const c = chargee(d), rien = (s: 'lecture' | 'caisse' | 'comptes') => ({ points: d.sortes[s].points.map((x) => ({ ...x, p95: null, p50: null, lectures: 0 })), total: { lectures: 0, p95: null, p50: null } });
      return { ...c, budgets: c.budgets.map((b) => (b.sorte ? { ...mesuree(b, 'nonmesure', null), lectures: b.id === 'liste' ? 12 : 0 } : b)), sortes: { lecture: rien('lecture'), caisse: rien('caisse'), comptes: rien('comptes') }, routes: [], base: null, exemplaires: [],
        trafic: { points: d.trafic.points.map((x) => ({ ...x, n: 0, pannes: 0, parMinute: 0 })), avant: null, total: { n: 0, pannes: 0, partPannes: null }, totalAvant: null } };
    } });
    expect(await etat(p)).toBe('Non mesuré Pas assez de requêtes sur les dernières 24 heures pour le dire.');
    expect((await p.locator('.c-pf-promesse').allInnerTexts()).map(net)).toEqual([
      'Ouvrir une liste, une fiche 12 requêtes : trop peu pour le dire, il en faut 20. Non mesuré', 'Encaisser un ticket Aucune requête sur la période. Non mesuré', 'Balance, grand livre, TVA du mois Aucune requête sur la période. Non mesuré']);
    // Rien à ouvrir, rien à dessiner, rien à déplier.
    expect([await p.locator('.c-pf-promesse button').count(), await p.locator('.c-pf .c-courbe').count(), await detail(p).count()]).toEqual([0, 0, 0]);
    expect([net(await coince(p).innerText()), net(await p.locator('.c-pf-requetes').innerText())]).toEqual(['Ce qui coince Aucune requête depuis minuit : rien à en dire.', 'Les requêtes Aucune sur les dernières 24 heures.']);
    expect([net(await p.locator('.c-pf-base').innerText()), net(await p.locator('.c-pf-exemplaires').innerText())]).toEqual([
      'La base de données La base n\'a rien dit d\'elle-même à cette lecture.', 'Les exemplaires du programme Aucun n\'a envoyé de mesure dans la dernière heure.']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('les performances en entier, de 1 440 à 320 points, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mauvais: string[] = [];
    for (const largeur of [1440, 1366, 1280, 1200, 1181, 1024, 861, 768, 701, 600, 390, 360, 320]) {
      const p = await ouvrir({ largeur, doigt: largeur <= 1024, retouche: (d) => ({ ...chargee(d), routes: [...ADRESSES, ...plusieurs(3)] }) });
      await cliquer(coince(p).getByRole('button', { name: 'Voir les 4 autres', exact: true }));
      await deplier(p);
      await expect.poll(async () => [await coince(p).locator('.c-pf-coince').count(), await detail(p).locator('tbody tr').count(), await p.locator('.c-pf-plus').count()]).toEqual([9, 11, 1]);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-courbe, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          // La rangée des onglets défile : elle seule a le droit d'être plus large qu'elle-même. Le tableau du détail, lui, tient toujours.
          if (c.display !== 'inline' && (c.overflowX !== 'auto' || e.classList.contains('c-defile')) && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-pf .c-sv-entete-titre, .c-pf .c-en-tete, .c-vs-etat, .c-pf-promesse, .c-pf-promis, .c-pf-coince, .c-pf-qui, .c-pf-outils, .c-pf-table tr, .c-pf-table th[scope="row"], .c-sv-cles, .c-pf .c-au-carte, .c-pf-base dl > div')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Un nom se lit au large, et la barre du temps promis garde de quoi se comparer.
        for (const n of document.querySelectorAll('.c-pf-qui, .c-pf-table th[scope="row"]')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 170) f.push(`un nom à l'étroit (${l}) : « ${dit(n)} »`); }
        for (const n of document.querySelectorAll('.c-pf-jauge')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 60) f.push(`une barre à l'étroit (${l})`); }
        // Une promesse tient sur une ligne : son temps et son état ne passent pas à la ligne.
        for (const n of document.querySelectorAll('.c-pf-temps, .c-pf-promesse > .c-au-ou, .c-pf-promis')) if (n.getBoundingClientRect().height > 40) f.push(`deux lignes : « ${dit(n)} »`);
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-pf main :is(a, button), .c-pf button, .c-pf select, .c-pf .c-lien-bouton')) {
          if (e.offsetParent && !e.closest('.c-courbe') && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        }
        return f;
      }, largeur <= 860);
      mauvais.push(...fautes.map((x) => `à ${largeur} : ${x}`));
      await fermer(p);
    }
    expect(mauvais).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
