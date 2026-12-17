// (1.390.310) Importer un dossier entier (maquette validée par Skander le 16/12/2026 : « Oui construis-le ») : son frère veut
// « tout importer » de son dossier (photos de factures rangées par mois, tableaux). L'IA est jouée par un essai. Ce que le
// parcours vérifie, écran ET données :
//   - choisir le dossier n'envoie RIEN : le plan se fait sur l'ordinateur, d'après les noms ;
//   - le plan compte ce qu'il a trouvé : les factures (une photo en double ignorée), le tableau des clients, ce qui est
//     laissé de côté avec sa raison, et les fichiers du système même pas comptés ;
//   - « Importer » ENVOIE les factures au serveur (1.390.312), qui les lit lui-même, l'ordinateur fermé (deux lectures par
//     l'IA, pas trois) ; elles entrent dans la pile sans recharger la page ; le suivi le dit, puis « Vérifier en série » ;
//   - le tableau des clients s'importe par l'import de sa page, lu sur l'ordinateur (aucun envoi), avec son aperçu.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { libererMatricule } from '../matricule-libre.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PHOTO = path.join(RACINE, 'tests/donnees/lecture/quincaillerie-photo.jpg');
const NOUS = '7654321B/A/M/000';
// Deux factures de Bureau Plus Sfax, nettes (aucun doute) : des montants qui ne tombent pas ronds.
const FACTURE_A: ReponseIA = {
  estUneFacture: true, fournisseur: 'Bureau Plus Sfax',
  matricules: [{ valeur: '1390022T/A/M/000', de: 'emetteur' }, { valeur: NOUS, de: 'client' }],
  numero: 'BP-7001', date: '2026-10-05', echeance: null, objet: null, devise: 'TND',
  lignes: [{ designation: 'Ramettes A4', quantite: '11', prixUnitaire: '12.350', remise: null, tauxTva: '19', totalHT: '135.850', zone: [60, 330, 880, 40] }],
  totalHT: '135.850', totalTVA: '25.812', timbre: '1.000', fodec: null, retenue: null, totalTTC: '162.662', netAPayer: '162.662',
  // (1.390.308) Où se lit chaque case, en millièmes de l'image : l'écran « Vérifier en série » y pose ses repères.
  ou: [{ champ: 'numero', texte: 'Facture n° BP-7001', zone: [620, 60, 300, 40] }, { champ: 'date', texte: 'Date : 05/10/2026', zone: [620, 110, 300, 40] },
    { champ: 'totalTTC', texte: 'Net à payer 162,662', zone: [600, 760, 330, 50] }],
  doutes: [],
};
const FACTURE_B: ReponseIA = {
  ...FACTURE_A, numero: 'BP-7002', date: '2026-10-12',
  lignes: [{ designation: 'Cartouches d\'encre', quantite: '3', prixUnitaire: '48.900', remise: null, tauxTva: '19', totalHT: '146.700' }],
  totalHT: '146.700', totalTVA: '27.873', totalTTC: '175.573', netAPayer: '175.573',
};

describe('un dossier entier importé', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-import-dossier-'));
  const envois: Buffer[] = [];
  // L'IA jouée : chaque photo porte, à sa fin, le nom de la facture qu'elle montre ; la troisième fait tomber l'IA.
  const lenteur = 0;
  const ia: AppelIA = async ({ fichier }) => {
    envois.push(fichier);
    if (lenteur) await new Promise((ok) => setTimeout(ok, lenteur));
    const queue = fichier.subarray(-40).toString('latin1');
    if (queue.includes('FACTURE-C')) throw new Error('surcharge jouée');
    const r = queue.includes('FACTURE-B') ? FACTURE_B : FACTURE_A;
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(r) }] };
  };
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_LECTURE_FOND_MS: '200' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();

  // Nadia, son atelier et Bureau Plus Sfax, déjà dans ses fournisseurs avec son matricule (sauf `sansFournisseur`).
  async function nadia(reglage: Record<string, unknown> = {}, sansFournisseur = false) {
    const email = `nadia-ia-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Atelier Nadia' })).corps.id);
    type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    await libererMatricule(inject('pgAdmin'), NOUS);
    const ok = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Atelier Nadia', matricule: NOUS, ...reglage } },
      ...(sansFournisseur ? [] : [{ collection: 'suppliers', cle: 'bureau', rang: 0, revision: null, contenu: { id: 'bureau', name: 'Bureau Plus Sfax', matricule: '1390022T/A/M/000' } }]),
    ] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);
    return { jeton, ent };
  }
  async function ouvrir(jeton: string, ent: string, viewport = { width: 1440, height: 900 }) {
    const cn = await navigateur.newContext({ viewport, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/new`);
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toMatch(/achat/i);
    await plusTard(p);
    return { p, erreurs, fermer: () => cn.close() };
  }

  type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any


  it('le dossier « jolene » : un plan sans rien envoyer, deux factures lues, la copie ignorée, les clients importés par leur page', async () => {
    const { jeton, ent } = await nadia();
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
    const de = async (col: string) => (await objets()).filter((o) => o.collection === col).map((o) => o.contenu);
    const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'dossier-'));
    const jolene = path.join(racine, 'jolene');
    const ecrire = (rel: string, contenu: Buffer | string) => { const f = path.join(jolene, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, contenu); };
    const photo = (marque: string) => Buffer.concat([fs.readFileSync(PHOTO), Buffer.from(marque, 'latin1')]);
    // (1.390.326) La copie (IMG_10) écrite avant l'original (IMG_9) : seul le tri du dossier (« IMG_9 avant IMG_10 »)
    // garde l'original. Par l'ordre d'écriture, par celui des octets ou par l'ordre alphabétique, la copie passerait
    // devant : la preuve V10MZ restait verte sur GitHub quand le dossier y arrivait déjà dans le bon ordre.
    ecrire('01-2026/IMG_10.JPG', photo('FACTURE-A'));
    ecrire('01-2026/IMG_9.JPG', photo('FACTURE-A'));
    ecrire('02-2026/IMG_0002.JPG', photo('FACTURE-B'));
    ecrire('clients.csv', 'Nom;Téléphone\nHôtel Dar El Marsa;71 234 567\nCafé Ennour;98 765 432\n');
    // (1.390.328) Un tableur au nom muet, reconnu à ses colonnes ; un autre que rien ne reconnaît : la question se pose.
    ecrire('Feuille sans titre.csv', 'Nom;CIN;Poste;Salaire de base\nAhmed Ben Ali;01234567;Cuisinier;1200\n');
    ecrire('notes.csv', 'Quoi;Combien\nCafé;3\n');
    ecrire('cuisine.mp4', Buffer.alloc(2048, 7));
    ecrire('.DS_Store', Buffer.alloc(64, 1));

    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    await p.locator('#import-dossier').click();
    const choisir = p.locator('#modal-root .modal').filter({ hasText: 'Importer un dossier entier' });
    await expect.poll(() => choisir.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await choisir.innerText())).toContain('Rien ne part à cette étape');
    await p.screenshot({ path: path.join(PHOTOS, 'import-dossier-1-choisir.png') });
    const choix = p.waitForEvent('filechooser');
    await choisir.locator('#dos-choisir').click();
    await (await choix).setFiles(jolene);

    // Le plan : sur l'ordinateur, rien n'est parti.
    const plan = p.locator('#modal-root .modal').filter({ hasText: 'Voici ce que j\'ai trouvé dans « jolene »' });
    await expect.poll(() => plan.isVisible(), { timeout: 15_000 }).toBe(true);
    expect(envois).toHaveLength(0);
    const texte = net(await plan.innerText());
    expect(texte).toContain('7 fichiers');
    expect(texte).toContain('2 sous-dossiers, janvier 2026 → février 2026');
    expect(texte).toContain('1 photo en double, ignorée');
    expect(texte).toContain('Factures d\'achat 2');
    expect(texte).toContain('clients.csv');
    // Chaque tableau montre ses colonnes, lues sur l'ordinateur, et UNE question : « C'est : … ».
    const ligne = (nom: string) => plan.locator('li[data-dos-doc]').filter({ hasText: nom });
    expect(net(await ligne('clients.csv').innerText())).toContain('Colonnes : Nom · Téléphone (2 lignes)');
    expect(await ligne('clients.csv').locator('select').inputValue()).toBe('clients');
    expect(net(await ligne('Feuille sans titre.csv').innerText())).toContain('Colonnes : Nom · CIN · Poste · Salaire de base (1 ligne)');
    expect(await ligne('Feuille sans titre.csv').locator('select').inputValue()).toBe('salaries');
    expect(net(await ligne('Feuille sans titre.csv').innerText())).toContain('reconnu à ses colonnes');
    expect(await ligne('notes.csv').locator('select').inputValue()).toBe('');
    expect(net(await ligne('notes.csv').innerText())).toContain('Je ne l\'ai pas reconnu : dis-moi ce que c\'est.');
    expect(await ligne('notes.csv').getAttribute('class')).toBe('dos-question');
    expect(await plan.locator('#dos-go').innerText()).toBe('Importer 2 factures et 2 tableaux');
    // « Ne pas l'importer », choisi : le tableau sort du compte et reste sur l'ordinateur (la question est répondue).
    await ligne('Feuille sans titre.csv').locator('select').selectOption('');
    expect(await ligne('Feuille sans titre.csv').getAttribute('class')).toBeNull();
    expect(net(await ligne('Feuille sans titre.csv').innerText())).toContain('Il reste sur ton ordinateur.');
    expect(net(await ligne('Feuille sans titre.csv').innerText())).not.toContain('reconnu à ses colonnes');
    expect(texte).toContain('Laissés de côté 1');
    expect(texte).toContain('Pour trier, rien n\'est parti');
    expect(await plan.locator('#dos-go').innerText()).toBe('Importer 2 factures et 1 tableau');
    expect(net(await plan.locator('#dos-partent').innerText())).toContain('les 2 factures (photos réduites). Le reste se lit sur ton ordinateur.');
    await plan.locator('details').last().locator('summary').click();
    expect(net(await plan.innerText())).toContain('jolene/cuisine.mp4 — vidéo');
    await p.screenshot({ path: path.join(PHOTOS, 'import-dossier-2-plan.png') });
    await plan.locator('#dos-go').click();

    // Le suivi : deux lectures (la copie n'est pas partie), puis « Vérifier en série ».
    const suivi = p.locator('#modal-root .modal').filter({ hasText: 'Import du dossier « jolene »' });
    await expect.poll(() => suivi.isVisible(), { timeout: 10_000 }).toBe(true);
    await expect.poll(async () => net(await suivi.innerText()), { timeout: 60_000 }).toContain('Factures d\'achat : 2 sur 2 lues par le serveur Toutes lues.');
    expect(envois).toHaveLength(2);
    await expect.poll(async () => (await de('aVerifier')).map((x) => x.nom).sort(), { timeout: 15_000 }).toEqual(['IMG_0002.JPG', 'IMG_9.JPG']);
    expect((await de('purchases')).length).toBe(0);
    await expect.poll(() => suivi.locator('#dos-serie').innerText(), { timeout: 30_000 }).toBe('Vérifier en série (2)');
    await p.screenshot({ path: path.join(PHOTOS, 'import-dossier-3-suivi.png') });

    // Fermé, le suivi se rouvre depuis la pile des achats, tant qu'un tableau attend.
    await suivi.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect.poll(() => suivi.count()).toBe(0);
    await expect.poll(async () => net(await p.locator('#pile-encours').innerText()), { timeout: 10_000 }).toContain('Dossier « jolene » 1 tableau à importer');
    await p.screenshot({ path: path.join(PHOTOS, 'import-dossier-4-pile.png') });
    await p.locator('#pile-dossier').click();
    await expect.poll(() => suivi.isVisible(), { timeout: 10_000 }).toBe(true);

    // Le tableau des clients : l'import de sa page, rempli sur l'ordinateur ; rien de plus n'est parti.
    await suivi.locator('[data-dos-imp="0"]').click();
    const imp = p.locator('#modal-root .modal').filter({ hasText: 'Importer mes clients' });
    await expect.poll(() => imp.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(await imp.locator('#imp-texte').inputValue()).toContain('Hôtel Dar El Marsa');
    await expect.poll(() => imp.locator('#imp-ok').isEnabled(), { timeout: 10_000 }).toBe(true);
    await imp.locator('#imp-ok').click();
    await expect.poll(async () => (await de('clients')).map((c) => c.name).sort(), { timeout: 15_000 }).toEqual(['Café Ennour', 'Hôtel Dar El Marsa']);
    expect(envois).toHaveLength(2);

    // Tout est ouvert : la pile ne propose plus le dossier.
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 10_000 }).toContain('Vérifier en série');
    expect(await p.locator('#pile-dossier').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  // (1.390.315, vu sur dev le 16/12/2026) Des photos qui ne partent pas : l'une dont le DÉPÔT est refusé, l'autre
  // déposée mais dont la DEMANDE de lecture est refusée. Le suivi les nomme, avec leur raison ; « Renvoyer » ne renvoie
  // qu'elles, dans le lot du dossier ; celle déjà partie ne repart pas, et la photo déposée ne se redépose pas.
  it('une photo pas partie se nomme, avec sa raison, et se renvoie seule', async () => {
    const { jeton, ent } = await nadia();
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
    const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'dossier-'));
    const ecrire = (rel: string, marque: string) => { const f = path.join(racine, 'sami', rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.concat([fs.readFileSync(PHOTO), Buffer.from(marque, 'latin1')])); };
    ecrire('10-2026/IMG_0101.JPG', 'FACTURE-A');
    ecrire('10-2026/IMG_0102.JPG', 'FACTURE-B');
    ecrire('11-2026/IMG_0103.JPG', 'FACTURE-A, troisième photo');
    const avant = envois.length;
    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    let refuser = 1, coupe = 1, demandes = 0, depots = 0;
    await p.route('**/pieces-jointes', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      depots++;
      if (coupe > 0 && String(r.request().postDataJSON()?.nom) === 'IMG_0103.JPG') { coupe--; return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ motif: 'Le dépôt a été coupé : réessaie.' }) }); }
      return r.continue();
    });
    await p.route('**/achats/lectures-attente', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      demandes++;
      if (refuser > 0 && String(r.request().postDataJSON()?.nom) === 'IMG_0102.JPG') { refuser--; return r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ motif: 'Le serveur est en maintenance : réessaie dans un instant.' }) }); }
      return r.continue();
    });
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    await p.locator('#import-dossier').click();
    const choix = p.waitForEvent('filechooser');
    await p.locator('#dos-choisir').click();
    await (await choix).setFiles(path.join(racine, 'sami'));
    await p.locator('#dos-go').click();

    const suivi = p.locator('#modal-root .modal').filter({ hasText: 'Import du dossier « sami »' });
    await expect.poll(async () => net(await suivi.innerText().catch(() => '')), { timeout: 60_000 }).toContain('Factures d\'achat : 1 sur 1 lues par le serveur Toutes lues.');
    const rates = suivi.locator('details.dos-rates');
    expect(net(await rates.locator('summary').innerText())).toBe('2 photos pas envoyées : voir pourquoi');
    await rates.locator('summary').click();
    expect((await rates.locator('li').allInnerTexts()).map(net).sort()).toEqual([
      expect.stringMatching(/^sami\/10-2026\/IMG_0102\.JPG — Le serveur est en maintenance : réessaie dans un instant\.$/),
      expect.stringMatching(/^sami\/11-2026\/IMG_0103\.JPG — Le dépôt a été coupé : réessaie\.$/),
    ]);
    expect(await suivi.locator('#dos-renvoyer').innerText()).toBe('Renvoyer 2 photos');
    await p.screenshot({ path: path.join(PHOTOS, 'import-dossier-5-pas-partie.png') });
    expect(envois.length - avant).toBe(1);
    expect(depots).toBe(3);

    await suivi.locator('#dos-renvoyer').click();
    await expect.poll(async () => net(await suivi.innerText()), { timeout: 60_000 }).toContain('Factures d\'achat : 3 sur 3 lues par le serveur Toutes lues.');
    expect(await suivi.locator('details.dos-rates').count()).toBe(0);
    expect(await suivi.locator('#dos-renvoyer').count()).toBe(0);
    // Trois dépôts au premier passage (dont celui coupé), un seul au renvoi (la photo coupée) : la photo refusée ne se redépose pas.
    expect(depots).toBe(4);
    expect(demandes).toBe(4);
    expect(envois.length - avant).toBe(3);
    const pile = (await objets()).filter((x) => x.collection === 'aVerifier').map((x) => x.contenu);
    expect(pile.map((x) => x.nom).sort()).toEqual(['IMG_0101.JPG', 'IMG_0102.JPG', 'IMG_0103.JPG']);
    expect(new Set(pile.map((x) => x.lot)).size).toBe(1);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);
});
