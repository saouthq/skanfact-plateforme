// « Croissance », à la souris (1.23.0, refaite en 1.390.517 ; docs/console.md ; serveur/console/croissance.ts et mesure.ts ; web/console/src/ecrans/Croissance.tsx).
// Ce que le parcours vérifie :
//   - l'entrée du menu, pour la direction ; le support ne la voit pas ;
//   - toucher une colonne change de mois partout à la fois (les six chiffres, les noms, l'adresse) sans que la page bouge, aux flèches comme à la souris ;
//   - chaque chiffre est celui du serveur ; qui arrive et qui part se nomme, avec sa raison ;
//   - une plateforme qui commence (un seul mois, personne encore) et une longue histoire se lisent aussi ;
//   - ce qui ne se mesure pas encore se dit, replié, jamais à zéro ;
//   - en clair et en sombre, à l'ordinateur et au téléphone, et en langue factice, l'instrument de la console ne trouve rien ; au téléphone, rien ne déborde.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours, plusMois } from '../../serveur/abonnement/etat.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import type { MoisDeCroissance } from '../../serveur/console/croissance.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const jour = aujourdhuiATunis(), mois = jour.slice(0, 7);
const voisin = (pas: number, de = mois) => plusMois(`${de}-01`, pas).slice(0, 7);
const enMots = (m: string) => { const t = new Date(`${m}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' }); return t.charAt(0).toUpperCase() + t.slice(1); };
const seul = (m: string) => enMots(m).split(' ')[0] ?? '';
// « 1 234,500 DT », comme la console l'écrit.
const dinars = (t: string) => { const [e = '0', d = '000'] = t.replace('-', '').split('.'); return `${t.startsWith('-') ? '-' : ''}${Number(e).toLocaleString('fr-FR')},${d} DT`.replace(/[\s\u202f\u00a0]+/g, ' '); };
type Croissance = { aujourdhui: string; editeur: boolean; prochaine: { montantHt: string; abonnements: number; sansPrix: number }; mois: MoisDeCroissance[]; semaine: { inscrits: number; avant: number }; departs: { cause: string; clients: { n: number; noms: { id: string; nom: string }[] } }[] };

describe('la mesure, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-mesure-'));
  const erreurs: string[] = [];
  let jD = '', jS = '';
  const ids: Record<string, string> = {};

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (prenom: string, nom: string) => {
    const email = `console-mesure-${prenom}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton) };
  };
  const membre = async (prenom: string, role: 'direction' | 'support') => {
    const { email, jeton } = await personne(prenom, `${prenom === 'amira' ? 'Dorra' : 'Sami'} Mesure`);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la mesure à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const ouvrirAvec = async (jeton: string, o: { largeur?: number; theme?: 'clair' | 'sombre'; factice?: boolean; hash?: string; doigt?: boolean; reponse?: unknown } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript(([j, t]) => {
      sessionStorage.setItem('skanfact.console.jeton', j);
      if (t) localStorage.setItem('skanfact.console.theme', t);
    }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    if (o.reponse) await p.route(/\/v1\/console\/croissance$/, (r) => r.fulfill({ json: o.reponse }));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/mesure'}`);
    return p;
  };
  const ouvrir = async (o: Parameters<typeof ouvrirAvec>[1] = {}) => {
    const p = await ouvrirAvec(jD, o);
    await p.locator('.c-cr-grille').waitFor({ timeout: 20_000 });
    await p.locator('.c-cr-pli').last().waitFor({ timeout: 20_000 });
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const duServeur = async () => (await api('GET', '/console/croissance', jD)).corps as unknown as Croissance;
  const leMois = (c: Croissance, m: string) => { const x = c.mois.find((y) => y.mois === m); if (!x) throw new Error(`le mois ${m} est attendu`); return x; };
  // Les six chiffres, tels qu'ils se lisent ; et tels que le serveur les dit.
  const aLEcran = (p: Page) => p.locator('.c-cr-n').allInnerTexts().then((l) => l.map(net));
  const attendus = (m: MoisDeCroissance) => [String(m.abonnes), `${dinars(m.parAnHt)}HT`, m.encaisse === null ? '—' : dinars(m.encaisse), String(m.inscrits.n), String(m.servent), m.essais.finis ? `${m.essais.abonnes} sur ${m.essais.finis}` : '—'];
  const memesChiffres = async (p: Page, m: MoisDeCroissance) => expect.poll(async () => (await aLEcran(p)).map((x) => x.replace(/ ?HT$/, 'HT'))).toEqual(attendus(m));
  const carte = (p: Page, cle: string) => p.locator(`.c-au-carte[aria-labelledby="cr-l-${cle}"]`);
  const colonne = (p: Page, m: string, c: Croissance) => p.locator('.c-cr-cel').first().locator('.c-mens-mois').nth(c.mois.findIndex((x) => x.mois === m));

  // Une histoire connue, écrite comme les gestes l'auraient laissée au fil des mois. Une liste s'arrête à quarante noms et la base sert à plusieurs fichiers : des noms qui se rangent avant tous les autres.
  const cliente = async (nom: string, creeLe: string, essaiJusquAu: string) => {
    const p = await personne(`client${Object.keys(ids).length}`, 'Une propriétaire');
    const id = String((await api('POST', '/entreprises', p.jeton, { raisonSociale: `0 ${nom}` })).corps.id);
    ids[nom] = id;
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    await admin.query('update socle.entreprise set cree_le = ($2::date + time \'10:00\') at time zone \'Africa/Tunis\' where id = $1', [id, creeLe]);
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2 where entreprise = $1', [id, essaiJusquAu]);
    await admin.query('update plateforme.evenement_abonnement set le = ($2::date + time \'10:00\') at time zone \'Africa/Tunis\', apres = jsonb_build_object(\'essaiJusquAu\', $3::text) where entreprise = $1', [id, creeLe, essaiJusquAu]);
    await admin.query('commit');
    return id;
  };
  const payee = async (id: string, debut: string, fin: string, periodicite: 'mensuel' | 'annuel') => {
    await admin.query('update plateforme.abonnement set paye_jusqu_au = $2, offre = \'essentiel\', periodicite = $3 where entreprise = $1', [id, fin, periodicite]);
    await admin.query(`insert into plateforme.evenement_abonnement (entreprise, le, nature, par, motif, avant, apres) values ($1, ($2::date + time '10:00') at time zone 'Africa/Tunis', 'paye', 'exploitation', 'virement', null, $3)`,
      [id, debut, JSON.stringify({ essai_jusqu_au: plusJours(debut, -1), paye_jusqu_au: fin, offre: 'essentiel', periodicite, modules: [], debut, fin })]);
  };

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await membre('amira', 'direction');
    jS = await membre('karim', 'support');
    // La fleuriste : inscrite il y a cinq mois, abonnée deux mois, partie le mois d'après (deux mois avant celui-ci), et sa raison est notée.
    const fleuriste = await cliente('Fleuriste', `${voisin(-5)}-03`, `${voisin(-4)}-02`);
    await payee(fleuriste, `${voisin(-4)}-03`, plusJours(`${voisin(-3)}-03`, -1), 'mensuel');
    await payee(fleuriste, `${voisin(-3)}-03`, plusJours(`${voisin(-2)}-03`, -1), 'mensuel');
    await admin.query(`insert into plateforme.sortie (entreprise, cause, dit, ouverte_le, ouverte_par) select $1, 'prix', 'Trop cher pour moi', ($2::date + time '10:00') at time zone 'Africa/Tunis', u.id from socle.utilisateur u limit 1`, [fleuriste, `${voisin(-2)}-05`]);
    // La librairie : abonnée à l'année depuis trois mois. Le salon : son essai a fini le mois dernier, sans suite. Le pressing : inscrit aujourd'hui.
    const librairie = await cliente('Librairie', `${voisin(-4)}-02`, `${voisin(-3)}-01`);
    await payee(librairie, `${voisin(-3)}-02`, plusJours(plusMois(`${voisin(-3)}-02`, 12), -1), 'annuel');
    await cliente('Salon', `${voisin(-2)}-15`, `${voisin(-1)}-14`);
    await cliente('Pressing', jour, plusJours(jour, 30));
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('la direction l\'ouvre depuis le menu, « Croissance » ; le support ne la voit pas', async () => {
    const p = await ouvrirAvec(jD, { hash: '#/' });
    await cliquer(p.locator('.c-nav a[href="#/mesure"]'));
    await p.locator('.c-cr-grille').waitFor({ timeout: 20_000 });
    expect(net(await p.locator('h1').innerText())).toBe('Croissance');
    await fermer(p);
    const s = await ouvrirAvec(jS, { hash: '#/' });
    await s.locator('.c-nav a[href="#/support"]').waitFor({ timeout: 20_000 });
    expect(await s.locator('.c-nav a[href="#/mesure"]').count()).toBe(0);
    await fermer(s);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('toucher une colonne change de mois partout à la fois : les six chiffres, les noms, l\'adresse ; et la page ne bouge pas', async () => {
    const c = await duServeur(), p = await ouvrir(), depart = voisin(-2);
    await memesChiffres(p, leMois(c, mois));
    expect(net(await p.locator('.c-mois b').innerText())).toBe(enMots(mois));
    expect(net(await carte(p, 'inscrits').innerText())).toContain('0 Pressing');
    // La page est descendue de cent points : choisir un mois ne la remonte pas.
    await p.evaluate(() => scrollTo(0, 100));
    await expect.poll(() => p.evaluate(() => scrollY)).toBe(100);
    await cliquer(colonne(p, depart, c));
    await memesChiffres(p, leMois(c, depart));
    expect([await p.evaluate(() => scrollY), new URL(p.url()).hash]).toEqual([100, `#/mesure?mois=${depart}`]);
    expect([net(await p.locator('.c-mois b').innerText()), net(await p.locator('#cr-mois').innerText())]).toEqual([enMots(depart), enMots(depart)]);
    // Celle du mois choisi est pleine dans les six graphiques ; les autres sont pâles.
    expect(await p.locator('.c-mens-mois.c-mens-ici').count()).toBe(6);
    // La fleuriste est partie ce mois-là, et sa raison se lit : celle qu'elle a donnée, dans ses mots.
    const partie = carte(p, 'partis').locator('li', { has: p.locator(`a[href="#/clients/${ids.Fleuriste ?? ''}"]`) });
    expect(net(await partie.innerText())).toBe('0 Fleuriste Le prix : « Trop cher pour moi »');
    // Rouverte à cette adresse, la page parle du même mois ; le mois en cours n'a pas besoin de se dire dans l'adresse.
    await p.reload();
    await p.locator('.c-cr-grille').waitFor({ timeout: 20_000 });
    await memesChiffres(p, leMois(c, depart));
    await cliquer(colonne(p, mois, c));
    await expect.poll(() => new URL(p.url()).hash).toBe('#/mesure');
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('le mois se choisit aussi par ses deux boutons, qui s\'éteignent au premier et au dernier ; et aux flèches, puis Entrée', async () => {
    const c = await duServeur(), premier = c.mois[0]?.mois ?? '', p = await ouvrir({ hash: `#/mesure?mois=${voisin(1, premier)}` });
    const [avant, apres] = [p.locator('.c-mois button').first(), p.locator('.c-mois button').last()];
    expect([await avant.isDisabled(), await apres.isDisabled()]).toEqual([false, false]);
    await cliquer(avant);
    await memesChiffres(p, leMois(c, premier));
    expect([await avant.isDisabled(), await apres.isDisabled()]).toEqual([true, false]);
    // Avant le premier mois, rien à comparer : la page le dit, elle n'invente pas un mois d'avant.
    expect(net(await p.locator('.c-cr-sous').nth(1).innerText())).toBe('Le premier mois');
    // Au clavier : le graphique dit le mois visé, Entrée le choisit.
    const graphe = p.locator('.c-mens').first();
    await graphe.focus();
    await p.keyboard.press('End');
    await p.keyboard.press('ArrowLeft');
    await expect.poll(() => p.locator('.c-bulle').innerText().then(net)).toContain(enMots(voisin(-1)));
    expect(net(await p.locator('.c-bulle').innerText())).toContain(`Abonnés ${leMois(c, voisin(-1)).abonnes}`);
    await memesChiffres(p, leMois(c, premier));
    await p.keyboard.press('Enter');
    await memesChiffres(p, leMois(c, voisin(-1)));
    expect(new URL(p.url()).hash).toBe(`#/mesure?mois=${voisin(-1)}`);
    // Un mois à venir, ou qui n'en est pas un, vaut celui d'aujourd'hui.
    await fermer(p);
    const q = await ouvrir({ hash: `#/mesure?mois=${voisin(1)}` });
    await memesChiffres(q, leMois(c, mois));
    expect(await q.locator('.c-mois button').last().isDisabled()).toBe(true);
    await fermer(q);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('qui arrive, qui part, et le tableau : les mêmes chiffres que le serveur, mois par mois', async () => {
    const c = await duServeur(), m = leMois(c, voisin(-3)), p = await ouvrir({ hash: `#/mesure?mois=${voisin(-3)}` });
    const arrivee = carte(p, 'arrives').locator('li', { has: p.locator(`a[href="#/clients/${ids.Librairie ?? ''}"]`) });
    // Son paiement est noté à la main, à une date où la grille n'avait peut-être pas encore de prix : la ligne dit ce que le serveur sait.
    const paie = m.arrives.noms.find((x) => x.id === ids.Librairie)?.parAnHt ?? null;
    expect(net(await arrivee.innerText())).toBe(`0 Librairie Essentiel${paie === null ? '' : `, ${dinars(paie)} par an`}`);
    expect(net(await p.locator('.c-cr-sous').first().innerText())).toBe(net(`${m.arrives.n > 1 ? `${m.arrives.n} arrivés` : 'Un arrivé'}, ${m.partis.n ? m.partis.n > 1 ? `${m.partis.n} partis` : 'un parti' : 'aucun départ'}`));
    // Un essai fini sans suite, le mois dernier.
    await cliquer(colonne(p, voisin(-1), c));
    await expect.poll(() => carte(p, 'sans').innerText().then(net)).toContain('0 Salon');
    // « Pourquoi ils partent » compte chaque départ des mois montrés.
    const causes = await p.locator('.c-cr-causes .c-num').allInnerTexts();
    expect(causes.reduce((s, t) => s + Number(net(t)), 0)).toBe(c.mois.reduce((s, x) => s + x.partis.n, 0));
    // Le tableau redit les mêmes chiffres, le mois le plus récent en premier.
    await cliquer(p.locator('.c-cr-pli').first().locator('summary'));
    const rangs = p.locator('.c-cr-tableau tbody tr');
    expect(await rangs.count()).toBe(c.mois.length);
    const nu = (t: string | null) => (t === null ? '—' : dinars(t).replace(/ DT$/, ''));
    for (const [i, x] of [...c.mois].reverse().entries()) {
      expect((await rangs.nth(i).locator('th, td').allInnerTexts()).map(net)).toEqual([enMots(x.mois), String(x.abonnes), String(x.arrives.n), String(x.partis.n), nu(x.parAnHt), nu(x.encaisse), nu(x.couts), String(x.inscrits.n), String(x.servent),
        x.essais.finis ? `${x.essais.abonnes} sur ${x.essais.finis}` : '—']);
    }
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('une plateforme qui commence se lit sans un chiffre inventé : un seul mois, personne encore, aucune entreprise désignée', async () => {
    const vide = { n: 0, noms: [] };
    const reponse = { aujourdhui: jour, editeur: false, prochaine: { montantHt: '0.000', abonnements: 0, sansPrix: 0 }, semaine: { inscrits: 0, avant: 0 }, departs: [],
      mois: [{ mois, jour, abonnes: 0, enRetard: 0, parAnHt: '0.000', parAnDePlus: '0.000', sansPrix: 0, arrives: vide, partis: vide, inscrits: vide, servent: 0, essais: { finis: 0, abonnes: 0, sans: vide }, encaisse: null, couts: null, reste: null }] };
    const p = await ouvrir({ reponse });
    expect((await aLEcran(p)).map((x) => x.replace(/ ?HT$/, 'HT'))).toEqual(['0', '0,000 DTHT', '—', '0', '0', '—']);
    expect((await p.locator('.c-cr-sous').allInnerTexts()).map(net)).toEqual(['Ni arrivée ni départ', 'Le premier mois', 'Il faut d\'abord dire quelle entreprise encaisse. La désigner', 'Aucune cette semaine', '', `Aucun essai n'a fini en ${seul(mois).toLowerCase()}`]);
    expect(await p.locator('.c-cr-sous a').getAttribute('href')).toBe('#/reglages?onglet=factures');
    expect(await p.locator('.c-mois button:disabled').count()).toBe(2);
    expect(net(await p.locator('.c-au-cote').innerText())).toMatch(new RegExp(`Aucun abonné au .*Personne en ${seul(mois).toLowerCase()}`, 'i'));
    expect(net(await p.locator('[aria-labelledby="cr-pourquoi"]').innerText())).toContain('Personne n\'est parti sur ces mois-là');
    expect(await p.locator('.c-au').innerText()).not.toMatch(/NaN|Infinity|undefined|null/);
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('une longue liste se lit six noms à la fois, puis en entier, et dit combien il en reste ; un prix qui manque se dit', async () => {
    const noms = Array.from({ length: 40 }, (_, i) => ({ id: `00000000-0000-4000-8000-0000000000${String(i).padStart(2, '0')}`, nom: `Client ${i}`, cabinet: i === 1, offre: i === 1 ? null : 'essentiel', parAnHt: i === 2 ? null : '468.000', retour: i === 0 }));
    const c = await duServeur(), dernier = leMois(c, mois);
    const reponse = { ...c, prochaine: { montantHt: '14.500', abonnements: 45, sansPrix: 0 }, mois: [...c.mois.slice(0, -1), { ...dernier, abonnes: 45, enRetard: 2, sansPrix: 1, arrives: { n: 45, noms }, partis: { n: 0, noms: [] } }] };
    const p = await ouvrir({ reponse });
    const arrives = carte(p, 'arrives');
    expect([await arrives.locator('li').count(), net(await arrives.locator('button').innerText())]).toEqual([6, 'Et 39 autres']);
    expect((await arrives.locator('li').allInnerTexts()).slice(0, 3).map(net)).toEqual(['Client 0 Essentiel, 468,000 DT par an, de retour', 'Client 1 un cabinet, 468,000 DT par an', 'Client 2 Essentiel']);
    expect(await arrives.locator('li a').nth(1).getAttribute('href')).toBe(`#/cabinets/${noms[1]?.id ?? ''}`);
    await cliquer(arrives.locator('button'));
    expect([await arrives.locator('li').count(), net(await arrives.locator('.c-au-note').innerText())]).toEqual([40, 'Et 5 autres']);
    const resume = net(await p.locator('.c-au-carte').first().innerText());
    expect(resume).toContain('45 abonnés au');
    expect(resume).toContain('dont 2 en retard de paiement');
    expect(resume).toContain('Le prix de l\'un d\'eux manque : il n\'est pas dans la somme');
    expect(resume).toContain('À leur prochaine facture : 14,500 DT par an, hors taxes');
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('ce qui ne se mesure pas encore se dit, replié en bas, jamais à zéro', async () => {
    const p = await ouvrir(), plusTard = p.locator('details.c-me-plus-tard');
    expect(await plusTard.evaluate((e) => (e as HTMLDetailsElement).open)).toBe(false);
    expect(await p.locator('.c-puce:visible', { hasText: 'Pas encore mesuré' }).count()).toBe(0);
    expect(await p.locator('.c-cr .c-au-fil > *').last().evaluate((e) => e.classList.contains('c-me-plus-tard'))).toBe(true);
    await cliquer(plusTard.locator('summary'));
    // Les écrans, les parcours, les refus, la satisfaction, et l'accord : cinq ; la liste des événements reste à décider.
    expect(await p.locator('.c-puce:visible', { hasText: 'Pas encore mesuré' }).count()).toBe(5);
    expect(net(await p.locator('.c-me-liste').innerText())).toMatch(/à décider avant la première mesure/i);
    expect(await p.locator('.c-me-evenements li').count()).toBe(14);
    // Par offre, trois rangées ; ce qu'on promet, « Proposé » deux fois.
    expect(await p.locator('.c-cr-offre').count()).toBe(3);
    expect(await p.locator('.c-cr-promesse .c-puce', { hasText: 'Proposé' }).count()).toBe(2);
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('au téléphone, un doigt sur une colonne choisit son mois, et rien ne déborde, tableau ouvert compris', async () => {
    const c = await duServeur();
    for (const largeur of [360, 768]) {
      const p = await ouvrir({ largeur, doigt: true });
      const deborde = () => p.evaluate(() => { scrollTo(300, scrollY); const x = scrollX; scrollTo(0, scrollY); return x; });
      expect(await deborde(), String(largeur)).toBe(0);
      const boite = await colonne(p, voisin(-1), c).boundingBox();
      if (!boite) throw new Error('la colonne du mois dernier est attendue');
      await p.touchscreen.tap(boite.x + boite.width / 2, boite.y + boite.height / 2);
      await memesChiffres(p, leMois(c, voisin(-1)));
      await p.keyboard.press('Escape'); // la bulle du mois touché passe par-dessus sa case : elle se ferme
      for (const pli of await p.locator('.c-cr-pli').all()) await pli.evaluate((e) => { (e as HTMLDetailsElement).open = true; });
      expect(await deborde(), `${largeur}, tout ouvert`).toBe(0);
      // Deux noms de mois ne se touchent jamais sous les colonnes : il reste au moins trois points entre eux.
      const ecarts = await p.locator('.c-mens-noms').evaluateAll((l) => l.flatMap((e) => {
        const r = [...e.children].map((x) => { const g = document.createRange(); g.selectNodeContents(x); return g.getBoundingClientRect(); });
        return r.slice(1).map((x, i) => Math.round(x.left - (r[i]?.right ?? 0)));
      }));
      expect([ecarts.length, Math.min(...ecarts) >= 3], String(largeur)).toEqual([6 * (c.mois.length - 1), true]);
      // Aucun texte ne passe sur son voisin : chaque chiffre tient dans sa case.
      expect(await p.locator('.c-cr-cel, .c-cr-tableau td, .c-cr-noms li, .c-cr-causes li').evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent))).toEqual([]);
      await fermer(p);
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  // (02/01/2027) Essayé avec trois mille entreprises inventées : sur une tablette, le tableau était plus large que la page et la faisait glisser de côté.
  it('avec des milliers d\'abonnées et des millions de dinars, le tableau des mois défile dans son cadre et la page ne glisse jamais', async () => {
    const c = await duServeur();
    const reponse = { ...c, mois: c.mois.map((m) => ({ ...m, abonnes: 3815, arrives: { ...m.arrives, n: 412 }, partis: { ...m.partis, n: 128 }, parAnHt: '1234567.000', encaisse: '987654.321', couts: '123456.789',
      inscrits: { ...m.inscrits, n: 1240 }, servent: 2950, essais: { ...m.essais, finis: 640, abonnes: 512 } })) };
    const vus: Record<number, unknown> = {};
    for (const largeur of [1440, 1181, 1024, 900, 768, 640, 601, 600, 390, 320]) {
      const p = await ouvrir({ largeur, doigt: largeur <= 1024, reponse });
      await p.locator('.c-cr-pli').first().evaluate((d) => { (d as HTMLDetailsElement).open = true; });
      vus[largeur] = await p.evaluate(() => {
        const r = document.documentElement, z = document.querySelector('.c-cr-tableau');
        if (!z) return 'pas de tableau';
        // Ce qui dépasse se retrouve en faisant défiler le cadre, jusqu'à la dernière colonne.
        z.scrollLeft = 99_999;
        const bord = z.getBoundingClientRect().right, der = Math.max(...[...z.querySelectorAll('td')].map((x) => x.getBoundingClientRect().right));
        return { page: Math.max(0, r.scrollWidth - r.clientWidth), dehors: Math.max(0, Math.round(der - bord)) };
      });
      // Au clavier, le cadre s'atteint et dit son nom.
      if (largeur === 768) expect(net(await p.getByRole('region', { name: 'Tous les chiffres, mois par mois' }).first().getAttribute('tabindex') ?? '')).toBe('0');
      await p.unrouteAll({ behavior: 'ignoreErrors' });
      await fermer(p);
    }
    expect(vus).toEqual(Object.fromEntries(Object.keys(vus).map((l) => [l, { page: 0, dehors: 0 }])));
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien ; en langue factice, tout vient du catalogue', async () => {
    const ECRANS: EcranConsole[] = [{ nom: 'mesure', hash: '#/mesure', geste: async (p) => { await p.locator('.c-cr-pli').evaluateAll((l) => l.forEach((e) => { (e as HTMLDetailsElement).open = true; })); } },
      { nom: 'mesure-avant', hash: `#/mesure?mois=${voisin(-2)}` }];
    const ouvrirEcran = async (e: EcranConsole, o: { largeur: number; theme?: 'clair' | 'sombre'; factice?: boolean }) => ouvrir({ ...o, hash: e.hash });
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: ouvrirEcran, photos: path.join(RACINE, 'dist/photos') });
    expect(faux).toEqual([]);
    expect(vus).toBe(8);
    expect(erreurs).toEqual([]);
  }, 300_000);
});
