// Un même geste sur plusieurs clients (1.390.478 ; le dessin du 25/12/2026 ; docs/console.md ; ecrans/Clients.tsx, Lots.tsx, ExporterClients.tsx), à la souris :
//   - on coche des clients d'une page à l'autre ; une fiche ouverte puis le retour les gardent ; Maj étend ; la barre du bas les compte et ne pousse rien ;
//   - la fenêtre montre, client par client, ce qui partirait : on relit et on retouche un message, on enlève quelqu'un, ceux de côté ont leur raison ;
//   - un refus au milieu n'arrête pas les autres, et la fenêtre le dit au lieu de se fermer ; un double clic n'envoie rien deux fois ;
//   - prolonger, confier : la ligne le dit aussitôt ; exporter : les seuls clients cochés ;
//   - le support ne coche pas ; en clair, en sombre, au téléphone et en langue factice, l'instrument ne trouve rien.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { jourEtMoisCourt } from '../../web/console/src/temps.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('un même geste sur plusieurs clients', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-lots-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36), jour = aujourdhuiATunis(), appareil = { nom: 'Poste', type: 'navigateur' };
  // Vingt-sept d'une même personne (les pages), et sept qui ont chacune la leur (les messages).
  const SERIE = `Série ${k}`, SEULS = `Seul ${k}`, NOM = (n: string) => `${SEULS} ${n}`, WIDED = `Wided L${k}`;
  let jD = '', jS = '';
  const ent: Record<string, string> = {};

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const inscrire = async (email: string, nom: string) => {
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    return String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `lots-${role}-${k}@exemple.tn`, appli = await inscrire(email, nom);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', appli, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des gestes en lot à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const essaiFinit = (id: string, dans: number) => admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + $3::int where entreprise = $1', [id, jour, dans]);
  const ouvrir = async (o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; qui?: string } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', acceptDownloads: true, ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [o.qui ?? jD, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? `#/clients?q=${encodeURIComponent(SEULS)}`}`);
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const ligne = (p: Page, nom: string) => p.locator('.c-table-clients tbody tr', { has: p.getByText(nom, { exact: true }) });
  const cocher = (p: Page, nom: string) => ligne(p, nom).locator('input[type="checkbox"]').click();
  const compte = (p: Page) => p.locator('.c-lot-n').innerText().then(net).catch(() => '');
  const geste = (p: Page, g: string) => cliquer(p.locator(`.c-lot button[data-geste="${g}"]`));
  const fenetre = (p: Page) => p.getByRole('dialog');
  const lues = (p: Page) => fenetre(p).locator('.c-lot-liste:not([aria-busy])').first().waitFor({ timeout: 15_000 });
  const toast = (p: Page) => p.locator('#c-toast').innerText().then(net).catch(() => '');
  const messagesDe = async (nom: string) => (await admin.query<{ sujet: string; texte: string }>(`select d.sujet, m.texte from plateforme.demande_support d join plateforme.message_support m on m.demande = d.id
    where d.entreprise = $1 and d.canal = 'skanfact' order by m.ecrit_le`, [ent[nom]])).rows;

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await membre(`Skander L${k}`, 'direction');
    jS = await membre(WIDED, 'support');
    const serie = await inscrire(`lots-serie-${k}@exemple.tn`, 'Proprio Série');
    for (let i = 1; i <= 27; i++) expect((await api('POST', '/entreprises', serie, { raisonSociale: `${SERIE} ${String(i).padStart(2, '0')}` })).statut).toBe(201);
    for (const [n, qui, dans] of [['A', 'Ines Hamdi', 2], ['B', 'Walid Trabelsi', 3], ['C', 'Lina Jaziri', 25], ['D', 'Yosra Khelifi', 2], ['E', 'Bilel Arfaoui', 2], ['F', 'Rim Ayadi', 4], ['G', 'Hatem Mejri', 4]] as const) {
      const jeton = await inscrire(`lots-${n.toLowerCase()}-${k}@exemple.tn`, qui), id = String((await api('POST', '/entreprises', jeton, { raisonSociale: NOM(n) })).corps.id);
      ent[NOM(n)] = id;
      await essaiFinit(id, dans);
    }
    expect((await api('POST', `/console/entreprises/${ent[NOM('D')]}/sorties`, jD, { cause: 'prix', dit: 'Trop cher pour un café' })).statut).toBe(201);
    // La liste se lit sur les chiffres que l'équipe partage : « Actualiser » les refait (C65).
    expect((await api('GET', '/console/entreprises?frais=1', jD)).statut).toBe(200);
  }, 240_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  it('on coche d\'une page à l\'autre, une fiche ouverte puis le retour gardent le choix, Maj étend ; la barre compte et ne pousse rien', async () => {
    const p = await ouvrir({ hash: `#/clients?q=${encodeURIComponent(SERIE)}&tri=nom` }), nom = (n: number) => `${SERIE} ${String(n).padStart(2, '0')}`;
    const places = () => p.locator('.c-table-clients tbody tr').evaluateAll((l) => l.map((x) => { const b = x.getBoundingClientRect(); return `${Math.round(b.left)} ${Math.round(b.top)} ${Math.round(b.width)}`; }).join('|'));
    const avant = await places();
    expect(await p.locator('.c-lot').count()).toBe(0);
    await cocher(p, nom(1));
    expect(await compte(p)).toBe('Un client choisi');
    expect(await places()).toBe(avant);
    // La liste est plus longue que l'écran : la barre reste au bas de l'écran, où qu'on en soit.
    const barre = () => p.locator('.c-lot').evaluate((x) => { const b = x.getBoundingClientRect(); return [document.documentElement.scrollHeight > innerHeight, b.top > innerHeight - 90 && b.bottom <= innerHeight]; });
    expect(await barre()).toEqual([true, true]);
    await p.mouse.wheel(0, 300);
    expect(await barre()).toEqual([true, true]);
    expect(await ligne(p, nom(1)).getAttribute('data-choisi')).toBe('');
    // Maj : toutes les lignes depuis la dernière cochée, comme dans une boîte aux lettres.
    await ligne(p, nom(4)).locator('input[type="checkbox"]').click({ modifiers: ['Shift'] });
    expect(await compte(p)).toBe('4 clients choisis');
    // La page suivante garde ce qui est choisi, et y ajoute.
    await cliquer(p.getByRole('button', { name: 'Aller à la page 2' }));
    await ligne(p, nom(26)).waitFor({ timeout: 15_000 });
    expect(await compte(p)).toBe('4 clients choisis');
    await cocher(p, nom(26));
    expect(await compte(p)).toBe('5 clients choisis');
    // Toucher une ligne ouvre sa fiche, où que ce soit ; au retour, le choix est là.
    await ligne(p, nom(27)).locator('.c-cl-etat').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 10_000 }).toMatch(/^#\/clients\/[0-9a-f-]{36}$/);
    // La fiche est bien là, la liste n'y est plus : revenir trop tôt ne prouverait rien.
    await p.getByRole('heading', { level: 1, name: nom(27) }).waitFor({ timeout: 15_000 });
    expect(await p.locator('.c-table-clients').count()).toBe(0);
    await p.goBack();
    await expect.poll(() => compte(p), { timeout: 15_000 }).toBe('5 clients choisis');
    // La case du haut prend toute la page ; une ligne propose alors ceux des autres pages.
    await p.locator('.c-liste-outils .c-recherche input').fill(SERIE);
    await expect.poll(() => p.locator('.c-table-clients tbody tr').count(), { timeout: 15_000 }).toBe(25);
    const toute = p.getByRole('checkbox', { name: 'Choisir tous les clients de la page' });
    expect(await toute.evaluate((x) => (x as HTMLInputElement).indeterminate)).toBe(true);
    await toute.click();
    expect(await compte(p)).toBe('26 clients choisis');
    await cliquer(p.getByRole('button', { name: 'Choisir les 27 de la liste', exact: true }));
    expect(await compte(p)).toBe('27 clients choisis');
    expect(await p.locator('.c-lc-tous').count()).toBe(0);
    await toute.click();
    expect(await compte(p)).toBe('2 clients choisis');
    await cliquer(p.locator('.c-lot-vider'));
    expect(await p.locator('.c-lot').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('relancer : l\'aperçu dit qui, pour quoi, et qui reste de côté ; on retouche un message, on enlève quelqu\'un ; un double clic n\'envoie rien deux fois', async () => {
    const p = await ouvrir();
    for (const n of ['A', 'B', 'C', 'D']) await cocher(p, NOM(n));
    await geste(p, 'relancer');
    await lues(p);
    const f = fenetre(p), gardes = f.locator('.c-lot-liste').first().locator('li'), bouton = f.locator('.c-dialogue-pied .c-btn-principal, .c-btn-principal').last();
    expect((await gardes.locator('b').allInnerTexts()).map(net)).toEqual([NOM('A'), NOM('B')]);
    expect(net(await gardes.first().locator('.c-lot-texte').innerText())).toBe(`${NOM('A')} À Ines Hamdi, son essai finit le ${net(new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(`${plusJours(jour, 2)}T00:00:00Z`))).replace(/^1 /, '1er ')}.`);
    const cotes = (await f.locator('.c-lot-ecartes li').allInnerTexts()).map(net);
    expect(cotes[0]).toMatch(new RegExp(`^${NOM('C')} Rien ne presse avant le `));
    expect(cotes[1]).toBe(`${NOM('D')} Son départ est ouvert : il se règle d'abord.`);
    expect(net(await bouton.innerText())).toBe('Envoyer 2 relances');
    // Relire n'est pas taper : Échap referme sans demander. Retoucher, si : la fenêtre demande avant de le jeter, même le message replié.
    await cliquer(gardes.first().getByRole('button', { name: `Le message pour ${NOM('A')}`, exact: true }));
    expect(net(await f.locator('.c-lot-message textarea').inputValue())).toMatch(/^Bonjour Ines, .+ Skander L\w+, l'équipe SkanFact$/);
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    await geste(p, 'relancer');
    await lues(p);
    const lire = gardes.first().getByRole('button', { name: `Le message pour ${NOM('A')}`, exact: true });
    await cliquer(lire);
    await f.locator('.c-lot-message textarea').fill('Bonjour Ines,\n\nJe passe te voir jeudi pour la caisse.\n\nSkander');
    await cliquer(lire);
    await p.keyboard.press('Escape');
    await expect.poll(() => f.locator('.c-dialogue-question').innerText().then(net).catch(() => '')).toMatch(/Abandonner/);
    await cliquer(f.locator('.c-dialogue-question .c-btn-principal'));
    // Enlevé, il ne partira pas, et le bouton le dit ; remis, il repart.
    const caseB = gardes.nth(1).locator('input[type="checkbox"]');
    await caseB.uncheck();
    expect(net(await bouton.innerText())).toBe('Envoyer la relance');
    await gardes.first().locator('input[type="checkbox"]').uncheck();
    expect(await bouton.isDisabled()).toBe(true);
    await gardes.first().locator('input[type="checkbox"]').check();
    await caseB.check();
    // Sans dire pourquoi, rien ne part.
    await cliquer(bouton);
    await expect.poll(() => f.locator('.c-alerte-danger').innerText().then(net).catch(() => '')).toMatch(/trois caractères|motif/i);
    expect(await messagesDe(NOM('A'))).toEqual([]);
    await f.locator('textarea').last().fill('Avant la fin de leur essai');
    await bouton.dblclick();
    await expect.poll(() => f.count(), { timeout: 20_000 }).toBe(0);
    await expect.poll(() => toast(p)).toBe('2 relances sont parties.');
    expect(await p.locator('.c-lot').count()).toBe(0);
    expect(await messagesDe(NOM('A'))).toEqual([{ sujet: 'Ton essai de SkanFact', texte: 'Bonjour Ines,\n\nJe passe te voir jeudi pour la caisse.\n\nSkander' }]);
    const b = await messagesDe(NOM('B'));
    expect([b.length, net(b[0]?.texte ?? '')]).toEqual([1, expect.stringMatching(/^Bonjour Walid, Ton essai de SkanFact touche à sa fin/)]);
    expect([await messagesDe(NOM('C')), await messagesDe(NOM('D'))]).toEqual([[], []]);
    // Le journal : une ligne pour l'ensemble, avec combien.
    const j = await admin.query<{ apres: { clients: number; faits: number } }>(`select apres from plateforme.geste_console where geste = 'lot.relancer' and motif = 'Avant la fin de leur essai'`);
    expect(j.rows.map((x) => [x.apres.clients, x.apres.faits])).toEqual([[2, 2]]);
    // Relancés ce matin, ils ne le sont pas deux fois.
    await cocher(p, NOM('A'));
    await geste(p, 'relancer');
    await expect.poll(() => fenetre(p).locator('.c-lot-ecartes li').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/ lui a déjà écrit ou parlé aujourd'hui\.$/);
    expect(await fenetre(p).locator('.c-btn-principal').last().isDisabled()).toBe(true);
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('un refus au milieu n\'arrête pas les autres : la fenêtre dit qui n\'a rien reçu, et pourquoi, au lieu de se fermer', async () => {
    const p = await ouvrir();
    for (const n of ['E', 'F']) await cocher(p, NOM(n));
    await geste(p, 'ecrire');
    await lues(p);
    const f = fenetre(p);
    await f.locator('input:not([type="checkbox"])').first().fill('Nos horaires de fin d\'année');
    await f.locator('textarea').first().fill('Le bureau ferme le 31 à midi.');
    // Ce que lira le premier, à son prénom, signé.
    expect(net(await f.locator('.c-lot-lira p').innerText())).toMatch(/^Bonjour Bilel, Le bureau ferme le 31 à midi\. Skander L\w+, l'équipe SkanFact$/);
    await f.locator('textarea').last().fill('Les horaires de fin d\'année');
    // Entre l'aperçu et l'envoi, quelqu'un ouvre le départ de E.
    expect((await api('POST', `/console/entreprises/${ent[NOM('E')]}/sorties`, jD, { cause: 'fermeture', dit: 'Il ferme son atelier' })).statut).toBe(201);
    await cliquer(f.locator('.c-btn-principal').last());
    await expect.poll(() => f.locator('.c-alerte').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toBe('Un message est parti. Un client est resté de côté.');
    expect((await f.locator('.c-lot-refuses li').allInnerTexts()).map(net)).toEqual([`${NOM('E')} Sa situation a changé depuis l'aperçu.`]);
    expect([await messagesDe(NOM('E')), (await messagesDe(NOM('F'))).map((m) => m.sujet)]).toEqual([[], ['Nos horaires de fin d\'année']]);
    await cliquer(f.getByRole('button', { name: 'Fermer', exact: true }).last());
    await expect.poll(() => f.count()).toBe(0);
    expect(await p.locator('.c-lot').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('prolonger dit la nouvelle fin de chacun, confier met un visage sur la ligne, exporter ne prend que les clients cochés', async () => {
    const p = await ouvrir();
    await cocher(p, NOM('G'));
    await geste(p, 'prolonger');
    await lues(p);
    const f = fenetre(p);
    const fin = (n: number) => net(jourEtMoisCourt(plusJours(jour, 4 + n)));
    expect(net(await f.locator('.c-lot-liste li .c-lot-texte span').first().innerText())).toBe(`Fin de l'essai : ${fin(0)} → ${fin(7)}`);
    await f.locator('input[type="number"]').fill('10');
    expect(net(await f.locator('.c-lot-liste li .c-lot-texte span').first().innerText())).toBe(`Fin de l'essai : ${fin(0)} → ${fin(10)}`);
    await f.locator('textarea').last().fill('Il finit la saisie de son stock');
    await cliquer(f.locator('.c-btn-principal').last());
    await expect.poll(() => f.count(), { timeout: 20_000 }).toBe(0);
    await expect.poll(() => ligne(p, NOM('G')).locator('.c-cl-abo').innerText().then(net), { timeout: 15_000 }).toBe('Essai, 30 jours Prolongé de 10 jours');
    expect(net(await ligne(p, NOM('G')).locator('.c-cl-echeance').innerText())).toBe(`${fin(10)} Dans 14 j`);
    // Confier : la ligne de chacun, dans « Aujourd'hui », porte un nom ; la liste le montre.
    await cocher(p, NOM('B'));
    await geste(p, 'confier');
    await lues(p);
    // Le nom d'abord : le curseur est dans « À qui », pas dans le motif.
    await expect.poll(() => f.locator('select').evaluate((x) => x === document.activeElement), { timeout: 5_000 }).toBe(true);
    await f.locator('select').selectOption({ label: `${WIDED}, support` });
    await f.locator('textarea').last().fill('Wided connaît ce client');
    await cliquer(f.locator('.c-btn-principal').last());
    await expect.poll(() => f.count(), { timeout: 20_000 }).toBe(0);
    await expect.poll(() => ligne(p, NOM('B')).locator('.c-lc-visages').getAttribute('aria-label').catch(() => ''), { timeout: 15_000 }).toMatch(new RegExp(`^Suivi par ${WIDED}`));
    // Exporter : ceux qu'on a cochés, et eux seuls.
    for (const n of ['A', 'C']) await cocher(p, NOM(n));
    await geste(p, 'exporter');
    expect(net(await f.locator('h2').first().innerText())).toBe('Exporter les clients choisis');
    await f.locator('textarea').fill('Pour les appeler ce soir');
    const [fichier] = await Promise.all([p.waitForEvent('download'), cliquer(f.locator('.c-btn-principal').last())]);
    const lignes = fs.readFileSync(await fichier.path(), 'utf8').replace(/^\ufeff/, '').split('\r\n').map((l) => l.split(';')[0]);
    expect([lignes[0], ...lignes.slice(1).sort()]).toEqual(['Entreprise', NOM('A'), NOM('C')]);
    await expect.poll(() => toast(p)).toBe('Le fichier est téléchargé : 2 entreprises.');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('le support lit la même liste, sans case à cocher ni export', async () => {
    const p = await ouvrir({ qui: jS });
    expect(await p.locator('.c-table-clients input[type="checkbox"], .c-lot, .c-entete-actions .c-btn').count()).toBe(0);
    // Ses colonnes sont celles de la direction, moins la case : le titre d'une colonne est au-dessus de ce qu'il nomme.
    const ecart = await p.locator('.c-table-clients').evaluate((t) => { const g = (s: string) => t.querySelector(s)?.getBoundingClientRect().left ?? -1; return Math.abs(g('thead th:nth-last-child(8)') - g('tbody td.c-cl-etat')); });
    expect(ecart).toBeLessThan(1);
    await fermer(p);
  }, 60_000);

  it('la liste et ses fenêtres, en clair et en sombre, à l\'ordinateur et au téléphone : l\'instrument ne trouve rien, tout vient du catalogue', async () => {
    const choisir = async (p: Page, combien = 3) => { for (let i = 0; i < combien; i++) await p.locator('.c-table-clients tbody input[type="checkbox"]').nth(i).check(); };
    const avec = (g: string, suite?: (p: Page) => Promise<void>): EcranConsole => ({ nom: `lot-${g}`, hash: `#/clients?q=${encodeURIComponent(SEULS)}`, geste: async (p) => {
      await choisir(p); await cliquer(p.locator(`.c-lot button[data-geste="${g}"]`)); await p.getByRole('dialog').waitFor();
      if (g !== 'exporter') await p.locator('.c-lot-ecartes, .c-lot-liste:not([aria-busy])').first().waitFor({ timeout: 15_000 });
      await suite?.(p);
    } });
    const LISTES: EcranConsole[] = [{ nom: 'liste', hash: '#/clients' }, { nom: 'liste-arrivees', hash: '#/clients?vue=arrivees' }, { nom: 'liste-tenus', hash: '#/clients?type=seules&offre=aucune' }];
    const ORDINATEUR: EcranConsole[] = [{ nom: 'lot-barre', hash: '#/clients', geste: (p) => choisir(p) },
      avec('relancer', async (p) => { const lire = p.locator('.c-lot-liste .c-lien-bouton'); if (await lire.count()) await cliquer(lire.first()); }), avec('ecrire'), avec('prolonger'), avec('confier'), avec('exporter')];
    // Au téléphone, on ne coche pas : la liste, ses vues, et ses filtres ouverts.
    const TELEPHONE: EcranConsole[] = [{ nom: 'liste-filtres', hash: '#/clients', geste: (p) => cliquer(p.locator('.c-lc-filtrer')) }];
    const { faux, vus } = await mesurerLaConsole({ ecrans: LISTES, ordinateur: ORDINATEUR, telephone: TELEPHONE, ouvrir: (e, o) => ouvrir({ hash: e.hash, ...o }), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(LISTES.length * 4 + ORDINATEUR.length * 2 + TELEPHONE.length * 2);
  }, 300_000);
});
