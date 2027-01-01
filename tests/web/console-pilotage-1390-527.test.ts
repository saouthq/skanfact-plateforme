// « Pilotage du site » (docs/pilotage-console.md ; docs/console.md § 1.390.527 ; web/console/src/ecrans/Pilotage.tsx), dans tous ses états et pour ses deux rôles :
//  - la première phrase répond à « les clients peuvent-ils travailler ? », puis nomme ce qui n'est plus comme à l'origine ;
//  - un seul bouton principal, et seulement pendant une lecture seule : celui qui rend l'enregistrement aux clients ;
//  - une valeur changée le dit, avec celle d'origine ; ce qui est en vigueur ne se redit pas dans l'histoire ;
//  - ce qu'il faut savoir pour ne pas rester dehors ne se lit qu'une fois la console limitée à des adresses ;
//  - le support lit tout, sans un geste ; une réponse qui manque, et rien ne dit que tout va bien ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// La page est la vraie ; les quatre réponses du serveur se retouchent pour choisir l'état. (Les mots, seuls, dans tests/console/pilotage-en-mots-1390-527.test.ts ; les
// gestes pour de vrai, jusque chez le client, dans console-reglages.test.ts.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { phrasePrevue } from '../../serveur/lecture-seule.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import type { Distants, Entrees, Lectures, Minimale, Pilotage, UneLecture } from '../../web/console/src/pilotage.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
// La réponse porte son heure : 11:20 à Tunis, le mercredi 14 octobre. Les phrases disent la même chose à toute heure.
const MAINTENANT = '2026-10-14T10:20:00.000Z';
const ilYA = (heures: number) => new Date(Date.parse(MAINTENANT) - heures * 3_600_000).toISOString();
type Role = 'direction' | 'support';
type Retouche = (d: Pilotage) => Pilotage;

describe('pilotage du site, dans la console (1.390.527)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-527-'));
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
    const email = `s527-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai du pilotage');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };

  // ── Les quatre réponses, retouchées ──────────────────────────────────────────────────────────────────────
  const lecture = (id: number, debut: string, fin: string, plus: Partial<UneLecture> = {}): UneLecture => ({
    id, debut, fin, message: null, motif: 'ajout d\'un disque', poseeLe: debut, par: TIT, leveeLe: null, levePar: null, ...plus,
  });
  const EN_COURS = lecture(9, ilYA(1 / 3), ilYA(-5 / 3), { motif: 'changement de serveur', message: 'Nous déplaçons vos données vers un serveur plus rapide.' });
  // Une nuit de janvier : la plus longue marque de la page, à couper au bord d'un petit téléphone si elle restait d'un seul tenant.
  const PREVUE = lecture(8, '2027-01-24T21:00:00.000Z', '2027-01-25T01:00:00.000Z', { motif: 'passage à une base plus récente', poseeLe: ilYA(2) });
  const calme: Retouche = (d) => ({
    lectures: { ...d.lectures, maintenant: MAINTENANT, lignes: [] }, minimale: { ...d.minimale, enLigne: '1.390.527', lignes: [] },
    distants: { ...d.distants, changes: {}, historique: [] }, entrees: { ...d.entrees, ici: '196.203.14.20', iciPermise: true, adresses: [], historique: [] },
  });
  // Ce qui a été fait d'ici, et n'est plus en vigueur : huit gestes, des quatre sortes.
  const passe: Retouche = (d) => {
    const c = calme(d), regl = (id: number, cle: string, de: number | null, a: number | null, le: string, origine = false) => ({
      id, le, geste: origine ? 'reglages.distant_origine' : 'reglages.distant', motif: 'les clients ouvrent leur e-mail le soir', par: NOUR, avant: { cle, valeur: de }, apres: { cle, valeur: a },
    });
    return {
      lectures: { ...c.lectures, lignes: [lecture(2, ilYA(290), ilYA(289)), lecture(1, ilYA(480), ilYA(476), { motif: 'essai de la commande', par: NOUR, leveeLe: ilYA(479.5), levePar: TIT })] },
      minimale: { ...c.minimale, lignes: [{ id: 2, version: null, message: null, motif: 'tout le monde a rechargé', le: ilYA(60), par: TIT }, { id: 1, version: '1.390.500', message: 'Elle corrige le calcul de la retenue à la source.', motif: 'la correction des reçus', le: ilYA(100), par: TIT }] },
      distants: { ...c.distants, historique: [regl(2, 'connexion.code_minutes', 30, null, ilYA(360), true), regl(1, 'connexion.code_minutes', null, 30, ilYA(400))] },
      entrees: { ...c.entrees, historique: [
        { id: 'a2', le: ilYA(560), geste: 'console.adresses_ouvertes', motif: 'la box a changé', par: null, avant: { adresses: [{ plage: '41.226.9.3', nom: 'Chantier' }] }, apres: null },
        { id: 'a1', le: ilYA(600), geste: 'console.adresse_ajoutee', motif: 'un chantier de trois mois', par: TIT, avant: null, apres: { plage: '41.226.9.3', nom: 'Chantier' } }] },
    };
  };
  // Tout ce qui peut être en vigueur en même temps, et l'histoire derrière.
  const chargee: Retouche = (d) => {
    const c = passe(d), adr = (id: number, plage: string, nom: string, motif: string, contientIci = false) => ({ id, plage, nom, motif, le: ilYA(30 + id), par: TIT, contientIci });
    return {
      lectures: { ...c.lectures, lignes: [EN_COURS, PREVUE, ...c.lectures.lignes] },
      minimale: { ...c.minimale, lignes: [{ id: 3, version: '1.390.516', message: 'Elle corrige le calcul de la retenue à la source.', motif: 'une retenue fausse sur les reçus', le: ilYA(30), par: TIT }, ...c.minimale.lignes] },
      distants: { ...c.distants, changes: { 'entree.rafale': { valeur: 120, motif: 'toute une équipe derrière la même box', le: ilYA(50), par: TIT } }, historique: [
        { id: 3, le: ilYA(50), geste: 'reglages.distant', motif: 'toute une équipe derrière la même box', par: TIT, avant: { cle: 'entree.rafale', valeur: null }, apres: { cle: 'entree.rafale', valeur: 120 } }, ...c.distants.historique] },
      entrees: { ...c.entrees, adresses: [adr(1, '196.203.14.20', 'Maison', 'je travaille d\'ici le soir', true), adr(2, '196.203.15.0/24', 'Bureau', 'toute l\'équipe')], historique: [
        { id: 'a4', le: ilYA(31), geste: 'console.adresse_ajoutee', motif: 'je travaille d\'ici le soir', par: TIT, avant: null, apres: { plage: '196.203.14.20', nom: 'Maison' } },
        { id: 'a3', le: ilYA(32), geste: 'console.adresse_ajoutee', motif: 'toute l\'équipe', par: TIT, avant: null, apres: { plage: '196.203.15.0/24', nom: 'Bureau' } }, ...c.entrees.historique] },
    };
  };

  const ouvrir = async (o: { role?: Role; largeur?: number; doigt?: boolean; retouche?: Retouche; panne?: () => boolean; message?: Promise<void> } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    const role = o.role ?? 'direction', retouche = o.retouche ?? chargee;
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jetons[role]);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    // Le titulaire de la base partagée est celui d'un autre fichier : la réponse dit qui pilote ici.
    const qui = { titulaire: role === 'direction', nomTitulaire: TIT }, vide = (x: Partial<Pilotage>) => retouche({
      lectures: { ...qui, maintenant: MAINTENANT, lignes: [] }, minimale: { ...qui, enLigne: null, lignes: [] }, distants: { ...qui, changes: {}, historique: [], reglages: [] },
      entrees: { ...qui, ici: '', iciPermise: true, adresses: [], historique: [] }, ...x,
    });
    const poser = (chemin: RegExp, faire: (r: unknown) => unknown, panne = () => false) => p.route(chemin, async (r) => {
      if (r.request().method() !== 'GET') { await r.continue(); return; }
      if (panne()) { await r.fulfill({ status: 500, contentType: 'application/json', body: '{"motif":"La base ne répond pas."}' }); return; }
      const reponse = await r.fetch();
      await r.fulfill({ response: reponse, json: faire({ ...(await reponse.json() as object), ...qui }) });
    });
    await poser(/\/v1\/console\/lecture-seule$/, (x) => vide({ lectures: x as Lectures }).lectures);
    await poser(/\/v1\/console\/version-minimale$/, (x) => vide({ minimale: x as Minimale }).minimale);
    await poser(/\/v1\/console\/reglages-distants$/, (x) => vide({ distants: x as Distants }).distants);
    await poser(/\/v1\/console\/adresses$/, (x) => vide({ entrees: x as Entrees }).entrees, o.panne);
    // Un message affiché aux clients, lu en retard : son nombre arrive sur un autre onglet une fois la page posée.
    const message = o.message;
    if (message) await p.route(/\/v1\/console\/reglages$/, async (r) => { const reponse = await r.fetch(), corps = await reponse.json() as { aujourdhui: string }; await message; await r.fulfill({ response: reponse, json: { ...corps, message: { du: corps.aujourdhui } } }); });
    await p.goto(`${serveur.adresse}/console/#/reglages?onglet=pilotage`);
    await p.locator(o.panne ? '.c-pg .c-alerte' : '.c-pg .c-vs-etat').waitFor({ timeout: 20_000 });
    return p;
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const textes = (p: Page, s: string) => p.locator(s).allInnerTexts().then((l) => l.map(net));
  const dit = (p: Page, s: string) => p.locator(s).innerText().then(net);
  const fenetre = (p: Page) => p.getByRole('dialog'), ceQuiVa = (p: Page) => textes(p, '[role="dialog"] .c-al-ce-qui-va li');
  const quitter = async (p: Page) => { await p.keyboard.press('Escape'); await expect.poll(() => fenetre(p).count()).toBe(0); };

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

  it('un jour calme : les clients travaillent, rien n\'est changé, aucun bouton ne presse, et la page tient en un écran', async () => {
    const p = await ouvrir({ retouche: calme });
    expect(await dit(p, '.c-vs-etat')).toBe('Les clients travaillent normalement Rien n\'est changé : chaque réglage a sa valeur d\'origine.');
    expect(await p.locator('.c-vs-etat .c-au-ou-bon').count()).toBe(1);
    expect(await textes(p, '.c-pg-commande')).toEqual([
      'Lecture seule Pour une grosse opération sur la base : les clients lisent tout, et rien ne s\'enregistre jusqu\'à l\'heure dite. Mettre en lecture seule…',
      'Version minimale Après une correction importante : les onglets ouverts avant elle rechargent avant d\'enregistrer. Imposer la v1.390.527…',
      'Ton adresse en ce moment 196.203.14.20 Chez toi, au bureau : tu peux choisir d\'où la console s\'ouvre ; l\'application des clients n\'est pas touchée. Limiter à mon adresse actuelle…']);
    expect(await textes(p, '.c-pg-sujet')).toEqual([
      'Se connecter, s\'inscrire, payer en ligne Ce qu\'une même connexion internet peut demander ; au-delà, elle attend quelques secondes. D\'un coup 60 appels Changer… Ensuite 1 appel par seconde Changer…',
      'Les logiciels reliés Ce qu\'un logiciel peut demander avec sa clé ; les écrans des clients, eux, ne sont jamais limités. D\'un coup 60 appels Changer… En continu 600 appels par minute Changer…',
      'Les e-mails de connexion Combien de temps ils valent ; un e-mail déjà envoyé garde sa durée. Mot de passe oublié 30 minutes Changer… Code de connexion 15 minutes Changer…']);
    // La console ouverte de partout : rien à savoir pour ne pas rester dehors, et rien n'a été fait d'ici.
    expect(await dit(p, '.c-pg-entree .c-en-tete')).toBe('L\'entrée de la console Elle s\'ouvre de partout, avec le mot de passe et le code.');
    expect([await p.locator('.c-pg-secours').count(), await p.locator('.c-pg-histoire').count(), await p.locator('.c-pg-change').count(), await p.locator('.c-pg .c-btn-principal').count()]).toEqual([0, 0, 0, 0]);
    expect(await p.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1000);
    expect(await dit(p, '.c-pg-qui')).toBe('Qui pilote Voir l\'équipe Toi, le titulaire de la console. Le reste de l\'équipe lit cette page, sans les gestes.');
    expect(await p.locator('.c-pg-ailleurs a').evaluateAll((l) => l.map((a) => a.getAttribute('href')))).toEqual(['#/service/versions', '#/versions', '#/service/travaux', '#/service/securite', '#/reglages?onglet=messages', '#/reglages']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('ce qui n\'est plus comme à l\'origine : nommé en tête, dit à sa place avec qui et pourquoi, et pas une seconde fois dans l\'histoire', async () => {
    const p = await ouvrir({ retouche: (d) => { const c = chargee(d); return { ...c, lectures: passe(d).lectures }; } });
    expect(await dit(p, '.c-vs-etat')).toBe('Les clients travaillent normalement La v1.390.516 imposée aux écrans, un réglage changé, la console ouverte depuis 2 adresses.');
    expect(await p.locator('.c-vs-etat .c-au-ou-bon').count()).toBe(1);
    expect(await dit(p, '[data-commande="version"]')).toBe('Version minimale v1.390.516 Les écrans plus anciens rechargent avant d\'enregistrer. Par Abderrahmane Ben Mustapha, hier, 05:20 « une retenue fausse sur les reçus » '
      + 'Message aux clients « Elle corrige le calcul de la retenue à la source. » La v1.390.527, en ligne, est plus récente : impose-la si sa correction compte aussi. Imposer la v1.390.527… Retirer ce minimum…');
    expect(await textes(p, '[data-reglage]:has(.c-pg-change)')).toEqual(['D\'un coup 120 appels Changer… Changé ; d\'origine, 60 appels Par Abderrahmane Ben Mustapha, le 12 oct., 09:20 « toute une équipe derrière la même box »']);
    expect(await dit(p, '.c-pg-entree .c-en-tete')).toBe('L\'entrée de la console Elle ne s\'ouvre que depuis ces 2 adresses. Ajouter une adresse…');
    expect(await textes(p, '[data-adresse]')).toEqual(['Maison 196.203.14.20 La tienne en ce moment Par Abderrahmane Ben Mustapha, hier, 04:20 « je travaille d\'ici le soir » Retirer…', 'Bureau 196.203.15.0/24 Par Abderrahmane Ben Mustapha, hier, 03:20 « toute l\'équipe » Retirer…']);
    // Limitée, la console dit comment ne pas rester dehors, et la commande qui la rouvre.
    expect(await dit(p, '.c-pg-secours')).toBe('Une adresse peut changer (une autre box, un autre fournisseur) : garde-en deux, ou une plage ; si toutes changent, cette commande, sur le serveur, rouvre la console. sudo bash /opt/skanfact/depot/exploitation/equipe.sh adresses-ouvrir "<motif>"');
    const histoire = await dit(p, '.c-pg-histoire');
    for (const enVigueur of ['1.390.516', 'toute une équipe', 'Maison', 'Bureau']) expect(histoire).not.toContain(enVigueur);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('en lecture seule : l\'heure du retour en tête, et le seul bouton principal rend l\'enregistrement aux clients ; une autre, prévue, s\'annule d\'à côté', async () => {
    const p = await ouvrir();
    expect(await dit(p, '.c-vs-etat')).toBe('Site en lecture seule jusqu\'à 13:00 Les clients lisent, et rien ne s\'enregistre. La v1.390.516 imposée aux écrans, un réglage changé, la console ouverte depuis 2 adresses.');
    expect(await p.locator('.c-vs-etat .c-au-ou-attend').count()).toBe(1);
    expect(await dit(p, '[data-commande="lecture"]')).toBe('Lecture seule Jusqu\'à 13:00 Les clients lisent, et chaque enregistrement leur est refusé avec l\'heure du retour. Par Abderrahmane Ben Mustapha, aujourd\'hui, 11:00 « changement de serveur » '
      + 'Message aux clients « Nous déplaçons vos données vers un serveur plus rapide. » Lever la lecture seule…');
    expect(await dit(p, '[data-commande="prevue"]')).toBe('Lecture seule prévue Le 24 janv. à 22:00, jusqu\'au 25 janv. à 02:00 Par Abderrahmane Ben Mustapha, aujourd\'hui, 09:20 « passage à une base plus récente » Annuler…');
    expect(await textes(p, '.c-pg .c-btn-principal')).toEqual(['Lever la lecture seule…']);
    expect(await p.getByRole('button', { name: 'Mettre en lecture seule…' }).count()).toBe(0);
    await cliquer(p.getByRole('button', { name: 'Lever la lecture seule…' }));
    expect(net(await fenetre(p).locator('.c-dialogue-corps, p').first().innerText())).toContain('Le site est en lecture seule jusqu\'à 13:00. La lever rouvre l\'enregistrement aux clients tout de suite.');
    await quitter(p);
    await cliquer(p.getByRole('button', { name: 'Annuler la lecture seule prévue le 24 janv. à 22:00, jusqu\'au 25 janv. à 02:00', exact: true }));
    expect(net(await fenetre(p).innerText())).toContain('Une lecture seule est prévue le 24 janv. à 22:00, jusqu\'au 25 janv. à 02:00. L\'annuler la retire, et le bandeau qui l\'annonce aussi.');
    await quitter(p);
    await fermer(p);
    // Prévue seulement : l'état l'annonce en orange, et rien n'a encore à se lever.
    const q = await ouvrir({ retouche: (d) => { const c = calme(d); return { ...c, lectures: { ...c.lectures, lignes: [PREVUE] } }; } });
    expect(await dit(q, '.c-vs-etat')).toBe('Lecture seule prévue le 24 janv. à 22:00, jusqu\'au 25 janv. à 02:00 D\'ici là, les clients travaillent normalement.');
    expect([await q.locator('.c-vs-etat .c-au-ou-attend').count(), await q.locator('.c-pg .c-btn-principal').count(), await q.getByRole('button', { name: 'Mettre en lecture seule…' }).count()]).toEqual([1, 0, 1]);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('prévoir une nuit : ce qui va se passer suit la date et la durée, et l\'aperçu est la phrase que le client lira', async () => {
    const p = await ouvrir({ retouche: calme }), f = fenetre(p);
    await cliquer(p.getByRole('button', { name: 'Mettre en lecture seule…' }));
    expect((await ceQuiVa(p))[0]).toBe('Tout de suite, jusqu\'à 12:20 : le site revient de lui-même à cette heure, même si personne ne la lève.');
    expect(net(await f.locator('.c-mod-bandeau').innerText())).toBe('Lecture seule Jusqu\'à 12 h 20 : tu peux tout consulter, mais rien ne s\'enregistre pour l\'instant.');
    await f.getByText('À une date', { exact: true }).click();
    await f.locator('input[type="datetime-local"]').fill('2026-10-15T22:00');
    await f.getByText('4 h', { exact: true }).click();
    expect((await ceQuiVa(p))[0]).toBe('Demain à 22:00, jusqu\'au 16 oct. à 02:00 : le site revient de lui-même à la fin.');
    const phrase = phrasePrevue('2026-10-15T21:00:00.000Z', '2026-10-16T01:00:00.000Z', new Date(MAINTENANT));
    expect(net(await f.locator('.c-mod-bandeau').innerText())).toBe(`Lecture seule prévue ${net(phrase)}`);
    expect(net(await f.getByRole('button', { name: 'Prévoir la lecture seule', exact: true }).innerText())).toBe('Prévoir la lecture seule');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('changer une limite : tant que rien n\'est tapé, la fenêtre le dit et le bouton reste éteint ; changée, elle peut revenir à l\'origine', async () => {
    const p = await ouvrir(), f = fenetre(p), bouton = f.getByRole('button', { name: 'Changer le réglage', exact: true });
    await cliquer(p.getByRole('button', { name: 'Changer : logiciels reliés, d\'un coup', exact: true }));
    const valeur = f.getByLabel('Nouvelle valeur');
    expect([(await ceQuiVa(p))[0], await bouton.isDisabled()]).toEqual(['Aujourd\'hui, 60 appels : écris la nouvelle valeur.', true]);
    // Le curseur y est déjà, et rien n'est encore une faute ; retaper la même ne change rien.
    await expect.poll(() => valeur.evaluate((x) => x === document.activeElement)).toBe(true);
    expect(await valeur.getAttribute('aria-invalid')).not.toBe('true');
    await p.keyboard.type('60');
    expect([(await ceQuiVa(p))[0], await bouton.isDisabled()]).toEqual(['Aujourd\'hui, 60 appels : écris la nouvelle valeur.', true]);
    // Une limite d'origine n'a nulle part où revenir : pas de choix à faire.
    expect(await f.locator('input[type="radio"]').count()).toBe(0);
    await valeur.fill('90');
    expect([(await ceQuiVa(p))[0], await bouton.isDisabled()]).toEqual(['De 60 appels à 90 appels.', false]);
    await p.keyboard.press('Escape');
    await cliquer(f.getByRole('button', { name: /abandonner|fermer sans/i }).first());
    await expect.poll(() => f.count()).toBe(0);
    await cliquer(p.getByRole('button', { name: 'Changer : connexion et inscription, d\'un coup', exact: true }));
    await f.getByText('Revenir à l\'origine (60 appels)', { exact: true }).click();
    expect((await ceQuiVa(p))[0]).toBe('De 120 appels à 60 appels.');
    expect(await f.getByRole('button', { name: 'Revenir à l\'origine', exact: true }).isDisabled()).toBe(false);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('l\'histoire : les quatre commandes mêlées, la plus récente d\'abord, six gestes puis les autres ; un seul de plus se montre', async () => {
    const p = await ouvrir({ retouche: passe }), h = p.locator('.c-pg-histoire');
    const premiers = [
      'Le 11 oct., 23:20 Version minimale retirée Abderrahmane Ben Mustapha « tout le monde a rechargé »',
      'Le 10 oct., 07:20 La v1.390.500 imposée Abderrahmane Ben Mustapha « la correction des reçus » Message aux clients « Elle corrige le calcul de la retenue à la source. »',
      'Le 2 oct., 09:20 Lecture seule, pendant 1 h Abderrahmane Ben Mustapha « ajout d\'un disque »',
      'Le 29 sept., 11:20 Code de connexion par e-mail De 30 minutes à 15 minutes, l\'origine. Nour Essai « les clients ouvrent leur e-mail le soir »',
      'Le 27 sept., 19:20 Code de connexion par e-mail De 15 minutes à 30 minutes. Nour Essai « les clients ouvrent leur e-mail le soir »',
      'Le 24 sept., 11:20 Lecture seule, pendant 30 min Levée avant l\'heure, par Abderrahmane Ben Mustapha. Nour Essai « essai de la commande »'];
    expect(await textes(p, '.c-pg-fait')).toEqual(premiers);
    await cliquer(h.getByRole('button', { name: 'Voir les 2 autres', exact: true }));
    await expect.poll(() => textes(p, '.c-pg-fait')).toEqual([...premiers,
      'Le 21 sept., 03:20 La console rouverte à toutes les adresses 41.226.9.3 Depuis le serveur « la box a changé »',
      'Le 19 sept., 11:20 Adresse ajoutée : Chantier 41.226.9.3 Abderrahmane Ben Mustapha « un chantier de trois mois »']);
    await cliquer(h.getByRole('button', { name: 'En voir moins', exact: true }));
    await expect.poll(() => p.locator('.c-pg-fait').count()).toBe(6);
    await fermer(p);
    const q = await ouvrir({ retouche: (d) => { const c = passe(d); return { ...c, entrees: { ...c.entrees, historique: c.entrees.historique.slice(0, 1) } }; } });
    expect([await q.locator('.c-pg-fait').count(), await q.locator('.c-pg-histoire .c-vs-suite').count()]).toEqual([7, 0]);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('le support lit tout, sans un geste ; ce qui n\'est fait que par la direction ne lui est pas proposé', async () => {
    const p = await ouvrir({ role: 'support' }), fil = p.locator('.c-pg > .c-au-fil');
    expect(await dit(p, '.c-pg-qui')).toBe('Qui pilote Seul le titulaire de la console, Abderrahmane Ben Mustapha, fait ces gestes ; toi, tu les lis.');
    expect([await p.locator('.c-pg-ailleurs').count(), await p.locator('.c-pg-gestes').count(), await p.locator('.c-pg-sujet button').count(), await p.locator('.c-pg-entree .c-en-tete button').count()]).toEqual([0, 0, 0, 0]);
    // Ce qui reste à toucher : la commande à copier, et la suite de l'histoire.
    expect((await fil.getByRole('button').evaluateAll((l) => l.map((x) => x.getAttribute('aria-label') ?? x.textContent ?? ''))).map(net)).toEqual(['copier : sudo bash /opt/skanfact/depot/exploitation/equipe.sh adresses-ouvrir "<motif>"', 'Voir les 2 autres']);
    expect(await dit(p, '[data-commande="lecture"]')).toMatch(/^Lecture seule Jusqu'à 13:00 .+ plus rapide\. »$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('une réponse manque : la page le dit, et rien n\'y affirme que tout va bien ; réessayer la ramène', async () => {
    let panne = true;
    const p = await ouvrir({ retouche: calme, panne: () => panne });
    expect(await dit(p, '.c-pg .c-alerte')).toContain('Réessayer');
    expect([await p.locator('.c-pg .c-vs-etat').count(), await p.locator('.c-pg-commande').count(), await p.locator('.c-pg-qui').count()]).toEqual([0, 0, 0]);
    panne = false;
    await cliquer(p.getByRole('button', { name: 'Réessayer', exact: true }));
    await expect.poll(() => dit(p, '.c-pg .c-vs-etat').catch(() => ''), { timeout: 10_000 }).toMatch(/^Les clients travaillent normalement/);
    expect(await p.locator('.c-pg .c-alerte').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('ce qu\'une offre ne ferme jamais se lit dans « Offres et prix » : pareil dans les deux, avec sa raison', async () => {
    const p = await ouvrir({ retouche: calme });
    await p.goto(`${serveur.adresse}/console/#/reglages`);
    const toujours = p.locator('.c-of-grille tr[data-ligne="toujours"]');
    await toujours.waitFor({ timeout: 20_000 });
    expect(net(await toujours.innerText())).toBe('Ventes, achats et déclarations Avec les clients, le catalogue et les écritures du comptable Compris Compris Dans toutes les offres : sans les achats, la TVA récupérable disparaîtrait');
    expect(await toujours.locator('.c-of-oui svg').count()).toBe(2);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('au téléphone, un nombre qui arrive sur un autre onglet ne pousse pas celui où l\'on est hors de sa rangée', async () => {
    for (const largeur of [390, 320]) {
      let arrive: () => void = () => undefined;
      const p = await ouvrir({ largeur, doigt: true, retouche: calme, message: new Promise<void>((ok) => { arrive = ok; }) }), rangee = p.locator('.c-onglets-du-menu');
      const seVoit = () => rangee.evaluate((r) => { const a = r.querySelector('[aria-current="page"]')?.getBoundingClientRect(), z = r.getBoundingClientRect(); return [r.scrollWidth > r.clientWidth, !!a && a.left >= z.left - 1 && a.right <= z.right + 1]; });
      await expect.poll(seVoit).toEqual([true, true]);
      const avant = await rangee.evaluate((r) => r.scrollWidth);
      expect(await rangee.locator('.c-onglet-n').count()).toBe(0);
      arrive();
      await expect.poll(() => rangee.locator('.c-onglet-n').count()).toBe(1);
      expect(await rangee.evaluate((r) => r.scrollWidth)).toBeGreaterThan(avant + 10);
      await expect.poll(seVoit).toEqual([true, true]);
      await fermer(p);
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('pilotage du site en entier, de 1 440 à 320 points, tout déplié, pour les deux rôles : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mauvais: string[] = [];
    for (const [largeur, role] of [[1440, 'direction'], [1366, 'support'], [1280, 'direction'], [1200, 'direction'], [1181, 'support'], [1024, 'direction'], [861, 'direction'], [768, 'support'], [701, 'direction'], [600, 'direction'], [390, 'direction'], [360, 'support'], [320, 'direction']] as const) {
      const p = await ouvrir({ largeur, role, doigt: largeur <= 1024 });
      await cliquer(p.locator('.c-pg-histoire').getByRole('button', { name: 'Voir les 2 autres', exact: true }));
      await expect.poll(() => p.locator('.c-pg-fait').count()).toBe(8);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          // La rangée des onglets et une commande à copier défilent : elles seules ont le droit d'être plus larges qu'elles-mêmes.
          if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache, .c-al-commande')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-pg .c-sv-entete-titre, .c-pg .c-en-tete, .c-vs-etat, .c-pg-commande, .c-pg-commande .c-vs-sujet-texte, .c-vs-sujet-sous, .c-pg-gestes, .c-pg-sujet, .c-pg-sujet dl > div, .c-pg-change, .c-pg-secours, .c-pg-fait, .c-pg-fait .c-vs-sujet-texte, .c-au-carte')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Une commande, un sujet et un fait se lisent au large : jamais une colonne d'un mot.
        for (const n of document.querySelectorAll('.c-pg-commande .c-vs-sujet-texte, .c-pg-sujet > div, .c-pg-fait .c-vs-sujet-texte')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 190) f.push(`à l'étroit (${l}) : « ${dit(n)} »`); }
        // Une valeur se lit d'un trait : « 600 appels par minute » ne se plie pas.
        for (const v of document.querySelectorAll('.c-pg-valeur')) if (new Set(mots(v).map((r) => Math.round(r.top))).size > 1) f.push(`une valeur pliée : « ${dit(v)} »`);
        // Le bouton qui copie reste en face de sa commande, même quand elle défile.
        const code = document.querySelector('.c-pg-secours code')?.getBoundingClientRect(), copier = document.querySelector('.c-pg-secours button')?.getBoundingClientRect();
        if (!code || !copier || Math.abs((code.top + code.bottom) - (copier.top + copier.bottom)) / 2 > 4) f.push('le bouton qui copie n\'est pas en face de sa commande');
        // Les valeurs tombent l'une sous l'autre d'un sujet à l'autre, et « Changer… » au bout de chaque ligne.
        for (const [s, bord] of [['.c-pg-valeur', 'left'], ['.c-pg-sujet dl .c-lien-bouton', 'right']] as const) {
          const x = new Set([...document.querySelectorAll(s)].map((e) => Math.round(e.getBoundingClientRect()[bord])));
          if (x.size > 1) f.push(`${s} en escalier : ${[...x].join(', ')}`);
        }
        // L'onglet où l'on est se voit en entier dans sa rangée.
        const rangee = document.querySelector('.c-onglets-du-menu'), ici = rangee?.querySelector('[aria-current="page"]');
        if (rangee && ici && (rangee as HTMLElement).offsetParent) { const a = rangee.getBoundingClientRect(), b = ici.getBoundingClientRect(); if (b.left < a.left - 1 || b.right > a.right + 1) f.push(`l'onglet où l'on est sort de sa rangée : ${Math.round(b.left)} à ${Math.round(b.right)}`); }
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-pg :is(a, button)')) if (e.offsetParent && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        return f;
      }, largeur <= 860);
      mauvais.push(...fautes.map((x) => `à ${largeur} (${role}) : ${x}`));
      await fermer(p);
    }
    expect(mauvais).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
