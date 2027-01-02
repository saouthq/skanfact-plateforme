// La cloche de la console et la barre du bas (1.390.479 ; docs/console.md ; ecrans/Cloche.tsx, Cadre.tsx, TonCompte.tsx), à la souris et au doigt :
//   - un client écrit : la cloche le compte, le titre de l'onglet aussi ; l'ouvrir éteint le nombre, ce qui est nouveau garde sa marque ; l'avis mène à sa conversation ;
//   - ce qu'on me confie s'y lit, et mène à « À moi » ; Échap, un clic à côté la referment ; elle ne pousse rien ;
//   - « Ce qui te prévient » : chacun coche ; une adresse jamais vérifiée se vérifie ici, par le code reçu ;
//   - au téléphone, quatre pages sous le pouce selon le rôle, et « Plus » ouvre tout le menu ; aucun mot coupé, rien de caché derrière ; une seule cloche.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import type { Courriel } from '../../serveur/courriel.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('la cloche et la barre du bas', () => {
  let navigateur: Browser;
  // Le premier prépare, sans relais (sinon chaque connexion demanderait le code reçu par e-mail) ; le second sert les pages, avec un relais qui garde ce qui part.
  let atelier: Awaited<ReturnType<typeof demarrer>>, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-cloche-'));
  const erreurs: string[] = [], partis: Courriel[] = [];
  const k = Date.now().toString(36), jour = aujourdhuiATunis(), appareil = { nom: 'Poste', type: 'navigateur' };
  type Membre = { id: string; nom: string; email: string; jeton: string };
  type Client = { id: string; nom: string; jeton: string };
  let direction: Membre, support: Membre, technique: Membre, neuve: Membre, rang = 0;

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${atelier.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const inscrire = async (email: string, nom: string) => {
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    return String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  };
  const membre = async (prenom: string, role: 'direction' | 'support' | 'technique', verifiee = true): Promise<Membre> => {
    const email = `cloche-${prenom.toLowerCase()}-${k}@exemple.tn`, nom = `${prenom} C${k}`, appli = await inscrire(email, nom);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', appli, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const id = String((await admin.query('update socle.utilisateur set adresse_verifiee_le = $2 where email = $1 returning id', [email, verifiee ? new Date() : null])).rows[0]?.id);
    await ajouterALEquipe(admin, email, role, 'essai de la cloche à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
    return { id, nom, email, jeton: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const client = async (nom: string): Promise<Client> => {
    const jeton = await inscrire(`cloche-client${++rang}-${k}@exemple.tn`, `Proprio ${nom}`);
    return { id: String((await api('POST', '/entreprises', jeton, { raisonSociale: `${nom} ${k}` })).corps.id), nom: `${nom} ${k}`, jeton };
  };
  const ecrit = async (c: Client, sujet: string) => {
    expect((await api('POST', `/entreprises/${c.id}/support`, c.jeton, { sujet, texte: 'Bonjour, voilà ce qui m\'arrive.' })).statut).toBeLessThan(300);
    return String((await admin.query('select id from plateforme.demande_support where entreprise = $1 and sujet = $2', [c.id, sujet])).rows[0]?.id);
  };
  const ouvrir = async (o: { qui: Membre; largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; avant?: (p: Page) => Promise<void> }) => {
    const largeur = o.largeur ?? 1440, doigt = largeur <= 860;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 780 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(doigt ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [o.qui.jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await o.avant?.(p);
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/'}`);
    await p.locator('.c-cloche-bouton').waitFor({ timeout: 20_000 });
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const cloche = (p: Page) => p.locator('.c-cloche-bouton'), liste = (p: Page) => p.locator('.c-cloche-liste');
  const nombre = (p: Page) => cloche(p).locator('b').innerText({ timeout: 300 }).then(net).catch(() => '');
  const avis = (p: Page, nom: string) => liste(p).locator('li > a', { hasText: nom });
  // Revenir au premier plan relit la cloche, comme à chaque minute.
  const relire = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  const toast = (p: Page) => p.locator('#c-toast').innerText().then(net).catch(() => '');
  const hash = (p: Page) => p.evaluate(() => location.hash);

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    const c = { ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 3_600_000 };
    atelier = await demarrer(c);
    serveur = await demarrer({ ...c, alertesMs: 700 }, { courriel: { envoyer: async (x) => { partis.push(x); } } });
    navigateur = await chromium.launch();
    // (1.390.480) La base est partagée : un autre essai avance l'horloge et y laisse un client qui écrit « dans six minutes », que la cloche comptait avant le nôtre
    // (vu rouge sur GitHub). Ce qui est daté de plus tard que maintenant se remet à tout à l'heure, avant que l'équipe n'arrive. (Un message ne se réécrit pas : déclencheurs
    // suspendus, comme dans tests/support.)
    await admin.query(`begin; set local session_replication_role = replica; update plateforme.message_support set ecrit_le = now() - interval '1 hour' where ecrit_le > now(); commit`);
    direction = await membre('Skander', 'direction'); support = await membre('Wided', 'support'); technique = await membre('Anis', 'technique'); neuve = await membre('Lina', 'support', false);
  }, 240_000);
  afterAll(async () => {
    const equipe = [direction, support, technique, neuve].filter(Boolean).map((m) => m.id);
    await admin.query('delete from plateforme.console_tache where confiee_a = any($1) or confiee_par = any($1)', [equipe]);
    await admin.query('update plateforme.equipe set actif = false, retire_le = now() where utilisateur = any($1)', [equipe]);
    await navigateur?.close(); await serveur?.arreter(); await atelier?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('un client écrit : la cloche et l\'onglet le comptent ; l\'ouvrir éteint le nombre, garde la marque, ne pousse rien ; l\'avis mène à sa conversation', async () => {
    const p = await ouvrir({ qui: support }), c = await client('Café Cloche'), sujet = `La caisse n'imprime plus ${k}`;
    expect([await cloche(p).getAttribute('aria-label').then((x) => net(x ?? '')), await p.title()]).toEqual(['Ta cloche : rien de nouveau', 'Console de SkanFact']);
    const demande = await ecrit(c, sujet);
    await relire(p);
    await expect.poll(() => nombre(p), { timeout: 10_000 }).toBe('1');
    expect([await cloche(p).getAttribute('aria-label').then((x) => net(x ?? '')), await p.title()]).toEqual(['Ta cloche : une nouvelle chose', '(1) Console de SkanFact']);
    const place = () => p.locator('.c-page').evaluate((x) => { const b = x.getBoundingClientRect(); return [b.left, b.top, b.width].map(Math.round).join(' '); });
    const avant = await place();
    await cliquer(cloche(p));
    await avis(p, c.nom).waitFor();
    expect([await nombre(p), await p.title(), await place()]).toEqual(['', 'Console de SkanFact', avant]);
    expect(net(await avis(p, c.nom).innerText())).toMatch(new RegExp(`^${c.nom} Attend ta réponse : « La caisse n'imprime plus ${k} ». Proprio Café Cloche À l'instant|^${c.nom} Attend ta réponse`));
    expect(await avis(p, c.nom).getAttribute('data-neuf')).toBe('');
    // Elle tient dans l'écran, et sous la barre du haut.
    expect(await liste(p).evaluate((x) => { const b = x.getBoundingClientRect(); return b.left >= 0 && b.right <= document.documentElement.clientWidth && b.bottom <= innerHeight && b.top >= 50; })).toBe(true);
    // Échap la referme et rend le curseur à la cloche ; rouverte, ce qu'on a vu n'est plus nouveau. Un clic à côté la referme aussi.
    await p.keyboard.press('Escape');
    await expect.poll(() => liste(p).count()).toBe(0);
    expect(await cloche(p).evaluate((x) => x === document.activeElement)).toBe(true);
    await expect.poll(async () => { await cliquer(cloche(p)); const n = await avis(p, c.nom).getAttribute('data-neuf'); await p.mouse.click(700, 860); return n; }, { timeout: 10_000 }).toBeNull();
    await expect.poll(() => liste(p).count()).toBe(0);
    await cliquer(cloche(p));
    await cliquer(avis(p, c.nom));
    await expect.poll(() => hash(p)).toBe(`#/support?demande=${demande}`);
    expect(await liste(p).count()).toBe(0);
    await expect.poll(() => p.locator('#sp-fil-titre').innerText().catch(() => ''), { timeout: 15_000 }).toBe(sujet);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('ce qu\'on me confie : une demande, une ligne d\'« Aujourd\'hui » ; la ligne mène à « À moi »', async () => {
    const a = await client('Studio Cloche'), b = await client('Spa Cloche'), d = await ecrit(a, `Changer mon logo ${k}`);
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 2 where entreprise = $1', [b.id, jour]);
    const lignes = (await api('GET', '/console/accueil?frais=1', direction.jeton)).corps.decider as { repere: string; entreprise?: { id: string } }[];
    const repere = String(lignes.find((l) => l.entreprise?.id === b.id)?.repere);
    expect((await api('POST', '/console/taches/confier', direction.jeton, { repere, membre: support.id, motif: 'Wided le connaît' })).statut).toBe(200);
    expect((await api('POST', `/console/support/demandes/${d}/suivre`, direction.jeton, { membre: support.id, motif: 'Wided le connaît' })).statut).toBe(200);
    const p = await ouvrir({ qui: support });
    await cliquer(cloche(p));
    expect(net(await avis(p, a.nom).locator('small').innerText())).toBe(`Proprio Studio Cloche · confiée par ${direction.nom}`);
    expect(net(await avis(p, b.nom).locator('.c-cloche-texte > span').innerText())).toBe(`${direction.nom} te l'a confié.`);
    await cliquer(avis(p, b.nom));
    await expect.poll(() => hash(p)).toBe('#/?pour=moi');
    await expect.poll(() => p.locator('.c-pilules [aria-pressed="true"]').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^À moi/);
    await p.getByText(b.nom, { exact: true }).first().waitFor();
    // Un autre filtre, puis le même avis : il y ramène encore (l'adresse suit le filtre).
    await cliquer(p.locator('.c-pilules .c-pilule', { hasText: 'Tout' }));
    expect(await hash(p)).toBe('#/');
    await cliquer(cloche(p));
    await cliquer(avis(p, b.nom));
    await expect.poll(() => p.locator('.c-pilules [aria-pressed="true"]').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^À moi/);
    expect(await hash(p)).toBe('#/?pour=moi');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('derrière un autre onglet, la console relit sa cloche et son titre dit le nombre ; une heure sans geste, elle s\'arrête, sans ramener à l\'entrée', async () => {
    const p = await ouvrir({ qui: support, hash: '#/support', avant: async (x) => { await x.clock.install(); } }), lues: string[] = [];
    p.on('request', (r) => { if (r.url().endsWith('/console/avis')) lues.push(r.headers()['x-console-auto'] ?? '0'); });
    await cliquer(cloche(p)); await p.keyboard.press('Escape');
    await expect.poll(() => p.title()).toBe('Console de SkanFact');
    await p.evaluate(() => { Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' }); });
    await ecrit(await client('Garage Cloche'), `Une question ${k}`);
    await p.clock.runFor(62_000);
    await expect.poll(() => p.title(), { timeout: 10_000 }).toBe('(1) Console de SkanFact');
    // Elle se relit seule, et le dit au serveur : la session n'en est pas prolongée. Au bout d'une heure, plus rien.
    lues.length = 0;
    await p.clock.fastForward(20 * 60_000);
    await expect.poll(() => lues.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(new Set(lues)).toEqual(new Set(['1']));
    await p.clock.fastForward(45 * 60_000);
    await p.waitForTimeout(300);
    lues.length = 0;
    await p.clock.runFor(5 * 60_000);
    await p.waitForTimeout(300);
    expect(lues).toEqual([]);
    // Sa session finie, une relecture ne ramène pas à l'entrée : ce qu'on y écrivait reste là.
    await admin.query('update plateforme.session_console set expire_le = now() - interval \'1 minute\' where utilisateur = $1', [support.id]);
    const refus = p.waitForResponse((r) => r.url().endsWith('/console/avis') && r.status() === 401);
    await p.mouse.move(400, 500); await p.mouse.move(420, 520);
    await p.clock.runFor(61_000);
    await refus;
    await p.waitForTimeout(300);
    expect(await cloche(p).count()).toBe(1);
    await admin.query('update plateforme.session_console set expire_le = now() + interval \'8 hours\' where utilisateur = $1', [support.id]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('personne ne regarde : l\'e-mail part tout seul, et ne dit ni le client ni ce qu\'il a écrit', async () => {
    const olfa = await membre('Olfa', 'support'), c = await client('Traiteur Cloche'), d = await ecrit(c, `Une facture en double ${k}`);
    // Écrit il y a trois minutes, et Olfa est dans l'équipe depuis une heure.
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query('update plateforme.message_support set ecrit_le = ecrit_le - interval \'3 minutes\' where demande = $1', [d]);
    await admin.query('update plateforme.equipe set ajoute_le = ajoute_le - interval \'1 hour\' where utilisateur = $1', [olfa.id]);
    await admin.query('commit');
    const a = () => partis.filter((x) => x.a === olfa.email);
    await expect.poll(() => a().length, { timeout: 20_000 }).toBeGreaterThan(0);
    expect(a()[0]?.objet).toMatch(/^Console SkanFact : (un client attend|\d+ clients attendent) ta réponse$/);
    for (const x of a()) for (const secret of [c.nom, 'Proprio', 'double']) expect(`${x.objet} ${x.texte}`).not.toContain(secret);
    await admin.query('update plateforme.equipe set actif = false, retire_le = now() where utilisateur = $1', [olfa.id]);
  }, 60_000);

  it('« Ce qui te prévient » : chacun coche ce qui le concerne, et c\'est gardé ; une adresse jamais vérifiée se vérifie ici, par le code reçu', async () => {
    const cases = (p: Page) => p.locator('.c-cp-avis label b').allInnerTexts().then((l) => l.map(net));
    const p = await ouvrir({ qui: direction });
    await cliquer(cloche(p));
    await cliquer(liste(p).getByRole('link', { name: 'Ce qui te prévient' }));
    await p.locator('.c-cp-avis').waitFor({ timeout: 15_000 });
    expect([await hash(p), await cases(p)]).toEqual(['#/equipe?vue=moi', ['Un client attend ta réponse', 'On te confie quelque chose', 'Un client s\'inscrit, ou choisit son offre']]);
    expect(net(await p.locator('.c-cp-avis .c-en-tete p').innerText())).toContain(`Pour ce que tu coches, un e-mail part aussi à ${direction.email}.`);
    const nouveau = p.getByRole('checkbox', { name: /^Un client s'inscrit/ });
    expect(await nouveau.isChecked()).toBe(false);
    await nouveau.click();
    await expect.poll(() => toast(p)).toBe('C\'est noté : un e-mail te préviendra.');
    // La case le montre tout de suite, sans attendre que la page se relise.
    expect(await nouveau.isChecked()).toBe(true);
    await p.reload();
    await expect.poll(() => nouveau.isChecked(), { timeout: 15_000 }).toBe(true);
    await fermer(p);
    // La technique ne répond pas aux clients : elle ne coche que ce qu'on lui confie.
    const t = await ouvrir({ qui: technique, hash: '#/equipe' });
    await t.locator('.c-cp-avis').waitFor({ timeout: 15_000 });
    expect(await cases(t)).toEqual(['On te confie quelque chose']);
    await fermer(t);

    const n = await ouvrir({ qui: neuve, hash: '#/equipe' }), carte = n.locator('.c-cp-avis'), fenetre = n.getByRole('dialog');
    await expect.poll(() => carte.locator('.c-en-tete p').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain(`vérifie d'abord ton adresse ${neuve.email}`);
    expect(await carte.locator('input:not([disabled])').count()).toBe(0);
    partis.length = 0;
    await cliquer(carte.getByRole('button', { name: 'Vérifier mon adresse…' }));
    const champ = fenetre.getByLabel('Le code reçu');
    await champ.waitFor();
    expect(await champ.evaluate((x) => x === document.activeElement)).toBe(true);
    const code = /\b\d{6}\b/.exec(partis.find((x) => x.a === neuve.email)?.texte ?? '')?.[0] ?? '';
    expect(code).toHaveLength(6);
    await champ.fill(code === '000000' ? '000001' : '000000');
    await n.keyboard.press('Enter');
    await expect.poll(() => fenetre.locator('[role="alert"], .c-alerte').last().innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Ce code ne correspond pas.');
    await expect.poll(() => champ.getAttribute('aria-invalid')).toBe('true');
    // Un nouveau code : l'ancien ne vaut plus ici.
    await cliquer(fenetre.getByRole('button', { name: 'Renvoyer un code' }));
    await expect.poll(() => partis.filter((x) => x.a === neuve.email).length, { timeout: 10_000 }).toBe(2);
    await expect.poll(() => champ.inputValue()).toBe('');
    await champ.fill(/\b\d{6}\b/.exec(partis.filter((x) => x.a === neuve.email).at(-1)?.texte ?? '')?.[0] ?? '');
    await n.keyboard.press('Enter');
    await expect.poll(() => fenetre.count(), { timeout: 10_000 }).toBe(0);
    expect(await toast(n)).toBe('Ton adresse est vérifiée : ce que tu coches te préviendra aussi par e-mail.');
    await expect.poll(async () => [await carte.locator('input:not([disabled])').count(), await carte.locator('.c-btn').count()]).toEqual([2, 0]);
    expect(erreurs).toEqual([]);
    await fermer(n);
  }, 120_000);

  it('au téléphone, quatre pages sous le pouce selon le rôle, et « Plus » pour tout le menu ; aucun mot n\'est coupé, rien ne se cache derrière la barre', async () => {
    const mots = (p: Page) => p.locator('.c-bas > * > span:first-of-type').allInnerTexts().then((l) => l.map(net));
    // De quoi remplir la cloche de la direction, et sa liste de clients.
    for (let i = 1; i <= 6; i++) await client(`Café du Bas ${i}`);
    expect((await api('GET', '/console/entreprises?frais=1', direction.jeton)).statut).toBe(200);
    for (const [qui, dits] of [[direction, ['Aujourd\'hui', 'Clients', 'Support', 'Service', 'Plus']], [support, ['Aujourd\'hui', 'Clients', 'Support', 'Abonnements', 'Plus']], [technique, ['Aujourd\'hui', 'Service', 'Versions', 'Ton compte', 'Plus']]] as const) {
      const p = await ouvrir({ qui, largeur: 320 });
      expect(await mots(p)).toEqual(dits);
      const mesures = await p.locator('.c-bas > *').evaluateAll((l) => l.map((x) => {
        const b = x.getBoundingClientRect(), s = x.querySelector('span'), r = document.createRange();
        if (s) r.selectNodeContents(s);
        const m = r.getBoundingClientRect();
        return { doigt: b.height >= 44 && b.width >= 44, entier: m.left >= b.left - 0.5 && m.right <= b.right + 0.5, dedans: b.left >= 0 && b.right <= document.documentElement.clientWidth && b.bottom <= innerHeight + 0.5 };
      }));
      expect(mesures.every((m) => m.doigt && m.entier && m.dedans), JSON.stringify(mesures)).toBe(true);
      await fermer(p);
    }
    const p = await ouvrir({ qui: direction, largeur: 390 }), ici = () => p.locator('.c-bas [aria-current="true"]').innerText().then(net).catch(() => '');
    // Le nombre d'une rubrique suit son mot : « Aujourd'hui 7 ».
    expect(await ici()).toMatch(/^Aujourd'hui/);
    await cliquer(p.locator('.c-bas a', { hasText: 'Clients' }));
    await expect.poll(() => hash(p)).toBe('#/clients');
    await expect.poll(ici).toMatch(/^Clients/);
    // Au bout de la page, la dernière ligne est au-dessus de la barre.
    await expect.poll(() => p.locator('.c-table-clients tbody tr, .c-cl-carte').count(), { timeout: 15_000 }).toBeGreaterThan(0);
    await p.evaluate(() => { scrollTo(0, document.documentElement.scrollHeight); });
    const cache = await p.evaluate(() => {
      const barre = document.querySelector('.c-bas')?.getBoundingClientRect().top ?? 0, bas = [...document.querySelectorAll('.c-principal *')].filter((x) => x.childElementCount === 0 && (x.textContent ?? '').trim() !== '' && (x as HTMLElement).offsetParent !== null).map((x) => x.getBoundingClientRect().bottom);
      return Math.max(...bas) - barre;
    });
    expect(cache).toBeLessThanOrEqual(0);
    // « Plus » ouvre le menu entier, au-dessus de la barre ; une page de la barre le referme.
    const plus = p.locator('.c-menu-tel');
    await cliquer(plus);
    await expect.poll(() => plus.getAttribute('aria-expanded')).toBe('true');
    expect(await p.locator('.c-nav').isVisible()).toBe(true);
    expect((await p.locator('.c-nav').innerText()).replace(/\s+/g, ' ')).toMatch(/Argent.*Versions et modules.*Équipe et journal.*Réglages/);
    // La page où l'on est déjà le referme aussi : on y revient, sans la chercher sous le menu.
    await cliquer(p.locator('.c-bas a', { hasText: 'Clients' }));
    await expect.poll(() => plus.getAttribute('aria-expanded')).toBe('false');
    await cliquer(plus);
    await cliquer(p.locator('.c-bas a', { hasText: 'Support' }));
    await expect.poll(() => plus.getAttribute('aria-expanded')).toBe('false');
    await expect.poll(() => hash(p)).toMatch(/^#\/support/);
    expect(await p.locator('.c-nav').isVisible()).toBe(false);
    // Une seule cloche, dans la barre du haut ; ouverte, elle tient entre les deux barres.
    expect(await p.locator('.c-cloche').count()).toBe(1);
    await p.setViewportSize({ width: 390, height: 460 });
    await cliquer(cloche(p));
    await liste(p).locator('li').nth(3).waitFor({ state: 'attached' });
    expect(await liste(p).evaluate((x) => { const b = x.getBoundingClientRect(), bas = document.querySelector('.c-bas')?.getBoundingClientRect().top ?? 0, haut = document.querySelector('.c-cote')?.getBoundingClientRect().bottom ?? 0; return b.left >= 0 && b.right <= document.documentElement.clientWidth && b.bottom <= bas && b.top >= haut - 1; })).toBe(true);
    await p.setViewportSize({ width: 1200, height: 800 });
    await expect.poll(() => p.locator('.c-haut .c-cloche').count()).toBe(1);
    expect([await p.locator('.c-cloche').count(), await p.locator('.c-bas').isVisible()]).toEqual([1, false]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('au téléphone, l\'état du service se lit après l\'accueil sans pousser la page', async () => {
    // Avec le mot seul, puis avec sa suite (la version, depuis quand) : la place est la même, et elle attendait déjà.
    for (const version of [null, 'a1b2c3d4e5f60718']) {
      let lacher: () => void = () => undefined;
      const tenue = new Promise<void>((ok) => { lacher = ok; });
      const p = await ouvrir({ qui: direction, largeur: 390, avant: (x) => x.route(/\/console\/pouls$/, async (r) => {
        await tenue;
        const q = await r.fetch();
        await r.fulfill({ response: q, json: { ...await q.json() as object, version } });
      }) });
      const titre = () => p.locator('.c-page h1').evaluate((x) => Math.round(x.getBoundingClientRect().top));
      await p.locator('.c-page h1').waitFor({ timeout: 15_000 });
      expect(await p.locator('.c-pouls-dit').count()).toBe(0);
      const avant = await titre();
      lacher();
      await p.locator('.c-pouls-dit').waitFor();
      expect([await p.locator('.c-pouls-dit small', { hasText: 'a1b2c3d' }).count(), await titre()]).toEqual([version ? 1 : 0, avant]);
      await p.unrouteAll({ behavior: 'ignoreErrors' });
      await fermer(p);
    }
  }, 60_000);

  it('au téléphone, la loupe fait venir la recherche sur l\'accueil, sans déplacer la page', async () => {
    const p = await ouvrir({ qui: direction, largeur: 390 }), recherche = p.locator('.c-haut .c-ch input'), titre = () => p.locator('.c-page h1').evaluate((x) => Math.round(x.getBoundingClientRect().top));
    await p.locator('.c-page h1').waitFor({ timeout: 15_000 });
    expect(await recherche.isVisible()).toBe(false);
    const avant = await titre();
    await cliquer(p.locator('.c-chercher-tel'));
    await expect.poll(() => recherche.evaluate((x) => x === document.activeElement).catch(() => false)).toBe(true);
    expect(await titre()).toBe(avant);
    await fermer(p);
  }, 60_000);

  it('la cloche ouverte, « Ce qui te prévient », sa fenêtre, la barre du bas : en clair et en sombre l\'instrument ne trouve rien, tout vient du catalogue', async () => {
    await admin.query('update socle.utilisateur set adresse_verifiee_le = null where id = $1', [neuve.id]);
    await admin.query('delete from socle.changement_adresse where utilisateur = $1', [neuve.id]);
    await ecrit(await client('Pressing Cloche'), `Mon imprimante ${k}`);
    const ouverte = async (p: Page) => { await cliquer(cloche(p)); await liste(p).locator('li').first().waitFor(); };
    const ecrans: (EcranConsole & { qui: Membre })[] = [
      { nom: 'cloche', hash: '#/', geste: ouverte, qui: support }, { nom: 'cloche-direction', hash: '#/clients', geste: ouverte, qui: direction },
      { nom: 'cloche-compte', hash: '#/equipe?vue=moi', qui: direction }, { nom: 'cloche-adresse', hash: '#/equipe', qui: neuve }];
    // La fenêtre du code : trois demandes par heure au plus ; une seule page l'ouvre par largeur et par thème, la base oublie les demandes entre-temps.
    const fenetre: EcranConsole & { qui: Membre } = { nom: 'cloche-adresse-code', hash: '#/equipe', qui: neuve, geste: async (p) => {
      await admin.query('delete from socle.changement_adresse where utilisateur = $1', [neuve.id]);
      await cliquer(p.locator('.c-cp-avis .c-btn')); await p.getByRole('dialog').waitFor();
    } };
    const tous = [...ecrans, fenetre], quiPour = (e: EcranConsole) => tous.find((x) => x.nom === e.nom)?.qui ?? direction;
    const { faux, vus } = await mesurerLaConsole({ ecrans: tous, telephone: [{ nom: 'cloche-plus', hash: '#/', geste: (p) => cliquer(p.locator('.c-menu-tel')) }], photos: PHOTOS,
      ouvrir: async (e, o) => { const p = await ouvrir({ qui: quiPour(e), hash: e.hash, ...o }); if (e.hash.startsWith('#/equipe')) await p.locator('.c-cp-avis').waitFor({ timeout: 15_000 }); return p; } });
    expect(faux).toEqual([]);
    expect(vus).toBe(tous.length * 4 + 2);
    expect(erreurs).toEqual([]);
  }, 300_000);
});
