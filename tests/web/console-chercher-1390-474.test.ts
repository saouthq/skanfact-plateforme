// Trouver n'importe quoi, depuis chaque page de la console (1.390.474 ; docs/console.md) :
//   - on tape ce que la personne dit, un nom, un numéro, une demande : la ligne vient, l'essentiel du client à côté, Entrée l'ouvre ;
//   - les flèches changent de ligne, Échap vide puis referme ; sans rien taper, les clients qu'on vient d'ouvrir ;
//   - noter un appel ou écrire, sans quitter la page où l'on était ;
//   - une réponse lente ne remplace jamais celle de la frappe suivante ;
//   - la technique n'y trouve que ses écrans, et rien d'un client n'est demandé au serveur ;
//   - au téléphone, une ligne se touche et s'ouvre ; en clair, en sombre et en langue factice, l'instrument ne trouve rien.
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
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('trouver n\'importe quoi, depuis chaque page de la console', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-chercher-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36);
  const nom = `Clinique vétérinaire Éphémère ${k}`, voisin = `Clinique du Belvédère ${k}`, chiffres = String(10_000_000 + (Date.now() % 80_000_000));
  let jD = '', jS = '', jT = '', client = '', demande = { id: '', numero: 0 };

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const membre = async (nom: string, role: 'direction' | 'support' | 'technique') => {
    const email = `trouver-${role}-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la recherche à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    const c = await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) });
    return { jeton: String(c.corps.jeton), id: String((await api('GET', '/moi', jeton)).corps.id) };
  };
  const ouvrir = async (jeton: string, o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean; avant?: (p: Page) => Promise<void> } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await o.avant?.(p);
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/'}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const ouvrirLaRecherche = async (p: Page, mot: string) => {
    await p.keyboard.press('Control+k');
    await expect.poll(() => p.evaluate(() => document.activeElement?.matches('.c-haut input[type="search"]') ?? false)).toBe(true);
    await p.locator('.c-haut input[type="search"]').fill('');
    await p.keyboard.type(mot);
  };
  const lignes = (p: Page) => p.locator('.c-ch-ligne');
  const groupes = (p: Page) => p.locator('.c-ch-groupe').allInnerTexts().then((x) => x.map(net));
  const cote = (p: Page) => p.locator('.c-ch-cote');
  const faits = (p: Page) => cote(p).locator('dl > div').evaluateAll((l) => Object.fromEntries(l.map((x) => [x.querySelector('dt')?.textContent ?? '', (x.querySelector('dd')?.textContent ?? '').replace(/\s+/g, ' ').trim()])));
  const adresse = (p: Page) => p.evaluate(() => location.hash);
  const pret = (p: Page) => p.locator('.c-ch input').waitFor({ timeout: 20_000 });

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = (await membre('Amira Matin', 'direction')).jeton;
    jS = (await membre('Nour Ayari', 'support')).jeton;
    jT = (await membre('Anis Trabelsi', 'technique')).jeton;
    const email = `trouver-cliente-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Dr Ines Hamdi', motDePasse: MDP });
    const jC = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    client = String((await api('POST', '/entreprises', jC, { raisonSociale: nom, ville: 'La Marsa' })).corps.id);
    // L'autre clinique est à quelqu'un d'autre : un numéro ne trouve que sa personne.
    const autre = `trouver-voisine-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: autre, nom: 'Mounir Trabelsi', motDePasse: MDP });
    const jV = String((await api('POST', '/connexion', undefined, { email: autre, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/entreprises', jV, { raisonSociale: voisin });
    // Son numéro, vérifié ; et deux demandes : l'une est close, l'autre est urgente et attend.
    await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where email = $1', [email, `+216${chiffres}`]);
    const poser = async (sujet: string, close: boolean) => (await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite, close_le, close_cote, close_par) select $1, m.utilisateur, 'application', $2, now(), $3, $4::timestamptz, case when $4 is null then null else 'client' end, case when $4 is null then null else m.utilisateur end from socle.membre m where m.entreprise = $1 limit 1 returning id, numero, demandeur`, [client, sujet, close ? 'normale' : 'urgente', close ? new Date() : null])).rows[0] as { id: string; numero: number; demandeur: string };
    await poser(`Le logo est flou ${k}`, true);
    const d = await poser(`La caisse est arrêtée ${k}`, false);
    demande = { id: d.id, numero: Number(d.numero) };
    await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, \'client\', $2, \'Bonjour\', now())', [d.id, d.demandeur]);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('on tape ce que la personne dit : son nom, son numéro, sa demande ; l\'essentiel se lit à côté, et Entrée ouvre la ligne', async () => {
    const p = await ouvrir(jS, { hash: '#/abonnements' });
    await pret(p);
    // Un nom, sans accents ni majuscules : la ligne, ce qui y répond marqué, et à côté ce qu'on dirait au téléphone.
    await ouvrirLaRecherche(p, `veterinaire ephemere ${k}`);
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(1);
    expect(await groupes(p)).toEqual(['Clients']);
    expect(net(await lignes(p).innerText())).toContain(`${nom} La Marsa, Dr Ines Hamdi`);
    expect((await lignes(p).locator('mark').allInnerTexts()).map(net)).toEqual(['vétérinaire', 'Éphémère', k]);
    await cote(p).waitFor();
    const f = await faits(p);
    expect([f['Demandes ouvertes'], f['Dernier appel']]).toEqual(['Une, urgente', 'Aucun noté']);
    expect(net(await cote(p).locator('.c-ch-etat').innerText())).toMatch(/^Essai jusqu'au \d\d\/\d\d\/\d{4} \(dans \d+ jours\)$/);
    const appeler = cote(p).locator('a[href^="tel:"]');
    expect([await appeler.getAttribute('href'), net(await appeler.innerText())]).toEqual([`tel:+216${chiffres}`, `${chiffres.slice(0, 2)} ${chiffres.slice(2, 5)} ${chiffres.slice(5)}`]);
    // Un seul geste en avant : celui de la ligne.
    expect((await cote(p).locator('.c-btn-principal').allInnerTexts()).map(net)).toEqual(['Ouvrir sa fiche']);
    await p.keyboard.press('Enter');
    await expect.poll(() => adresse(p)).toBe(`#/clients/${client}`);
    await expect.poll(() => p.locator('h1').first().innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe(nom);
    // La page ouverte, la recherche se range : le champ est vide, rien ne couvre la fiche.
    expect([await p.locator('.c-ch-panneau').count(), await p.locator('.c-ch input').inputValue()]).toEqual([0, '']);
    // Elle se range dans le geste, sans attendre la page (celle d'un autre client) : une recherche commencée aussitôt n'est pas effacée quand la page arrive.
    await ouvrirLaRecherche(p, voisin);
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(1);
    expect(await p.evaluate(async () => {
      const f = document.querySelector<HTMLFormElement>('form.c-ch'), champ = f?.querySelector('input');
      if (!f || !champ) return null;
      f.requestSubmit();
      // Le temps que l'écran se redessine, pas celui d'arriver sur la page.
      for (let n = 0; n < 5; n += 1) await Promise.resolve();
      const rangee = champ.value;
      // (1.390.480) Les premières lettres de la suivante, tapées avant que le navigateur ait annoncé la nouvelle adresse, restent : une machine lente les effaçait.
      const annoncee = new Promise((ok) => { addEventListener('hashchange', () => { setTimeout(ok, 50); }, { once: true }); });
      Reflect.set(HTMLInputElement.prototype, 'value', 'Su', champ);
      champ.dispatchEvent(new Event('input', { bubbles: true }));
      await annoncee;
      return [rangee, champ.value];
    })).toEqual(['', 'Su']);
    await expect.poll(() => p.locator('h1').first().innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe(voisin);
    // Partir par le menu la range aussi : la page suivante ne garde pas une recherche abandonnée.
    await ouvrirLaRecherche(p, voisin);
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(1);
    await cliquer(p.locator('.c-nav a[href="#/support"]').first());
    await expect.poll(() => adresse(p)).toMatch(/^#\/support/);
    await expect.poll(() => p.locator('.c-ch input').inputValue()).toBe('');
    // (02/01/2027) Arrivé par le menu, on l'ouvre et on tape avant que le navigateur l'ait annoncé : elle est de la nouvelle page, elle reste ; et repartir la range.
    const arrive = (hash: string, lettres: string) => p.evaluate(async ([h, l]) => {
      const champ = document.querySelector<HTMLInputElement>('form.c-ch input');
      if (!champ) return null;
      champ.blur();
      const annoncee = new Promise((ok) => { addEventListener('hashchange', () => { setTimeout(ok, 50); }, { once: true }); });
      location.hash = h;
      champ.focus();
      if (l) { Reflect.set(HTMLInputElement.prototype, 'value', l, champ); champ.dispatchEvent(new Event('input', { bubbles: true })); }
      await annoncee;
      return [champ.value, document.querySelectorAll('.c-ch-panneau').length];
    }, [hash, lettres] as const);
    expect(await arrive('#/clients', '')).toEqual(['', 1]);
    expect(await arrive('#/clients?vue=comptes', 'Me')).toEqual(['Me', 1]);
    await cliquer(p.locator('.c-nav a[href="#/support"]').first());
    await expect.poll(() => adresse(p)).toMatch(/^#\/support/);
    await expect.poll(() => p.locator('.c-ch input').inputValue()).toBe('');

    // Son numéro, avec les espaces qu'on entend : qui répond, puis ses membres.
    await ouvrirLaRecherche(p, `${chiffres.slice(0, 2)} ${chiffres.slice(2, 5)} ${chiffres.slice(5)}`);
    await expect.poll(() => groupes(p), { timeout: 15_000 }).toEqual(['Personnes']);
    expect(net(await lignes(p).first().innerText())).toContain('Dr Ines Hamdi');
    await p.keyboard.press('Enter');
    await expect.poll(() => adresse(p)).toBe(`#/clients/${client}?onglet=membres`);

    // Sa demande, par le numéro qu'elle a reçu : elle se lit, et sa fiche vient après.
    await ouvrirLaRecherche(p, `S-${String(demande.numero).padStart(4, '0')}`);
    const laDemande = lignes(p).filter({ hasText: `La caisse est arrêtée ${k}` });
    await expect.poll(() => laDemande.count(), { timeout: 15_000 }).toBe(1);
    expect(net(await laDemande.locator('.c-ch-bout').innerText())).toBe('Urgente');
    await laDemande.hover();
    await expect.poll(() => cote(p).locator('.c-btn').first().innerText().then(net).catch(() => '')).toBe('Lire la demande');
    expect(net(await cote(p).locator('.c-btn').nth(1).innerText())).toBe('Sa fiche');
    await cliquer(cote(p).getByRole('link', { name: 'Lire la demande', exact: true }));
    await expect.poll(() => adresse(p)).toContain(`demande=${demande.id}`);
    await expect.poll(() => p.locator('#sp-fil').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('Bonjour');
    // Une demande close se retrouve aussi, et le dit.
    await ouvrirLaRecherche(p, `logo est flou ${k}`);
    await expect.poll(() => lignes(p).first().locator('.c-ch-bout').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Close');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 120_000);

  it('au clavier : les flèches changent de ligne, Échap vide puis referme ; sans rien taper, les clients qu\'on vient d\'ouvrir', async () => {
    const p = await ouvrir(jS, { hash: `#/clients/${client}` });
    await expect.poll(() => p.locator('h1').first().innerText().then(net).catch(() => ''), { timeout: 20_000 }).toBe(nom);
    await p.keyboard.press('Control+k');
    await expect.poll(() => groupes(p)).toEqual(['Vus récemment']);
    expect(net(await lignes(p).first().locator('.c-ch-texte').innerText())).toBe(`${nom} Client`);
    // Deux cliniques : la ligne en cours suit les flèches, pour l'œil comme pour un lecteur d'écran, et fait le tour.
    await p.keyboard.type(`clinique ${k}`);
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(2);
    const enCours = () => p.evaluate(() => { const ici = document.querySelector('.c-ch-ici'), dit = document.querySelector('.c-ch input')?.getAttribute('aria-activedescendant'); return ici && ici.id === dit && ici.getAttribute('aria-selected') === 'true' ? ici.querySelector('b')?.textContent ?? '' : 'la ligne montrée n\'est pas la ligne dite'; });
    const premiere = await enCours();
    await p.keyboard.press('ArrowDown');
    const seconde = await enCours();
    expect([premiere, seconde].sort()).toEqual([voisin, nom].sort());
    await p.keyboard.press('ArrowDown');
    expect(await enCours()).toBe(premiere);
    await p.keyboard.press('ArrowUp');
    expect(await enCours()).toBe(seconde);
    // Rien à ce nom : la phrase le dit, avec le mot tapé.
    await p.locator('.c-ch input').fill(`introuvable ${k}`);
    await expect.poll(() => p.locator('.c-ch-rien').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe(`Rien ne répond à « introuvable ${k} ».`);
    await p.keyboard.press('Escape');
    expect([await p.locator('.c-ch input').inputValue(), await p.locator('.c-ch-panneau').count()]).toEqual(['', 1]);
    await p.keyboard.press('Escape');
    expect(await p.locator('.c-ch-panneau').count()).toBe(0);
    // Ailleurs dans la page, un clic la referme aussi.
    await p.keyboard.press('Control+k');
    await cliquer(p.locator('.c-ch input'));
    expect(await p.locator('.c-ch-panneau').count()).toBe(1);
    await p.mouse.click(1300, 860);
    await expect.poll(() => p.locator('.c-ch-panneau').count()).toBe(0);
    await fermer(p);
  }, 90_000);

  it('noter un appel et écrire, sans quitter la page où l\'on était', async () => {
    const p = await ouvrir(jS, { hash: '#/abonnements' });
    await pret(p);
    for (const [geste, dit] of [['Noter un appel', /appel/i], ['Écrire', /Écrire|message/i]] as const) {
      await ouvrirLaRecherche(p, `ephemere ${k}`);
      await cliquer(cote(p).getByRole('button', { name: geste, exact: true }));
      const d = p.getByRole('dialog');
      await d.waitFor({ timeout: 15_000 });
      expect(net(await d.innerText())).toMatch(dit);
      expect(net(await d.innerText())).toContain(nom);
      expect([await p.locator('.c-ch-panneau').count(), await adresse(p)]).toEqual([0, '#/abonnements']);
      await p.keyboard.press('Escape');
      await expect.poll(() => p.getByRole('dialog').count()).toBe(0);
    }
    await fermer(p);
  }, 90_000);

  it('une réponse lente ne remplace pas celle de la frappe suivante, et Entrée tapée avant toute réponse ouvre quand même la bonne fiche', async () => {
    const attentes: Record<string, number> = { [`clinique ${k}`]: 2500 };
    const p = await ouvrir(jS, { hash: '#/abonnements', avant: async (q) => { await q.route('**/v1/console/chercher**', async (r) => { await new Promise((ok) => setTimeout(ok, attentes[new URL(r.request().url()).searchParams.get('q') ?? ''] ?? 0)); await r.continue().catch(() => undefined); }); } });
    await pret(p);
    const champ = p.locator('.c-ch input');
    await champ.fill(`clinique ${k}`);
    await p.waitForTimeout(400);
    // Un mot plus long que le tirage de `k` : trois lettres, comme « lac », pouvaient s'y trouver (le 02/01/2027, « myf5lacn »).
    await champ.fill(`belvedere ${k}`);
    await expect.poll(() => lignes(p).first().locator('b').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe(voisin);
    await p.waitForTimeout(2600);
    expect((await lignes(p).locator('.c-ch-texte b').allInnerTexts()).map(net)).toEqual([voisin]);
    // Entrée avant la réponse : la seule organisation qui répond s'ouvre, comme avant.
    attentes[`ephemere ${k}`] = 4000;
    await champ.fill(`ephemere ${k}`);
    await champ.press('Enter');
    await expect.poll(() => adresse(p), { timeout: 15_000 }).toBe(`#/clients/${client}`);
    await fermer(p);
  }, 90_000);

  it('une facture à nous, pour la direction : son numéro, où elle en est, son montant ; elle ouvre les factures du client', async () => {
    const p = await ouvrir(jD, { avant: async (q) => { await q.route('**/v1/console/chercher**', async (r) => {
      const rep = await r.fetch(), j = await rep.json() as Record<string, unknown>, chez = { id: client, nom, cabinet: false };
      await r.fulfill({ json: { ...j, clients: [], personnes: [], factures: [
        { numero: 'FAC-2026-041', type: 'facture', montant: '1312.500', reste: '312.500', devise: 'TND', etat: 'partielle', entreprise: chez },
        { numero: 'AV-2026-003', type: 'avoir', montant: '120.000', reste: '0.000', devise: 'TND', etat: 'payee', entreprise: chez }] } });
    }); } });
    await pret(p);
    await ouvrirLaRecherche(p, `ephemere ${k}`);
    await expect.poll(() => groupes(p), { timeout: 15_000 }).toEqual(['Nos factures']);
    expect((await lignes(p).allInnerTexts()).map(net)).toEqual([`FAC-2026-041 Payée en partie, ${nom} 1 312,500 DT`, `AV-2026-003 Avoir, ${nom} 120,000 DT`]);
    await expect.poll(() => cote(p).locator('.c-btn').first().innerText().then(net).catch(() => '')).toBe('Voir la facture');
    await p.keyboard.press('Enter');
    await expect.poll(() => adresse(p)).toBe(`#/clients/${client}?onglet=factures`);
    await fermer(p);
  }, 60_000);

  it('la technique ne cherche que ses écrans : aucun client n\'est demandé au serveur', async () => {
    const demandes: string[] = [];
    const p = await ouvrir(jT, { avant: async (q) => { q.on('request', (r) => { if (/\/console\/(chercher|entreprises)/.test(r.url())) demandes.push(r.url()); }); } });
    await pret(p);
    await ouvrirLaRecherche(p, 'copie');
    // Trouvé par un mot de ce que la page contient, sous le nom qu'elle a dans le menu.
    await expect.poll(() => lignes(p).allInnerTexts().then((x) => x.map(net))).toEqual(['Sauvegardes Service']);
    // Le temps qu'une question parte, si elle devait partir : la frappe attend un court silence avant d'interroger.
    await p.waitForTimeout(500);
    await p.locator('.c-ch input').fill('ephemere');
    await expect.poll(() => p.locator('.c-ch-rien').innerText().then(net).catch(() => '')).toBe('Rien ne répond à « ephemere ».');
    await p.locator('.c-ch input').fill('alertes');
    await expect.poll(() => lignes(p).count()).toBeGreaterThan(0);
    await p.keyboard.press('Enter');
    await expect.poll(() => adresse(p)).toBe('#/service/incidents');
    expect(demandes).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('au téléphone : la loupe ouvre la recherche depuis chaque page, sans rien pousser ; chaque ligne se touche, et elle s\'ouvre', async () => {
    const p = await ouvrir(jS, { largeur: 390, hash: '#/clients' });
    const loupe = p.locator('.c-chercher-tel'), champ = p.locator('.c-ch input');
    await loupe.waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('h1').first().innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Clients');
    expect([await champ.isVisible(), await loupe.getAttribute('aria-expanded'), await loupe.getAttribute('aria-label')]).toEqual([false, 'false', 'Chercher un client, un numéro, un écran']);
    const haut = () => p.locator('h1').first().evaluate((x) => Math.round(x.getBoundingClientRect().top));
    const avant = await haut();
    await cliquer(loupe);
    // Le curseur y est déjà : on tape tout de suite ; la page dessous n'a pas bougé.
    expect(await p.evaluate(() => document.activeElement?.matches('.c-ch input') ?? false)).toBe(true);
    expect([await haut(), await loupe.getAttribute('aria-expanded')]).toEqual([avant, 'true']);
    await p.keyboard.type(`clinique ${k}`);
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(2);
    const m = await p.evaluate(() => {
      const c = document.querySelector('.c-ch input')?.getBoundingClientRect(), q = document.querySelector('.c-ch-panneau')?.getBoundingClientRect();
      return { dessous: !!c && !!q && q.top >= c.bottom, dedans: !!q && q.left >= 0 && q.right <= document.documentElement.clientWidth && q.bottom <= innerHeight, page: document.documentElement.scrollWidth <= document.documentElement.clientWidth, hautes: [...document.querySelectorAll('.c-ch-ligne')].every((x) => x.getBoundingClientRect().height >= 44) };
    });
    expect(m).toEqual({ dessous: true, dedans: true, page: true, hautes: true });
    // L'essentiel du client n'a pas la place à côté : toucher la ligne ouvre sa fiche, et la recherche se range.
    expect(await cote(p).isVisible()).toBe(false);
    await cliquer(lignes(p).filter({ hasText: nom }));
    await expect.poll(() => adresse(p)).toBe(`#/clients/${client}`);
    await expect.poll(() => champ.isVisible()).toBe(false);
    // La loupe la referme aussi, comme elle l'a ouverte ; Échap de même.
    await cliquer(loupe);
    expect(await champ.isVisible()).toBe(true);
    // Le doigt posé à côté du dessin de la loupe : le bouton reste le même du début à la fin du toucher.
    await loupe.click({ position: { x: 3, y: 22 } });
    await p.waitForTimeout(200);
    expect(await champ.isVisible()).toBe(false);
    await cliquer(loupe);
    await p.keyboard.press('Escape');
    expect(await champ.isVisible()).toBe(false);
    await fermer(p);
  }, 60_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien dans la recherche ouverte ; en langue factice, tout vient du catalogue', async () => {
    const chercher = (mot: string, attendu: string) => async (p: Page) => { await p.locator('.c-nav').waitFor({ state: 'attached', timeout: 20_000 }); await p.locator('h1').first().waitFor({ timeout: 20_000 }); await ouvrirLaRecherche(p, mot); await p.locator(attendu).first().waitFor({ timeout: 15_000 }); };
    const ECRANS: EcranConsole[] = [
      { nom: 'chercher-client', hash: '#/', geste: chercher(`ephemere ${k}`, '.c-ch-ligne .c-puce') },
      { nom: 'chercher-demande', hash: '#/', geste: chercher(`caisse est arretee ${k}`, '.c-ch-bout') },
      { nom: 'chercher-telephone', hash: '#/', geste: chercher(chiffres, '.c-ch-num') },
      { nom: 'chercher-rien', hash: '#/clients', geste: chercher(`introuvable ${k}`, '.c-ch-rien') },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(jS, { hash: e.hash, ...o }), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
