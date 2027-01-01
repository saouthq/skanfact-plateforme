// « Le service » de la console, à la souris, sur de vraies mesures (Console 3 ; docs/console.md C12 ; serveur/console/
// service.ts ; web/console/src/ecrans/VueDuService.tsx ; web/console/src/graphes.tsx). Les mesures passent par les VRAIES
// portes : les requêtes par la collecte du serveur (serveur/service/collecte.ts) puis plateforme.noter_requetes, la veille
// par plateforme.noter_veille, relevé après relevé, dans l'ordre du temps. Ce que le parcours vérifie :
//   - sous un graphique, jamais un texte sur un autre : sur chaque période, à l'ordinateur et au téléphone, les repères
//     qui se montrent ne se touchent pas, et restent réguliers (un sur k, jamais trois serrés puis un trou) ;
//   - un pas mesuré seul entre deux pas « trop peu » est un point, pas un trait flottant ;
//   - une mise en ligne suivie d'un retour, dans le même pas : l'étiquette nomme la première « +1 », la bulle les dit
//     dans l'ordre du temps, et le retour comme un retour ;
//   - (1.390.521) trois chiffres, un graphique : celui qu'on choisit, à n'importe quelle période ;
//   - ce qui s'est passé : une ligne par fait ; une nuit dont la sauvegarde a échoué dit ce qui a manqué, et rien de sa
//     copie hors de la machine (rien n'est parti) ; les nuits sans histoire se comptent.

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
const MIN = 60_000, PAS = 600_000, JOUR = 86_400_000;

// Les repères d'un axe : ceux qui se montrent ne se touchent pas, et forment une suite régulière (un sur k). Le texte se
// mesure par son étendue, pas par sa case.
function axes(): string[] {
  const pb: string[] = [];
  for (const axe of document.querySelectorAll<HTMLElement>('.c-courbe-axe')) {
    const tous = [...axe.children] as HTMLElement[];
    const vus = tous.map((el, i) => ({ el, i })).filter(({ el }) => getComputedStyle(el).visibility !== 'hidden');
    if (tous.length && !vus.length) pb.push('un axe ne montre aucun repère');
    const boites = vus.map(({ el }) => { const r = document.createRange(); r.selectNodeContents(el); return r.getBoundingClientRect(); });
    for (let k = 1; k < boites.length; k++) {
      const a = boites[k - 1], b = boites[k];
      if (a && b && b.left < a.right + 2) pb.push(`« ${vus[k - 1]?.el.textContent} » touche « ${vus[k]?.el.textContent} »`);
    }
    const ecarts = vus.slice(1).map((v, k) => v.i - (vus[k]?.i ?? 0));
    if (new Set(ecarts).size > 1) pb.push(`repères irréguliers : ${vus.map((v) => v.el.textContent).join(', ')}`);
  }
  return pb;
}

type Membre = { email: string; secret: string };

describe('le service de la console, à la souris, sur de vraies mesures', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-service-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-service-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let direction: Membre;
  let garage = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const jetonConsole = async (m: Membre) => {
    const r = await api('POST', '/console/connexion', undefined, { email: m.email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    const c = await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(m.secret), Date.now()) });
    return String(c.corps.jeton);
  };
  const ouvrir = async (jeton: string, hash: string, largeur = 1440) => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${hash}`);
    await expect.poll(() => p.locator('.c-courbe-axe').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const periode = async (p: Page, nom: string) => {
    const pilule = p.locator('.c-sv-periodes .c-pilule', { hasText: new RegExp(`^${nom.replace(' ', '\\s')}$`) });
    if (await pilule.getAttribute('aria-pressed') === 'true') return;
    const lue = p.waitForResponse((r) => r.url().includes('/console/service'));
    await cliquer(pilule);
    await lue;
    await expect.poll(() => pilule.getAttribute('aria-pressed')).toBe('true');
    await p.waitForTimeout(250);
  };

  // (1.390.521) Le chiffre dont on veut le graphique : requêtes, temps de réponse ou pannes.
  const mesure = async (p: Page, m: 'requetes' | 'temps' | 'pannes') => {
    await cliquer(p.locator(`.c-vs-mesure[data-mesure="${m}"]`));
    await expect.poll(() => p.locator('.c-vs-mesure[aria-pressed="true"]').getAttribute('data-mesure')).toBe(m);
  };

  // L'instant de début du pas `k` de la période de 24 heures (des pas de dix minutes), tel que le serveur le pose.
  const maintenant = Math.floor(Date.now() / MIN) * MIN;
  const depuis24h = Math.floor(maintenant / PAS) * PAS + PAS - JOUR;
  const pas = (k: number) => depuis24h + k * PAS;
  // La mise en ligne et le retour, dans un même pas : il y a plus de six heures.
  const S = pas(100);

  beforeAll(async () => {
    await admin.connect();
    // Les tests passent l'un après l'autre et partagent la base : celui-ci part de tables du service vides, incidents compris (un incident clos par un autre
    // essai faisait une ligne de plus dans « Ce qui s'est passé »).
    await admin.query('update plateforme.demande_support set incident = null where incident is not null');
    await admin.query('delete from plateforme.service_suite; delete from plateforme.service_incident_point; delete from plateforme.service_incident');
    await admin.query('truncate plateforme.service_minute, plateforme.service_heure, plateforme.service_route, plateforme.service_releve, plateforme.service_alerte, plateforme.service_nuit');
    // Les requêtes, par la collecte du serveur : un tracé dense (pas 60 à 100), un pas dense SEUL entre deux pas de cinq
    // lectures (pas 110), et la dernière heure — chaque lecture à 40 ms.
    const collecte = new Collecte();
    const lire = (debut: number, n: number) => { for (let i = 0; i < n; i++) collecte.noter('GET', '/moi', 200, 40, new Date(debut + MIN + i * 1000)); };
    for (let k = 60; k <= 100; k++) lire(pas(k), 30);
    lire(pas(109), 5); lire(pas(110), 30); lire(pas(111), 5);
    for (let m = 50; m >= 10; m--) lire(maintenant - m * MIN, 25);
    await admin.query('select plateforme.noter_requetes($1, $2::jsonb)', ['essai:1', JSON.stringify(collecte.prendre())]);
    // La veille, relevé après relevé : aaaaaaa tourne, bbbbbbb arrive et ouvre une alerte, on revient à aaaaaaa qui la
    // règle. La nuit d'hier a vu sa sauvegarde échouer (la veille, sans rien en attente, dirait sa copie « arrivée ») ;
    // celle d'avant-hier a tout fait.
    const releve = (t: number, version: string) => ({ minute: new Date(t).toISOString(), repond: true, charge: 0.4, memoire: 40, processeurs: 2, disques: [{ point: '/', pourcent: 41 }], version, certificat: null, archiveLe: null });
    const jour = (j: number) => new Date(maintenant + 3_600_000 - j * JOUR).toISOString().slice(0, 10);
    const aUneHeure = (j: number, h: string) => `${jour(j)}T${h}:00Z`;
    const disque = { 'disque:/': { titre: 'le disque / est plein à 80 %', grave: false, faire: 'Libère de la place.', depuis: new Date(S + 3 * MIN).toISOString() } };
    const nuits = [
      { jour: jour(1), copieDeBase: { le: aUneHeure(2, '23:31'), ok: true }, sauvegarde: { le: aUneHeure(1, '01:19'), ok: false, horsMachine: { le: aUneHeure(1, '01:40'), ok: true } } },
      { jour: jour(2), copieDeBase: { le: aUneHeure(3, '23:31'), ok: true }, sauvegarde: { le: aUneHeure(2, '01:19'), ok: true, horsMachine: { le: aUneHeure(2, '01:40'), ok: true } } },
    ];
    const noter = (r: unknown, problemes: unknown, n: unknown = []) =>
      admin.query('select plateforme.noter_veille($1::jsonb, $2::jsonb, $3::jsonb)', [JSON.stringify(r), JSON.stringify(problemes), JSON.stringify(n)]);
    await noter(releve(S + MIN, 'aaaaaaa'), {});
    await noter(releve(S + 3 * MIN, 'bbbbbbb'), disque);
    await noter(releve(S + 6 * MIN, 'aaaaaaa'), {}, nuits);
    await noter(releve(maintenant - 2 * MIN, 'aaaaaaa'), {});
    await noter(releve(maintenant - MIN, 'aaaaaaa'), {});
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    // Un membre de la direction, son code d'application en place.
    const email = `console-service-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Amira Essai', motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    // Une entreprise, pour la remise qu'on dira faite (l'audit C11).
    garage = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Garage Remis' })).corps.id);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, 'direction', 'essai du service à la souris');
    direction = { email, secret };
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  });
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('sous chaque graphique, sur chaque période, à l\'ordinateur et au téléphone : jamais un texte sur un autre, et des repères réguliers', async () => {
    const jeton = await jetonConsole(direction);
    const faux: string[] = [];
    for (const largeur of [1440, 390]) {
      const p = await ouvrir(jeton, '#/service', largeur);
      for (const nom of ['1 h', '24 h', '7 j', '30 j']) {
        await periode(p, nom);
        for (const m of ['requetes', 'temps', 'pannes'] as const) {
          await mesure(p, m);
          expect(await p.locator('.c-vs-graphe .c-courbe-axe').count(), `${largeur}, ${nom}, ${m}`).toBe(1);
          faux.push(...(await p.evaluate(axes)).map((x) => `${largeur}, ${nom}, ${m} : ${x}`));
        }
        if (largeur < 600) {
          // (1.309.0) Un cadre plus étroit encore (une fenêtre partagée en deux) : là, quelle que soit l'heure, les repères
          // ne tiennent jamais tous ; l'axe se remesure et tait ceux qui toucheraient. Sans ce cadre, des étiquettes
          // courtes (selon l'heure de la nuit) tenaient toutes, et un axe jamais éclairci passait (nuit 53, 06/11/2026).
          await p.evaluate(() => { for (const a of document.querySelectorAll<HTMLElement>('.c-courbe-axe')) a.style.width = '90px'; });
          await expect.poll(() => p.evaluate(axes), { timeout: 5_000, message: `${largeur} serré, ${nom}` }).toEqual([]);
          await p.evaluate(() => { for (const a of document.querySelectorAll<HTMLElement>('.c-courbe-axe')) a.style.width = ''; });
        }
      }
      await fermer(p);
    }
    expect(faux).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('un pas mesuré seul est un point ; une mise en ligne et son retour dans un même pas se lisent dans l\'ordre du temps', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service');
    await periode(p, '24 h');
    await mesure(p, 'temps');
    // Le pas dense seul, entre deux pas de cinq lectures : un point du 95e centile, et un de la médiane.
    expect(await p.locator('.c-courbe-seul-p95').count()).toBe(1);
    expect(await p.locator('.c-courbe-seul-p50').count()).toBe(1);
    // L'étiquette nomme la première mise en ligne du pas, et dit qu'il y en a une autre.
    const marque = p.locator('.c-courbe-marque', { hasText: 'bbbbbbb' });
    expect(net(await marque.innerText())).toBe('bbbbbbb +1');
    // La bulle de ce pas : la mise en ligne, PUIS le retour.
    const trace = p.locator('.c-courbe-trace').first();
    await trace.scrollIntoViewIfNeeded();
    const t = await trace.boundingBox();
    const m = await marque.boundingBox();
    if (!t || !m) throw new Error('le tracé ou la marque ne se voit pas');
    await p.mouse.move(m.x + m.width / 2, t.y + t.height / 2);
    const bulle = p.locator('.c-courbe-trace .c-bulle');
    await expect.poll(() => bulle.count()).toBe(1);
    const texte = net(await bulle.innerText());
    expect(texte).toMatch(/mise en ligne bbbbbbb.*retour à aaaaaaa/);
    await fermer(p);
  }, 60_000);

  it('trois chiffres, un graphique : celui qu\'on choisit, et le même quand la période change ; ses chiffres pas à pas', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service');
    const chiffre = (m: string) => p.locator(`.c-vs-mesure[data-mesure="${m}"]`);
    // Sur vingt-quatre heures : chaque lecture de la collecte, à 40 ms, aucune en panne.
    expect(net(await chiffre('requetes').innerText())).toMatch(/^Requêtes 2 295 1,6 par minute en moyenne, \d+,\d sur la dernière heure$/);
    expect(net(await chiffre('temps').innerText())).toBe('Temps de réponse 40 ms Pour 95 % des listes et des fiches ; promis : 300 ms');
    expect(net(await chiffre('pannes').innerText())).toBe('Pannes 0 % Aucune sur 2 295 requêtes');
    const etiquette = () => p.locator('.c-vs-graphe [aria-label*="survole"]').first().getAttribute('aria-label').then((x) => net(x ?? ''));
    expect(await etiquette()).toMatch(/^les requêtes par minute, les dernières 24 heures/);
    await mesure(p, 'temps');
    await expect.poll(etiquette).toMatch(/^le temps de réponse des listes et des fiches, les dernières 24 heures/);
    expect(net(await p.locator('.c-vs-graphe').innerText())).toContain('Sur la période, 95 % des lectures en moins de 40 ms, et 100 % dans le temps promis. La courbe des 95 % n\'a jamais dépassé le temps promis.');
    // La période change : on regarde toujours le même chiffre, et l'adresse garde la période.
    await periode(p, '7 j');
    await expect.poll(etiquette).toMatch(/^le temps de réponse des listes et des fiches, les 7 derniers jours/);
    expect(await p.evaluate(() => location.hash)).toBe('#/service?periode=7j');
    await mesure(p, 'pannes');
    await expect.poll(etiquette).toMatch(/^la part des pannes, les 7 derniers jours/);
    // Les chiffres pas à pas, d'un clic, et rangés d'un autre.
    await cliquer(p.getByRole('button', { name: 'Voir les chiffres', exact: true }));
    await expect.poll(() => p.locator('.c-sv-chiffres tbody tr').count()).toBeGreaterThan(0);
    await cliquer(p.getByRole('button', { name: 'Cacher les chiffres', exact: true }));
    await expect.poll(() => p.locator('.c-sv-chiffres').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('ce qui s\'est passé : une ligne par fait, qui mène à sa page ; une sauvegarde en échec n\'a rien envoyé, et les nuits sans histoire se comptent', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service');
    const carte = p.locator('section[aria-labelledby="vs-passe"]'), lignes = carte.locator('.c-vs-fait');
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBe(4);
    // (1.390.473) Plus de fil d'Ariane : le menu déplié dit où l'on est, et le titre est celui de la vue.
    expect(await p.locator('.c-fil').count()).toBe(0);
    expect(net(await p.locator('.c-lieux [aria-current="page"]').innerText())).toBe('Vue d\'ensemble');
    // Le retour, qui dit son nom, la mise en ligne et l'alerte finie, la nuit d'hier : sa sauvegarde a manqué, et sa copie hors de la machine ne se dit pas
    // (rien n'est parti). La nuit d'avant-hier, sans histoire, ne fait pas de ligne.
    const dits = async () => (await lignes.allInnerTexts()).map((x) => net(x).replace(/^(?:Hier |\d\d\/\d\d )?\d\d:\d\d /, ''));
    expect((await dits()).sort()).toEqual([
      'Le disque / est plein à 80 % Alerte réglée en 3 min', 'Nouvelle version : bbbbbbb', expect.stringMatching(/^Nuit du \d\d?(?:\/\d\d)? au \d\d\/\d\d La sauvegarde a échoué$/), 'Retour à aaaaaaa Une version d\'avant a été remise.']);
    expect((await dits())[0]).toMatch(/^Retour à aaaaaaa/);
    expect(await lignes.locator('a').evaluateAll((l) => l.map((x) => x.getAttribute('href')))).toEqual(expect.arrayContaining(['#/service/versions', '#/service/incidents?vue=passes', '#/service/sauvegardes']));
    expect(net(await carte.locator('.c-vs-suite').innerText())).toBe('Une nuit sur 2 sauvegardée sans problème Nuit par nuit');
    await cliquer(carte.getByRole('link', { name: 'Nuit par nuit', exact: true }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/service/sauvegardes');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  // (1.390.524) La page dans tous ses états : console-performances-1390-524.test.ts. Ici, ce que la vraie collecte a mesuré.
  it('les performances : les listes dans le temps promis, l\'adresse de la collecte comptée, triée, cherchée ; pas de comparaison sur trente jours', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service/performances');
    const promesses = p.locator('.c-pf-promesse'), detail = p.locator('.c-pf-adresses');
    await expect.poll(() => promesses.count(), { timeout: 15_000 }).toBe(3);
    expect(net(await p.locator('h1').innerText())).toBe('Performances');
    expect(net(await p.locator('.c-lieux [aria-current="page"]').innerText())).toBe('Performances');
    // Les lectures de la collecte prennent 40 ms : les listes sont dans le temps promis ; la caisse, que personne n'a ouverte, n'est pas « tenue ».
    expect(net(await promesses.first().locator('> .c-pf-nom, > .c-pf-temps, > .c-pf-promis, > .c-au-ou').allInnerTexts().then((l) => l.join(' ')))).toBe('Ouvrir une liste, une fiche 40 ms Promis : 300 ms Tenu');
    expect(await promesses.nth(1).getAttribute('data-ton')).toBe('calme');
    // L'adresse de la collecte, avec toutes ses lectures (30 × 41 + 5 + 30 + 5 + 25 × 41), et ce qu'elle fait.
    await cliquer(detail.getByRole('button', { name: 'Voir les adresses', exact: true }));
    const ligne = detail.locator('tr[data-route="GET /moi"]');
    await expect.poll(() => ligne.innerText().then(net)).toBe('Savoir qui est connecté GET /moi 2 295 40 ms 40 ms 40 ms 0 0');
    // Trier : la colonne le dit, une seconde fois renverse.
    const requetes = detail.getByRole('button', { name: 'Trier par « Requêtes »' }), sens = () => detail.locator('th[aria-sort]').getAttribute('aria-sort');
    expect(await sens()).toBe('descending');
    await cliquer(requetes);
    await expect.poll(sens).toBe('ascending');
    // Une recherche qui ne trouve rien le dit, et rend la liste d'un clic.
    await detail.getByRole('searchbox').fill('aucune-adresse-ainsi');
    await expect.poll(() => detail.innerText().then(net)).toContain('Aucune adresse ne correspond');
    await cliquer(detail.getByRole('button', { name: 'Effacer la recherche' }));
    await expect.poll(() => ligne.count()).toBe(1);
    // Sur une heure, la période d'avant se compare ; sur trente jours, elle n'est plus gardée et l'écran le dit.
    const trafic = p.locator('.c-pf-requetes');
    await periode(p, '1 h');
    await expect.poll(() => trafic.getByRole('button', { name: 'Comparer à la période d\'avant' }).count()).toBe(1);
    await periode(p, '30 j');
    await expect.poll(() => trafic.innerText().then(net)).toContain('Sur trente jours, pas de comparaison');
    expect(await trafic.getByRole('button', { name: 'Comparer à la période d\'avant' }).count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  // En dernier : il remplace les derniers relevés de la veille.
  it('les sauvegardes (l\'audit C10, C11) : un relevé de sept minutes ne dit plus l\'archivage en marche ; la promesse d\'une entreprise dit la remise qui la prouve', async () => {
    const t = Math.floor(Date.now() / MIN) * MIN - 7 * MIN;
    await admin.query('delete from plateforme.service_releve where minute >= $1', [new Date(t).toISOString()]);
    await admin.query('select plateforme.noter_veille($1::jsonb, $2::jsonb, $3::jsonb)', [JSON.stringify({
      minute: new Date(t).toISOString(), repond: true, charge: 0.4, memoire: 40, processeurs: 2, disques: [{ point: '/', pourcent: 41 }], version: 'aaaaaaa', certificat: null,
      archiveLe: new Date(t - 20_000).toISOString(), copies: { archivage: { enMarche: true }, horsMachine: { regle: true, attenteDepuis: null } } }), '{}', '[]']);
    const remettre = (apres: Record<string, unknown>) => admin.query(`insert into socle.audit (entreprise, geste, objet_type, objet_id, avant, apres)
      values ($1, 'socle.entreprise.remettre', 'entreprise', $1, '{}', $2)`, [garage, JSON.stringify({ motif: 'un import', numerosRetires: [], ...apres })]);
    await remettre({ minute: '2026-10-12 14:03', secondes: 2537 });
    await remettre({ minute: '2026-10-12 14:20' });
    const p = await ouvrir(await jetonConsole(direction), '#/service');
    await p.goto(`${serveur.adresse}/console/#/service/sauvegardes`);
    const copie = (id: string) => p.locator(`.c-sg-copies .c-vs-brique[data-brique="${id}"]`);
    await expect.poll(() => copie('a-la-minute').count(), { timeout: 15_000 }).toBe(1);
    // La sauvegarde continue et la copie hors de la machine : non mesurées, et pourquoi — jamais « en marche » ni « à jour ».
    for (const id of ['a-la-minute', 'hors-machine']) {
      const texte = net(await copie(id).innerText());
      expect(await copie(id).getAttribute('data-etat')).toBe('nonmesure');
      expect(texte).toMatch(/ : non mesuré /i);
      expect(texte).toMatch(/Dernier relevé de la veille .+ : trop ancien pour dire l'état de maintenant/);
      expect(texte).not.toMatch(/la dernière copie|En marche|À jour/i);
    }
    // Rien n'est vert sans mesure : la page ne dit pas que tout est copié.
    expect(net(await p.locator('.c-vs-etat').innerText())).not.toMatch(/Tout est copié/i);
    // La promesse d'une entreprise : la remise qui a mesuré sa durée la prouve (pas la dernière, sans durée).
    const ligne = p.locator('.c-sg-malheurs tbody tr[data-promesse="entreprise"]');
    expect([await ligne.getAttribute('data-etat'), net(await ligne.innerText())]).toEqual(['tenue', expect.stringMatching(/ Tenue Remise du .+ : l'entreprise est revenue à sa minute en 43 min\.$/)]);
    // Les remises : la durée de chacune ; celle qui ne l'a pas mesurée le dit.
    const remises = p.locator('.c-sg-remise', { hasText: 'Garage Remis' });
    expect((await remises.allInnerTexts()).map((x) => net(x))).toEqual([expect.stringMatching(/ 14:20\. Durée non mesurée : faite sans l'essai qui la mesure\.$/), expect.stringMatching(/ 14:03\. En 43 min\.$/)]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);
});
