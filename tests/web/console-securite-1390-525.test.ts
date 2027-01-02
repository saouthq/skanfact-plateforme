// « Sécurité » (docs/console.md C26, C53, C66, C67 et § 1.390.525 ; web/console/src/ecrans/Securite.tsx), dans tous ses états et pour ses deux rôles :
//  - ce qui attend quelqu'un d'abord, le plus grave en tête ; le premier seul porte le bouton principal, et chaque geste mène où il dit ;
//  - un jour calme, rien de tout cela : la page est courte ;
//  - qui entre, heure par heure, et qui se fait refuser : six lignes, les autres d'un geste ; une adresse bloquée passe en tête et ne se répète pas ;
//  - les pièces scellées : trente jours en cases, où ça casse, et la relecture demandée à la place de son geste ;
//  - les secrets et l'équipe, une ligne chacun ;
//  - la technique ne voit aucun client, ni un lien vers une page qui lui est fermée ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// La page est la vraie ; la réponse du serveur se retouche pour choisir l'état. (Les mots, seuls, dans tests/console/securite-en-mots-1390-525.test.ts ;
// la page sur de vrais codes faux, une vraie chaîne cassée et de vrais blocages, dans console-securite.test.ts.)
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
import type { ARegarder, Chaines, Membre, Secret, Securite, Vue } from '../../web/console/src/securite.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
// La réponse porte son heure : 11:20 à Tunis, le 14 octobre. Les phrases disent la même chose à toute heure.
const AUJ = '2026-10-14', MAINTENANT = '2026-10-14T10:20:00.000Z';
const ilYA = (heures: number) => new Date(Date.parse(MAINTENANT) - heures * 3_600_000).toISOString(), dans = (heures: number) => ilYA(-heures);
type Role = Securite['role'];

describe('la sécurité de la console (1.390.525)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-525-')), veille = path.join(dossier, 'veille.json');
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
    const email = `s525-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la sécurité');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  type Retouche = (d: Securite) => Securite;
  const ouvrir = async (o: { role?: Role; largeur?: number; doigt?: boolean; retouche?: Retouche } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jetons[o.role ?? 'direction']);
    const p = await cx.newPage(), retouche = o.retouche ?? chargee;
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.route(/\/v1\/console\/service\/securite$/, async (r) => { const reponse = await r.fetch(); await r.fulfill({ response: reponse, json: retouche(await reponse.json() as Securite) }); });
    await p.goto(`${serveur.adresse}/console/#/service/securite`);
    await p.locator('.c-se-entree').waitFor({ timeout: 20_000 });
    return p;
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const textes = (p: Page, s: string) => p.locator(s).allInnerTexts().then((l) => l.map(net));
  const entree = (p: Page) => p.locator('.c-se-entree'), chaine = (p: Page) => p.locator('.c-se-chaine'), fenetre = (p: Page) => p.getByRole('dialog');
  const quitter = async (p: Page) => { await p.keyboard.press('Escape'); await expect.poll(() => fenetre(p).count()).toBe(0); };

  // ── La réponse, retouchée : une nuit agitée. Une chaîne cassée, un mot de passe connu d'un autre, un secret presque au bout, une connexion à confirmer. ──
  const HEURES = [3, 1, 0, 0, 0, 0, 1, 2, 9, 31, 44, 38, 27, 19, 12, 22, 35, 41, 30, 21, 14, 9, 7, 5], FAUX = new Map([[3, 2], [10, 1], [20, 6]]);
  const code = (plus: Partial<ARegarder>): ARegarder => ({ sorte: 'code', id: 'c', le: ilYA(3), erreurs: 6, qui: null, adresse: null, role: null, resolu: false, console: false, jusquAu: null, connu: null, appareil: null, ...plus });
  const secret = (id: string, nom: string, plus: Partial<Secret>): Secret => ({ id, nom, role: 'les invitations, les codes et les relances', ou: 'le serveur, dans env-serveur', renouveleLe: '2025-10-26', expireLe: null, rotationJours: 365, noteLe: ilYA(900), notePar: 'Anis', echeance: '2026-10-26', jours: 12, etat: 'bientot', ...plus });
  const vue = (adresse: string, echecs: number, freins: number): Vue => ({ adresse, echecs, freins, derniere: ilYA(2), bloquee: null });
  const membre = (nom: string, role: string, plus: Partial<Membre> = {}): Membre => ({ id: nom, nom, role, methode: 'application', appareils: [{ nom: 'Chrome sur Mac', type: 'navigateur' }], sessions: 1, derniere: ilYA(1), secours: 10, codesFaux: 0, ...plus });
  const client = (d: Securite) => (d.role === 'direction' ? { id: '00000000-0000-7000-8000-000000000001', nom: 'Menuiserie Abdelmoumen et fils', numero: 'E-0012' } : null);
  const intactes: Chaines = {
    etat: 'bonne', pasMs: 3_600_000, parLot: 200, contenusParLot: 50, dernier: { le: ilYA(0.5), chaines: 148, maillons: 12_480, cassees: 0, dureeMs: 2100 }, total: 148, maillons: 12_480, jamais: 0, plusAncien: ilYA(3),
    nCassees: 0, cassees: [], jours: Array.from({ length: 30 }, (_, k) => ({ jour: `2026-09-${String(k + 1).padStart(2, '0')}`, etat: k === 11 ? 'rien' as const : 'bon' as const })),
    contenu: { dernier: { le: ilYA(0.5), chaines: 50, pieces: 4210, cassees: 0, dureeMs: 9000 }, jamais: 0, plusAncien: ilYA(3), nCassees: 0, nonRelues: 0, enAttente: 0 }, demande: null, incident: null,
  };
  // (La base sert à tous les fichiers : une alerte qu'un autre essai y a laissée ajoutait un lien à la page.)
  const calme: Retouche = (d) => ({
    ...d, alertesEnCours: { n: 0, graves: 0, cles: [], premiere: null }, maintenant: MAINTENANT, aujourdhui: AUJ, heures: HEURES.map((reussies, k) => ({ heure: new Date(Date.parse('2026-10-13T11:00:00.000Z') + k * 3_600_000).toISOString(), reussies, codesFaux: 0 })), motsDePasseFaux: 0, freines: 0, aRegarder: [],
    equipe: [membre('Abderrahmane Ben Mustapha', 'direction'), membre('Anis Trabelsi', 'technique')], cles: [{ id: 'poste-de-la-direction', retiree: false }], certificat: { expire: '2026-12-24', jours: 71 },
    chaines: intactes, adresses: { vues: [], bloquees: [], finies: [] }, secrets: [secret('s2', 'La clé du paiement en ligne', { expireLe: '2027-09-04', rotationJours: null, echeance: '2027-09-04', jours: 325, etat: 'a_jour' })],
  });
  const chargee: Retouche = (d) => {
    const c = calme(d), masque = d.role === 'technique';
    return {
      ...c, heures: c.heures.map((h, k) => ({ ...h, codesFaux: FAUX.get(k) ?? 0 })), motsDePasseFaux: 4, freines: 2,
      aRegarder: [
        code({ id: 'c1', qui: masque ? null : 'Mehdi Gharbi', adresse: masque ? 'm…@exemple.tn' : 'mehdi+essai@exemple.tn', appareil: { type: 'navigateur', nouveau: true } }),
        code({ id: 'c2', qui: 'Nour Ayari', adresse: 'nour@exemple.tn', role: 'support', console: true, resolu: true, erreurs: 3, appareil: { type: 'telephone', nouveau: false } }),
        code({ id: 'a1', sorte: 'attente', qui: masque ? null : 'Karim Hamdi', adresse: masque ? 'k…@exemple.tn' : 'karim.hamdi.comptabilite@exemple.tn', resolu: null, erreurs: 7, jusquAu: dans(0.25), connu: true }),
        code({ id: 'a2', sorte: 'attente', adresse: masque ? 'a…@exemple.tn' : 'admin@exemple.tn', resolu: null, erreurs: 5, jusquAu: ilYA(2), connu: false }),
      ],
      secrets: [secret('s1', 'La clé du relais d\'e-mails', {}), ...(c.secrets ?? [])],
      cles: [{ id: 'poste-de-la-direction', retiree: false }, { id: 'ancien-poste-2026-10-05', retiree: true }, { id: 'ancien-poste-2026-10-12', retiree: true }],
      equipe: [...c.equipe, membre('Nour Ayari', 'support', { codesFaux: 3, secours: 1, sessions: 2, appareils: [{ nom: 'Chrome sur Mac', type: 'navigateur' }, { nom: 'Safari sur iPhone', type: 'telephone' }] }), membre('Hédi', 'support', { methode: null, appareils: [], sessions: 0, derniere: null, secours: 0 })],
      adresses: {
        vues: [{ ...vue('192.0.2.4', 214, 96), bloquee: { id: 'b1', jusquAu: dans(6.5) } }, vue('192.0.2.5', 12, 3), vue('192.0.2.6', 2, 0), vue('2001:db8:4200:8a1:0:ff:fe21:12', 1, 0), vue('192.0.2.8', 1, 0), vue('192.0.2.9', 0, 1)],
        bloquees: [{ id: 'b1', adresse: '192.0.2.4', le: ilYA(1), jusquAu: dans(6.5), motif: 'Des centaines de mots de passe faux dans l\'heure, sur des comptes qui n\'existent pas', par: 'Anis Trabelsi' }],
        finies: [{ adresse: '198.51.100.2', le: ilYA(50), fin: ilYA(48), levee: true }],
      },
      chaines: { ...intactes, etat: 'casse', nCassees: 1, cassees: [{ sorte: 'serie', quoi: 'contenu', rang: 38, motif: 'modifiee', le: ilYA(0.5), entreprise: client(d) }], jours: intactes.jours.map((j, k) => (k === 29 ? { ...j, etat: 'casse' } : j)) },
    };
  };
  const enCours = (d: Securite): Securite => { const c = chargee(d); return { ...c, chaines: { ...(c.chaines ?? intactes), demande: { id: 'd1', demandeeLe: ilYA(0.05), par: 'Anis Trabelsi', toutes: true, entreprise: null, total: 1480, faites: 592, pieces: 15_204, cassees: 0, commencee: true, nouvelleLe: ilYA(0.01), finieLe: null, arretee: false } } }; };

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

  it('ce qui attend quelqu\'un, le plus grave d\'abord ; le premier seul porte le bouton principal, et chaque geste mène où il dit', async () => {
    const p = await ouvrir(), regards = p.locator('[data-regard]');
    expect(net(await p.locator('.c-vs-etat').innerText())).toBe('4 choses à regarder Une chaîne d\'empreintes cassée, un mot de passe peut-être connu d\'un autre, un secret à renouveler, une connexion à confirmer.');
    expect(await textes(p, '[data-regard]')).toEqual([
      'Une chaîne d\'empreintes est cassée Une chaîne cassée est un incident : ne rien réparer, ne rien effacer. Ouvre l\'incident, sa fiche réflexe dit quoi faire. Urgent Vue aujourd\'hui, 10:50 Ouvrir l\'incident',
      'Mehdi Gharbi : 6 codes faux de suite, après un bon mot de passe Personne n\'est entré : le code a tenu. Si ce n\'était pas cette personne, quelqu\'un connaît son mot de passe : qu\'elle le change vite. Urgent Aujourd\'hui, 08:20 Un navigateur, appareil jamais vu Voir le compte',
      'La clé du relais d\'e-mails : à renouveler dans 12 jours les invitations, les codes et les relances le serveur, dans env-serveur Noter son renouvellement…',
      'Nour Ayari : connexion réussie après 3 codes faux La connexion a fini par aboutir : sans doute cette personne. Demande-lui de te le confirmer de vive voix. Support, à la console Aujourd\'hui, 08:20 Un téléphone Voir l\'équipe',
    ]);
    expect(await p.locator('.c-se .c-btn-principal').allInnerTexts().then((l) => l.map(net))).toEqual(['Ouvrir l\'incident']);
    expect(await regards.locator('a').evaluateAll((l) => l.map((e) => e.getAttribute('href')))).toEqual(['#/service/incidents?ouvrir=empreinte', '#/clients?vue=comptes&q=mehdi%2Bessai%40exemple.tn', '#/equipe']);
    // Un secret se note d'ici, sur lui.
    await cliquer(regards.getByRole('button', { name: 'Noter son renouvellement…', exact: true }));
    await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(/^Noter son renouvellement La clé du relais d'e-mails /);
    await quitter(p);
    // Le compte : la liste des comptes s'ouvre sur son adresse, entière.
    await cliquer(regards.getByRole('link', { name: 'Voir le compte', exact: true }));
    await expect.poll(() => p.locator('.c-recherche input, input[type="search"]').evaluateAll((l) => l.map((e) => (e as HTMLInputElement).value))).toContain('mehdi+essai@exemple.tn');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('un jour calme : rien à regarder, et la page tient en moins de deux écrans', async () => {
    const p = await ouvrir({ retouche: calme });
    expect(net(await p.locator('.c-vs-etat').innerText())).toBe('Rien à regarder 367 connexions en vingt-quatre heures ; empreintes intactes, relues aujourd\'hui, 10:50.'.replace('367', String(HEURES.reduce((a, b) => a + b, 0))));
    expect([await p.locator('.c-se-regards').count(), await p.locator('.c-se .c-btn-principal').count()]).toEqual([0, 0]);
    expect(net(await entree(p).locator('.c-se-rien').innerText())).toBe('Aucune adresse refusée ni freinée, aucun compte en attente.');
    expect(net(await chaine(p).locator('.c-en-tete').innerText())).toBe('Les pièces scellées Tout est intact');
    expect(await p.evaluate(() => document.documentElement.scrollHeight)).toBeLessThan(1300);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('les connexions, heure par heure : un code faux se voit en rouge en haut de sa barre, même seul ; la légende ne montre que ce qu\'il y a', async () => {
    const p = await ouvrir(), barres = entree(p).locator('.c-baton');
    expect(net(await entree(p).locator('.c-se-legende').innerText())).toBe(`${HEURES.reduce((a, b) => a + b, 0)} connexions réussies 9 codes faux 4 comptes sont restés sur un mot de passe faux.`);
    expect(await barres.count()).toBe(24);
    const rouges = await barres.evaluateAll((l) => l.flatMap((b, k) => [...b.querySelectorAll('i')].map((i) => { const r = i.getBoundingClientRect(), t = (i.parentElement ?? i).getBoundingClientRect(); return { k, haut: Math.round(r.height), enHaut: Math.abs(r.top - t.top) < 1, rouge: getComputedStyle(i).backgroundColor }; })));
    // À trois heures, personne n'est entré : ses deux codes faux font une barre à eux seuls.
    expect(rouges.map((r) => [r.k, r.haut >= 3 || r.k === 3 && r.haut > 0, r.enHaut])).toEqual([[3, true, true], [10, true, true], [20, true, true]]);
    // Une couleur à elles, et la même dans la légende.
    expect(await entree(p).locator('.c-se-legende b').evaluateAll((l) => l.map((b) => getComputedStyle(b, '::before').backgroundColor))).toEqual([await barres.nth(12).locator('> span').evaluate((e) => getComputedStyle(e).backgroundColor), rouges[0]?.rouge]);
    // La plus haute barre remplit le cadre ; son heure, sous la souris, dit les deux nombres.
    const cadre = await entree(p).locator('.c-batons').boundingBox(), haute = await barres.nth(10).locator('> span').boundingBox();
    expect(Math.round((haute?.height ?? 0) / (cadre?.height ?? 1) * 100)).toBeGreaterThan(95);
    await barres.nth(10).hover();
    await expect.poll(() => entree(p).locator('.c-bulle').innerText().then(net).catch(() => '')).toBe('22:00 Réussies 44 Codes faux 1');
    await fermer(p);
    const calmement = await ouvrir({ retouche: calme });
    expect(await entree(calmement).locator('.c-se-legende b').evaluateAll((l) => l.map((b) => [(b.textContent ?? ''), getComputedStyle(b, '::before').content !== 'none']))).toEqual([[expect.stringMatching(/connexions réussies$/), true], ['Aucun code faux', false]]);
    expect(erreurs).toEqual([]);
    await fermer(calmement);
  }, 60_000);

  it('qui se fait refuser : ce qui est fermé, l\'adresse qui frappe fort, ce qui attend, le reste ; six lignes, les autres d\'un geste', async () => {
    let vues: Vue[] | null = null;
    const p = await ouvrir({ retouche: (d) => { const c = chargee(d); return vues && c.adresses ? { ...c, adresses: { ...c.adresses, vues } } : c; } }), lignes = p.locator('[data-passage]');
    expect(await textes(p, '[data-passage]')).toEqual([
      '192.0.2.4 Bloquée jusqu\'à 17:50 Par Anis Trabelsi, aujourd\'hui, 10:20 « Des centaines de mots de passe faux dans l\'heure, sur des comptes qui n\'existent pas » Débloquer…',
      '192.0.2.5 Refusée 12 fois, freinée 3 fois Dernière fois : aujourd\'hui, 09:20 Bloquer…',
      '192.0.2.9 Freinée une fois Dernière fois : aujourd\'hui, 09:20 Bloquer…',
      'Karim Hamdi karim.hamdi.comptabilite@exemple.tn 7 mots de passe faux, en attente jusqu\'à 11:35 Aujourd\'hui, 08:20 Lever l\'attente…',
      'admin@exemple.tn 5 essais, et aucun compte à cette adresse Aujourd\'hui, 08:20',
      '192.0.2.6 Refusée 2 fois Dernière fois : aujourd\'hui, 09:20 Bloquer…',
    ]);
    await cliquer(entree(p).getByRole('button', { name: 'Voir les 2 autres', exact: true }));
    await expect.poll(() => lignes.count()).toBe(8);
    expect(net(await lignes.last().innerText())).toMatch(/^192\.0\.2\.8 Refusée une fois /);
    await cliquer(entree(p).getByRole('button', { name: 'En montrer moins', exact: true }));
    await expect.poll(() => lignes.count()).toBe(6);
    expect(net(await entree(p).locator('.c-se-finies').innerText())).toBe('Blocages finis cette semaine : 198.51.100.2 (débloquée le 12 oct., 11:20).');
    // Chaque geste ouvre sa fenêtre, sur la bonne ligne ; celui de l'en-tête la laisse vide.
    for (const [bouton, attendu] of [['Bloquer l\'adresse 192.0.2.6', /^Bloquer une adresse 192\.0\.2\.6 /], ['Débloquer l\'adresse 192.0.2.4', /^Débloquer l'adresse 192\.0\.2\.4 /], ['Lever l\'attente…', /^Lever l'attente de ce compte Karim Hamdi /], ['Bloquer une adresse…', /^Bloquer une adresse L'adresse internet /]] as const) {
      await cliquer(entree(p).getByRole('button', { name: bouton, exact: true }));
      await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(attendu);
      await quitter(p);
    }
    // Une seule de plus se montre, plutôt qu'un bouton pour elle.
    vues = [vue('192.0.2.5', 12, 3), vue('192.0.2.6', 2, 0), vue('192.0.2.7', 1, 0), vue('192.0.2.8', 1, 0)];
    await p.reload();
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBe(7);
    expect(await entree(p).locator('.c-vs-suite').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('les pièces scellées : trente jours en cases, et où ça casse ; une relecture demandée prend la place de son geste et dit où elle en est', async () => {
    const p = await ouvrir(), casse = chaine(p).locator('.c-se-cassee');
    expect(net(await chaine(p).locator('.c-en-tete').innerText())).toBe('Les pièces scellées Une chaîne cassée');
    expect(await chaine(p).locator('.c-case').evaluateAll((l) => l.map((e) => [...e.classList].find((c) => c.startsWith('c-ton-'))?.slice(6)))).toEqual(Array.from({ length: 30 }, (_, k) => (k === 29 ? 'grave' : k === 11 ? 'nonmesure' : 'bon')));
    await chaine(p).locator('.c-case').nth(29).hover();
    await expect.poll(() => chaine(p).locator('.c-bulle').innerText().then(net).catch(() => '')).toMatch(/30\/09 Une chaîne cassée$/i);
    expect(net(await casse.innerText())).toBe('E-0012 · Menuiserie Abdelmoumen et fils Les factures d\'une série Au maillon 38 : pièce modifiée Vue aujourd\'hui, 10:50 Relire');
    expect(await casse.locator('a').getAttribute('href')).toBe('#/clients/00000000-0000-7000-8000-000000000001');
    await cliquer(casse.getByRole('button', { name: 'Relire les chaînes de Menuiserie Abdelmoumen et fils', exact: true }));
    await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(/^Relire maintenant E-0012 · Menuiserie Abdelmoumen et fils /);
    await quitter(p);
    await fermer(p);
    const q = await ouvrir({ retouche: enCours });
    expect(net(await chaine(q).locator('[data-relecture]').innerText())).toMatch(/^Relecture demandée par Anis Trabelsi aujourd'hui, 11:17, sur toutes les entreprises\. 592 sur 1 480 chaînes relues, 15 204 pièces jusqu'ici\.$/);
    const jauge = chaine(q).getByRole('progressbar');
    expect([await jauge.getAttribute('aria-valuenow'), await jauge.getAttribute('aria-valuemax'), await jauge.evaluate((e) => Math.round(((e.firstElementChild?.getBoundingClientRect().width ?? 0) / e.getBoundingClientRect().width) * 100))]).toEqual(['592', '1480', 40]);
    expect(net(await chaine(q).locator('.c-vs-suite').innerText())).toBe('Une relecture est en cours : la suivante se demande quand elle est finie. Ce que la relecture vérifie');
    expect(await chaine(q).locator('.c-se-cassee button').isDisabled()).toBe(true);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('les secrets, le plus pressé d\'abord : où il vit, quand il a été renouvelé, son échéance ; neuf se montrent, au-delà on déplie', async () => {
    const plusieurs = (n: number): Secret[] => Array.from({ length: n }, (_, k) => secret(`s${k}`, `Clé numéro ${k + 1}`, { etat: 'a_jour', jours: 200, echeance: '2027-05-02' }));
    let secrets: Secret[] | null = null;
    const p = await ouvrir({ retouche: (d) => ({ ...chargee(d), ...(secrets ? { secrets } : {}) }) }), lignes = p.locator('.c-se-secret');
    expect(await textes(p, '.c-se-secret')).toEqual([
      'La clé du relais d\'e-mails les invitations, les codes et les relances le serveur, dans env-serveur Renouvelé le 26/10/2025 À renouveler dans 12 jours À renouveler tous les 365 jours',
      'La clé du paiement en ligne les invitations, les codes et les relances le serveur, dans env-serveur Renouvelé le 26/10/2025 À jour, encore 325 jours Expire le 04/09/2027',
    ]);
    await cliquer(p.locator('.c-se-secrets').getByRole('button', { name: 'Noter un secret…', exact: true }));
    await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(/^Noter un secret N'écris jamais la valeur d'un secret/);
    await quitter(p);
    await cliquer(lignes.last().getByRole('button', { name: 'Gestes sur La clé du paiement en ligne', exact: true }));
    await cliquer(p.locator('.c-menu-liste button', { hasText: 'Ne plus le suivre' }));
    await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(/^Ne plus suivre ce secret La clé du paiement en ligne /);
    await quitter(p);
    secrets = plusieurs(9);
    await p.reload();
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBe(9);
    expect(await p.locator('.c-se-secrets > .c-vs-suite').count()).toBe(0);
    secrets = plusieurs(11);
    await p.reload();
    await expect.poll(() => lignes.count(), { timeout: 15_000 }).toBe(8);
    await cliquer(p.locator('.c-se-secrets').getByRole('button', { name: 'Voir les 3 autres', exact: true }));
    await expect.poll(() => lignes.count()).toBe(11);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('l\'équipe, une ligne par personne : ce qui manque se voit en rouge ; et ce qui garde la porte, à côté', async () => {
    const p = await ouvrir();
    expect(await textes(p, '.c-se-membre')).toEqual([
      'Abderrahmane Ben Mustapha Direction Code par application Une session ouverte Un appareil : Chrome sur Mac Aujourd\'hui, 10:20 10 codes de secours',
      'Anis Trabelsi Technique Code par application Une session ouverte Un appareil : Chrome sur Mac Aujourd\'hui, 10:20 10 codes de secours',
      'Nour Ayari Support Code par application 3 codes faux en 24 heures 2 sessions ouvertes 2 appareils : Chrome sur Mac, Safari sur iPhone Aujourd\'hui, 10:20 Un seul code de secours',
      'Hédi Support Pas encore de code : la console lui reste fermée. Aucune session ouverte Aucun appareil reconnu Jamais Plus aucun code de secours',
    ]);
    const normal = await p.locator('.c-se-membre p > span').first().evaluate((e) => getComputedStyle(e).color);
    const rouges = await p.locator('.c-se-membre .c-se-mal').evaluateAll((l) => l.map((e) => [(e.textContent ?? ''), getComputedStyle(e).color]));
    expect(rouges.map(([t]) => net(t ?? ''))).toEqual(['3 codes faux en 24 heures', 'Un seul code de secours', 'Pas encore de code : la console lui reste fermée.', 'Plus aucun code de secours']);
    expect(new Set(rouges.map(([, c]) => c)).size).toBe(1);
    expect(rouges[0]?.[1]).not.toBe(normal);
    expect(net(await p.locator('.c-se-certificat').innerText())).toBe('Le certificat https En règle Jusqu\'au 24/12/2026, encore 71 jours. Il se renouvelle tout seul un mois avant.');
    expect(net(await p.locator('.c-se-cles').innerText())).toBe('Qui peut commander le serveur poste-de-la-direction Une commande n\'est exécutée que signée par une de ces clés ; elle vaut deux minutes, et une seule fois. 2 clés retirées : ancien-poste-2026-10-05, ancien-poste-2026-10-12');
    expect(await p.locator('.c-se-regles-liste > li b').allInnerTexts().then((l) => l.map(net))).toEqual(['Un mot de passe ou un code faux', 'Les pages sans connexion', 'Les codes par SMS', 'Les clés de l\'API', 'Un appareil reconnu', 'Une session']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('la technique : aucun nom de client, aucun lien vers une page qui lui est fermée, et à qui le dire', async () => {
    const p = await ouvrir({ role: 'technique' });
    expect(await textes(p, '[data-regard="code"]')).toEqual(['m…@exemple.tn : 6 codes faux de suite, après un bon mot de passe Personne n\'est entré : le code a tenu. Quelqu\'un connaît peut-être ce mot de passe : dis-le à la direction, elle seule voit de qui il s\'agit. Urgent Aujourd\'hui, 08:20 Un navigateur, appareil jamais vu']);
    expect(net(await chaine(p).locator('.c-se-cassee').innerText())).toBe('Une entreprise Les factures d\'une série Au maillon 38 : pièce modifiée Vue aujourd\'hui, 10:50');
    expect(await p.locator('.c-se :is(section, aside) a').evaluateAll((l) => l.filter((e) => !e.closest('nav')).map((e) => e.getAttribute('href')))).toEqual(['#/service/incidents?ouvrir=empreinte']);
    // Ce qu'elle peut faire, elle le fait d'ici : bloquer, débloquer, lever, relire tout, noter un secret.
    for (const nom of ['Bloquer une adresse…', 'Débloquer l\'adresse 192.0.2.4', 'Lever l\'attente…', 'Relire maintenant…', 'Noter un secret…']) expect([nom, await p.locator('.c-se').getByRole('button', { name: nom, exact: true }).count()]).toEqual([nom, 1]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('au téléphone, l\'onglet où l\'on est se voit en entier, même quand le nombre des alertes arrive et élargit la rangée', async () => {
    for (const largeur of [390, 360]) {
      const p = await ouvrir({ largeur, doigt: true, retouche: (d) => ({ ...chargee(d), alertesEnCours: { n: 12, graves: 3, cles: [], premiere: null } }) });
      await expect.poll(() => p.locator('.c-sv-onglets .c-onglet-n').innerText().then(net).catch(() => '')).toMatch(/^\d+$/);
      await expect.poll(() => p.locator('.c-sv-onglets').evaluate((r) => { const a = r.querySelector('[aria-current="page"]')?.getBoundingClientRect(), z = r.getBoundingClientRect(); return [r.scrollWidth > r.clientWidth, !!a && a.left >= z.left - 1 && a.right <= z.right + 1]; })).toEqual([true, true]);
      await fermer(p);
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('la sécurité en entier, de 1 440 à 320 points, tout déplié, pour les deux rôles : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mauvais: string[] = [];
    for (const [largeur, role] of [[1440, 'direction'], [1366, 'technique'], [1280, 'direction'], [1200, 'direction'], [1181, 'technique'], [1024, 'direction'], [861, 'direction'], [768, 'technique'], [701, 'direction'], [600, 'direction'], [390, 'direction'], [360, 'technique'], [320, 'direction']] as const) {
      const p = await ouvrir({ largeur, role, doigt: largeur <= 1024, retouche: enCours });
      await cliquer(entree(p).getByRole('button', { name: 'Voir les 2 autres', exact: true }));
      await cliquer(chaine(p).getByRole('button', { name: 'Ce que la relecture vérifie', exact: true }));
      await expect.poll(async () => [await p.locator('[data-passage]').count(), await p.locator('.c-se-verifie').count()]).toEqual([8, 1]);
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
        for (const l of document.querySelectorAll('.c-se .c-sv-entete-titre, .c-se .c-en-tete, .c-vs-etat, .c-vs-sujet, .c-vs-sujet-texte, .c-vs-sujet-sous, .c-se-legende, .c-se-passage, .c-se-passage-nom, .c-se-passage-dit, .c-se-passage-dit > p, .c-se-cassee, .c-se-secret, .c-se-secret > p, .c-se-membre, .c-se-membre > p, .c-se-verifie dl > div, .c-se .c-au-carte, .c-se .c-au-carte-tete, .c-se .c-vs-suite')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Un nom, une adresse, un secret se lisent au large : jamais une colonne d'un mot.
        for (const n of document.querySelectorAll('.c-se-passage-nom, .c-se-passage-dit, .c-se-secret > p')) { const l = Math.round(n.getBoundingClientRect().width); if (l < (n.closest('.c-se-membre') ? 130 : 150)) f.push(`à l'étroit (${l}) : « ${dit(n)} »`); }
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-se :is(a, button)')) {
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
