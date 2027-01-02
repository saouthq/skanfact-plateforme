// « Équipe » et « Journal », à la souris (1.390.518 ; docs/console.md ; web/console/src/ecrans/Equipe.tsx et Journal.tsx ; base 0339).
// Ce que le parcours vérifie :
//   - ce que chacun a fait : chaque nombre ouvre le journal sur ces gestes-là, de cette personne, sur cette période, et la liste en a autant ;
//   - ce que chaque rôle ouvre : neuf familles rangées comme le menu, repliées, qui disent « tout », « 3 sur 6 » ou rien ;
//   - le journal : le nombre à côté d'un choix est celui de la liste qu'il ouvre, l'autre choix gardé ; chaque choix s'enlève d'un clic ;
//   - un geste dit sur quoi il porte (la fiche écrite, l'évolution, l'incident), et une facture préparée tient en une phrase ;
//   - moins large, deux listes remplacent la colonne des choix, sans rien perdre ; au téléphone, une personne tient en quatre nombres côte à côte ;
//   - en clair et en sombre, à l'ordinateur et au téléphone, et en langue factice, l'instrument de la console ne trouve rien.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
// La base est partagée par plusieurs fichiers : des noms à soi, qu'aucun autre essai ne porte.
const k = String(Date.now() % 1_000_000);

describe('l\'équipe et le journal, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-equipe-journal-'));
  const erreurs: string[] = [];
  type Membre = { id: string; nom: string; role: 'direction' | 'support' | 'technique'; jeton: string };
  let amel: Membre, bilel: Membre, chiraz: Membre, ent = '';
  const CLIENT = `Menuiserie Zéphyr ${k}`;

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (prenom: string, nom: string) => {
    const email = `equipe518-${prenom}-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    return { email, jeton, id: String((await api('GET', '/moi', jeton)).corps.id) };
  };
  const membre = async (prenom: string, nom: string, role: Membre['role']): Promise<Membre> => {
    const { email, jeton, id } = await personne(prenom, nom);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la page de l\'équipe');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return { id, nom, role, jeton: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const ouvrir = async (hash: string, o: { qui?: Membre; largeur?: number; theme?: 'clair' | 'sombre'; factice?: boolean; doigt?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript(([j, t]) => {
      sessionStorage.setItem('skanfact.console.jeton', j);
      if (t) localStorage.setItem('skanfact.console.theme', t);
    }, [(o.qui ?? amel).jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${hash}`);
    await p.locator(hash.startsWith('#/equipe') ? '.c-eq-membres tbody tr' : '.c-jr-outils').first().waitFor({ timeout: 20_000 });
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  // Ce que chaque geste laisse au journal, écrit comme la console l'écrit.
  const geste = async (qui: Membre | null, g: string, o: { n?: number; motif?: string; ilYA?: string; entreprise?: string | null; avant?: unknown; apres?: unknown } = {}) => {
    for (let i = 0; i < (o.n ?? 1); i++) {
      await admin.query(`insert into plateforme.geste_console (qui, role, geste, motif, le, entreprise, avant, apres) values ($1, $2, $3, $4, now() - $5::interval, $6, $7, $8)`,
        [qui?.id ?? null, qui?.role ?? null, g, o.motif ?? `essai ${k} ${i + 1}`, o.ilYA ?? '1 second', o.entreprise ?? null, o.avant ? JSON.stringify(o.avant) : null, o.apres ? JSON.stringify(o.apres) : null]);
    }
  };
  const lignes = (p: Page) => p.locator('.c-table-journal tbody tr:not(.c-table-jour)');
  const combien = (p: Page, n: number) => expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(n);
  const adresse = (p: Page) => p.evaluate(() => location.hash);
  const rang = (p: Page, m: Membre) => p.locator('.c-eq-membres tbody tr', { hasText: m.nom });
  const nombres = (l: Locator) => l.locator('.c-eq-n').allInnerTexts().then((x) => x.map((t) => Number(net(t))));
  // Le nom entier d'un choix, jamais un morceau : une personne laissée là par un autre essai peut s'appeler « … du support ».
  const choix = (p: Page, texte: string) => p.locator('.c-au-cote .c-jr-choix button').filter({ has: p.locator('span', { hasText: new RegExp(`^${texte.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }) });
  const nombreDe = (l: Locator) => l.locator('b').innerText().then((t) => Number(net(t)));
  const choisis = (p: Page) => p.locator('.c-jr-choisi').allInnerTexts().then((x) => x.map(net));

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    amel = await membre('amel', `Amel Ferchichi${k}`, 'direction');
    bilel = await membre('bilel', `Bilel Kéfi${k}`, 'support');
    chiraz = await membre('chiraz', `Chiraz Lahmar${k}`, 'technique');
    const proprio = await personne('proprio', 'Une propriétaire');
    ent = String((await api('POST', '/entreprises', proprio.jeton, { raisonSociale: CLIENT })).corps.id);
    // Bilel : trois réponses aujourd'hui, deux il y a dix jours ; deux appels ; deux messages. Amel : un message à un client, un autre à plusieurs.
    await geste(bilel, 'support.repondre', { n: 3, entreprise: ent });
    await geste(bilel, 'support.repondre', { n: 2, entreprise: ent, ilYA: '10 days' });
    await geste(bilel, 'clients.appel', { n: 2, entreprise: ent, motif: 'appel : on s\'est parlé' });
    await geste(bilel, 'clients.ecrit', { n: 2, entreprise: ent });
    await geste(amel, 'clients.ecrit', { entreprise: ent });
    await geste(amel, 'lot.ecrire', { apres: { faits: 12, clients: 12 } });
    await geste(bilel, 'support.doc_ecrite', { motif: 'documentation du support', apres: { sorte: 'reponse', titre: `Rendre un trop-perçu ${k}` } });
    await geste(bilel, 'support.evolution_notee', { motif: 'demande d\'évolution', apres: { titre: `Une offre au poids ${k}` } });
    await geste(amel, 'factures.preparer', { entreprise: ent, motif: 'Renouvellement de l\'abonnement', apres: { offre: 'essentiel', periodicite: 'annuel', factureDu: '2026-12-31', factureAu: '2027-12-30', montantHt: '312.000', remise: { nature: 'cabinet', taux: 20, montantHt: '78.000' }, enPlus: [] } });
    await geste(amel, 'paiements.cout_ajoute', { motif: 'Relevé de décembre', apres: { mois: '2026-12', libelle: `Serveurs ${k}`, montant: '1180.000' } });
    await geste(chiraz, 'service.incident_ouvert', { motif: `La TTN ne répond plus ${k}`, apres: { ref: 'INC-2026-518', gravite: 'majeur', incident: '01a2cba2-965c-720c-9afe-ea3197b26989' } });
    // SkanFact tout seul : deux relances ; et un accès au dossier que le client vient d'accorder.
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into plateforme.relance_abonnement (entreprise, echeance, rang, partie_le) values ($1, '2020-01-05', 'j15', now()), ($1, '2020-01-05', 'j7', now())`, [ent]);
    await admin.query(`insert into plateforme.acces_support (entreprise, demandeur, motif, demande_le, accorde_le, accorde_par, heures, fin) values ($1, $2, $3, now(), now(), $4, 24, now() + interval '24 hours')`, [ent, bilel.id, `Relire son import ${k}`, proprio.id]);
    await admin.query('commit');
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('ce que chacun a fait : chaque nombre ouvre le journal sur ce qu\'il compte, et la liste en a autant ; sept jours ou trente', async () => {
    const p = await ouvrir('#/equipe');
    const sept = await nombres(rang(p, bilel));
    expect(sept.slice(0, 3)).toEqual([3, 2, 2]);
    expect(sept[3]).toBeGreaterThanOrEqual(9);
    // Les réponses : ces gestes-là, cette personne, ces sept jours.
    await cliquer(rang(p, bilel).locator('.c-eq-n a').first());
    await combien(p, 3);
    expect(await adresse(p)).toBe(`#/journal?qui=${bilel.id}&geste=support.repondre&plage=7j`);
    expect(await choisis(p)).toEqual([bilel.nom, 'Réponse à une demande de support']);
    // Les messages : à un client ou à plusieurs, les deux gestes ensemble.
    await p.goBack();
    await expect.poll(async () => (await nombres(rang(p, amel)).catch(() => []))[2]).toBe(2);
    await cliquer(rang(p, amel).locator('.c-eq-n').nth(2).locator('a'));
    await combien(p, 2);
    expect(await choisis(p)).toEqual([amel.nom, 'Message au contact, Message à plusieurs clients']);
    // Trente jours : les réponses d'avant comptent ; le journal s'ouvre sur trente jours, sa période de départ.
    await p.goBack();
    await cliquer(p.locator('.c-eq-liste-tete .c-pilule', { hasText: '30 jours' }));
    await expect.poll(async () => (await nombres(rang(p, bilel)))[0]).toBe(5);
    const trente = await nombres(rang(p, bilel));
    // Toute l'équipe : la somme de chaque colonne.
    const tous = await Promise.all((await p.locator('.c-eq-membres tbody tr:not(.c-eq-total)').all()).map(nombres));
    expect(await nombres(p.locator('.c-eq-total'))).toEqual([0, 1, 2, 3].map((c) => tous.reduce((s, x) => s + (x[c] ?? 0), 0)));
    await cliquer(rang(p, bilel).locator('.c-eq-n a').last());
    await combien(p, trente[3] ?? -1);
    expect(await adresse(p)).toBe(`#/journal?qui=${bilel.id}`);
    // Un zéro n'ouvre rien : la technique n'a répondu à personne.
    await p.goBack();
    await expect.poll(async () => (await nombres(rang(p, chiraz)).catch(() => []))[0]).toBe(0);
    expect(await rang(p, chiraz).locator('.c-eq-n').first().locator('a').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('ce que chaque rôle ouvre : les familles du menu, repliées ; chacune dit tout, rien, ou combien sur combien, et s\'ouvre sur ses gestes', async () => {
    const p = await ouvrir('#/equipe');
    const familles = p.locator('.c-eq-famille');
    await expect.poll(() => familles.count(), { timeout: 15_000 }).toBe(9);
    const noms = (await familles.locator('summary b').allInnerTexts()).map(net);
    expect(noms).toEqual(['Aujourd\'hui', 'Clients', 'Support', 'Argent', 'Service', 'Versions et modules', 'Croissance', 'Équipe et journal', 'Réglages']);
    // Les mêmes mots que le menu de gauche, dans le même ordre.
    const menu = net(await p.locator('.c-nav').innerText());
    expect(noms.map((x) => menu.indexOf(x))).toEqual([...noms.map((x) => menu.indexOf(x))].sort((a, b) => a - b));
    expect(noms.filter((x) => !menu.includes(x))).toEqual([]);
    expect(await familles.evaluateAll((l) => l.filter((d) => (d as HTMLDetailsElement).open).length)).toBe(0);
    const part = (i: number, r: string) => familles.nth(i).locator(`summary [data-role="${r}"]`);
    // La direction ouvre tout, partout ; le nombre du support est celui des gestes qu'on lit en ouvrant la famille.
    for (let i = 0; i < 9; i++) expect(net(await part(i, 'direction').innerText()), noms[i]).toMatch(/Tout$/);
    expect(net(await part(6, 'support').innerText())).toMatch(/—$/);
    await cliquer(familles.nth(2).locator('summary'));
    const gestes = familles.nth(2).locator('tbody tr');
    const oui = await gestes.evaluateAll((l) => l.filter((tr) => !(tr.querySelectorAll('td')[2] as HTMLElement | undefined)?.querySelector('.c-eq-droit-non')).length);
    expect(await gestes.count()).toBeGreaterThan(oui);
    expect(net(await part(2, 'support').innerText())).toMatch(new RegExp(`${oui} sur ${await gestes.count()}$`));
    expect(await gestes.first().isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('le journal : le nombre à côté d\'un choix est celui de la liste qu\'il ouvre ; les choix se croisent, et chacun s\'enlève d\'un clic', async () => {
    const p = await ouvrir(`#/journal?qui=${bilel.id}`);
    await expect.poll(() => choix(p, bilel.nom).getAttribute('aria-pressed')).toBe('true');
    const tout = await nombreDe(choix(p, bilel.nom));
    await combien(p, tout);
    // Ce que seule la direction fait, chez quelqu'un du support : rien, et le nombre le dit avant qu'on touche.
    expect(await nombreDe(choix(p, 'Réservés à la direction'))).toBe(0);
    // Ses gestes du support, puis ceux envers les clients : le nombre annoncé, puis la liste.
    for (const sorte of ['Support', 'Clients']) {
      const n = await nombreDe(choix(p, sorte));
      expect(n).toBeGreaterThan(1);
      await cliquer(choix(p, sorte));
      await combien(p, n);
      expect((await lignes(p).locator('.c-jr-famille').allInnerTexts()).map(net)).toEqual(Array.from({ length: n }, () => sorte));
    }
    // La sorte gardée, une autre personne : le nombre à côté de son nom suit la sorte (la technique n'a rien fait envers un client).
    expect(await nombreDe(choix(p, chiraz.nom))).toBe(0);
    expect(await choisis(p)).toEqual([bilel.nom, 'Clients']);
    // Un choix s'enlève d'un clic ; « Effacer les filtres » enlève les autres.
    await cliquer(p.locator('.c-jr-choisi[data-choix="qui"]'));
    await expect.poll(() => choisis(p)).toEqual(['Clients']);
    await p.locator('.c-jr-outils input').fill(CLIENT);
    await expect.poll(() => choisis(p)).toEqual(['Clients', `« ${CLIENT} »`]);
    await cliquer(choix(p, 'Toutes'));
    // Chez ce client : tout ce qu'on y a fait, puis ce que seule la direction fait, puis ce que SkanFact a fait seul.
    const chez = await nombreDe(choix(p, 'Toute l\'équipe'));
    expect(chez).toBe(11);
    await combien(p, chez);
    const reserves = await nombreDe(choix(p, 'Réservés à la direction'));
    expect(reserves).toBe(1);
    await cliquer(choix(p, 'Réservés à la direction'));
    await combien(p, reserves);
    expect(await lignes(p).locator('.c-jr-reserve').count()).toBe(1);
    expect(await nombreDe(choix(p, 'Faits par SkanFact tout seul'))).toBe(2);
    await cliquer(choix(p, 'Faits par SkanFact tout seul'));
    await expect.poll(async () => (await lignes(p).locator('.c-jr-quoi b').allInnerTexts()).map(net), { timeout: 15_000 }).toEqual(['Relance partie', 'Relance partie']);
    await cliquer(p.locator('.c-jr-choisis .c-lien-bouton'));
    await expect.poll(() => p.locator('.c-jr-choisis').count()).toBe(0);
    expect(await p.locator('.c-jr-outils input').inputValue()).toBe('');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('un geste dit sur quoi il porte : la fiche écrite, l\'évolution, l\'incident ; une facture préparée tient en une phrase, un coût ne répète pas son mois', async () => {
    const p = await ouvrir(`#/journal?qui=${bilel.id}`);
    const ligne = (texte: string) => lignes(p).filter({ hasText: texte }).first();
    const dite = (texte: string) => ligne(texte).locator('.c-jr-geste').innerText().then(net);
    await expect.poll(() => dite(`Rendre un trop-perçu ${k}`).catch(() => ''), { timeout: 15_000 }).toBe(`Fiche de la documentation écrite Rendre un trop-perçu ${k}`);
    expect(await ligne(`Rendre un trop-perçu ${k}`).locator('.c-jr-sur a').getAttribute('href')).toBe('#/support?vue=doc');
    expect(await dite(`Une offre au poids ${k}`)).toBe(`Évolution notée Une offre au poids ${k}`);
    // Un motif que quelqu'un a écrit, lui, se lit.
    expect(await dite('Appel noté')).toBe(`Appel noté ${CLIENT} « appel : on s'est parlé »`);
    await p.evaluate((h) => { location.hash = h; }, `#/journal?qui=${amel.id}`);
    await expect.poll(() => dite('Facture d\'abonnement préparée').catch(() => ''), { timeout: 15_000 })
      .toBe(`Facture d'abonnement préparée ${CLIENT} « Renouvellement de l'abonnement » Essentiel, à l'année, du 31/12/2026 au 30/12/2027 : 312,000 DT hors taxes, remise du cabinet (20 %) : −78,000 DT`);
    expect(await dite(`Serveurs ${k}`)).toBe(`Coût du mois saisi Les coûts de décembre 2026 « Relevé de décembre » Serveurs ${k} : 1 180,000 DT`);
    await p.evaluate((h) => { location.hash = h; }, `#/journal?qui=${chiraz.id}`);
    await expect.poll(() => dite('Incident ouvert').catch(() => ''), { timeout: 15_000 }).toBe(`Incident ouvert INC-2026-518 « La TTN ne répond plus ${k} »`);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('un dossier ouvert se dit à côté du journal, et y mène ; les accès se lisent sur toute la largeur', async () => {
    const p = await ouvrir('#/journal');
    // D'autres fichiers peuvent en avoir ouvert un aussi : la carte nomme celui qui finit le premier.
    await p.locator('#jr-ouvert').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('.c-jr-ouverts').innerText())).toMatch(/^(un ouvert|\d+ ouverts)$/i);
    await cliquer(p.locator('.c-au-carte[aria-labelledby="jr-ouvert"] button'));
    const acces = p.locator('.c-jr-un-acces', { hasText: `Relire son import ${k}` });
    await acces.waitFor({ timeout: 15_000 });
    expect(net(await acces.innerText())).toMatch(new RegExp(`^${CLIENT} demandé le .+ par ${bilel.nom} `));
    // Plus de colonne des choix : ils ne valent pas pour cette liste, qui prend sa place.
    expect(await p.locator('.c-au-cote').count()).toBe(0);
    const [l, fil] = await Promise.all([acces.boundingBox(), p.locator('.c-principal').boundingBox()]);
    expect(Math.abs((l?.x ?? 0) - (fil?.x ?? 0))).toBeLessThan(2);
    expect(Math.abs((l?.width ?? 0) - (fil?.width ?? 0))).toBeLessThan(3);
    await fermer(p);
  }, 60_000);

  it('moins large : deux listes remplacent la colonne des choix, sans rien perdre ; et rien ne se coupe, du portable à la tablette', async () => {
    const p = await ouvrir(`#/journal?qui=${bilel.id}`, { largeur: 1024 });
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBeGreaterThan(5);
    expect(await p.locator('.c-au-cote').isVisible()).toBe(false);
    const qui = p.locator('.c-jr-etroit select').first(), sorte = p.locator('.c-jr-etroit select').last();
    expect(await qui.inputValue()).toBe(bilel.id);
    // La liste le dit déjà : pas de rappel dessous ; un geste choisi, lui, se rappelle.
    expect(await p.locator('.c-jr-choisis').isVisible()).toBe(false);
    await qui.selectOption(amel.id);
    await sorte.selectOption('reserves');
    await expect.poll(async () => { const n = await lignes(p).count(); return n > 0 && n === await lignes(p).locator('.c-jr-reserve').count(); }, { timeout: 15_000 }).toBe(true);
    await sorte.selectOption('clients');
    await p.locator('.c-vide').waitFor({ timeout: 15_000 });
    await fermer(p);
    // À 1 440 points, la colonne est là, et pas les deux listes.
    const large = await ouvrir(`#/journal?qui=${bilel.id}`);
    expect([await large.locator('.c-au-cote').isVisible(), await large.locator('.c-jr-etroit').isVisible()]).toEqual([true, false]);
    await fermer(large);
    for (const largeur of [1440, 1366, 1280, 1270, 1190, 1180, 1024, 900, 768]) {
      const e = await ouvrir('#/equipe', { largeur });
      // Sept colonnes : sous 1 280 points, ce qui est à côté passe dessous, et le nom garde sa place.
      const [cote, fil] = await Promise.all([e.locator('.c-au-cote').boundingBox(), e.locator('.c-au-fil').boundingBox()]);
      expect((cote?.y ?? 0) >= (fil?.y ?? 0) + (fil?.height ?? 0) - 1, `à côté ou dessous, à ${largeur}`).toBe(largeur < 1280);
      const vu = await e.evaluate(() => ({
        deCote: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        // Une case dont le texte dépasse mord sur sa voisine (l'adresse, seule, se coupe par trois points : elle se relit au survol).
        mordent: [...document.querySelectorAll<HTMLElement>('.c-eq-membres :is(th, td):not(.c-eq-menu)')].filter((c) => c.scrollWidth > c.clientWidth + 1).map((c) => c.innerText),
      }));
      expect(vu, String(largeur)).toEqual({ deCote: 0, mordent: [] });
      await fermer(e);
    }
    // (02/01/2027) Au doigt, les trois points d'une ligne font 44 points : ils restent dans leur case, et la page d'une tablette couchée ne glisse pas de côté.
    for (const largeur of [1366, 1280, 1180, 1024, 900]) {
      const e = await ouvrir('#/equipe', { largeur, doigt: true });
      await e.locator('.c-eq-membres .c-menu-btn').first().waitFor({ timeout: 15_000 });
      const vu = await e.evaluate(() => ({
        deCote: Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth),
        dehors: [...document.querySelectorAll<HTMLElement>('.c-eq-membres .c-menu-btn')].map((b) => Math.round(b.getBoundingClientRect().right - (b.closest('table')?.getBoundingClientRect().right ?? 0))).filter((n) => n > 0),
        large: Math.round(document.querySelector('.c-eq-membres .c-menu-btn')?.getBoundingClientRect().width ?? 0),
      }));
      expect(vu, `au doigt, à ${largeur}`).toEqual({ deCote: 0, dehors: [], large: 44 });
      await fermer(e);
    }
  }, 120_000);

  it('au téléphone : une personne, ses quatre nombres côte à côte, puis sa charge et sa dernière visite ; toucher le nom d\'un nombre l\'ouvre', async () => {
    const p = await ouvrir('#/equipe', { largeur: 390, doigt: true });
    const r = rang(p, bilel);
    const hauts = await r.locator('.c-eq-n').evaluateAll((l) => l.map((c) => Math.round(c.getBoundingClientRect().top)));
    expect(new Set(hauts).size).toBe(1);
    expect((await r.boundingBox())?.height).toBeLessThan(215);
    const total = p.locator('.c-eq-total .c-eq-n');
    expect(new Set(await total.evaluateAll((l) => l.map((c) => Math.round(c.getBoundingClientRect().top)))).size).toBe(1);
    // « Support, — » : le « non » que lit une voix ne s'écrit pas à côté du tiret.
    expect(await p.locator('.c-eq-famille').nth(6).locator('[data-role="support"] span').evaluateAll((l) => l.filter((s) => s.getBoundingClientRect().width > 1).map((s) => s.textContent))).toEqual(['Support', '—']);
    expect(await p.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth))).toBe(0);
    // Le doigt sur « Appels », sous le nombre.
    await r.evaluate((e) => e.scrollIntoView({ block: 'center' }));
    const appels = await r.locator('.c-eq-n').nth(1).boundingBox();
    await p.touchscreen.tap((appels?.x ?? 0) + 12, (appels?.y ?? 0) + (appels?.height ?? 0) - 6);
    await combien(p, 2);
    expect(await adresse(p)).toBe(`#/journal?qui=${bilel.id}&geste=clients.appel&plage=7j`);
    // Deux liens d'un même geste ne se couvrent pas : le client d'abord, la demande ensuite.
    expect(await lignes(p).first().locator('.c-jr-sur a').evaluate((a) => { const x = document.createRange(); x.selectNodeContents(a); const b = x.getBoundingClientRect(); return a.contains(document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)); })).toBe(true);
    // Un mot sans coupure (le code d'une nouveauté, une adresse) revient à la ligne dans son geste, au lieu de sortir de l'écran.
    // (`innerWidth` suit ce qui déborde sur un téléphone : on compare à la largeur de la page.)
    const dehors = await p.evaluate(() => ['.c-jr-sur', '.c-jr-change'].map((c) => {
      const x = document.querySelector<HTMLElement>(`.c-jr-quoi ${c}, .c-jr-detail ${c}`);
      if (!x) return `${c} absent`;
      x.textContent = `abonnement.ecran.${'nouveaute'.repeat(8)}`;
      return Math.round(Math.max(0, x.getBoundingClientRect().right - document.documentElement.clientWidth));
    }));
    expect(dehors).toEqual([0, 0]);
    await fermer(p);
  }, 60_000);

  it('le support lit ses propres gestes, sans l\'équipe ni les réservés', async () => {
    const p = await ouvrir('#/journal', { qui: bilel });
    await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBeGreaterThan(5);
    expect(new Set((await p.locator('.c-jr-qui-cellule b').allInnerTexts()).map(net))).toEqual(new Set([bilel.nom]));
    expect((await p.locator('.c-au-cote h2').allInnerTexts()).map(net).filter((t) => !/dossier/i.test(t))).toEqual(['Quelle sorte']);
    expect(await nombreDe(choix(p, 'Toutes'))).toBe(await lignes(p).count());
    await fermer(p);
  }, 60_000);

  it('les deux pages, en clair et en sombre, à l\'ordinateur et au téléphone : l\'instrument ne trouve rien ; en langue factice, tout vient du catalogue', async () => {
    await api('POST', '/console/equipe/invitations', amel.jeton, { email: `equipe518-attend-${k}@exemple.tn`, role: 'support', motif: 'une invitation qui attend' });
    const ECRANS: EcranConsole[] = [
      { nom: 'equipe-518', hash: '#/equipe', geste: async (p) => { await p.locator('.c-eq-regler li').first().waitFor({ timeout: 20_000 }); for (const i of [2, 6]) await cliquer(p.locator('.c-eq-famille > summary').nth(i)); } },
      { nom: 'journal-choix', hash: `#/journal?qui=${bilel.id}&geste=support.repondre,clients.appel`, geste: async (p) => { await expect.poll(() => lignes(p).count(), { timeout: 15_000 }).toBe(7); } },
      { nom: 'journal-factures', hash: `#/journal?qui=${amel.id}`, geste: async (p) => { await lignes(p).first().waitFor({ timeout: 15_000 }); } },
      { nom: 'journal-acces', hash: '#/journal', geste: async (p) => { await cliquer(p.locator('.c-jr-onglets button').last()); await p.locator('.c-jr-un-acces').first().waitFor({ timeout: 15_000 }); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(e.hash, o), photos: path.join(RACINE, 'dist/photos') });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
