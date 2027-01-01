// « Ton compte » (docs/console.md C40 et § 1.390.529 ; web/console/src/ecrans/TonCompte.tsx, Appareils.tsx), dans tous ses états et pour ses trois rôles :
//  - la première phrase dit si tout est en ordre, et sinon ce qui manque ; le geste qui le répare est le seul bouton principal ;
//  - ses appareils : celui-ci d'abord, ce qui est ouvert ailleurs, les autres repliés ; fermer, oublier, avec un motif ;
//  - ce que son rôle ouvre se range sous les noms de son menu ; une réponse qui manque, et la page n'affirme rien ;
//  - un mot de passe changé pour de vrai se lit aussitôt ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche.
// La page est la vraie ; les trois réponses du serveur se retouchent pour choisir l'état. (Les mots, seuls, dans tests/console/ton-compte-en-mots-1390-529.test.ts ; le code et
// le mot de passe refusé, pour de vrai, dans console-compte.test.ts.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import type { Reglage } from '../../web/console/src/avis.ts';
import type { AppareilLu, Compte, SessionLue } from '../../web/console/src/ton-compte.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
// Un trait d'union qui ne se coupe pas (« oublie-le ») se lit comme un autre.
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').replace(/\u2011/g, '-').trim();
const AUJ = '2026-10-14';
type Role = 'direction' | 'support' | 'technique';
type Etat = { compte?: Partial<Compte>; reglage?: Partial<Reglage>; appareils?: AppareilLu[] };

describe('ton compte, dans la console (1.390.529)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-529-'));
  const erreurs: string[] = [];
  const jetons: Record<Role, string> = { direction: '', support: '', technique: '' };
  const NOMS: Record<Role, string> = { direction: 'Abderrahmane Ben Mustapha', support: 'Nour Essai', technique: 'Anis Essai' };

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Une personne de l'équipe et sa session de console.
  let k = 0;
  const equipier = async (role: Role, nom: string) => {
    const email = `s529-${role}-${++k}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de Ton compte');
    const entrer = async (appareil: string) => {
      const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: appareil, type: 'navigateur' } });
      return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    };
    return { entrer, jeton: await entrer('Essai') };
  };

  // ── Les trois réponses, retouchées ───────────────────────────────────────────────────────────────────────
  const session = (id: string, heure: string, geste: string, celleCi = false): SessionLue => ({ id, ouverteLe: `${AUJ}T${heure}:00Z`, derniereActivite: `${AUJ}T${geste}:00Z`, expireLe: `${AUJ}T22:00:00Z`, celleCi });
  const appareil = (id: string, nom: string, premierVu: string, dernierVu: string, plus: Partial<AppareilLu> = {}): AppareilLu => ({ id, nom, type: 'navigateur', premierVu: `${premierVu}T08:00:00Z`, dernierVu: `${dernierVu}T13:02:00Z`, reconnuJusquAu: null, oublieLe: null, sessions: [], ...plus });
  const ICI = appareil('a1', 'Chrome sur Mac', '2026-09-01', AUJ, { sessions: [session('s1', '08:10', '10:20', true)] });
  const AILLEURS = appareil('a2', 'Safari sur iPhone', '2026-10-13', AUJ, { type: 'telephone', sessions: [session('s2', '09:30', '09:58')] });
  const WINDOWS = appareil('a3', 'Chrome sur Windows', '2026-08-20', '2026-10-09'), FIREFOX = appareil('a4', 'Firefox sur Windows', '2026-10-02', '2026-10-02');
  const OUBLIE = appareil('a5', 'Edge sur Windows', '2026-07-01', '2026-07-20', { oublieLe: '2026-08-03T09:00:00Z' });
  const TOUS = [AILLEURS, ICI, WINDOWS, FIREFOX, OUBLIE];
  const GESTES: Compte['gestes'] = [
    { le: `${AUJ}T09:12:00Z`, geste: 'clients.appel', motif: 'pas de réponse', entreprise: 'Café Le Patio' }, { le: '2026-10-13T15:40:00Z', geste: 'equipe.mes_codes_secours', motif: 'refaits depuis Ton compte', entreprise: null }];
  const COMPTE: Partial<Compte> = { aujourdhui: AUJ, depuis: '2026-09-01T08:00:00Z', secours: 10, code: 'application', telephone: null, motDePasseChange: true, motDePasseLe: '2026-10-13T12:02:00Z', gestes: GESTES };
  const REGLAGE: Partial<Reglage> = { relais: true, verifiee: true, adresse: 'nour@exemple.tn', client: true, confie: false, nouveau: true };

  type Envoi = { chemin: string; corps: Record<string, unknown> };
  const ouvrir = async (o: { role?: Role; largeur?: number; doigt?: boolean; etat?: Etat; panne?: (quoi: 'compte' | 'avis' | 'appareils') => boolean; vrai?: string } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    const role = o.role ?? 'support', etat = o.etat ?? {}, envois: Envoi[] = [];
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, o.vrai ?? jetons[role]);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    const poser = (quoi: 'compte' | 'avis' | 'appareils', chemin: RegExp, faire: (r: object) => object) => p.route(chemin, async (r) => {
      if (r.request().method() !== 'GET') { await r.continue(); return; }
      if (o.panne?.(quoi)) { await r.fulfill({ status: 500, contentType: 'application/json', body: '{"motif":"La base ne répond pas."}' }); return; }
      const reponse = await r.fetch();
      await r.fulfill({ response: reponse, json: faire(await reponse.json() as object) });
    });
    if (!o.vrai) {
      await poser('compte', /\/v1\/console\/moi\/compte$/, (d) => ({ ...d, ...COMPTE, ...etat.compte }));
      await poser('avis', /\/v1\/console\/avis$/, (d) => ({ ...d, reglage: { ...REGLAGE, ...etat.reglage } }));
      await poser('appareils', /\/v1\/console\/equipe\/[0-9a-f-]{36}\/appareils$/, (d) => ({ ...d, aujourdhui: AUJ, appareils: etat.appareils ?? TOUS }));
      // Un geste part d'ici sans toucher la base : ce qui compte est ce que l'écran envoie.
      await p.route(/\/v1\/console\/equipe\/(sessions|appareils)\/[a-z0-9]+\/(fermer|oublier)$/, async (r) => {
        envois.push({ chemin: new URL(r.request().url()).pathname, corps: r.request().postDataJSON() as Record<string, unknown> }); await r.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' });
      });
    }
    await p.goto(`${serveur.adresse}/console/#/equipe${role === 'direction' ? '?vue=moi' : ''}`);
    await p.locator('.c-cp h1').waitFor({ timeout: 20_000 });
    return { p, envois, etat };
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const textes = (p: Page, s: string) => p.locator(s).allInnerTexts().then((l) => l.map(net));
  const dit = (p: Page, s: string) => p.locator(s).innerText().then(net);
  const fenetre = (p: Page) => p.getByRole('dialog');
  const principaux = (p: Page) => textes(p, '.c-cp .c-btn-principal');

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    for (const role of ['direction', 'support', 'technique'] as const) jetons[role] = (await equipier(role, NOMS[role])).jeton;
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('tout est en ordre : comment on entre, ses appareils, ce qui prévient ; à côté, qui l\'on est et ses derniers gestes', async () => {
    const { p } = await ouvrir();
    await expect.poll(() => dit(p, '.c-vs-etat').catch(() => '')).toBe('Tout est en ordre');
    expect([await p.locator('.c-vs-etat .c-au-ou-bon').count(), await principaux(p)]).toEqual([1, []]);
    expect(await textes(p, '.c-cp-entrer li')).toEqual(['Mot de passe Changé hier, 13:02. Changer…', 'Code du téléphone Donné par ton application d\'authentification. Changer…', 'Codes de secours Dix codes, aucun n\'a servi. Refaire…']);
    expect(await dit(p, '.c-cp-note')).toBe('Téléphone perdu ? Un code de secours te fait entrer. S\'il n\'en reste aucun, la direction t\'ouvre un accès d\'urgence.');
    // Un mot se lit sur le bouton ; son nom entier, pour qui ne voit pas la ligne.
    for (const nom of ['Changer mon mot de passe…', 'Changer de code…', 'Refaire mes codes de secours…']) expect(await p.getByRole('button', { name: nom, exact: true }).count(), nom).toBe(1);
    await p.locator('.c-cp-appareils li').first().waitFor();
    expect(await textes(p, '.c-cp-appareils li')).toEqual(['Chrome sur Mac Ici, en ce moment Ouvert aujourd\'hui, 09:10 Connu depuis le 1er sept. L\'oublier…',
      'Safari sur iPhone Ouvert aussi Ouvert aujourd\'hui, 10:30 Connu depuis hier Dernier geste à 10:58 Fermer la session… L\'oublier…', 'Chrome sur Windows Vu le 9 oct., 14:02 Connu depuis le 20 août L\'oublier…']);
    expect(await textes(p, '.c-cp-avis li')).toEqual(['Un client attend ta réponse Deux minutes après son message, si tu ne l\'as pas vu dans ta cloche. Une fois par attente.', 'On te confie quelque chose Une demande de client, ou une ligne d\'« Aujourd\'hui ».']);
    expect(await p.locator('.c-cp-avis input').evaluateAll((l) => l.map((x) => [(x as HTMLInputElement).checked, (x as HTMLInputElement).disabled]))).toEqual([[true, false], [false, false]]);
    expect(await dit(p, '.c-cp-toi dl')).toBe('Ton rôle Support Dans l\'équipe depuis Le 1er sept.');
    expect(await textes(p, '.c-cp-gestes li')).toEqual(['Appel noté 10:12 Café Le Patio', 'Ses codes de secours refaits hier « refaits depuis Ton compte »']);
    expect(await p.locator('.c-cp-gestes a').getAttribute('href')).toMatch(/^#\/journal\?qui=[0-9a-f-]{36}$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('ce qui manque se dit en tête, et le geste qui le répare est le seul bouton principal', async () => {
    const voir = async (etat: Etat) => {
      const { p } = await ouvrir({ etat });
      await p.locator('.c-vs-etat').waitFor();
      const r = [await dit(p, '.c-vs-etat'), await p.locator('.c-vs-etat .c-au-ou-attend').count(), await principaux(p), await p.locator('.c-cp-entrer .c-au-icone-attend').count()];
      await fermer(p);
      return r;
    };
    const adresse = 'Ton adresse e-mail n\'est pas vérifiée Aucun e-mail ne peut te prévenir.', secours = 'Refais-les : sans eux, un téléphone perdu te laisse dehors.';
    expect(await voir({ reglage: { verifiee: false } })).toEqual([adresse, 1, ['Vérifier mon adresse…'], 0]);
    expect(await voir({ compte: { secours: 2 } })).toEqual([`Il ne te reste que 2 codes de secours ${secours}`, 1, ['Refaire…'], 1]);
    // Les deux à la fois : ce qui peut laisser dehors d'abord, et un seul bouton principal.
    expect(await voir({ compte: { secours: 0 }, reglage: { verifiee: false } })).toEqual([`Il ne te reste aucun code de secours ${secours}`, 1, ['Refaire…'], 1]);
    // Une adresse à vérifier : les cases attendent, et la phrase dit pourquoi.
    const { p } = await ouvrir({ etat: { reglage: { verifiee: false } } });
    await p.locator('.c-cp-avis li').first().waitFor();
    expect([await p.locator('.c-cp-avis input:disabled').count(), await p.locator('.c-cp-avis input').count()]).toEqual([2, 2]);
    expect(await dit(p, '.c-cp-avis .c-en-tete p')).toBe('La cloche, en haut de chaque page, dit tout. Pour qu\'un e-mail puisse partir aussi, vérifie d\'abord ton adresse nour@exemple.tn : un code y arrive, tu le tapes ici.');
    await fermer(p);
    // Ce serveur n'envoie pas d'e-mail : rien à vérifier, et rien ne manque.
    const { p: q } = await ouvrir({ etat: { reglage: { verifiee: false, relais: false } } });
    await expect.poll(() => dit(q, '.c-vs-etat').catch(() => '')).toBe('Tout est en ordre');
    expect(await q.locator('.c-cp-verifier').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 120_000);

  it('une réponse manque : la page n\'affirme pas que tout est en ordre ; réessayer la ramène, sans emporter le reste', async () => {
    let coupe: string | null = 'avis';
    const { p } = await ouvrir({ panne: (quoi) => quoi === coupe });
    const avis = p.locator('.c-cp-avis');
    await avis.locator('.c-alerte').waitFor();
    expect(net(await avis.locator('.c-alerte').innerText())).toContain('Le serveur a rencontré une erreur');
    expect([await p.locator('.c-vs-etat').count(), await p.locator('.c-cp-entrer li').count(), await avis.locator('li').count()]).toEqual([0, 3, 0]);
    coupe = null;
    await cliquer(avis.getByRole('button', { name: 'Réessayer' }));
    await expect.poll(() => dit(p, '.c-vs-etat').catch(() => '')).toBe('Tout est en ordre');
    expect(await avis.locator('li').count()).toBe(2);
    await fermer(p);
    // Ses appareils seuls manquent : le reste se lit, et l'état aussi (il ne dépend pas d'eux).
    coupe = 'appareils';
    const { p: q } = await ouvrir({ panne: (quoi) => quoi === coupe });
    await q.locator('.c-cp-appareils .c-alerte').waitFor();
    await expect.poll(() => dit(q, '.c-vs-etat').catch(() => '')).toBe('Tout est en ordre');
    coupe = null;
    await cliquer(q.locator('.c-cp-appareils').getByRole('button', { name: 'Réessayer' }));
    await expect.poll(() => q.locator('.c-cp-appareils li').count()).toBe(3);
    await fermer(q);
    // Son compte lui-même : la page le dit, et n'invente rien.
    coupe = 'compte';
    const { p: r } = await ouvrir({ panne: (quoi) => quoi === coupe });
    await r.locator('.c-cp .c-alerte').waitFor();
    expect([await r.locator('.c-vs-etat').count(), await r.locator('.c-cp .c-en-bloc').count(), await r.locator('.c-cp .c-au-carte').count()]).toEqual([0, 0, 0]);
    coupe = null;
    await cliquer(r.getByRole('button', { name: 'Réessayer' }));
    await expect.poll(() => dit(r, '.c-vs-etat').catch(() => '')).toBe('Tout est en ordre');
    expect(erreurs).toEqual([]);
    await fermer(r);
  }, 90_000);

  it('ses appareils : trois, puis les autres d\'un clic ; un de plus ne se cache pas ; un oublié n\'a plus de geste', async () => {
    const { p } = await ouvrir();
    const noms = () => textes(p, '.c-cp-appareils li b');
    await expect.poll(noms).toEqual(['Chrome sur Mac', 'Safari sur iPhone', 'Chrome sur Windows']);
    await cliquer(p.getByRole('button', { name: 'Voir les 2 autres', exact: true }));
    await expect.poll(noms).toEqual(['Chrome sur Mac', 'Safari sur iPhone', 'Chrome sur Windows', 'Firefox sur Windows', 'Edge sur Windows']);
    expect(net(await p.locator('.c-cp-appareils li').last().innerText())).toBe('Edge sur Windows Oublié le 3 août, 10:00');
    expect(await p.locator('.c-cp-appareils li').last().locator('button').count()).toBe(0);
    await cliquer(p.getByRole('button', { name: 'En voir moins', exact: true }));
    await expect.poll(async () => (await noms()).length).toBe(3);
    await fermer(p);
    const { p: q } = await ouvrir({ etat: { appareils: [ICI, AILLEURS, WINDOWS, FIREFOX] } });
    await expect.poll(() => q.locator('.c-cp-appareils li').count()).toBe(4);
    expect(await q.locator('.c-cp-appareils .c-vs-suite').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 60_000);

  it('fermer une session ouverte ailleurs, oublier un appareil : le motif part avec le geste et la liste suit ; le sien, et l\'on sort', async () => {
    const etat: Etat = { appareils: [ICI, AILLEURS, WINDOWS] };
    const { p, envois } = await ouvrir({ etat }), f = fenetre(p);
    await cliquer(p.getByRole('button', { name: 'Fermer la session…', exact: true }));
    await f.waitFor();
    expect(net(await f.locator('h2').innerText())).toBe('Safari sur iPhone : fermer une session');
    // La fenêtre parle à la personne : ni son nom sous le titre, ni « la personne ».
    expect(await f.locator('.c-dialogue-sous').count()).toBe(0);
    expect(await textes(p, '[role="dialog"] .c-al-ce-qui-va li')).toEqual(['Cette session se ferme à l\'instant : il faudra ton mot de passe et un code pour en ouvrir une autre.', 'Ton rôle ne change pas.']);
    await cliquer(f.getByRole('button', { name: 'Fermer la session', exact: true }));
    await expect.poll(() => f.getByLabel('Motif').getAttribute('aria-invalid')).toBe('true');
    expect(envois).toEqual([]);
    etat.appareils = [ICI, { ...AILLEURS, sessions: [] }, WINDOWS];
    await f.getByLabel('Motif').fill('téléphone prêté');
    await cliquer(f.getByRole('button', { name: 'Fermer la session', exact: true }));
    await expect.poll(() => dit(p, '#c-toast')).toBe('Safari sur iPhone : une session est fermée.');
    await expect.poll(() => p.getByRole('button', { name: 'Fermer la session…' }).count()).toBe(0);
    expect([await f.count(), await p.locator('.c-cp-appareils [data-etat="ouvert"]').count()]).toEqual([0, 0]);

    etat.appareils = [ICI, { ...AILLEURS, sessions: [] }, { ...WINDOWS, oublieLe: `${AUJ}T10:00:00Z` }];
    await cliquer(p.getByRole('button', { name: 'Oublier Chrome sur Windows…', exact: true }));
    await f.waitFor();
    const oubli = ['L\'appareil est oublié : toutes ses sessions se ferment, dans la console comme dans l\'application.', 'S\'il revient, il repart de zéro : l\'adresse, le mot de passe et le code du téléphone.', 'Ton rôle ne change pas.'];
    expect(await textes(p, '[role="dialog"] .c-al-ce-qui-va li')).toEqual(oubli);
    await f.getByLabel('Motif').fill('je ne le reconnais pas');
    await cliquer(f.getByRole('button', { name: 'Oublier l\'appareil', exact: true }));
    await expect.poll(() => textes(p, '.c-cp-appareils [data-etat="oublie"] b')).toEqual(['Chrome sur Windows']);
    expect(envois).toEqual([{ chemin: '/v1/console/equipe/sessions/s2/fermer', corps: { motif: 'téléphone prêté' } }, { chemin: '/v1/console/equipe/appareils/a3/oublier', corps: { motif: 'je ne le reconnais pas' } }]);

    // Celui d'où l'on est : la fenêtre prévient qu'on sort ; sa session tombe avec lui, et l'entrée dit pourquoi.
    await cliquer(p.getByRole('button', { name: 'Oublier Chrome sur Mac…', exact: true }));
    await f.waitFor();
    expect(await textes(p, '[role="dialog"] .c-al-ce-qui-va li')).toEqual(['Tu es dessus en ce moment : tu sors de la console tout de suite.', ...oubli]);
    await f.getByLabel('Motif').fill('poste rendu');
    await cliquer(f.getByRole('button', { name: 'Oublier l\'appareil', exact: true }));
    await expect.poll(() => p.locator('body').innerText().then(net)).toContain('Ta session est fermée : reconnecte-toi.');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('ce que son rôle ouvre : ses familles sous les noms de son menu, chacune s\'ouvre sur ses gestes ; la direction ouvre tout', async () => {
    for (const role of ['support', 'technique'] as const) {
      const { p } = await ouvrir({ role }), carte = p.locator('.c-cp-role');
      await carte.locator('details').first().waitFor();
      const menu = await textes(p, '.c-nav .c-rubrique-nom > span:not(.c-nav-compte)'), familles = await textes(p, '.c-cp-role summary b');
      // Les réglages n'ont pas d'entrée dans le menu de la technique, qui n'en lit que les adresses de la console.
      expect(familles.filter((f) => !menu.includes(f)), role).toEqual(role === 'technique' ? ['Réglages'] : []);
      expect(familles[0]).toBe('Aujourd\'hui');
      const premiere = carte.locator('details').first(), n = await premiere.locator('li').count();
      expect(net(await premiere.locator('summary').innerText())).toBe(`Aujourd'hui ${n} geste${n > 1 ? 's' : ''}`);
      expect(await premiere.locator('li').first().isVisible()).toBe(false);
      await premiere.locator('summary').click();
      await expect.poll(() => premiere.locator('li').first().isVisible()).toBe(true);
      expect(net(await premiere.locator('small').first().innerText())).toBe(role === 'support' ? 'Tes lignes : les clients' : 'Tes lignes : le service');
      // Le lien du journal ne va qu'à qui peut le lire, et l'équipe n'est pas à eux.
      expect([await p.locator('.c-cp-gestes a').count(), await p.locator('.c-cp a[href="#/equipe"]').count()]).toEqual([role === 'support' ? 1 : 0, 0]);
      await fermer(p);
    }
    const { p } = await ouvrir({ role: 'direction' });
    await p.locator('.c-cp-role').waitFor();
    expect(await dit(p, '.c-cp-role')).toBe('Ce que ton rôle ouvre Toute la console. C\'est la direction qui donne et qui change les rôles.');
    expect(await dit(p, '.c-cp-note')).toBe('Téléphone perdu ? Un code de secours te fait entrer. S\'il n\'en reste aucun, une autre personne de la direction t\'ouvre un accès d\'urgence.');
    await p.locator('.c-cp-avis li').first().waitFor();
    expect((await textes(p, '.c-cp-avis li b'))).toEqual(['Un client attend ta réponse', 'On te confie quelque chose', 'Un client s\'inscrit, ou choisit son offre']);
    await cliquer(p.locator('.c-cp-vers a'));
    await p.locator('h1', { hasText: 'L\'équipe' }).waitFor({ timeout: 15_000 });
    await fermer(p);
    // Rien au journal : la carte dit ce qui s'y écrira, sans lien vers une liste vide.
    const { p: q } = await ouvrir({ etat: { compte: { gestes: [] } } });
    await q.locator('.c-cp-gestes').waitFor();
    expect(await dit(q, '.c-cp-gestes')).toBe('Tes derniers gestes Aucun pour l\'instant : chacun s\'écrira ici et au journal, avec son motif.');
    expect(erreurs).toEqual([]);
    await fermer(q);
  }, 120_000);

  it('changer son mot de passe pour de vrai : la page le dit aussitôt, ce qui était ouvert ailleurs se ferme, et le geste s\'ajoute à ses derniers', async () => {
    const salma = await equipier('support', 'Salma Essai');
    await salma.entrer('Ailleurs');
    const { p } = await ouvrir({ vrai: salma.jeton }), f = fenetre(p), ligne = () => dit(p, '[data-quoi="mdp"] .c-vs-sujet-texte');
    await expect.poll(() => ligne().catch(() => '')).toMatch(/^Mot de passe Le même depuis ton inscription, /);
    expect(await p.locator('.c-cp-gestes li').count()).toBe(0);
    await expect.poll(() => textes(p, '.c-cp-appareils li p:first-child')).toEqual(['Essai Ici, en ce moment', 'Ailleurs Ouvert aussi']);
    await cliquer(p.getByRole('button', { name: 'Changer mon mot de passe…' }));
    await f.getByLabel('Ton mot de passe actuel').fill(MDP);
    await f.getByLabel('Le nouveau').fill('Un-autre-bon-mot-de-passe');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => dit(p, '#c-toast'), { timeout: 10_000 }).toBe('Ton mot de passe est changé ; ton autre session de la console est fermée');
    await expect.poll(() => textes(p, '.c-cp-appareils li p:first-child')).toEqual(['Essai Ici, en ce moment', 'Ailleurs']);
    await expect.poll(ligne).toMatch(/^Mot de passe Changé (aujourd'hui|hier), \d\d:\d\d\.$/);
    await expect.poll(() => textes(p, '.c-cp-gestes li b')).toEqual(['Son mot de passe changé']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('depuis l\'équipe, la direction ferme pour de vrai la session d\'un membre : la fenêtre le nomme et parle de lui ; les siens lui parlent à elle', async () => {
    const meriem = (await equipier('support', 'Meriem Essai')).jeton;
    const { p } = await ouvrir({ role: 'direction', vrai: jetons.direction }), f = fenetre(p);
    await p.goto(`${serveur.adresse}/console/#/equipe`);
    const acces = (nom: string) => p.locator('.c-eq-acces li', { hasText: nom }).locator('.c-lien-bouton').first();
    await cliquer(acces('Meriem Essai'));
    await f.locator('.c-eq-appareils > li').first().waitFor();
    expect([net(await f.locator('h2').innerText()), net(await f.locator('.c-dialogue-sous').innerText())]).toEqual(['Ses appareils et ses sessions', 'Meriem Essai']);
    expect(net(await f.locator('.c-eq-appareils > li').innerText())).toMatch(/^Essai Navigateur · reconnu jusqu'au .* Vu la première fois le .* Oublier cet appareil… Une session ouverte Ouverte le .* Fermer la session…$/);
    await cliquer(f.getByRole('button', { name: 'Fermer la session…', exact: true }));
    await expect.poll(() => f.locator('h2').innerText().then(net)).toBe('Essai : fermer une session');
    expect([net(await f.locator('.c-dialogue-sous').innerText()), await textes(p, '[role="dialog"] .c-al-ce-qui-va li')]).toEqual(['Meriem Essai', [
      'Cette session se ferme à l\'instant : la personne repasse par la connexion, le code du téléphone compris.', 'Elle reste dans l\'équipe, avec son rôle.']]);
    await f.getByLabel('Motif').fill('poste partagé');
    await cliquer(f.getByRole('button', { name: 'Fermer la session', exact: true }));
    // La liste revient, relue : plus aucune session, et la sienne ne vaut plus.
    await expect.poll(() => f.locator('.c-eq-appareils > li').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain('Aucune session ouverte sur cet appareil');
    expect((await api('GET', '/console/moi/compte', meriem)).statut).toBe(401);
    await cliquer(f.getByRole('button', { name: 'Fermer', exact: true }).last());
    await cliquer(acces(NOMS.direction));
    await expect.poll(() => f.locator('h2').innerText().then(net).catch(() => '')).toBe('Mes appareils et mes sessions');
    await cliquer(f.getByRole('button', { name: 'Fermer la session…', exact: true }).first());
    await expect.poll(() => textes(p, '[role="dialog"] .c-al-ce-qui-va li')).toEqual(['Tu es dessus en ce moment : tu sors de la console tout de suite.',
      'Cette session se ferme à l\'instant : il faudra ton mot de passe et un code pour en ouvrir une autre.', 'Ton rôle ne change pas.']);
    expect(await f.locator('.c-dialogue-sous').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('ton compte en entier, de 1 440 à 320 points, tout déplié, pour les trois rôles : rien ne déborde, ne se coupe ni ne se recouvre, et chaque geste se touche', async () => {
    const LONG = 'abderrahmane.benmustapha.comptabilite@groupe-essai-du-grand-tunis.tn', mauvais: string[] = [];
    const etat: Etat = {
      compte: { secours: 1, code: 'sms', telephone: '+216 •• ••• 412', email: LONG, nom: NOMS.direction, gestes: [{ ...(GESTES[0] as Compte['gestes'][0]), entreprise: 'Société Méditerranéenne de Distribution et de Négoce Alimentaire' }, { ...(GESTES[1] as Compte['gestes'][0]), motif: `le détail est sur https://docs.google.com/document/d/${'aBcDeFgHiJ'.repeat(5)}` }] },
      reglage: { verifiee: false, adresse: LONG },
      appareils: [{ ...ICI, sessions: [...ICI.sessions, session('s9', '07:00', '07:45')] }, { ...AILLEURS, nom: 'Samsung Internet sur Android' }, { ...WINDOWS, nom: 'Application de bureau sur Windows' }, FIREFOX, OUBLIE] };
    for (const [largeur, role] of [[1440, 'direction'], [1366, 'support'], [1280, 'technique'], [1200, 'direction'], [1181, 'support'], [1024, 'direction'], [861, 'support'], [768, 'direction'], [701, 'support'], [600, 'direction'], [390, 'direction'], [360, 'support'], [320, 'direction']] as const) {
      const { p } = await ouvrir({ largeur, role, doigt: largeur <= 1024, etat });
      await cliquer(p.getByRole('button', { name: 'Voir les 2 autres', exact: true }));
      await expect.poll(() => p.locator('.c-cp-appareils li').count()).toBe(5);
      await p.locator('.c-cp-avis li').first().waitFor();
      await p.evaluate(() => { for (const d of document.querySelectorAll<HTMLDetailsElement>('.c-cp-role details')) d.open = true; });
      // Une flèche qui tourne encore dépasse de sa case.
      await expect.poll(() => p.evaluate(() => document.getAnimations().every((x) => x.playState !== 'running'))).toBe(true);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-cp .c-sv-entete-titre, .c-cp .c-en-tete, .c-vs-etat, .c-cp .c-vs-sujet, .c-cp .c-vs-sujet-texte, .c-cp .c-vs-sujet-texte > p, .c-cp-qui, .c-cp-toi dl > div, .c-cp-role summary, .c-cp-gestes li, .c-cp-gestes li > p, .c-au-carte-tete')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Les trois listes commencent au même endroit, leurs gestes finissent au même endroit, et rien ne se lit dans une colonne d'un mot.
        for (const s of ['.c-cp .c-vs-sujet > .c-vs-sujet-texte', '.c-cp .c-vs-sujet > :is(.c-btn, .c-lien-bouton)']) {
          const x = new Set([...document.querySelectorAll(s)].map((e) => Math.round(s.endsWith('texte') ? e.getBoundingClientRect().left : e.getBoundingClientRect().right)));
          if (x.size > 1) f.push(`${s} en escalier : ${[...x].join(', ')}`);
        }
        for (const n of document.querySelectorAll('.c-cp .c-vs-sujet-texte')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 140) f.push(`à l'étroit (${l}) : « ${dit(n)} »`); }
        // (1.390.530) « Voir les 2 autres » garde la hauteur de sa ligne, même quand le doigt a ses 44 points.
        for (const n of document.querySelectorAll('.c-cp-appareils > .c-vs-suite')) { const h = Math.round(n.getBoundingClientRect().height); if (h > 40) f.push(`une ligne écartée (${h}) : « ${dit(n)} »`); }
        // Le geste d'une session ne pousse pas les lignes de son appareil.
        for (const n of document.querySelectorAll('.c-cp-session')) { const h = Math.round(n.getBoundingClientRect().height), lignes = new Set(mots(n).map((r) => Math.round(r.top / 8))).size; if (h > lignes * 21 + 4) f.push(`une session écartée (${h}) : « ${dit(n)} »`); }
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-cp :is(a, button, summary, label)')) if (e.offsetParent && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        return f;
      }, largeur <= 860);
      mauvais.push(...fautes.map((x) => `à ${largeur} (${role}) : ${x}`));
      await fermer(p);
    }
    expect(mauvais).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
