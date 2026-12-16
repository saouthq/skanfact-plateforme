// (1.390.304) Plusieurs factures d'un coup avec « Importer avec l'IA », et la pile « À vérifier » (Skander, 16/12/2026 : « si
// j'ai envie d'importer mes anciennes factures d'achat, comment joindre toutes les anciennes factures et les faire lire par
// l'IA, qu'elle les remplisse automatiquement ? »). L'IA est jouée par un essai : aucun appel réel ne part. Ce que le
// parcours vérifie, écran ET données :
//   - la question se pose UNE fois, pour la liste comptée (trois fichiers), avant tout envoi ;
//   - chaque fichier entre dans la pile avec son justificatif déposé, lu ou pas ; aucun achat n'est créé ;
//   - « Vérifier » ouvre l'achat neuf rempli par la lecture faite d'avance, sans renvoyer la photo à l'IA ;
//   - « Enregistrer » crée l'achat avec CE justificatif (pas une seconde copie) et le retire de la pile ; la suivante se propose ;
//   - une facture pas lue se relit depuis la pile, et « Retirer » la retire (« Annuler » la remet).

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

describe('plusieurs factures lues par l\'IA, et la pile « À vérifier »', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-import-plusieurs-'));
  const envois: Buffer[] = [];
  // L'IA jouée : chaque photo porte, à sa fin, le nom de la facture qu'elle montre ; la troisième fait tomber l'IA.
  let lenteur = 0;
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
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia });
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

  it('Nadia choisit trois photos : une question, trois fichiers dans la pile, deux lus ; elle vérifie, enregistre, passe à la suivante', async () => {
    const { jeton, ent } = await nadia();
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
    const de = async (col: string) => (await objets()).filter((o) => o.collection === col).map((o) => o.contenu);
    const dossierPhotos = fs.mkdtempSync(path.join(os.tmpdir(), 'factures-'));
    const photo = (nom: string, marque: string) => { const f = path.join(dossierPhotos, nom); fs.writeFileSync(f, Buffer.concat([fs.readFileSync(PHOTO), Buffer.from(marque, 'latin1')])); return f; };
    const fichiers = [photo('IMG_9991.JPG', 'FACTURE-A'), photo('IMG_9992.JPG', 'FACTURE-B'), photo('IMG_9993.JPG', 'FACTURE-C')];

    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    expect(await p.locator('#pile-av').count()).toBe(0);
    const choix = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choix).setFiles(fichiers);

    // Une seule question, pour la liste comptée ; rien n'est parti avant.
    const questionLot = p.locator('#modal-root .modal').filter({ hasText: 'Lire 3 factures avec l\'IA ?' });
    await expect.poll(() => questionLot.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await questionLot.innerText())).toContain('Chaque fichier part en entier chez l\'IA de Claude (Anthropic), hors de Tunisie');
    expect(envois).toHaveLength(0);
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-1-question.png') });
    // Les messages passent (six secondes) : la page les note tous, le test les relit.
    await p.evaluate(() => {
      const w = window as unknown as { messages: string[] };
      w.messages = [];
      const t = document.querySelector('#toast');
      if (t) new MutationObserver(() => { if (t.textContent) w.messages.push(t.textContent); }).observe(t, { childList: true, subtree: true, characterData: true });
    });
    const messages = () => p.evaluate(() => (window as unknown as { messages: string[] }).messages.map((m) => m.replace(/\s+/g, ' ').trim()).join(' | '));
    lenteur = 1500;
    await questionLot.getByRole('button', { name: 'Lire 3 factures' }).click();
    // (1.390.305) La fenêtre fermée, la lecture se suit sur la page : combien sur combien, la barre.
    await p.locator('#modal-root .modal').filter({ hasText: 'Lecture de tes factures' }).getByRole('button', { name: 'Continuer à travailler' }).click();
    await expect.poll(() => p.locator('#pile-encours').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Lecture en cours : [0-2] sur 3 .*garde cet onglet ouvert$/);
    expect(await p.locator('#view').getByText('Ce que tu dépenses, et la TVA que tu récupères').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-1b-en-cours.png') });
    // Sur une autre page, un compteur en bas de l'écran ; il ramène aux achats.
    await p.evaluate(() => { location.hash = '#/clients'; });
    await expect.poll(() => p.locator('#lot-flottant').innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/^Lecture des factures : [0-2] sur 3$/);
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-1c-ailleurs.png') });
    await p.locator('#lot-flottant').click();
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 10_000 }).toBe('Achats et dépenses');
    expect(await p.locator('#lot-flottant').count()).toBe(0);

    // Trois fichiers dans la pile, deux lus, un pas lu ; aucun achat.
    await expect.poll(() => p.locator('#pile-av h2').innerText().then(net).catch(() => ''), { timeout: 30_000 }).toBe('3 factures à vérifier');
    await expect.poll(messages, { timeout: 15_000 }).toContain('2 factures lues, 1 pas lue : elles t\'attendent dans « À vérifier »');
    expect(await p.locator('#pile-encours').count()).toBe(0);
    lenteur = 0;
    expect(envois).toHaveLength(3);
    await expect.poll(async () => (await de('aVerifier')).length, { timeout: 15_000 }).toBe(3);
    const pile = await de('aVerifier');
    expect(pile.map((x) => [x.nom, x.statut, x.lecture?.number ?? null]).sort()).toEqual([['IMG_9991.JPG', 'lue', 'BP-7001'], ['IMG_9992.JPG', 'lue', 'BP-7002'], ['IMG_9993.JPG', 'echec', null]]);
    expect(pile.every((x) => /^[0-9a-f-]{36}$/.test(String(x.piece?.file)))).toBe(true);
    expect(await de('purchases')).toEqual([]);
    // La page vide (« Saisis ta première facture ») ne s'ajoute pas sous la pile.
    expect(await p.locator('#view').getByText('Ce que tu dépenses, et la TVA que tu récupères').count()).toBe(0);
    const ligne = (nom: string) => p.locator('#pile-liste tr').filter({ hasText: nom });
    expect(net(await ligne('IMG_9991.JPG').innerText())).toMatch(/Bureau Plus Sfax BP-7001 05\/10\/2026 162,662 (DT|TND) Lue/);
    expect(net(await ligne('IMG_9993.JPG').innerText())).toContain('Pas lue');
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-2-pile.png'), fullPage: true });

    // (1.390.308) « Vérifier en série » : la pile à gauche, la photo au centre, ce que l'IA a lu à droite, sur UNE page.
    await p.locator('#pile-suivante').click();
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 15_000 }).toBe('Vérifier les factures lues');
    expect(await p.locator('[data-vs-item]').count()).toBe(3);
    // « À revoir d'abord » : la pas-lue passe devant ; elle se relit, sans bouton « Enregistrer ».
    await expect.poll(() => p.locator('.vs-item.on').innerText().then(net)).toMatch(/IMG_9993\.JPG.*Pas lue/);
    expect(await p.locator('#vs-relire').count()).toBe(1);
    expect(await p.locator('#vs-ok').count()).toBe(0);
    // La facture A : ses cases numérotées, un repère sur la photo pour chaque case que l'IA a située ; le zoom.
    await p.locator('[data-vs-item]').filter({ hasText: 'IMG_9991.JPG' }).click();
    await expect.poll(() => p.locator('.vs-lu .vs-lu-t').innerText().then(net)).toMatch(/Sans doute$/);
    await p.locator('#vs-img').evaluate((i) => new Promise((ok) => { const img = i as HTMLImageElement; if (img.complete && img.naturalWidth) ok(null); else img.onload = () => ok(null); }));
    expect(await p.locator('[data-vs-marque]').evaluateAll((xs) => xs.map((x) => x.getAttribute('data-vs-marque')))).toEqual(['number', 'date', 'ligne:1', 'totalTTC']);
    expect(net(await p.locator('[data-vs-ligne="number"]').innerText())).toMatch(/N° de facture/);
    await p.locator('#vs-plus').click();
    await expect.poll(() => p.locator('#vs-zoom').innerText()).toBe('150 %');
    await p.locator('[data-vs-viser="number"]').click();
    await expect.poll(() => p.locator('[data-vs-marque="number"]').getAttribute('class')).toMatch(/\bon\b/);
    expect(Number((await p.locator('#vs-zoom').innerText()).replace(/\D/g, ''))).toBeGreaterThanOrEqual(240);
    await p.locator('#vs-ajuster').click();
    await expect.poll(() => p.locator('#vs-zoom').innerText()).toBe('100 %');
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-3-serie.png') });
    expect(envois).toHaveLength(3);
    // « Enregistrer et passer à la suivante » : l'achat naît avec le justificatif déposé à la lecture (pas une seconde copie).
    await p.locator('#vs-ok').click();
    await expect.poll(messages, { timeout: 15_000 }).toContain('Enregistrée : Bureau Plus Sfax, n° BP-7001');
    await expect.poll(async () => (await de('purchases')).length, { timeout: 15_000 }).toBe(1);
    const achat = (await de('purchases'))[0] as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect([achat.number, achat.date, achat.supplierId]).toEqual(['BP-7001', '2026-10-05', 'bureau']);
    const nb = (x: unknown) => Number(x && typeof x === 'object' && '~n' in x ? (x as { '~n': string })['~n'] : x);
    expect(achat.lines.map((l: Record<string, unknown>) => [l.label, nb(l.qty), nb(l.unitPrice), nb(l.vatRate)])).toEqual([['Ramettes A4', 11, 12.35, 19]]);
    expect(achat.attachments.map((a: Record<string, unknown>) => a.file)).toEqual([pile.find((x) => x.nom === 'IMG_9991.JPG')?.piece.file]);
    await expect.poll(async () => (await de('aVerifier')).map((x) => x.nom).sort(), { timeout: 15_000 }).toEqual(['IMG_9992.JPG', 'IMG_9993.JPG']);
    await expect.poll(() => p.locator('.vs-avance').innerText().then(net)).toMatch(/^1 enregistrée sur 3/);
    // La suivante est déjà là : B. « Ouvrir la saisie complète » mène à la saisie, remplie par la lecture faite d'avance.
    await expect.poll(() => p.locator('.vs-item.on').innerText().then(net)).toMatch(/IMG_9992\.JPG/);
    await p.locator('#vs-complete').click();
    await p.locator('#ac-lecture').getByText('Ce que SkanFact a compris').waitFor({ timeout: 30_000 });
    expect(envois).toHaveLength(3);
    await p.locator('#lec-remplir').click();
    await expect.poll(() => p.locator('input[data-k=label]').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value))).toEqual(['Cartouches d\'encre']);
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-4-saisie.png') });
    await p.locator('#save').click();
    await expect.poll(async () => (await de('purchases')).length, { timeout: 15_000 }).toBe(2);
    const achatB = (await de('purchases')).find((x) => x.number === 'BP-7002') as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(achatB.attachments.map((a: Record<string, unknown>) => a.file)).toEqual([pile.find((x) => x.nom === 'IMG_9992.JPG')?.piece.file]);
    await expect.poll(async () => (await de('aVerifier')).map((x) => x.nom), { timeout: 15_000 }).toEqual(['IMG_9993.JPG']);

    // De retour à la liste : la pas-lue reste ; elle se retire, « Annuler » la remet.
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#pile-av h2').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('1 facture à vérifier');
    await ligne('IMG_9993.JPG').getByRole('button', { name: 'Retirer « IMG_9993.JPG » de la pile' }).click();
    await expect.poll(async () => (await de('aVerifier')).map((x) => x.nom), { timeout: 15_000 }).toEqual([]);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await de('aVerifier')).map((x) => x.nom), { timeout: 15_000 }).toEqual(['IMG_9993.JPG']);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('(1.390.308) les factures sans aucun doute s\'enregistrent d\'un coup, et « Annuler » les retire toutes', async () => {
    const { jeton, ent } = await nadia();
    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    type Objet = { collection: string; contenu: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const de = async (col: string) => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).filter((o) => o.collection === col).map((o) => o.contenu);
    const dossierPhotos = fs.mkdtempSync(path.join(os.tmpdir(), 'factures-'));
    const photo = (nom: string, marque: string) => { const f = path.join(dossierPhotos, nom); fs.writeFileSync(f, Buffer.concat([fs.readFileSync(PHOTO), Buffer.from(marque, 'latin1')])); return f; };
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    const choix = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choix).setFiles([photo('IMG_0001.JPG', 'FACTURE-A'), photo('IMG_0002.JPG', 'FACTURE-B')]);
    await p.locator('#modal-root .modal').filter({ hasText: 'Lire 2 factures avec l\'IA ?' }).getByRole('button', { name: 'Lire 2 factures' }).click();
    await expect.poll(() => p.locator('#pile-av h2').innerText().then(net).catch(() => ''), { timeout: 60_000 }).toBe('2 factures à vérifier');
    await p.locator('#pile-suivante').click();
    const dunCoup = p.locator('#vs-dun-coup');
    await expect.poll(() => dunCoup.innerText().catch(() => ''), { timeout: 15_000 }).toBe('Enregistrer les 2 sans doute…');
    await dunCoup.click();
    const fen = p.locator('#modal-root .modal').filter({ hasText: 'Enregistrer les 2 factures sans doute ?' });
    await expect.poll(() => fen.innerText().then(net).catch(() => '')).toMatch(/2 factures, 338,235 (DT|TND) TTC, dont 53,685 (DT|TND) de TVA/);
    await p.screenshot({ path: path.join(PHOTOS, 'import-plusieurs-5-dun-coup.png') });
    await fen.getByRole('button', { name: 'Enregistrer les 2' }).click();
    await expect.poll(async () => (await de('purchases')).map((x) => x.number).sort(), { timeout: 15_000 }).toEqual(['BP-7001', 'BP-7002']);
    await expect.poll(async () => (await de('aVerifier')).length, { timeout: 15_000 }).toBe(0);
    await expect.poll(() => p.locator('.vs-fini h2').innerText().then(net).catch(() => '')).toBe('Tout est vérifié : 2 factures enregistrées');
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await de('purchases')).length, { timeout: 15_000 }).toBe(0);
    await expect.poll(async () => (await de('aVerifier')).length, { timeout: 15_000 }).toBe(2);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('(1.390.305) une photo lourde de téléphone entre dans la pile allégée : réduite à 2 400 points, en JPEG, lisible', async () => {
    const { jeton, ent } = await nadia();
    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    const lourde = Buffer.from(await p.evaluate(async () => {
      const t = document.createElement('canvas'); t.width = 4000; t.height = 3000;
      const c = t.getContext('2d');
      const img = c?.createImageData(4000, 3000);
      if (!c || !img) return '';
      for (let i = 0; i < img.data.length; i += 4) { const v = (i * 2654435761) >>> 24; img.data[i] = v; img.data[i + 1] = v ^ 0x5a; img.data[i + 2] = 255 - v; img.data[i + 3] = 255; }
      c.putImageData(img, 0, 0);
      const b = await new Promise<Blob | null>((ok) => t.toBlob(ok, 'image/png'));
      const o = new Uint8Array(await (b ?? new Blob()).arrayBuffer());
      let s = ''; for (let i = 0; i < o.length; i += 0x8000) s += String.fromCharCode(...o.subarray(i, i + 0x8000));
      return btoa(s);
    }), 'base64');
    expect(lourde.length).toBeGreaterThan(5 * 1_048_576);
    const dossierPhotos = fs.mkdtempSync(path.join(os.tmpdir(), 'factures-'));
    const grande = path.join(dossierPhotos, 'SCAN_0001.png');
    fs.writeFileSync(grande, lourde);
    const petite = path.join(dossierPhotos, 'IMG_0002.JPG');
    fs.writeFileSync(petite, Buffer.concat([fs.readFileSync(PHOTO), Buffer.from('FACTURE-B', 'latin1')]));
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    const choix = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choix).setFiles([grande, petite]);
    await p.locator('#modal-root .modal').filter({ hasText: 'Lire 2 factures avec l\'IA ?' }).getByRole('button', { name: 'Lire 2 factures' }).click();
    await expect.poll(() => p.locator('#pile-av h2').innerText().then(net).catch(() => ''), { timeout: 60_000 }).toBe('2 factures à vérifier');
    type Objet = { collection: string; contenu: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
    const pile = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).filter((o) => o.collection === 'aVerifier').map((o) => o.contenu);
    await expect.poll(async () => (await pile()).length, { timeout: 15_000 }).toBe(2);
    const deposee = (await pile()).find((x) => x.nom === 'SCAN_0001.png');
    expect(deposee?.piece.name).toBe('SCAN_0001.jpg');
    expect(Number(deposee?.piece.size)).toBeLessThan(lourde.length / 2);
    // La petite photo, déjà légère, part telle quelle.
    expect((await pile()).find((x) => x.nom === 'IMG_0002.JPG')?.piece.name).toBe('IMG_0002.JPG');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);
});
