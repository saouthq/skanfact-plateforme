// Ce qui est « test » à part, et qui s'est inscrit sans créer d'entreprise (1.390.485 ; docs/console.md ; ecrans/Comptes.tsx, Clients.tsx, Support.tsx, Recherche.tsx),
// à la souris :
//   - « Sans entreprise » : un onglet de Clients et une entrée du menu ; chaque personne avec où elle s'est arrêtée ; le mot qu'on lui écrit est prêt, on le relit, et il
//     part de notre messagerie ou de WhatsApp ;
//   - un compte créé pour essayer se range avec les organisations de test, avec son motif, et se remet ; le support ne range pas ;
//   - les demandes d'une organisation de test n'attendent personne et ne comptent nulle part : un lien au pied de la liste y mène, et elles se lisent encore ;
//   - la recherche du haut mène à une personne inscrite ; en clair, en sombre, au téléphone et en langue factice, l'instrument ne trouve rien.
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
import { elider } from '../../textes/index.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('ce qui est test, et qui n\'a pas d\'entreprise', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-essais-'));
  const erreurs: string[] = [];
  // Un nom de famille à nous dans une base partagée, écrit sans accent : la recherche le retrouve comme on le tape.
  const k = Date.now().toString(36), appareil = { nom: 'Poste', type: 'navigateur' }, F = `Zarrouk${k}`;
  const INES = `Ines ${F}`, WALID = `Walid ${F}`, LINA = `Lina ${F}`, ESSAI = `Essai ${F}`, PRESSING = `Pressing ${k}`;
  let jD = '', jS = '';
  const ids: Record<string, string> = {};

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const email = (nom: string) => `${nom.split(' ')[0]?.toLowerCase()}-${k}@exemple.tn`;
  const inscrire = async (nom: string) => {
    await api('POST', '/inscription', undefined, { email: email(nom), nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email: email(nom), motDePasse: MDP, appareil })).corps.jeton);
    ids[nom] = String((await api('GET', '/moi', jeton)).corps.id);
    return jeton;
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const appli = await inscrire(nom);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', appli, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email(nom), role, 'essai du ménage de la console à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email: email(nom), motDePasse: MDP, appareil });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const ouvrir = async (hash: string, o: { largeur?: number; theme?: 'clair' | 'sombre'; factice?: boolean; qui?: string } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', permissions: ['clipboard-read', 'clipboard-write'], ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [o.qui ?? jD, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${hash}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const LES_MIENS = `#/clients?vue=comptes&q=${encodeURIComponent(F)}`;
  const texte = (p: Page, s: string) => p.locator(s).first().innerText().then(net).catch(() => '');
  const noms = (p: Page) => p.locator('.c-cs-qui b').allInnerTexts().then((l) => l.map(net));
  const ligne = (p: Page, nom: string) => p.locator('.c-cs-ligne').filter({ has: p.getByText(nom, { exact: true }) });
  const ou = (p: Page, nom: string) => ligne(p, nom).locator('.c-cs-ou').innerText().then(net);
  const fenetre = (p: Page) => p.getByRole('dialog');
  const toast = (p: Page) => texte(p, '#c-toast');
  const onglet = (p: Page) => p.locator('.c-lc-onglets [aria-pressed="true"], .c-lc-onglets [aria-selected="true"], .c-lc-onglets [aria-current]').first().innerText().then(net);

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await membre(`Skander S${k}`, 'direction');
    jS = await membre(`Nour S${k}`, 'support');
    const patron = await inscrire(`Olfa Kram${k}`), ent = String((await api('POST', '/entreprises', patron, { raisonSociale: PRESSING })).corps.id);
    // Quatre inscrits, le dernier d'abord : rien commencé, l'exemple ouvert, une invitation, et un compte d'essai.
    await inscrire(INES);
    const walid = await inscrire(WALID);
    expect((await api('POST', '/entreprises-essai', walid, {})).statut).toBe(201);
    await inscrire(LINA);
    await inscrire(ESSAI);
    await admin.query(`update socle.utilisateur set adresse_verifiee_le = now() where id = any($1::uuid[])`, [[INES, WALID, LINA, ESSAI].map((n) => ids[n])]);
    await admin.query(`update socle.utilisateur set telephone = '+21621600105', telephone_verifie_le = now() where id = $1`, [ids[INES]]);
    await admin.query(`insert into socle.invitation (entreprise, email, roles, jeton_empreinte, invite_par, expire_le) values ($1, $2, '{lecture}', $3, $4, now() + interval '7 days')`, [ent, email(LINA), `w-${k}`, ids[`Olfa Kram${k}`]]);
    // Une organisation créée pour essayer, rangée, avec une demande ouverte et une close.
    for (const [sujet, close] of [['Mon ticket ne sort pas', false], ['Le total est faux', true]] as const) {
      const d = String((await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, close_le, close_cote, close_par, close_motif)
        values ($1, $2, 'application', $3, now() - interval '3 hours', $4, $5, $6, $7) returning id`, [ent, ids[`Olfa Kram${k}`], `${sujet} ${k}`, ...(close ? [new Date(), 'equipe', ids[`Nour S${k}`], 'essai fini'] : [null, null, null, null])])).rows[0].id);
      await admin.query(`insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, 'client', $2, 'Bonjour, vous pouvez m''aider ?', now() - interval '3 hours')`, [d, ids[`Olfa Kram${k}`]]);
      ids[sujet] = d;
    }
    ids.pressing = ent;
  }, 240_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  it('« Sans entreprise » : où chacun s\'est arrêté, et le mot à lui écrire, prêt, qu\'on relit avant qu\'il parte de notre messagerie', async () => {
    const p = await ouvrir('#/clients', { qui: jS });
    // On y vient par l'onglet comme par le menu.
    await cliquer(p.locator('.c-lc-onglets button').filter({ hasText: 'Sans entreprise' }));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/clients?vue=comptes');
    await expect.poll(() => p.locator('.c-nav [aria-current="page"]').innerText().then(net)).toBe('Inscrits sans entreprise');
    await p.locator('.c-lc-outils input[type="search"]').fill(F);
    await expect.poll(() => noms(p), { timeout: 20_000 }).toEqual([ESSAI, LINA, WALID, INES]);
    await expect.poll(() => texte(p, '.c-liste-resume')).toBe('4 personnes inscrites, sans entreprise');
    await expect.poll(() => onglet(p), { timeout: 20_000 }).toBe('Sans entreprise 4');
    expect([await ou(p, INES), await ou(p, WALID), await ou(p, LINA)]).toEqual([
      'Rien commencé Un compte, et aucune entreprise créée.',
      'Découvre l\'exemple Entreprise d\'essai ouverte aujourd\'hui, la vraie pas encore créée.',
      `Invitation reçue Chez « ${PRESSING} », aujourd'hui, pas encore acceptée.`]);
    // Ni les filtres d'une liste de clients, ni son export, ni « Ranger » : ce sont des personnes, et le support ne range pas.
    expect(await p.locator('.c-lc-filtrer, .c-lc-filtres, .c-entete-actions, .c-table-clients, .c-cs-gestes .c-menu').count()).toBe(0);
    // Son numéro, vérifié, s'appelle d'un clic ; les autres n'en ont pas.
    expect([await ligne(p, INES).locator('a[href^="tel:"]').getAttribute('href'), await ligne(p, WALID).locator('a[href^="tel:"]').count()]).toEqual(['tel:+21621600105', 0]);
    await cliquer(ligne(p, INES).getByRole('button', { name: 'Écrire…' }));
    const f = fenetre(p), zone = f.locator('textarea');
    // Le mot se lit en entier : rien n'en est caché dans la case.
    expect(await zone.evaluate((x) => x.scrollHeight <= x.clientHeight + 1)).toBe(true);
    expect(net(await f.locator('h2').innerText())).toBe(`Écrire à ${INES}`);
    expect(net(await zone.inputValue())).toMatch(/^Bonjour Ines, Tu as créé ton compte SkanFact le .+, et ton entreprise n'est pas encore créée\. .+ Nour, de SkanFact$/);
    // Ce qu'on retouche est ce qui part, par les deux chemins et dans le presse-papiers.
    await zone.fill('Bonjour Ines, je t\'appelle à 15 h & on démarre ensemble.');
    // Retouché et pas encore emporté, il ne se perd pas sur une touche.
    await p.keyboard.press('Escape');
    await cliquer(f.getByRole('button', { name: 'Reprendre' }));
    const messagerie = new URL(await f.getByRole('link', { name: 'Ouvrir ma messagerie' }).getAttribute('href') ?? ''), whatsapp = new URL(await f.getByRole('link', { name: 'WhatsApp' }).getAttribute('href') ?? '');
    expect([decodeURIComponent(messagerie.pathname), messagerie.searchParams.get('subject'), messagerie.searchParams.get('body')]).toEqual([email(INES), 'Ton compte SkanFact', 'Bonjour Ines, je t\'appelle à 15 h & on démarre ensemble.']);
    expect([whatsapp.host, whatsapp.pathname, whatsapp.searchParams.get('text')]).toEqual(['wa.me', '/21621600105', 'Bonjour Ines, je t\'appelle à 15 h & on démarre ensemble.']);
    await cliquer(f.getByRole('button', { name: 'Copier' }));
    await expect.poll(() => toast(p)).toBe('Message copié.');
    expect(await p.evaluate(() => navigator.clipboard.readText())).toBe('Bonjour Ines, je t\'appelle à 15 h & on démarre ensemble.');
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    // Les colonnes restent l'une sous l'autre, avec ou sans numéro à appeler.
    const bords = await p.locator('.c-cs-ligne').evaluateAll((l) => l.map((x) => ['.c-cs-qui', '.c-cs-ou', '.c-cs-quand'].map((s) => Math.round(x.querySelector(s)?.getBoundingClientRect().left ?? -1)).join(' ')));
    expect(new Set(bords).size, bords.join(' | ')).toBe(1);
    // Sans numéro vérifié, pas de WhatsApp.
    await cliquer(ligne(p, LINA).getByRole('button', { name: 'Écrire…' }));
    expect([net(await zone.inputValue()).includes(`une invitation de « ${PRESSING} » t'attend`), await f.getByRole('link', { name: 'WhatsApp' }).count()]).toEqual([true, 0]);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('un compte d\'essai se range avec son motif ; la liste, l\'onglet et le résumé en comptent un de moins ; il se remet', async () => {
    const p = await ouvrir(LES_MIENS), f = fenetre(p);
    await expect.poll(() => noms(p), { timeout: 20_000 }).toEqual([ESSAI, LINA, WALID, INES]);
    const ranger = async (nom: string) => {
      await cliquer(p.getByRole('button', { name: `Les gestes sur le compte ${elider('de', nom)}` }));
      await cliquer(p.locator('.c-menu-liste button').filter({ hasText: 'Ranger avec les tests' }));
    };
    await ranger(ESSAI);
    expect(net(await f.locator('h2').innerText())).toBe(`Ranger « ${ESSAI} » avec les organisations de test`);
    // Sans motif, la fenêtre le demande, dans la case.
    await cliquer(f.locator('.c-btn-principal'));
    await expect.poll(() => f.locator('[aria-invalid="true"]').count()).toBe(1);
    await f.locator('textarea').fill('Un compte créé pour essayer');
    await cliquer(f.locator('.c-btn-principal'));
    await expect.poll(() => noms(p), { timeout: 20_000 }).toEqual([LINA, WALID, INES]);
    expect([await toast(p), await f.count()]).toEqual([`« ${ESSAI} » : c'est fait, avec les organisations de test.`, 0]);
    await expect.poll(() => onglet(p), { timeout: 15_000 }).toBe('Sans entreprise 3');
    expect(await texte(p, '.c-liste-resume')).toBe('3 personnes inscrites, sans entreprise');
    // Il se retrouve avec les organisations de test, marqué « Compte », et se remet.
    await cliquer(p.getByRole('button', { name: 'Organisations de test rangées à part' }));
    const rangee = f.locator('.c-te-liste > li').filter({ hasText: ESSAI });
    await expect.poll(() => rangee.locator('.c-puce').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Compte');
    expect(net(await rangee.innerText())).toContain(email(ESSAI));
    await cliquer(rangee.getByRole('button', { name: 'Remettre dans la liste' }));
    await expect.poll(() => f.locator('h2').innerText().then(net)).toBe(`Remettre « ${ESSAI} » dans « Sans entreprise »`);
    await f.locator('textarea').fill('Une vraie personne finalement');
    await cliquer(f.locator('.c-btn-principal'));
    await expect.poll(() => noms(p), { timeout: 20_000 }).toEqual([ESSAI, LINA, WALID, INES]);
    expect(await toast(p)).toBe(`« ${ESSAI} » est de retour dans « Sans entreprise ».`);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('la recherche du haut trouve une personne inscrite, et mène à elle', async () => {
    const p = await ouvrir('#/', { qui: jS });
    await p.locator('.c-ch input').waitFor({ timeout: 20_000 });
    await p.keyboard.press('Control+k');
    await expect.poll(() => p.evaluate(() => document.activeElement?.matches('.c-haut input[type="search"]') ?? false)).toBe(true);
    await p.keyboard.type(`walid ${F.toLowerCase()}`);
    await expect.poll(() => p.locator('.c-ch-groupe').allInnerTexts().then((x) => x.map(net)), { timeout: 15_000 }).toEqual(['Inscrits sans entreprise']);
    expect(net(await p.locator('.c-ch-ligne .c-ch-texte').first().innerText())).toBe(`${WALID} ${email(WALID)}`);
    await p.keyboard.press('Enter');
    await expect.poll(() => noms(p), { timeout: 20_000 }).toEqual([WALID]);
    // L'onglet compte avec la liste des clients, qui se lit à côté.
    await expect.poll(() => onglet(p), { timeout: 20_000 }).toBe('Sans entreprise 1');
    await fermer(p);
  }, 60_000);

  it('une organisation rangée avec les tests : ses demandes sont dans « Essais », nulle part ailleurs, et se lisent encore', async () => {
    const vue = (p: Page, n: string) => p.locator('.c-sp-liste-tete .c-pilule').filter({ hasText: n }), ticket = (p: Page, s: string) => p.locator('.c-sp-ticket').filter({ hasText: `${s} ${k}` });
    const compte = (p: Page, n: string) => vue(p, n).locator('.c-pilule-n').innerText().then((x) => Number(net(x))).catch(() => 0);
    const p = await ouvrir(`#/support?demande=${ids['Mon ticket ne sort pas']}`, { qui: jS });
    await expect.poll(() => texte(p, '#sp-fil-titre'), { timeout: 20_000 }).toBe(`Mon ticket ne sort pas ${k}`);
    const lien = p.locator('.c-sp-pied .c-lien-bouton').filter({ hasText: 'de test' }), auPied = () => lien.innerText({ timeout: 1_000 }).then((x) => (/^Une /.test(net(x)) ? 1 : Number(/^\d+/.exec(net(x))?.[0]))).catch(() => 0);
    const [repondre, essais] = [await compte(p, 'À répondre'), await auPied()];
    // Rien d'elles au-dessus du travail.
    expect(await vue(p, 'Essais').count()).toBe(0);
    expect([await vue(p, 'À répondre').getAttribute('aria-pressed'), await ticket(p, 'Mon ticket ne sort pas').count()]).toEqual(['true', 1]);
    expect((await api('POST', `/console/entreprises/${ids.pressing}/test`, jD, { motif: 'créée pour essayer' })).statut).toBe(200);
    await p.reload();
    // Elle se lit toujours à son adresse, dans la vue où elle est.
    await expect.poll(() => texte(p, '#sp-fil-titre'), { timeout: 20_000 }).toBe(`Mon ticket ne sort pas ${k}`);
    await expect.poll(() => vue(p, 'Essais').getAttribute('aria-pressed')).toBe('true');
    expect([await compte(p, 'À répondre'), await compte(p, 'Essais')]).toEqual([repondre - 1, essais + 2]);
    expect([await ticket(p, 'Mon ticket ne sort pas').count(), await ticket(p, 'Le total est faux').count()]).toEqual([1, 1]);
    expect(net(await p.locator('.c-sp-pied').first().innerText())).toBe('Les demandes des organisations de test, ouvertes et closes : elles n\'attendent personne et ne comptent nulle part.');
    await cliquer(vue(p, 'À répondre'));
    await expect.poll(() => ticket(p, 'Mon ticket ne sort pas').count()).toBe(0);
    expect([await vue(p, 'Essais').count(), await auPied()]).toEqual([0, essais + 2]);
    await cliquer(lien);
    await expect.poll(() => ticket(p, 'Le total est faux').count()).toBe(1);
    await cliquer(vue(p, 'Closes'));
    await expect.poll(() => vue(p, 'Closes').getAttribute('aria-pressed')).toBe('true');
    expect(await ticket(p, 'Le total est faux').count()).toBe(0);
    // Cherchée par son objet, elle se trouve encore, et dit ce qu'elle est.
    await p.locator('.c-sp-liste input[type="search"]').fill(`ticket ne sort pas ${k}`);
    await expect.poll(() => ticket(p, 'Mon ticket ne sort pas').locator('.c-sp-marque').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Essai');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('en clair, en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien, et tout vient du catalogue', async () => {
    const lignes = async (p: Page) => { await p.locator('.c-cs-ligne').nth(3).waitFor({ timeout: 20_000 }); };
    const ECRANS: EcranConsole[] = [
      { nom: 'sans-entreprise', hash: LES_MIENS, geste: lignes },
      { nom: 'sans-entreprise-ecrire', hash: LES_MIENS, geste: async (p) => { await lignes(p); await cliquer(ligne(p, INES).locator('.c-cs-gestes button').first()); await fenetre(p).waitFor(); } },
      { nom: 'sans-entreprise-ranger', hash: LES_MIENS, geste: async (p) => { await lignes(p); await cliquer(ligne(p, INES).locator('.c-menu > button, .c-menu-bouton').first()); await cliquer(p.locator('.c-menu-liste button').first()); await fenetre(p).waitFor(); } },
      { nom: 'sans-entreprise-vide', hash: `#/clients?vue=comptes&q=${encodeURIComponent(`introuvable ${k}`)}`, geste: (p) => p.locator('.c-vide').waitFor({ timeout: 20_000 }) },
      { nom: 'support-essais', hash: '#/support?vue=essais', geste: (p) => p.locator('.c-sp-ticket').first().waitFor({ timeout: 20_000 }) },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(e.hash, o), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
  }, 300_000);
});
