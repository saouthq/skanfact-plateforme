// « Messages aux clients » (docs/console.md C28, C43, C63 et § 1.390.528 ; web/console/src/ecrans/Messages.tsx), dans tous ses états et pour ses deux rôles :
//  - la première phrase répond à « que lisent les clients en ce moment ? », et le bandeau se montre tel que leur application le montre ;
//  - une lecture seule du site passe devant le message : la page montre ce qui se lit vraiment, et quand le message reparaît ;
//  - un message se corrige, se reprend, s'écrit : la fenêtre part du bon brouillon, le curseur dans le texte, et dit ce qui va se passer à mesure qu'on choisit ;
//  - le support lit tout, sans un geste ; une réponse qui manque, et rien ne dit que le message se lit ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// La page est la vraie ; les deux réponses du serveur se retouchent pour choisir l'état. (Les mots, seuls, dans tests/console/messages-en-mots-1390-528.test.ts ; les
// gestes pour de vrai, jusque dans l'application du client, dans console-reglages.test.ts.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { phraseEnCours, phrasePrevue } from '../../serveur/lecture-seule.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import type { Lectures, UneLecture } from '../../web/console/src/pilotage.ts';
import type { Donnees, EtatNouveaute, Message } from '../../web/console/src/reglages.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
// La réponse porte son heure : 11:20 à Tunis, le mercredi 14 octobre. Les phrases disent la même chose à toute heure.
const MAINTENANT = '2026-10-14T10:20:00.000Z', AUJ = '2026-10-14';
const ilYA = (heures: number) => new Date(Date.parse(MAINTENANT) - heures * 3_600_000).toISOString();
type Role = 'direction' | 'support';
type Etat = { message: Message | null; passes: Message[]; nouveautes: EtatNouveaute[]; lignes: UneLecture[] };

describe('messages aux clients, dans la console (1.390.528)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-528-'));
  const erreurs: string[] = [];
  const jetons: Record<Role, string> = { direction: '', support: '' };
  const TIT = 'Abderrahmane Ben Mustapha', NOUR = 'Nour Essai';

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
    const email = `s528-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des messages');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };

  // ── Les deux réponses, retouchées ────────────────────────────────────────────────────────────────────────
  const message = (id: string, texte: string, du: string, au: string, plus: Partial<Message> = {}): Message => ({
    id, sorte: 'nouveaute', texte, du, au, motif: 'annonce de la 1.390', par: TIT, le: `${du}T08:00:00Z`, enCours: false, retireLe: null, retirePar: null, retireMotif: null, remplace: false, cible: [], vus: 0, caches: 0, ...plus,
  });
  const MAINTENANCE = 'Dimanche, de 22 h à 23 h, SkanFact sera fermé pour une mise à jour. Tes données ne bougent pas.';
  // L'adresse d'un questionnaire : soixante lettres d'affilée, sans un trait où se couper.
  const LIEN = 'https://docs.google.com/forms/d/e/1FAIpQLSdabcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ0123456789/viewform';
  const AFFICHE = message('m1', 'Nouveau : ta liasse fiscale se prépare toute seule, dans Comptabilité.', '2026-10-13', '2026-10-19', { enCours: true, vus: 12, caches: 3 });
  // Neuf messages passés : finis d'eux-mêmes, retirés, remplacés, jamais parus, d'il y a longtemps.
  const PASSES = [
    message('p1', 'Nouveau : tu peux mettre une photo à tes articles, dans leur fiche.', '2026-10-03', '2026-10-10', { vus: 31, caches: 6 }),
    message('p2', MAINTENANCE, '2026-09-29', '2026-10-02', { sorte: 'maintenance', vus: 38, caches: 2, retireLe: '2026-10-01T09:00:00Z', retirePar: NOUR, retireMotif: 'la mise à jour est faite plus tôt' }),
    message('p3', 'Nouveau : tes relances partent par WhatsApp en un clic, dans Relances.', '2026-09-15', '2026-09-25', { vus: 29, caches: 4, retireLe: '2026-09-22T09:00:00Z', retirePar: TIT, remplace: true }),
    message('p4', 'Ta période d\'essai finit bientôt : choisis ton offre dans Ton abonnement, tes données restent.', '2026-08-28', '2026-09-04', { cible: ['essai'], vus: 7, caches: 1, par: NOUR }),
    message('p5', 'La liasse de l\'année arrive en janvier, dans Comptabilité.', '2026-08-27', '2026-09-03', { retireLe: '2026-08-20T09:00:00Z', retirePar: TIT, retireMotif: 'trop tôt pour le dire' }),
    message('p6', 'Nouveau : la facture en plusieurs monnaies, avec le cours du jour.', '2026-08-10', '2026-08-17', { vus: 22 }),
    message('p7', 'Ta facture SkanFact t\'attend dans Ton abonnement.', '2026-08-04', '2026-08-04', { cible: ['en_retard'], vus: 1 }),
    message('p8', `Bonne rentrée : dis-nous ce qu'il te manque sur ${LIEN}`, '2026-06-20', '2026-07-02', { vus: null, caches: null }),
    message('p9', 'SkanFact est ouvert : bienvenue !', '2026-03-10', '2026-03-20', { vus: null, caches: null })];
  const lecture = (id: number, debut: string, fin: string, plus: Partial<UneLecture> = {}): UneLecture => ({ id, debut, fin, message: null, motif: 'ajout d\'un disque', poseeLe: debut, par: TIT, leveeLe: null, levePar: null, ...plus });
  const SEULE = lecture(9, ilYA(1 / 3), ilYA(-5 / 3), { message: 'Nous déplaçons vos données vers un serveur plus rapide.' });
  const allumee = (i: number, nom: string, par: string, motif: string) => ({ entreprise: `01900000-0000-7000-8000-00000000000${i}`, numero: `E-001${i}`, nom, le: ilYA(30 * i), par, motif });
  const NOUVEAUTES: EtatNouveaute[] = [
    { code: 'salle', nom: 'La caisse en salle', quoi: 'Les tables, les commandes en cuisine et l\'addition partagée.', ouverte: null, allumees: [allumee(2, 'Café des Jasmins', TIT, 'volontaire pour essayer'), allumee(3, 'Établissements Abderrahmane et Frères Réunis', NOUR, 'd\'accord au téléphone')] },
    { code: 'banque', nom: 'Le rapprochement bancaire', quoi: 'Le relevé de la banque, pointé contre les règlements.', ouverte: { le: ilYA(190), par: TIT, motif: 'essayée trois semaines sans défaut' }, allumees: [] },
    { code: 'devises', nom: 'Un compte en dollars', quoi: 'Un compte de trésorerie tenu dans sa monnaie.', ouverte: null, allumees: [] }];
  const VIDE: Etat = { message: null, passes: [], nouveautes: [], lignes: [] }, POSE: Etat = { message: AFFICHE, passes: PASSES, nouveautes: [], lignes: [] };

  type Envoi = { chemin: string; corps: Record<string, unknown> };
  const ouvrir = async (o: { role?: Role; largeur?: number; doigt?: boolean; etat?: Etat; panne?: () => boolean; hash?: string; attendre?: string } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    const etat = o.etat ?? POSE, envois: Envoi[] = [];
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jetons[o.role ?? 'direction']);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    const poser = (chemin: RegExp, faire: (r: object) => object, panne = () => false) => p.route(chemin, async (r) => {
      // Un geste part d'ici sans toucher la base, que les autres fichiers partagent : ce qui compte est ce que l'écran envoie.
      if (r.request().method() !== 'GET') { envois.push({ chemin: new URL(r.request().url()).pathname, corps: r.request().postDataJSON() as Record<string, unknown> }); await r.fulfill({ status: 201, contentType: 'application/json', body: '{"ok":true}' }); return; }
      if (panne()) { await r.fulfill({ status: 500, contentType: 'application/json', body: '{"motif":"La base ne répond pas."}' }); return; }
      const reponse = await r.fetch();
      await r.fulfill({ response: reponse, json: faire(await reponse.json() as object) });
    });
    const portee: Donnees['portee'] = { tous: 54, essai: 10, essentiel: 11, complet: 7, en_retard: 4, lecture_seule: 6 };
    await poser(/\/v1\/console\/reglages(\/(messages|nouveautes)\b.*)?$/, (d) => ({ ...d, aujourdhui: AUJ, portee, message: etat.message, passes: etat.passes, nouveautes: etat.nouveautes }));
    await poser(/\/v1\/console\/lecture-seule$/, (d): Lectures => ({ ...(d as Lectures), maintenant: MAINTENANT, lignes: etat.lignes }), o.panne);
    await p.goto(`${serveur.adresse}/console/#/reglages?onglet=${o.hash ?? 'messages'}`);
    await p.locator(o.attendre ?? '.c-ms .c-vs-etat').waitFor({ timeout: 20_000 });
    return { p, envois };
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const textes = (p: Page, s: string) => p.locator(s).allInnerTexts().then((l) => l.map(net));
  const dit = (p: Page, s: string) => p.locator(s).innerText().then(net);
  const fenetre = (p: Page) => p.getByRole('dialog'), ceQuiVa = (p: Page) => textes(p, '[role="dialog"] .c-al-ce-qui-va li');
  const bouton = (p: Page, nom: string) => fenetre(p).getByRole('button', { name: nom, exact: true });
  const CACHE = 'Chacun peut le cacher par « Plus tard » ; tu verras dans combien d\'entreprises, jamais par qui.';

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jetons.direction = await equipier('direction', TIT);
    jetons.support = await equipier('support', NOUR);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('sans message : la page le dit, explique à quoi il sert, et son seul bouton principal est celui qui en écrit un', async () => {
    const { p } = await ouvrir({ etat: VIDE });
    expect(await dit(p, '.c-vs-etat')).toBe('Aucun message affiché Les clients n\'ont rien à lire de nous.');
    expect(await p.locator('.c-vs-etat .c-au-ou-calme').count()).toBe(1);
    expect(await dit(p, '.c-ms-ici')).toBe('Ce que lisent les clients Un message s\'affiche en haut de leur application, de son premier jour à son dernier, un seul à la fois. Une nouveauté, une maintenance prévue : deux lignes suffisent. Écrire un message…');
    expect(await textes(p, '.c-ms .c-btn-principal')).toEqual(['Écrire un message…']);
    // Rien n'a été dit, la version ne porte aucune nouveauté : ni titre ni liste vides.
    expect([await p.locator('.c-ms-passes').count(), await p.locator('.c-ms-nouveautes').count(), await p.locator('.c-ms-bandeau').count()]).toEqual([0, 0, 0]);
    expect(await textes(p, '.c-ms-publics dl > div')).toEqual(['Toutes les entreprises 54', 'En essai 10', 'Abonnées Essentiel 11', 'Abonnées Complet 7', 'dont en retard de paiement 4', 'En lecture seule 6', 'Offertes, ou tenues par un cabinet 20']);
    expect(await p.locator('.c-ms-ailleurs a').evaluateAll((l) => l.map((a) => `${a.textContent} ${a.getAttribute('href')}`))).toEqual(['Incidents #/service/incidents', 'Clients #/clients']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('un message affiché : le bandeau tel que les clients le voient, ses faits dessous, et aucun nombre dit deux fois', async () => {
    const { p } = await ouvrir();
    expect(await dit(p, '.c-vs-etat')).toBe('Un message affiché jusqu\'au 19 oct.');
    expect(await p.locator('.c-vs-etat .c-au-ou-bon').count()).toBe(1);
    expect(await textes(p, '.c-ms-bandeau')).toEqual(['Nouveauté Nouveau : ta liasse fiscale se prépare toute seule, dans Comptabilité. Plus tard']);
    expect(await textes(p, '[data-fait]')).toEqual(['Pour Tous les clients', 'Affiché Depuis hier Encore 5 jours', 'Vu Dans 12 entreprises sur 54', 'Caché Dans 3 entreprises Par « Plus tard »']);
    expect(await dit(p, '.c-ms-pied')).toBe('Par Abderrahmane Ben Mustapha, hier, 09:00 « annonce de la 1.390 » Le corriger… Le retirer…');
    // Le message est posé : rien ne presse, aucun bouton principal ; « En écrire un autre… » reste à sa place.
    expect(await p.locator('.c-ms .c-btn-principal').count()).toBe(0);
    expect(await dit(p, '.c-ms-ici .c-en-tete')).toBe('Ce que lisent les clients En écrire un autre…');
    expect((await dit(p, '.c-ms > .c-au-fil')).match(/12 entreprises/g)).toHaveLength(1);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('une lecture seule passe devant : la page montre d\'abord ce qui se lit vraiment, mot pour mot, puis le message derrière et quand il reparaît', async () => {
    const { p } = await ouvrir({ etat: { ...POSE, lignes: [SEULE] } });
    expect(await dit(p, '.c-vs-etat')).toBe('La lecture seule passe devant le message Il reparaît quand elle finit, à 13:00.');
    expect(await p.locator('.c-vs-etat .c-au-ou-attend').count()).toBe(1);
    expect(await dit(p, '.c-ms-ici h2')).toBe('Ce que lisent les clients');
    expect(await textes(p, '.c-ms-quand')).toEqual(['En ce moment', 'Derrière elle']);
    // La phrase est celle que le serveur envoie à leur application, avec le mot du titulaire ; elle ne se cache pas.
    expect((await textes(p, '.c-ms-bandeau'))[0]).toBe(`Lecture seule ${net(phraseEnCours(SEULE.fin, new Date(MAINTENANT)))} Nous déplaçons vos données vers un serveur plus rapide.`);
    expect((await textes(p, '.c-ms-bandeau'))[1]).toBe('Nouveauté Nouveau : ta liasse fiscale se prépare toute seule, dans Comptabilité. Plus tard');
    const haut = await p.locator('.c-ms-bandeau').evaluateAll((l) => l.map((b) => b.getBoundingClientRect().top));
    expect(haut[0]).toBeLessThan(haut[1] ?? 0);
    await fermer(p);
    // Prévue dans la nuit, et aucun message : c'est elle seule que les clients lisent, et l'écran propose toujours d'en écrire un.
    const PREVUE = lecture(8, ilYA(-11), ilYA(-15)), { p: q } = await ouvrir({ etat: { ...VIDE, lignes: [PREVUE] } });
    expect(await dit(q, '.c-vs-etat')).toBe('Aucun message affiché Les clients ne lisent que l\'annonce de la lecture seule, jusqu\'au 15 oct. à 02:20.');
    expect(await textes(q, '.c-ms-bandeau')).toEqual([`Lecture seule prévue ${net(phrasePrevue(PREVUE.debut, PREVUE.fin, new Date(MAINTENANT)))} Plus tard`]);
    expect(await textes(q, '.c-ms .c-btn-principal')).toEqual(['Écrire un message…']);
    await fermer(q);
    // À venir, derrière elle : « ensuite », et la page dit toujours ce que les clients lisent maintenant.
    const { p: r } = await ouvrir({ etat: { ...POSE, message: { ...AFFICHE, du: '2026-10-18', au: '2026-10-20', vus: 0, caches: 0 }, lignes: [SEULE] } });
    expect([await dit(r, '.c-ms-ici h2'), ...await textes(r, '.c-ms-quand')]).toEqual(['Ce que lisent les clients', 'En ce moment', 'Ensuite']);
    expect(erreurs).toEqual([]);
    await fermer(r);
  }, 90_000);

  it('un message à venir : ce que les clients liront, ses jours, rien de « vu » ; et le menu ne compte que ce qui s\'affiche', async () => {
    const { p } = await ouvrir({ etat: { ...POSE, message: { ...AFFICHE, sorte: 'maintenance', texte: MAINTENANCE, du: '2026-10-18', au: '2026-10-20', vus: 0, caches: 0 } } });
    expect(await dit(p, '.c-vs-etat')).toBe('Un message prévu dimanche D\'ici là, les clients n\'ont rien à lire de nous.');
    expect(await dit(p, '.c-ms-ici h2')).toBe('Ce que liront les clients');
    expect(await textes(p, '[data-fait]')).toEqual(['Pour Tous les clients', 'Paraîtra Du 18 au 20 oct.']);
    expect(await textes(p, '.c-ms-bandeau')).toEqual([`Maintenance prévue ${MAINTENANCE} Plus tard`]);
    const onglet = p.locator('.c-onglets a[aria-current="page"]');
    expect(net(await onglet.textContent() ?? '')).toBe('Messages aux clients');
    // Le retirer ne le retire de nulle part : il ne paraîtra pas.
    await cliquer(p.getByRole('button', { name: 'Le retirer…', exact: true }));
    expect((await ceQuiVa(p))[0]).toBe('Il ne paraîtra pas.');
    await fermer(p);
    const { p: q } = await ouvrir();
    expect(net(await q.locator('.c-onglets a[aria-current="page"]').textContent() ?? '')).toBe('Messages aux clients1un message affiché en ce moment');
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('les messages passés : les jours où ils se sont affichés, six puis les autres ; comment l\'un est parti ne se dit que si ce n\'est pas de lui-même', async () => {
    const { p } = await ouvrir(), h = p.locator('.c-ms-passes');
    const premiers = [
      'Du 3 au 10 oct. Nouveau : tu peux mettre une photo à tes articles, dans leur fiche. Nouveauté Pour tous les clients Vu dans 31 entreprises, caché dans 6 Par Abderrahmane Ben Mustapha Le reprendre…',
      `Du 29 sept. au 1er oct. ${MAINTENANCE} Maintenance prévue Pour tous les clients Vu dans 38 entreprises, caché dans 2 Par Abderrahmane Ben Mustapha Retiré par Nour Essai « la mise à jour est faite plus tôt » Le reprendre…`,
      'Du 15 au 22 sept. Nouveau : tes relances partent par WhatsApp en un clic, dans Relances. Nouveauté Pour tous les clients Vu dans 29 entreprises, caché dans 4 Par Abderrahmane Ben Mustapha Remplacé par le suivant Le reprendre…',
      'Du 28 août au 4 sept. Ta période d\'essai finit bientôt : choisis ton offre dans Ton abonnement, tes données restent. Nouveauté Pour les clients en essai Vu dans 7 entreprises, caché dans 1 Par Nour Essai Le reprendre…',
      'Prévu du 27 août au 3 sept. La liasse de l\'année arrive en janvier, dans Comptabilité. Nouveauté Pour tous les clients Par Abderrahmane Ben Mustapha Retiré avant de paraître, par Abderrahmane Ben Mustapha « trop tôt pour le dire » Le reprendre…',
      'Du 10 au 17 août Nouveau : la facture en plusieurs monnaies, avec le cours du jour. Nouveauté Pour tous les clients Vu dans 22 entreprises Par Abderrahmane Ben Mustapha Le reprendre…'];
    expect(await textes(p, '.c-ms-passe')).toEqual(premiers);
    await cliquer(h.getByRole('button', { name: 'Voir les 3 autres', exact: true }));
    await expect.poll(async () => (await textes(p, '.c-ms-passe')).slice(6)).toEqual([
      'Le 4 août Ta facture SkanFact t\'attend dans Ton abonnement. Nouveauté Pour les clients en retard de paiement Vu dans une entreprise Par Abderrahmane Ben Mustapha Le reprendre…',
      `Du 20 juin au 2 juil. Bonne rentrée : dis-nous ce qu'il te manque sur ${LIEN} Nouveauté Pour tous les clients Par Abderrahmane Ben Mustapha Le reprendre…`,
      'Du 10/03/2026 au 20/03/2026 SkanFact est ouvert : bienvenue ! Nouveauté Pour tous les clients Par Abderrahmane Ben Mustapha Le reprendre…']);
    await cliquer(h.getByRole('button', { name: 'En voir moins', exact: true }));
    await expect.poll(() => p.locator('.c-ms-passe').count()).toBe(6);
    await fermer(p);
    // Un seul de plus se montre, plutôt qu'un bouton pour lui ; un seul à écrire, et son nom ne se répète pas.
    const { p: q } = await ouvrir({ etat: { ...POSE, passes: PASSES.slice(0, 7).map((m) => ({ ...m, par: TIT })) } });
    expect([await q.locator('.c-ms-passe').count(), await q.locator('.c-ms-passes .c-vs-suite').count()]).toEqual([7, 0]);
    expect((await textes(q, '.c-ms-passe'))[0]).toBe('Du 3 au 10 oct. Nouveau : tu peux mettre une photo à tes articles, dans leur fiche. Nouveauté Pour tous les clients Vu dans 31 entreprises, caché dans 6 Le reprendre…');
    await fermer(q);
    // Trente, c'est ce que le serveur rend : la liste dit qu'elle s'arrête là.
    const { p: r } = await ouvrir({ etat: { ...POSE, passes: Array.from({ length: 30 }, (_, i) => ({ ...PASSES[0] as Message, id: `t${i}` })) } });
    expect(await dit(r, '.c-ms-passes .c-en-tete')).toBe('Les messages passés Les trente derniers.');
    expect(erreurs).toEqual([]);
    await fermer(r);
  }, 90_000);

  it('écrire : le curseur dans le texte, leur bandeau qui suit, et ce qui va se passer à mesure qu\'on choisit ; une faute montre son champ', async () => {
    const { p, envois } = await ouvrir(), f = fenetre(p);
    await cliquer(p.getByRole('button', { name: 'En écrire un autre…', exact: true }));
    const texte = f.getByLabel('Ce qu\'ils liront'), du = f.getByLabel('Affiché du', { exact: true }), au = f.getByLabel('Au', { exact: true }), motif = f.getByLabel('Motif', { exact: true });
    await expect.poll(() => texte.evaluate((x) => x === document.activeElement)).toBe(true);
    // Ce qu'ils liront et leur bandeau d'abord, l'un sous l'autre : rien ne les sépare.
    const [zone, apercu, sorte] = [await texte.boundingBox(), await f.locator('.c-ms-bandeau').boundingBox(), await f.locator('.c-mod-segment').boundingBox()];
    expect([(apercu?.y ?? 0) > (zone?.y ?? 0), (sorte?.y ?? 0) > (apercu?.y ?? 0), (apercu?.y ?? 0) < 420]).toEqual([true, true, true]);
    expect([await du.inputValue(), await au.inputValue()]).toEqual(['2026-10-14', '2026-10-21']);
    expect(await ceQuiVa(p)).toEqual(['Il s\'affiche en haut de l\'application de 54 entreprises, d\'aujourd\'hui au 21 oct.', 'Celui qui s\'affiche s\'arrête tout de suite ; qui l\'avait caché verra le nouveau.', CACHE]);
    // Trop court : le refus le dit, et le curseur revient au texte.
    await texte.fill('Court');
    await cliquer(bouton(p, 'Afficher le message'));
    expect(net(await f.locator('.c-alerte').innerText())).toBe('Le message tient en dix à deux cent quarante caractères.');
    await expect.poll(async () => [await texte.getAttribute('aria-invalid'), await texte.evaluate((x) => x === document.activeElement), envois.length]).toEqual(['true', true, 0]);
    await texte.fill('Dimanche, SkanFact sera fermé pour une mise à jour.');
    expect(net(await f.locator('.c-ms-bandeau').innerText())).toBe('Nouveauté Dimanche, SkanFact sera fermé pour une mise à jour. Plus tard');
    await f.getByText('Maintenance prévue', { exact: true }).click();
    await expect.poll(async () => net(await f.locator('.c-ms-bandeau').innerText())).toBe('Maintenance prévue Dimanche, SkanFact sera fermé pour une mise à jour. Plus tard');
    await f.getByLabel('À qui', { exact: true }).selectOption('en_retard');
    // Le premier jour emmène le dernier : la durée choisie reste.
    await du.fill('2026-10-18');
    expect(await au.inputValue()).toBe('2026-10-25');
    expect(await ceQuiVa(p)).toEqual(['Il s\'affiche en haut de l\'application de 4 entreprises, du 18 au 25 oct.', 'Celui qui s\'affiche s\'arrête tout de suite : d\'ici dimanche, les clients n\'ont plus rien à lire.',
      'Une entreprise qui change d\'état le voit, ou cesse de le voir, le jour même.', 'La page d\'état ne l\'annonce pas : une maintenance s\'y prépare à part, dans « Incidents ».', CACHE]);
    await cliquer(bouton(p, 'Programmer le message'));
    await expect.poll(() => motif.getAttribute('aria-invalid')).toBe('true');
    await motif.fill('la mise à jour de dimanche');
    await cliquer(bouton(p, 'Programmer le message'));
    await expect.poll(() => f.count()).toBe(0);
    expect(envois).toEqual([{ chemin: '/v1/console/reglages/messages', corps: { sorte: 'maintenance', texte: 'Dimanche, SkanFact sera fermé pour une mise à jour.', du: '2026-10-18', au: '2026-10-25', cible: 'en_retard', motif: 'la mise à jour de dimanche' } }]);
    await expect.poll(async () => net(await p.locator('#c-toast').innerText())).toBe('Message prévu du 18 au 25 oct.');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('le corriger : ses mots et ses jours y sont, le curseur au bout ; tel quel, rien ne part', async () => {
    const { p, envois } = await ouvrir({ etat: { ...POSE, message: { ...AFFICHE, cible: ['complet'] } } }), f = fenetre(p);
    await cliquer(p.getByRole('button', { name: 'Le corriger…', exact: true }));
    expect(net(await f.locator('h2').first().innerText())).toBe('Corriger le message');
    const texte = f.getByLabel('Ce qu\'ils liront'), fin = () => texte.evaluate((x) => { const t = x as HTMLTextAreaElement; return [t === document.activeElement, t.selectionStart === t.value.length]; });
    expect(await texte.inputValue()).toBe(AFFICHE.texte);
    await expect.poll(fin).toEqual([true, true]);
    expect([await f.getByLabel('Affiché du', { exact: true }).inputValue(), await f.getByLabel('Au', { exact: true }).inputValue(), await f.getByLabel('À qui', { exact: true }).inputValue()]).toEqual(['2026-10-14', '2026-10-19', 'complet']);
    expect([await ceQuiVa(p), await bouton(p, 'Afficher le message').isDisabled()]).toEqual([['Rien pour l\'instant : change ses mots, son public ou ses jours.'], true]);
    await p.keyboard.type(' Essaie.');
    expect([(await ceQuiVa(p))[0], await bouton(p, 'Afficher le message').isDisabled()]).toEqual(['Il s\'affiche en haut de l\'application de 7 entreprises, d\'aujourd\'hui au 19 oct.', false]);
    await f.getByLabel('Motif', { exact: true }).fill('une phrase de plus');
    await cliquer(bouton(p, 'Afficher le message'));
    await expect.poll(() => envois.length).toBe(1);
    expect(envois[0]?.corps).toMatchObject({ sorte: 'nouveaute', texte: `${AFFICHE.texte} Essaie.`, du: '2026-10-14', au: '2026-10-19', cible: 'complet' });
    await expect.poll(async () => net(await p.locator('#c-toast').innerText())).toBe('Message affiché jusqu\'au 19 oct.');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('en reprendre un ancien : ses mots, sa sorte, son public et sa durée, dès aujourd\'hui ; et on peut le garder tel quel', async () => {
    const { p, envois } = await ouvrir({ etat: { ...POSE, message: null } }), f = fenetre(p);
    await cliquer(p.getByRole('button', { name: `Le reprendre : « ${MAINTENANCE} »`, exact: true }));
    expect(net(await f.locator('h2').first().innerText())).toBe('Écrire un message aux clients');
    expect(await f.getByLabel('Ce qu\'ils liront').inputValue()).toBe(MAINTENANCE);
    expect([await f.getByLabel('Affiché du', { exact: true }).inputValue(), await f.getByLabel('Au', { exact: true }).inputValue(), await f.locator('.c-mod-seg-on').innerText()]).toEqual(['2026-10-14', '2026-10-17', 'Maintenance prévue']);
    expect((await ceQuiVa(p)).slice(0, 2)).toEqual(['Il s\'affiche en haut de l\'application de 54 entreprises, d\'aujourd\'hui au 17 oct.', 'La page d\'état ne l\'annonce pas : une maintenance s\'y prépare à part, dans « Incidents ».']);
    expect(await bouton(p, 'Afficher le message').isDisabled()).toBe(false);
    await f.getByLabel('Motif', { exact: true }).fill('la mise à jour du mois');
    await cliquer(bouton(p, 'Afficher le message'));
    await expect.poll(() => envois.map((e) => e.corps)).toEqual([{ sorte: 'maintenance', texte: MAINTENANCE, du: '2026-10-14', au: '2026-10-17', cible: 'tous', motif: 'la mise à jour du mois' }]);
    await fermer(p);
    // Une lecture seule qui passera devant se dit avant le geste.
    const { p: q } = await ouvrir({ etat: { ...VIDE, lignes: [SEULE] } });
    await cliquer(q.getByRole('button', { name: 'Écrire un message…', exact: true }));
    expect(await ceQuiVa(q)).toEqual(['Il s\'affiche en haut de l\'application de 54 entreprises, d\'aujourd\'hui au 21 oct.', 'L\'annonce de la lecture seule passe devant lui jusqu\'à 13:00.', CACHE]);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('le support lit tout, sans un geste ; il sait qui écrit', async () => {
    const { p } = await ouvrir({ role: 'support', etat: { ...POSE, nouveautes: NOUVEAUTES } }), fil = p.locator('.c-ms > .c-au-fil');
    expect(await dit(p, '.c-ms-ecrit')).toBe('Qui écrit La direction écrit, corrige et retire les messages ; toi, tu les lis.');
    expect([await p.locator('.c-ms-ailleurs').count(), await p.locator('.c-ms-gestes').count(), await p.locator('.c-ms-passe button').count(), await p.locator('.c-ms-ici button').count()]).toEqual([0, 0, 0, 0]);
    expect((await fil.getByRole('button').allInnerTexts()).map(net)).toEqual(['Voir les 3 autres']);
    expect(await dit(p, '.c-ms-pied')).toBe('Par Abderrahmane Ben Mustapha, hier, 09:00 « annonce de la 1.390 »');
    await fermer(p);
    const { p: q } = await ouvrir({ role: 'support', etat: VIDE });
    expect([await q.locator('.c-ms .c-btn').count(), await q.locator('.c-ms-rien').count()]).toEqual([0, 1]);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('une réponse manque : la page le dit, et rien n\'y affirme que le message se lit ; réessayer la ramène', async () => {
    let panne = true;
    const { p } = await ouvrir({ panne: () => panne, attendre: '.c-ms .c-alerte' });
    expect(await dit(p, '.c-ms .c-alerte')).toContain('Réessayer');
    expect([await p.locator('.c-ms .c-vs-etat').count(), await p.locator('.c-ms-bandeau').count(), await p.locator('.c-ms-publics').count()]).toEqual([0, 0, 0]);
    panne = false;
    await cliquer(p.getByRole('button', { name: 'Réessayer', exact: true }));
    await expect.poll(() => dit(p, '.c-ms .c-vs-etat').catch(() => ''), { timeout: 10_000 }).toBe('Un message affiché jusqu\'au 19 oct.');
    expect(await p.locator('.c-ms .c-alerte').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('« Annoncer une nouveauté » ouvre la fenêtre, une fois : refermée, la page reste ; les nouveautés allumées disent pour qui, et leur adresse y descend', async () => {
    let panne = false;
    const { p } = await ouvrir({ hash: 'messages&ecrire=1', panne: () => panne });
    await fenetre(p).waitFor();
    await p.keyboard.press('Escape');
    await expect.poll(() => fenetre(p).count()).toBe(0);
    // La page se relit au retour, perd une réponse, la retrouve : la fenêtre ne se rouvre pas.
    panne = true;
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.locator('.c-ms .c-alerte').waitFor();
    panne = false;
    await cliquer(p.getByRole('button', { name: 'Réessayer', exact: true }));
    await p.locator('.c-ms .c-vs-etat').waitFor();
    await p.waitForTimeout(300);
    expect(await fenetre(p).count()).toBe(0);
    await fermer(p);
    const { p: q } = await ouvrir({ etat: { ...POSE, nouveautes: NOUVEAUTES }, hash: 'nouveautes' });
    expect(await dit(q, '.c-vs-etat')).toBe('Un message affiché jusqu\'au 19 oct. Une nouveauté est allumée pour 2 entreprises.');
    await expect.poll(() => q.locator('#rg-nouveautes').evaluate((h) => { const r = h.getBoundingClientRect(); return r.top >= 0 && r.bottom <= window.innerHeight; })).toBe(true);
    expect((await textes(q, '[data-nouveaute]')).map((t) => t.replace(/ Allumer pour une entreprise… L'ouvrir à tous…/, ' […]'))).toEqual([
      'La caisse en salle Allumée pour 2 entreprises Les tables, les commandes en cuisine et l\'addition partagée. […] Café des Jasmins E-0012 Par Abderrahmane Ben Mustapha, le 11 oct., 23:20 « volontaire pour essayer » Éteindre… '
        + 'Établissements Abderrahmane et Frères Réunis E-0013 Par Nour Essai, le 10 oct., 17:20 « d\'accord au téléphone » Éteindre…',
      'Le rapprochement bancaire Ouverte à toutes les entreprises Le relevé de la banque, pointé contre les règlements. Par Abderrahmane Ben Mustapha, le 6 oct., 13:20 « essayée trois semaines sans défaut » La refermer…',
      'Un compte en dollars Allumée pour personne Un compte de trésorerie tenu dans sa monnaie. […]']);
    expect(await q.getByRole('link', { name: 'Café des Jasmins' }).getAttribute('href')).toBe('#/clients/01900000-0000-7000-8000-000000000002');
    // Ouvrir à tous dit ce que deviennent les volontaires d'avant.
    await cliquer(q.locator('[data-nouveaute="salle"]').getByRole('button', { name: 'L\'ouvrir à tous…', exact: true }));
    expect(await ceQuiVa(q)).toEqual(['Toutes les entreprises la voient à leur prochaine page.', 'Rien ne l\'annonce tout seul : écris un message aux clients.', 'On la referme d\'un geste ; les 2 volontaires d\'avant la gardent.']);
    await fermer(q);
    // L'ancienne adresse, quand la version n'en porte aucune : la page dit pourquoi il n'y a rien.
    const { p: r } = await ouvrir({ etat: VIDE, hash: 'nouveautes' });
    expect(await dit(r, '.c-ms-nouveautes')).toMatch(/^Les nouveautés qu'on allume La version en service n'en porte aucune\./);
    expect(erreurs).toEqual([]);
    await fermer(r);
  }, 90_000);

  it('au téléphone, la fenêtre tient dans l\'écran, ses noms sont alignés, et chaque choix se touche', async () => {
    for (const largeur of [1440, 390, 320]) {
      const { p } = await ouvrir({ largeur, doigt: largeur < 1000, etat: { ...POSE, message: { ...AFFICHE, sorte: 'maintenance', texte: `${MAINTENANCE} Le détail : ${LIEN}` } } }), f = fenetre(p);
      await cliquer(p.getByRole('button', { name: 'Le corriger…', exact: true }));
      await f.waitFor();
      await p.keyboard.type('.');
      const mesure = await f.evaluate((d) => {
        const gauche = (e: Element) => { const r = document.createRange(); r.selectNodeContents(e); return Math.round(r.getBoundingClientRect().left); };
        return { deborde: [document.documentElement.scrollWidth > document.documentElement.clientWidth + 1, d.scrollWidth > d.clientWidth + 1, d.getBoundingClientRect().right > document.documentElement.clientWidth + 1],
          noms: [...new Set([...d.querySelectorAll('.c-champ-libelle')].filter((x) => !x.closest('.c-al-ce-qui-va')).map(gauche))].length, choix: [...d.querySelectorAll('.c-mod-segment label')].map((x) => Math.round(x.getBoundingClientRect().height)) };
      });
      expect(mesure.deborde, `à ${largeur}`).toEqual([false, false, false]);
      // Au large, les deux jours sont côte à côte : deux départs, le second pour « Au ». Au téléphone, un seul.
      expect(mesure.noms, `à ${largeur}`).toBe(largeur < 1000 ? 1 : 2);
      if (largeur < 1000) for (const h of mesure.choix) expect(h, `à ${largeur}`).toBeGreaterThanOrEqual(44);
      await fermer(p);
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('messages aux clients en entier, de 1 440 à 320 points, tout déplié, pour les deux rôles : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mauvais: string[] = [], etat = { ...POSE, message: { ...AFFICHE, motif: `demande à tous, sur ${LIEN}` }, nouveautes: NOUVEAUTES, lignes: [SEULE] };
    for (const [largeur, role] of [[1440, 'direction'], [1366, 'support'], [1280, 'direction'], [1200, 'direction'], [1181, 'support'], [1024, 'direction'], [861, 'direction'], [768, 'support'], [701, 'direction'], [600, 'direction'], [390, 'direction'], [360, 'support'], [320, 'direction']] as const) {
      const { p } = await ouvrir({ largeur, role, doigt: largeur <= 1024, etat });
      await cliquer(p.locator('.c-ms-passes').getByRole('button', { name: 'Voir les 3 autres', exact: true }));
      await expect.poll(() => p.locator('.c-ms-passe').count()).toBe(9);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          // La rangée des onglets défile : elle seule a le droit d'être plus large qu'elle-même.
          if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-ms .c-sv-entete-titre, .c-ms .c-en-tete, .c-vs-etat, .c-ms-bandeau, .c-ms-faits, .c-ms-faits > div, .c-ms-pied, .c-ms-pied p, .c-ms-gestes, .c-ms-passe, .c-vs-sujet-texte, .c-vs-sujet-sous, .c-ms-nouveaute, .c-ms-nouveaute > ul > li, .c-ms-publics dl > div, .c-ms-ailleurs dl > div, .c-au-carte')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Le message, un ancien et une nouveauté se lisent au large : jamais une colonne d'un mot.
        for (const n of document.querySelectorAll('.c-ms-texte, .c-ms-passe .c-vs-sujet-texte, .c-ms-nouveaute .c-vs-sujet-texte')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 190) f.push(`à l'étroit (${l}) : « ${dit(n)} »`); }
        // Les jours d'un ancien message et « Le reprendre… » commencent sur la même ligne, et ce qui se touche au bout d'une ligne tombe l'un sous l'autre.
        for (const n of document.querySelectorAll('.c-ms-passe')) {
          const a = mots(n.children[0] as Element)[0], b = n.querySelector('.c-lien-bouton') ? mots(n.querySelector('.c-lien-bouton') as Element)[0] : null;
          if (a && b && Math.abs(a.top - b.top) > 3) f.push(`« Le reprendre… » n'est pas en face de ses jours : « ${dit(n)} »`);
          // Ce qui se touche garde ses 44 points sans écarter la ligne de son bord.
          if (a && a.top - n.getBoundingClientRect().top > 17) f.push(`une ligne écartée (${Math.round(a.top - n.getBoundingClientRect().top)}) : « ${dit(n)} »`);
        }
        for (const n of document.querySelectorAll('.c-ms-nouveaute > ul .c-vs-sujet-texte')) {
          const [nom, sous] = [...n.children].map((x) => mots(x)), bas = Math.max(...(nom ?? []).map((r) => r.bottom)), haut = Math.min(...(sous ?? []).map((r) => r.top));
          if (haut - bas > 11) f.push(`une entreprise loin de qui l'a allumée (${Math.round(haut - bas)}) : « ${dit(n)} »`);
        }
        for (const s of ['.c-ms-passe > .c-lien-bouton', '.c-ms-nouveaute > ul .c-lien-bouton', '.c-ms-publics dd']) {
          const x = new Set([...document.querySelectorAll(s)].map((e) => Math.round(e.getBoundingClientRect().right)));
          if (x.size > 1) f.push(`${s} en escalier : ${[...x].join(', ')}`);
        }
        // Dans le menu, chaque nom tient sur une ligne, avec son nombre.
        for (const n of document.querySelectorAll<HTMLElement>('.c-lieux a > span:first-child')) if (n.offsetParent && n.getBoundingClientRect().height > 26) f.push(`un nom du menu sur deux lignes : « ${dit(n)} »`);
        // L'onglet où l'on est se voit en entier dans sa rangée.
        const rangee = document.querySelector('.c-onglets-du-menu'), ici = rangee?.querySelector('[aria-current="page"]');
        if (rangee && ici && (rangee as HTMLElement).offsetParent) { const a = rangee.getBoundingClientRect(), b = ici.getBoundingClientRect(); if (b.left < a.left - 1 || b.right > a.right + 1) f.push(`l'onglet où l'on est sort de sa rangée : ${Math.round(b.left)} à ${Math.round(b.right)}`); }
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-ms :is(a, button)')) if (e.offsetParent && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        return f;
      }, largeur <= 860);
      mauvais.push(...fautes.map((x) => `à ${largeur} (${role}) : ${x}`));
      await fermer(p);
    }
    expect(mauvais).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
