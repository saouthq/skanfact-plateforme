// La barre du Cabinet (maquette « Barre v3 », lot 1 b, 26/10/2026 ; docs/maquettes-appliquees.md), à la souris et au
// clavier. Ce que le parcours vérifie :
//   - la tête : le nom du cabinet, ses initiales sur l'ardoise, combien de dossiers ; son menu donne le code du cabinet ;
//   - « Mon cabinet » : le Tableau de bord (la page d'arrivée, Priorités comprises depuis la 1.194.0), les Pièces reçues, les Échéances, les Messages,
//     chacun avec son chiffre, le même que la page qui le montre ; « Le cabinet » s'ouvre à côté de la barre ;
//   - le dossier ouvert : sa carte (nom, relié ou tenu), ses entrées qui mènent à SES écrans ; entrer dans un dossier en
//     fait le dossier ouvert ; le changer : la recherche, l'étoile (favori, gardé en haut), Ctrl + chiffre ;
//   - une écriture commencée dans un dossier : changer de dossier le dit, « Rester » garde tout ;
//   - « Créer » écrit dans le dossier ouvert (E, R, D ; O pour l'associé) ;
//   - les Pièces reçues : une pièce envoyée par un client se classe (la boîte et les chiffres se vident), et se remet ;
//     en double (laquelle), déjà saisie (où), plusieurs d'un coup, l'achat que le client saisit lui-même, sans réseau ;
//   - au téléphone : Tableau (de bord), Messages, « + », Échéances, Plus.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
// Une page blanche qui s'ouvre : un PDF abîmé se redemande, il ne se traite pas.
const PDF = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 300 400]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n').toString('base64');

// L'année où un cabinet travaille est celle du mois qui se dépose : tout janvier, l'année finie (1.390.421). Les écritures de l'essai y sont, à des dates passées.
const ANNEE = new Date().getFullYear() - (new Date().getMonth() === 0 ? 1 : 0);
const CE_MOIS = `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}`, NOM_DU_MOIS = new Date().toLocaleDateString('fr-FR', { month: 'long' });

describe('la barre du Cabinet, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-barre-cab-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${nom.split(' ')[0]}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  // Un cabinet, deux clients sur SkanFact (l'un envoie deux pièces, l'autre écrit), un dossier tenu.
  async function unCabinet() {
    const associe = await personne('Anis Gharbi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const client = async (nom: string, gerant: string) => {
      const j = await personne(gerant);
      const ent = String((await api('POST', '/entreprises', j, { raisonSociale: nom })).corps.id);
      const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, j, { codeCabinet: cab.code })).corps.mandat);
      expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
      return { j, ent };
    };
    const boulangerie = await client('Boulangerie El Amal', 'Sarra Mansour');
    const cafe = await client('Café Dar Zitouna', 'Yassine Zitouni');
    const tenu = String((await api('POST', `/cabinets/${cab.id}/dossiers`, associe, { raisonSociale: 'Menuiserie du Sahel' })).corps.entreprise);
    for (const [nom, texte] of [['facture-farine.png', 'La farine du 12'], ['ticket-agil.png', '']]) {
      const f = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, boulangerie.j, { cote: 'entreprise', nom, contenu: PNG });
      expect((await api('POST', `/entreprises/${boulangerie.ent}/messages`, boulangerie.j, { cote: 'entreprise', texte, fichier: f.corps.id })).statut).toBe(201);
    }
    expect((await api('POST', `/entreprises/${cafe.ent}/messages`, cafe.j, { cote: 'entreprise', texte: 'Je passe jeudi pour la TVA.' })).statut).toBe(201);
    return { associe, cab, boulangerie, cafe, tenu };
  }
  async function ouvrir(p: Page, cabinet: string, hash: string) {
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
  }
  const lien = (p: Page, nom: string) => p.locator('#nav .nav-quotidien > a.lien').filter({ hasText: nom });

  it('au bureau : la tête et son menu, « Mon cabinet » et ses chiffres, la page d\'arrivée, le dossier ouvert et ses écrans, le changement de dossier, Créer', async () => {
    const { associe, cab, boulangerie, cafe, tenu } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    // Sans adresse, le Cabinet s'ouvre sur son Tableau de bord (1.194.0 : les Priorités y vivent).
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}`);
    await p.locator('#page-bord').waitFor({ timeout: 20_000 });
    expect(p.url()).toMatch(/#\/production$/);

    // ── (1.166.1) Glisser n'appelle jamais les paquets : ils n'existent pas sur la plateforme (C4) ──
    // Le geste de Skander, le 28/10 : attraper une entrée de la barre et la promener sur la page.
    const voile = p.locator('#drop-veil');
    expect(await voile.count()).toBe(0);
    const entree = p.locator('#nav .nav-quotidien > a.lien[data-route="pieces"]');
    // La barre se redessine quand ses chiffres arrivent : l'entrée d'avant peut quitter la page entre deux lectures.
    let pieces = null;
    for (let i = 0; i < 20 && !pieces; i++) { await entree.waitFor(); pieces = await entree.boundingBox(); if (!pieces) await p.waitForTimeout(100); }
    if (!pieces) throw new Error('l\'entrée « Pièces reçues » ne se voit pas');
    await p.mouse.move(pieces.x + 30, pieces.y + pieces.height / 2);
    await p.mouse.down();
    for (const [x, y] of [[400, 400], [700, 520], [900, 600]] as const) { await p.mouse.move(x, y, { steps: 4 }); expect(await voile.isHidden()).toBe(true); }
    await p.mouse.up();
    // Un fichier glissé puis lâché sur la page : rien ne paraît, et l'application reste où elle est.
    const lache = await p.evaluate(() => {
      const dt = new DataTransfer();
      dt.items.add(new File(['x'], 'avril.skanpack'));
      const ev = (type: string) => { const e = new DragEvent(type, { dataTransfer: dt, bubbles: true, cancelable: true }); document.querySelector('#view')?.dispatchEvent(e); return e; };
      ev('dragenter');
      // (1.390.76) Le voile « lâche ici les paquets » n'existe plus du tout.
      const vu = !!document.querySelector('#drop-veil');
      return { vu, retenu: ev('drop').defaultPrevented };
    });
    expect(lache).toEqual({ vu: false, retenu: true });
    expect(p.url()).toMatch(/#\/production$/);

    // ── La tête : le cabinet, ses initiales sur l'ardoise, combien de dossiers ──
    expect(await p.locator('#brand-cab').innerText()).toBe('Jlassi Conseil');
    expect(await p.locator('#barre .brand-mark').innerText()).toBe('JC');
    expect(await p.locator('#brand-cab-sous').innerText()).toBe('Cabinet · 3 dossiers');
    // (1.333.0) Le rôle porte le nom que lui donne la liste de l'équipe (Réglages › L'équipe), jamais un second nom
    // (« Direction » disait « Supervision », « Tenue des dossiers » disait « Saisie et validation »).
    await expect.poll(() => p.locator('#b-moi .moi-nom').innerText()).toBe('Anis Gharbi\nSupervision');
    await p.locator('#brand-btn').click();
    const menu = p.locator('.sb-cabinet');
    expect(await menu.locator('.code-cab b').innerText()).toBe(cab.code);
    expect(await menu.getByRole('menuitem').allInnerTexts()).toEqual([
      'Tous les dossiers\n3 dossiers', 'Tableau de bord\nOù en est le cabinet, dossier par dossier', 'Équipe et dossiers confiés\n1 personne',
      'Modèles de messages\nLes demandes de pièces prêtes', 'Abonnement du cabinet\nGratuit : rien à régler', 'Réglages du cabinet']);
    await p.keyboard.press('Escape');
    expect(await menu.count()).toBe(0);

    // ── « Mon cabinet » : quatre pages, chacune son chiffre ; un seul lien par page ──
    expect(await p.locator('#nav .nav-quotidien > a.lien').evaluateAll((l) => l.map((a) => (a as HTMLElement).dataset.route)))
      .toEqual(['production', 'pieces', 'echeances', 'messages']);
    await expect.poll(() => lien(p, 'Pièces reçues').locator('.compte').innerText()).toBe('2');
    await expect.poll(() => lien(p, 'Messages').locator('.compte').innerText()).toBe('2');
    expect(await lien(p, 'Tableau de bord').getAttribute('aria-current')).toBe('page');
    // « À faire maintenant » dit ce qui attend, dossier par dossier, et le geste qui mène où agir (« À voir » se déplie).
    if (await p.locator('#tb-avoir[aria-expanded="false"]').count()) await p.locator('#tb-avoir').click();
    const avoir = p.locator('#tb-afaire .afaire-ligne');
    await expect.poll(() => avoir.locator('.afaire-txt b').allInnerTexts()).toEqual(expect.arrayContaining(['2 pièces reçues à classer', '1 message du client']));
    await avoir.filter({ hasText: '1 message du client' }).getByRole('button', { name: 'Répondre' }).click();
    await expect.poll(() => p.url()).toContain(`#/messages/${cafe.ent}`);
    await p.goBack();
    // « Le cabinet » : un volet à côté de la barre, qui mène au portefeuille.
    await p.locator('#nav .nav-volet[data-famille="Le cabinet"]').click();
    const volet = p.locator('.sb-panneau');
    expect(await volet.locator('.pl-l b').allInnerTexts()).toEqual(['Tous les dossiers', 'Relances', 'Export des écritures', 'Équipe', 'Modèles de messages', 'Réglages']);
    expect((await volet.boundingBox())?.x ?? 0).toBeGreaterThan((await p.locator('#barre').boundingBox())?.width ?? 999);
    await volet.getByRole('link', { name: /Tous les dossiers/ }).click();
    await p.locator('#view tr[data-id]').first().waitFor();
    await p.screenshot({ path: path.join(PHOTOS, 'barre-cabinet-1.png') });

    // ── Le dossier ouvert : entrer dans un dossier en fait le dossier ouvert ; ses entrées mènent à SES écrans ──
    await ouvrir(p, cab.id, `#/dossier/${boulangerie.ent}`);
    const carte = p.locator('#b-dossier');
    expect(await carte.innerText()).toMatch(/^BE\nDossier ouvert · Relié\nBoulangerie El Amal\n/);
    // (1.207.0) Le dossier dans la barre : les pages qui existent pour un dossier, puis la comptabilité.
    // (1.388.1, issue 6, CAB-15) La comptabilité se navigue dans la PAGE (#c-groupes, #c-tabs) ; la barre n'en garde qu'une
    // entrée, « Comptabilité », au lieu de la répéter (le même groupe y portait un autre nom : « Déclarer »).
    const entrees = p.locator('#nav-dossier > a.lien');
    expect(await entrees.evaluateAll((l) => l.map((a) => [(a as HTMLElement).innerText.split('\n')[0], a.getAttribute('href')]))).toEqual([
      ['Fiche du dossier', `#/dossier/${boulangerie.ent}`], ['Le classeur', `#/dossier/${boulangerie.ent}/classeur`],
      ['Pièces du dossier', `#/pieces/${boulangerie.ent}`], ['Messages', `#/messages/${boulangerie.ent}`],
      ['Comptabilité', `#/dossier/${boulangerie.ent}/comptabilite/saisie`]]);
    expect(await entrees.filter({ hasText: 'Pièces du dossier' }).locator('.compte').innerText()).toBe('2 à classer');
    expect(await p.locator('#nav-dossier .cp-sg, #nav-dossier .cp-ns, #nav-dossier .cp-nav-b').count()).toBe(0);
    const compta = entrees.filter({ hasText: 'Comptabilité' });
    await compta.click();
    // Sans livre, la page propose de le commencer (la barre listait cinq écrans qui menaient tous à cette même page).
    await expect.poll(() => p.locator('#view').innerText(), { timeout: 20_000 }).toMatch(new RegExp(`${new Date().getFullYear()} n'a pas encore de livre[\\s\\S]*Commencer le livre de ${new Date().getFullYear()}…`));
    await expect.poll(() => compta.getAttribute('aria-current')).toBe('page');
    expect(await compta.getAttribute('data-tip')).toMatch(/^Comptabilité · Saisie/);
    // Une seule navigation de la comptabilité à l'ordinateur : la page.
    expect(await p.locator('#nav-dossier [href*="/comptabilite/"]:visible').count()).toBe(1);
    // (1.387.3, issue 10, CABPAIE-20) « Tout le dossier » : chaque page du dossier, sous le nom de son onglet, par groupe —
    // la Saisie, les Immobilisations et l'Inventaire y manquaient, et trois entrées portaient un autre nom que leur onglet.
    await p.locator('#nav .nav-volet[data-famille="Tout le dossier"]').click();
    const toutD = p.locator('.sb-panneau');
    expect(await toutD.locator('.pl-groupe').allInnerTexts().then((t) => t.map((x) => x.toLowerCase()))).toEqual(['saisir', 'consulter', 'déclarer et clôturer']);
    expect(await toutD.locator('.pl-l b, .pl-c').allInnerTexts().then((t) => t.map((x) => x.trim()))).toEqual(['Fiche du dossier', 'Le classeur', 'Pièces du dossier', 'Messages',
      'Saisie', 'Banque', 'Paie', 'Immobilisations', 'Inventaire', 'Livre-journal', 'Grand livre', 'Balance', 'Lettrage', 'Recherche',
      'Déclaration', 'Révision', 'Exercice', 'Liasse']);
    expect(await toutD.locator('.pl-c').evaluateAll((l) => l.filter((x) => !(x.getAttribute('title') || '').trim()).length)).toBe(0);
    // Tout tient sans défiler : le dernier écran (la Liasse) est dans la fenêtre, et un titre de groupe est en capitales.
    expect(await toutD.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)).toBe(true);
    expect(await toutD.locator('.pl-groupe').first().evaluate((e) => getComputedStyle(e).textTransform)).toBe('uppercase');
    expect(await toutD.locator('.pl-c').filter({ hasText: 'Immobilisations' }).getAttribute('href')).toBe(`#/dossier/${boulangerie.ent}/comptabilite/immobilisations`);
    await p.keyboard.press('Escape');

    // ── Changer de dossier : la recherche, puis Entrée ; on garde l'écran (la banque) ──
    await p.evaluate((e) => { location.hash = `#/dossier/${e}/comptabilite/banque`; }, boulangerie.ent);
    await expect.poll(() => compta.getAttribute('data-tip')).toMatch(/^Comptabilité · Banque/);
    await carte.click();
    const choix = p.locator('.pop-dossier');
    expect(await choix.locator('[data-aller-dossier] .lib').evaluateAll((l) => l.map((x) => x.childNodes[0]?.textContent)))
      .toEqual(expect.arrayContaining(['Boulangerie El Amal', 'Café Dar Zitouna', 'Menuiserie du Sahel']));
    await p.keyboard.type('sahel');
    expect(await choix.locator('.ligne-d:not([hidden])').count()).toBe(1);
    await p.keyboard.press('Enter');
    await expect.poll(() => p.url()).toContain(`#/dossier/${tenu}/comptabilite/banque`);
    await expect.poll(() => carte.innerText()).toMatch(/Tenu\nMenuiserie du Sahel/);
    // Un dossier tenu ne reçoit pas de pièce demandée : « Créer » ne la propose pas.
    // (1.374.0) Un mot tapé hors d'un champ (« Nord ») ne crée rien : le N ouvre le menu, la lettre qui suit aussitôt le
    // referme, et les raccourcis se taisent tant que la frappe continue.
    const avantFrappe = await p.evaluate(() => location.hash);
    await p.keyboard.type('nord nouvelle', { delay: 40 });
    await p.waitForTimeout(300);
    expect(await p.locator('.sb-creer').count()).toBe(0);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(await p.evaluate(() => location.hash)).toBe(avantFrappe);
    // (1.374.0) « Rechercher… » s'ouvre au clic, comme Ctrl K.
    await p.locator('#nav-search').click();
    await expect.poll(() => p.locator('#palette-root #pal-q').count(), { timeout: 5_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#palette-root').count(), { timeout: 5_000 }).toBe(0);
    await p.waitForTimeout(1100);
    await p.keyboard.press('n');
    expect(await p.locator('.sb-creer [data-touche]').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.touche))).toEqual(['E', 'R', 'O', 'X']);
    expect(await p.locator('.sb-creer .menu-titre').innerText()).toBe('Créer · Menuiserie du Sahel');
    await p.keyboard.press('Escape');
    // (1.374.0) « Coller une liste de clients » dit son prix AVANT de valider, compté sur ce qui entrera (issue 12).
    const iciAvant = await p.evaluate(() => location.hash);
    await p.locator('#b-creer').click();
    await p.locator('.sb-creer [data-touche="O"]').click();
    await p.locator('#nd-coller').click();
    await p.locator('#cl-liste').fill('Garage Ben Salah\nLibrairie Carthage\nSalon Yasmine\nOptique Marsa');
    await expect.poll(() => p.locator('#cl-prix').innerText().catch(() => ''), { timeout: 8_000 }).toMatch(/^Ce que ça coûte\. (\d+\u00a0gratuits?, )?(\d+\u00a0payants? : .* HT par an|Ces 4 dossiers entrent dans tes \d+ gratuits)/);
    expect(await p.evaluate(() => { const x = document.querySelector('#cl-prix'), t = document.querySelector('#cl-apercu table'); return !!x && !!t && x.getBoundingClientRect().top < t.getBoundingClientRect().top; })).toBe(true);
    await p.locator('#modal-root #no').click();
    // (X-2) La liste collée se jette après une question : on la jette.
    await expect.poll(() => p.locator('#modal-root .modal').last().locator('h2').innerText().catch(() => '')).toBe('Abandonner cette saisie ?');
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    // (1.374.0 ; 1.387.84, CABPORTEFEUILLE-2) Une échéance se choisit par son nom, son jour et son mois : plus de
    // « nom@JJ-MM » à taper, plus d'identifiant à inventer. Ce qui est faux se refuse sur sa case, la saisie reste.
    await p.evaluate(() => { location.hash = '#/reglages'; });
    await p.locator('#set-tabs button[data-tab="cabinet"]').click();
    await p.locator('#sr-reg-base').click();
    expect(await p.locator('#sr-regimes [data-k=id]').count()).toBe(0);
    expect(await p.locator('#sr-regimes thead').innerText()).not.toContain('Identifiant');
    const forf = () => p.locator('#sr-regimes tr[data-rg]').nth(1);
    await forf().locator('[data-ana]').click();
    await forf().locator('[data-ana]').click();
    const an = (k: number) => forf().locator('[data-an]').nth(k);
    await an(0).locator('[data-k=an-nom]').fill('Déclaration annuelle');
    await an(0).locator('[data-k=an-jour]').selectOption('25');
    await an(0).locator('[data-k=an-mois]').selectOption('4');
    await an(1).locator('[data-k=an-nom]').fill('Acompte');
    await an(1).locator('[data-k=an-jour]').selectOption('31');
    await an(1).locator('[data-k=an-mois]').selectOption('2');
    await p.locator('#sr-reg-save').click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 5_000 }).toContain('Le 31 février n\'existe pas');
    expect(await forf().locator('[data-an]').count()).toBe(2);
    expect(await an(1).locator('[data-k=an-nom]').inputValue()).toBe('Acompte');
    await an(1).locator('[data-k=an-jour]').selectOption('25');
    await an(1).locator('[data-k=an-mois]').selectOption('6');
    // Un jour et un mois sans nom : refusée sur sa case, jamais jetée en silence.
    await an(1).locator('[data-k=an-nom]').fill('');
    await p.locator('#sr-reg-save').click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 5_000 }).toContain('Cette échéance n\'a pas de nom');
    expect(await forf().locator('[data-an]').count()).toBe(2);
    await an(1).locator('[data-k=an-nom]').fill('Acompte');
    await p.locator('#sr-reg-save').click();
    await expect.poll(() => p.locator('#sr-reg-saved').isVisible(), { timeout: 5_000 }).toBe(true);
    // Relu ailleurs puis revenu : le régime garde son identifiant, ses deux échéances, leurs jours.
    await p.evaluate(() => { location.hash = '#/dossiers'; });
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.evaluate(() => { location.hash = '#/reglages'; });
    await p.locator('#set-tabs button[data-tab="cabinet"]').click();
    const lu = p.locator('#sr-regimes tr[data-id="forfaitaire"]');
    await expect.poll(() => lu.locator('[data-an]').count(), { timeout: 10_000 }).toBe(2);
    expect(await lu.locator('[data-an]').nth(0).locator('[data-k=an-nom]').inputValue()).toBe('Déclaration annuelle');
    expect([await lu.locator('[data-an]').nth(0).locator('[data-k=an-jour]').inputValue(), await lu.locator('[data-an]').nth(0).locator('[data-k=an-mois]').inputValue()]).toEqual(['25', '4']);
    expect([await lu.locator('[data-an]').nth(1).locator('[data-k=an-jour]').inputValue(), await lu.locator('[data-an]').nth(1).locator('[data-k=an-mois]').inputValue()]).toEqual(['25', '6']);
    // Un régime sans nom ne disparaît pas en silence : il se refuse, et la rangée reste.
    await p.locator('#sr-reg-add').click();
    const neuf = p.locator('#sr-regimes tr[data-rg]').last();
    await neuf.locator('[data-ana]').click();
    await p.locator('#sr-regimes tr[data-rg]').last().locator('[data-k=an-nom]').fill('Déclaration BNC');
    await p.locator('#sr-regimes tr[data-rg]').last().locator('[data-k=an-jour]').selectOption('25');
    await p.locator('#sr-regimes tr[data-rg]').last().locator('[data-k=an-mois]').selectOption('4');
    await p.locator('#sr-reg-save').click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 5_000 }).toContain('Ce régime n\'a pas de nom');
    expect(await p.locator('#sr-regimes tr[data-rg]').count()).toBe(4);
    await p.locator('#sr-regimes tr[data-rg]').last().locator('[data-k=label]').fill('BNC');
    await p.locator('#sr-reg-save').click();
    await expect.poll(() => p.locator('#sr-regimes tr[data-id="bnc"]').count(), { timeout: 5_000 }).toBe(1);
    await p.evaluate((h) => { location.hash = h; }, iciAvant);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    // L'étoile garde un dossier en haut : il devient Ctrl 1.
    await carte.click();
    await choix.locator('.ligne-d').filter({ hasText: 'Café Dar Zitouna' }).locator('[data-etoile]').click();
    expect(await choix.locator('.menu-titre').first().innerText()).toBe('Favoris');
    expect(await choix.locator('.ligne-d').first().innerText()).toMatch(/^CD\nCafé Dar Zitouna[\s\S]*Ctrl 1$/);
    await p.keyboard.press('Escape');
    await p.locator('#view').click({ position: { x: 5, y: 5 } });
    await p.keyboard.press('Control+1');
    await expect.poll(() => p.url()).toContain(`#/dossier/${cafe.ent}/comptabilite/banque`);
    // Dans « Créer », un dossier relié propose aussi de demander une pièce, et D l'ouvre. La page de la banque se dessine
    // d'abord (sinon N arrive pendant son dessin), et le volet s'ouvre après la touche : on l'attend, on ne le lit pas une fois.
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    // (1.285.0, GitHub Node 24 sur 1.284.1) La page finit parfois de se dessiner APRÈS la touche et referme le volet : on
    // le rouvre tant qu'il n'est pas là, comme pour D plus bas.
    await expect.poll(async () => {
      if (!(await p.locator('.sb-creer').isVisible())) await p.keyboard.press('n');
      return p.locator('.sb-creer [data-touche]').evaluateAll((l) => l.map((x) => (x as HTMLElement).dataset.touche));
    }, { timeout: 15_000 }).toEqual(['E', 'R', 'D', 'O', 'X']);
    // Sur une machine lente, la page de la banque finit de se dessiner après l'ouverture du volet et le referme : D
    // n'arrive alors à rien (GitHub, 1.152.1 et 1.153.0). On rouvre le volet s'il s'est refermé, puis D.
    // (1.188.0) « Demander une pièce » s'ouvre sur place, la fenêtre commune ; « Écrire plutôt dans la conversation » y mène.
    const demande = p.locator('#modal-root .modal').filter({ has: p.locator('#dm-piece') });
    await expect.poll(async () => {
      if (!(await demande.count())) {
        // (1.376.2, GitHub Node 24 sur 1.374.0) Un D arrivé volet fermé compte pour une frappe : les raccourcis se
        // taisent une seconde. On laisse passer ce silence avant de rappuyer N, sinon N est avalé à chaque tour.
        if (!(await p.locator('.sb-creer').isVisible())) { await p.waitForTimeout(1100); await p.keyboard.press('n'); }
        await p.locator('.sb-creer [data-touche="D"]').waitFor({ timeout: 3_000 }).catch(() => {});
        await p.waitForTimeout(600);
        await p.keyboard.press('d');
      }
      return demande.count();
    }, { timeout: 20_000 }).toBe(1);
    expect(await demande.locator('h2').innerText()).toMatch(/^Demander à /);
    expect(p.url()).not.toContain('#/messages/');
    await demande.locator('#dm-piece').fill('le relevé bancaire d\'octobre');
    // Nommée, la pièce compose le message (tant qu'on ne l'a pas réécrit).
    expect(await demande.locator('#dm-texte').inputValue()).toMatch(/il me manque le relevé bancaire d'octobre pour votre dossier\. Pouvez-vous me l'envoyer ici\s\? Une photo suffit\.$/);
    // (1.387.90, issue 6 CAB-8) La croix et « Annuler » posent la question avant de jeter ce qu'on a tapé : la fenêtre
    // fermait dessous pendant que « Abandonner cette saisie ? » s'ouvrait au-dessus de rien. « Annuler » la garde, texte compris.
    const question = p.locator('#modal-root .modal').filter({ hasText: 'Abandonner cette saisie ?' });
    for (const geste of [demande.getByRole('button', { name: 'Fermer', exact: true }), demande.getByRole('button', { name: 'Annuler', exact: true })]) {
      await geste.click();
      await expect.poll(() => question.count(), { timeout: 5_000 }).toBe(1);
      expect(await demande.count()).toBe(1);
      await question.locator('#no').click();
      await expect.poll(() => question.count()).toBe(0);
      expect(await demande.count()).toBe(1);
      expect(await demande.locator('#dm-piece').inputValue()).toBe('le relevé bancaire d\'octobre');
    }
    await demande.getByRole('button', { name: 'Écrire plutôt dans la conversation' }).click();
    await expect.poll(() => p.url(), { timeout: 20_000 }).toContain(`#/messages/${cafe.ent}/demande`);
    await expect.poll(() => p.locator('[data-msg-demande-txt]').first().inputValue(), { timeout: 15_000 }).toBe('le relevé bancaire d\'octobre');
    await p.screenshot({ path: path.join(PHOTOS, 'barre-cabinet-2.png') });
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues : chaque pièce a son geste, classer vide la boîte et les chiffres, « Annuler » la remet ; une écriture commencée retient avant de changer de dossier', async () => {
    const { associe, cab, boulangerie, cafe } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    // (1.167.0) La page de la maquette : les pièces du dossier dans l'ordre d'arrivée, chacune avec son genre ; la
    // première ouverte à droite, avec ce que le client en dit, son aperçu et SON geste.
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    await expect.poll(() => lignes.count()).toBe(2);
    expect(await lignes.first().innerText()).toMatch(/^facture-farine\.png\nSarra · .+\nà saisir$/);
    expect(await lignes.last().innerText()).toMatch(/^ticket-agil\.png\nSarra · .+\nticket$/);
    expect(await p.locator('#page-pieces .pc-gh').innerText()).toMatch(/Boulangerie El Amal/);
    const voir = p.locator('#pc-voir');
    expect(await voir.locator('.pc-mot').innerText()).toMatch(/Sarra Mansour : « La farine du 12 »/);
    expect(await voir.locator('#pc-geste').innerText()).toBe('Saisir l\'achat');
    await expect.poll(() => voir.locator('#pc-papier img').count()).toBe(1);
    // La flèche du bas ouvre la suivante : un ticket, son geste à lui.
    await p.locator('#page-pieces h1').click();
    await p.keyboard.press('ArrowDown');
    await expect.poll(() => voir.locator('.pc-vt b').innerText()).toBe('ticket-agil.png');
    expect(await voir.locator('#pc-geste').innerText()).toBe('Saisir la dépense');
    // « Classer sans saisir › En double » : la boîte et les chiffres se vident ; « Annuler » la remet.
    await voir.getByRole('button', { name: /Classer sans saisir/ }).click();
    await voir.getByRole('menuitem', { name: /En double/ }).click();
    await p.locator('#modal-root').getByRole('button', { name: 'Classer en double' }).click();
    await expect.poll(() => lignes.count()).toBe(1);
    await expect.poll(() => lien(p, 'Pièces reçues').locator('.compte').innerText()).toBe('1');
    await p.locator('#toast').getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(() => lignes.count()).toBe(2);
    await expect.poll(() => lien(p, 'Pièces reçues').locator('.compte').innerText()).toBe('2');
    // Les deux classées « Rien à saisir » : la boîte le dit, l'onglet « Classées » dit ce qui a été fait, et qui.
    for (let i = 0; i < 2; i++) {
      await voir.getByRole('button', { name: /Classer sans saisir/ }).click();
      await voir.getByRole('menuitem', { name: /Rien à saisir/ }).click();
      await expect.poll(() => lignes.count()).toBe(1 - i);
    }
    await expect.poll(() => p.locator('#page-pieces .vide-pr b').innerText()).toBe('Rien à classer');
    expect(await lien(p, 'Pièces reçues').locator('.compte').isHidden()).toBe(true);
    await p.getByRole('tab', { name: 'Classées' }).click();
    await expect.poll(() => lignes.count()).toBe(2);
    expect(await lignes.first().innerText()).toMatch(/Rien à saisir : gardée dans le dossier · Anis Gharbi/);
    expect(await voir.locator('.pc-mot').innerText()).toMatch(/^Rien à saisir : gardée dans le dossier · par Anis Gharbi, /);
    // « Remettre à classer » la rend à la boîte.
    await voir.getByRole('button', { name: 'Remettre à classer' }).click();
    await expect.poll(() => lien(p, 'Pièces reçues').locator('.compte').innerText()).toBe('1');

    // ── Une écriture commencée et pas enregistrée : changer de dossier le dit avant ──
    // (Le livre du dossier a son exercice : une écriture y est déjà.)
    const annee = ANNEE;
    expect((await api('POST', `/entreprises/${boulangerie.ent}/compta/ecritures`, associe, { date: `${annee}-01-15`, journal: 'OD', piece: 'OD-1', libelle: 'Ouverture',
      lignes: [{ compte: '6226', debit: '100,000' }, { compte: '4286', credit: '100,000' }] })).statut).toBe(201);
    await ouvrir(p, cab.id, `#/dossier/${boulangerie.ent}/comptabilite/saisie/${annee}`);
    // (1.211.0) La pièce remise à classer attend : la Saisie s'ouvre face à elle, et la grille se tape « Au kilomètre »
    // (elle restait visible sous la fiche par accident quand la page se dessinait avant que les pièces soient lues).
    await p.locator('[data-sx-mode="km"]').click({ timeout: 15_000 });
    // (1.215.0, la maquette) « Au kilomètre » est le journal du mois de la pièce ; la grille au clavier s'ouvre derrière
    // « Une écriture à la main… ».
    await p.locator('#sx-jm-main').click({ timeout: 15_000 });
    const libelle = p.locator('#sa-libelle, [data-champ="libelle"]').first();
    await libelle.waitFor({ timeout: 15_000 });
    await libelle.fill('Farine du Cap Bon');
    await p.locator('#b-dossier').click();
    await p.locator('.pop-dossier .ligne-d').filter({ hasText: 'Café Dar Zitouna' }).locator('[data-aller-dossier]').click();
    const garde = p.locator('#modal-root');
    await expect.poll(() => garde.innerText()).toMatch(/Ton écriture dans Boulangerie El Amal n'est pas enregistrée/);
    await garde.getByRole('button', { name: 'Rester' }).click();
    expect(p.url()).toContain(`#/dossier/${boulangerie.ent}/comptabilite/saisie`);
    expect(await libelle.inputValue()).toBe('Farine du Cap Bon');
    await p.locator('#b-dossier').click();
    await p.locator('.pop-dossier .ligne-d').filter({ hasText: 'Café Dar Zitouna' }).locator('[data-aller-dossier]').click();
    await garde.getByRole('button', { name: 'Passer à Café Dar Zitouna' }).click();
    await expect.poll(() => p.url()).toContain(`#/dossier/${cafe.ent}/comptabilite/saisie/${annee}`);
    expect(erreurs).toEqual([]);
  });

  it('« Créer, Écriture » : la grille s\'ouvre, le curseur dans « Pièce », et les pièces du client qui arrivent ne prennent plus sa place', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const annee = ANNEE;
    expect((await api('POST', `/entreprises/${boulangerie.ent}/compta/ecritures`, associe, { date: `${annee}-01-15`, journal: 'OD', piece: 'OD-1', libelle: 'Ouverture',
      lignes: [{ compte: '6226', debit: '100,000' }, { compte: '4286', credit: '100,000' }] })).statut).toBe(201);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, `#/dossier/${boulangerie.ent}`);
    await p.keyboard.press('n');
    await p.locator('.sb-creer [data-touche="E"]').waitFor({ timeout: 10_000 });
    await p.waitForTimeout(700); // dans la demi-seconde qui suit le N, une lettre est un mot qu'on tape (barre.js)
    await p.keyboard.press('e');
    const ici = () => p.evaluate(() => document.activeElement?.id);
    await expect.poll(ici, { timeout: 15_000 }).toBe('sa-piece');
    // Les pièces de Sarra arrivent après la page : « Face à la pièce » prenait la place de la grille, et la frappe se perdait.
    await p.locator('#sx-rang, #sx-km-d').first().waitFor({ state: 'attached', timeout: 15_000 });
    await p.waitForTimeout(1500);
    expect(await ici()).toBe('sa-piece');
    await p.keyboard.type('OD-2');
    expect(await p.locator('#sa-piece').inputValue()).toBe('OD-2');
    expect(await p.locator('#sa-piece').isVisible()).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-creer-ecriture.png') });
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('(revue du 23/12) « Créer » vise le client affiché : la conversation qu\'on lit, la pièce qu\'on regarde ; ailleurs, le dossier ouvert, qui n\'a pas bougé', async () => {
    const { associe, cab, tenu } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    // Le dossier ouvert est la menuiserie ; on lit ensuite la conversation d'un autre client, sans entrer chez lui.
    await ouvrir(p, cab.id, `#/dossier/${tenu}`);
    const creer = async () => { await p.keyboard.press('n'); const t = p.locator('.sb-creer .menu-titre'); await t.waitFor({ timeout: 10_000 }); return t.innerText(); };
    const aller = (h: string) => p.evaluate((x) => { location.hash = x; }, h);
    const ouvertDansLaBarre = () => p.locator('#b-dossier').innerText();
    await aller('#/messages');
    await p.locator('#msg-racine [data-dossier]').filter({ hasText: 'Café Dar Zitouna' }).click({ timeout: 15_000 });
    await expect.poll(() => p.locator('#msg-racine [data-conv]').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/Je passe jeudi pour la TVA/);
    expect(await creer()).toBe('Créer · Café Dar Zitouna');
    expect(await p.locator('.sb-creer').innerText()).toMatch(/Dans Café Dar Zitouna/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-creer-client-affiche.png') });
    // « Demander une pièce » part chez lui.
    await p.waitForTimeout(700);
    await p.keyboard.press('d');
    await expect.poll(() => p.locator('#modal-root').innerText(), { timeout: 10_000 }).toMatch(/Demander à (Café Dar Zitouna|Yassine)/);
    expect(await p.locator('#modal-root').innerText()).not.toMatch(/Menuiserie|Boulangerie|Sarra/);
    await p.locator('#modal-root').getByRole('button', { name: 'Annuler' }).click();
    // La carte n'a pas bougé : lire une conversation n'est pas entrer dans un dossier.
    expect(await ouvertDansLaBarre()).toMatch(/Menuiserie du Sahel/);
    // Une pièce regardée : son client.
    await aller('#/pieces');
    await p.locator('#page-pieces .pc-r[data-piece]').first().waitFor({ timeout: 15_000 });
    expect(await creer()).toBe('Créer · Boulangerie El Amal');
    await p.keyboard.press('Escape');
    // Une page du cabinet entier : le dossier ouvert.
    await aller('#/production');
    await p.locator('#page-bord').waitFor({ timeout: 15_000 });
    expect(await creer()).toBe('Créer · Menuiserie du Sahel');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('Ctrl + chiffre : chaque dossier porte son chiffre, l\'étoile suivante ne le lui prend pas, et un clavier français l\'ouvre', async () => {
    const { associe, cab, boulangerie, cafe } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/production');
    const choix = p.locator('.pop-dossier');
    const chiffre = (nom: string) => choix.locator('.ligne-d').filter({ hasText: nom }).locator('.k-d').innerText();
    const etoile = (nom: string) => choix.locator('.ligne-d').filter({ hasText: nom }).locator('[data-etoile]').click();
    await p.locator('#b-dossier').click();
    await etoile('Café Dar Zitouna');
    expect(await chiffre('Café Dar Zitouna')).toBe('Ctrl 1');
    // Une seconde étoile prend le chiffre suivant : le premier favori garde le sien.
    await etoile('Boulangerie El Amal');
    expect(await chiffre('Café Dar Zitouna')).toBe('Ctrl 1');
    expect(await chiffre('Boulangerie El Amal')).toBe('Ctrl 2');
    expect((await choix.locator('.k-d').allInnerTexts()).slice().sort()).toEqual(['Ctrl 1', 'Ctrl 2', 'Ctrl 3']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-choix-dossier-chiffres.png') });
    await p.keyboard.press('Escape');
    // La touche 2 d'un clavier français donne « é » : le raccourci annoncé répond quand même.
    const frappe = (key: string, code: string, alt = false) => p.evaluate(([k, c, a]) => {
      document.body.dispatchEvent(new KeyboardEvent('keydown', { key: String(k), code: String(c), ctrlKey: true, altKey: !!a, bubbles: true, cancelable: true }));
    }, [key, code, alt] as const);
    await frappe('~', 'Digit2', true);
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => location.hash)).toBe('#/production');
    await frappe('é', 'Digit2');
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/dossier/${boulangerie.ent}`);
    await frappe('&', 'Digit1');
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/dossier/${cafe.ent}`);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues : « Saisir l\'achat » ouvre la saisie préparée, et l\'achat enregistré prend la pièce, qui sort de la boîte', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const annee = ANNEE;
    expect((await api('POST', `/entreprises/${boulangerie.ent}/compta/ecritures`, associe, { date: `${annee}-01-15`, journal: 'OD', piece: 'OD-1', libelle: 'Ouverture',
      lignes: [{ compte: '6226', debit: '100,000' }, { compte: '4286', credit: '100,000' }] })).statut).toBe(201);
    // Janvier est déclaré : sa TVA déposée le 20/02.
    expect((await api('PUT', `/entreprises/${boulangerie.ent}/compta/declarations/${annee}-01`, associe, { cases: { aDecaisser: '0,000' } })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${boulangerie.ent}/compta/declarations/${annee}-01/pointer`, associe, { quoi: 'deposee', le: `${annee}-02-20` })).statut).toBeLessThan(300);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    await expect.poll(() => lignes.count()).toBe(2);
    await lignes.filter({ hasText: 'facture-farine.png' }).click();
    await p.locator('#pc-geste').click();
    // Le journal des achats, le nom de la pièce en libellé, et le bandeau qui dit d'où elle vient et ce qu'il faut corriger.
    await p.locator('#sa-libelle').waitFor({ timeout: 15_000 });
    expect(await p.locator('.sa-depuis').innerText()).toMatch(/Saisie de « facture-farine\.png » · Pièces reçues[\s\S]*elle sort des pièces à classer[\s\S]*mets celle de la facture/);
    expect(await p.locator('#sa-journal').inputValue()).toBe('AC');
    // (1.388.82, CE-12) Le nom du fichier se lit en libellé ; il n'y est plus recopié tel quel.
    expect(await p.locator('#sa-libelle').inputValue()).toBe('Facture farine');
    // Une date dans un mois déjà déclaré : la page le dit avant le geste ; revenue dans un mois ouvert, l'avertissement s'en va.
    expect(await p.locator('#sa-decl').isHidden()).toBe(true);
    await p.locator('#sa-date').fill(`14/01/${annee}`);
    await p.locator('#sa-date').blur();
    await expect.poll(() => p.locator('#sa-decl').isVisible()).toBe(true);
    await expect.poll(() => p.locator('#sa-decl').innerText().catch(() => '')).toMatch(new RegExp(`Janvier ${annee} est déjà déclaré \\(déposée le 20/02\\)[\\s\\S]*ils ne diront plus ce qui a été déposé`));
    await p.locator('#sa-date').fill(`14/03/${annee}`);
    await p.locator('#sa-date').blur();
    await expect.poll(() => p.locator('#sa-decl').isHidden()).toBe(true);
    await p.locator('input[data-k="compte"]').nth(0).fill('601');
    await p.locator('input[data-k="debit"]').nth(0).fill('412,300');
    await p.locator('input[data-k="compte"]').nth(1).fill('401');
    await p.locator('input[data-k="credit"]').nth(1).fill('412,300');
    await p.keyboard.press('Tab');
    await p.getByRole('button', { name: 'Enregistrer en brouillard' }).click();
    // On revient de soi-même aux pièces reçues, sur la suivante : celle-ci n'est plus à classer.
    await expect.poll(() => p.url()).toMatch(/#\/pieces$/);
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/« facture-farine\.png » est jointe à son écriture, au brouillard/);
    await expect.poll(() => lignes.count()).toBe(1);
    expect(await p.locator('#pc-voir .pc-vt b').innerText()).toBe('ticket-agil.png');
    expect(await lignes.first().innerText()).toMatch(/ticket-agil/);
    await p.getByRole('tab', { name: 'Classées' }).click();
    await expect.poll(() => lignes.filter({ hasText: 'facture-farine.png' }).innerText().catch(() => '')).toMatch(/[Jj]ointe/);
    expect(await p.locator('#page-pieces .page-head .muted').innerText()).toMatch(/^Ce qui a été fait de chaque pièce, par qui et quand/);
    await lignes.filter({ hasText: 'facture-farine.png' }).click();
    await expect.poll(() => p.locator('#pc-voir a', { hasText: 'Ouvrir l\'écriture' }).count()).toBe(1);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues, avant de classer : l\'achat rangé par le client se vérifie à côté de la pièce ; un ticket le dit ; seul l\'achat qu\'un indice relie à la pièce se propose', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const annee = ANNEE;
    const sarra = boulangerie.j;
    const achat = (id: string, num: string, fournisseur: string, ht: string, pj: unknown[]) => [
      { collection: 'suppliers', cle: `s-${id}`, rang: 0, revision: null, contenu: { id: `s-${id}`, name: fournisseur } },
      { collection: 'purchases', cle: `p-${id}`, rang: 1, revision: null, contenu: { id: `p-${id}`, kind: 'facture', number: num, date: `${annee}-01-10`, supplierId: `s-${id}`,
        currency: 'DT', category: 'Fournitures', fees: 0, withholdingRate: 0, createdAt: 1, attachments: pj,
        lines: [{ id: `p-${id}-l`, label: 'Fournitures', qty: 1, unitPrice: { '~n': ht }, vatRate: 19, destination: 'charge' }] } }];
    expect((await api('POST', `/entreprises/${boulangerie.ent}/dossier-v10`, sarra, { changements: [...achat('steg', 'FA-0919', 'STEG', '156.650', []), ...achat('cap', 'FA-0914', 'Minoterie du Cap Bon', '100.000', [])] })).statut).toBe(200);
    // Sarra range une photo dans son achat FA-0914 : elle arrive « à vérifier ».
    const f = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'facture-minoterie.png', contenu: PNG });
    const m = await api('POST', `/entreprises/${boulangerie.ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id });
    expect((await api('POST', `/entreprises/${boulangerie.ent}/messages/${m.corps.id}/achat`, sarra, { achat: 'p-cap', libelle: 'FA-0914 · Minoterie du Cap Bon' })).statut).toBe(200);
    // Puis une photo dont le nom dit le fournisseur de FA-0919 (l'indice qui relie la pièce à l'achat).
    const fs = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'facture-steg.png', contenu: PNG });
    expect((await api('POST', `/entreprises/${boulangerie.ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: fs.corps.id })).statut).toBe(201);
    const fe = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'electricite-aout.png', contenu: PNG });
    expect((await api('POST', `/entreprises/${boulangerie.ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: fe.corps.id })).statut).toBe(201);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    await expect.poll(() => lignes.count()).toBe(5);
    // « Déjà rangée par le client » : son achat, lu dans ses livres, à côté de la pièce ; on classe en connaissance de cause.
    await lignes.filter({ hasText: 'facture-minoterie.png' }).click();
    const vf = p.locator('#pc-voir .pc-vf');
    await expect.poll(() => vf.innerText().catch(() => '')).toMatch(/Déjà dans les achats de Sarra[\s\S]*FA-0914 · Minoterie du Cap Bon[\s\S]*Hors taxes\s+100,000[\s\S]*TVA\s+19,000[\s\S]*Total\s+119,000/);
    expect(await vf.innerText()).toMatch(/Compare le total au fichier : l'achat dit 119,000 DT/);
    expect(await p.locator('#pc-geste').innerText()).toBe('C\'est juste : classer');
    // Le ticket Agil : il n'est pas une facture ; rien ne le relie à FA-0919 (STEG), qui ne lui est donc pas proposé
    // (Skander, 29/10 : « à quoi ça sert si la pièce n'a rien à voir ? »). « Saisir » reste le geste principal ; joindre
    // reste possible à la main, depuis « Classer sans saisir », sans qu'aucun achat passe pour le bon.
    await lignes.filter({ hasText: 'ticket-agil.png' }).click();
    const voir = p.locator('#pc-voir');
    await expect.poll(() => voir.innerText().catch(() => '')).toMatch(/Un ticket de caisse n'est pas une facture/);
    expect(await voir.locator('.pc-av-j').count()).toBe(0);
    expect(await voir.innerText()).not.toMatch(/FA-0919/);
    expect(await p.locator('#pc-geste').getAttribute('class')).toMatch(/btn-primary/);
    await p.locator('#pc-menu').click();
    await p.locator('[data-pc-raison="joindre"]').click();
    const fen = p.locator('#modal-root');
    await expect.poll(() => fen.locator('.cl-dp-l li').allInnerTexts()).toEqual([expect.stringMatching(/^FA-0919 · STEG[\s\S]*186,414 DT · sans justificatif\s+Joindre à FA-0919$/)]);
    expect(await fen.locator('.btn-primary').count()).toBe(0);
    await fen.getByRole('button', { name: 'Annuler' }).click();
    // « electricite » : l'écriture ne dit que « STEG », mais la STEG vend l'électricité ; FA-0919 se propose, sans être le
    // geste principal (un fournisseur qui revient chaque mois n'est pas une preuve).
    await lignes.filter({ hasText: 'electricite-aout.png' }).click();
    await expect.poll(() => voir.locator('.pc-av-j').innerText().catch(() => '')).toMatch(/FA-0919 · STEG[\s\S]*La pièce dit ce que l'achat a payé/);
    expect(await p.locator('#pc-geste').getAttribute('class')).toMatch(/btn-primary/);
    // La photo nommée « steg » : FA-0919 lui est proposé, et la page dit pourquoi.
    await lignes.filter({ hasText: 'facture-steg.png' }).click();
    await expect.poll(() => voir.locator('.pc-av-j').innerText().catch(() => '')).toMatch(/Un achat de Sarra attend son justificatif\.[\s\S]*FA-0919 · STEG[\s\S]*186,414 DT[\s\S]*Le même fournisseur que la pièce/);
    await voir.getByRole('button', { name: 'C\'est la même : joindre à FA-0919' }).click();
    await expect.poll(() => lignes.count()).toBe(4);
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/« facture-steg\.png » est jointe à FA-0919/);
    // « Déposer des pièces » : dans quel dossier (celui de la pièce ouverte), puis la fenêtre du classeur de ce dossier.
    await p.locator('#pc-deposer').click();
    expect(await p.locator('#pc-dep-d option:checked').innerText()).toMatch(/^Boulangerie El Amal · relié$/);
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#dp-t').innerText().catch(() => '')).toBe('Déposer des pièces dans le classeur');
    expect(await p.locator('#modal-root').innerText()).toMatch(/Boulangerie El Amal · ce que le client t'a donné/);
    // (issue 12, CABPORTEFEUILLE-19) La pièce déposée rejoint la file qu'on regarde ; le comptable y reste, et le classeur
    // se propose sans y emmener.
    await p.setInputFiles('#dp-f', { name: 'remise-papier.png', mimeType: 'image/png', buffer: Buffer.from(PNG, 'base64') });
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/1 pièce déposée dans \S+ : à saisir/);
    expect(await p.evaluate(() => location.hash)).toMatch(/^#\/pieces/);
    await expect.poll(() => lignes.count()).toBe(5);
    await p.locator('#toast').getByRole('button', { name: 'Voir dans le classeur' }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/dossier/${boulangerie.ent}/classeur`);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues : Entrée fait le geste du bouton vert, et l\'annonce ; un achat au même total se joint, il ne se saisit pas deux fois', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const annee = ANNEE;
    const sarra = boulangerie.j;
    expect((await api('POST', `/entreprises/${boulangerie.ent}/dossier-v10`, sarra, { changements: [
      { collection: 'suppliers', cle: 's-steg', rang: 0, revision: null, contenu: { id: 's-steg', name: 'STEG' } },
      { collection: 'purchases', cle: 'p-steg', rang: 1, revision: null, contenu: { id: 'p-steg', kind: 'facture', number: 'FA-0919', date: `${annee}-01-10`, supplierId: 's-steg',
        currency: 'DT', category: 'Fournitures', fees: 0, withholdingRate: 0, createdAt: 1, attachments: [],
        lines: [{ id: 'p-steg-l', label: 'Fournitures', qty: 1, unitPrice: { '~n': '156.650' }, vatRate: 19, destination: 'charge' }] } }] })).statut).toBe(200);
    const f = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'facture-steg.png', contenu: PNG });
    const m = await api('POST', `/entreprises/${boulangerie.ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id });
    // Ce que SkanFact a lu sur la photo : le même total que FA-0919 (l'essai ne paie pas l'appel au service de lecture).
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try {
      await admin.query(`insert into cabinet.lecture (cabinet, entreprise, message, fournisseur, numero, date_piece, total, devise, lu_par)
        values ($1, $2, $3, 'STEG', null, $4, '186.414', 'TND', (select id from socle.utilisateur limit 1))`, [cab.id, boulangerie.ent, m.corps.id, `${annee}-01-10`]);
    } finally { await admin.end(); }
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    await expect.poll(() => lignes.count()).toBe(3);
    // « Peut-être déjà saisie » : le bouton vert est « joindre », la phrase du clavier le dit, et Entrée le fait.
    await lignes.filter({ hasText: 'facture-steg.png' }).click();
    const voir = p.locator('#pc-voir');
    await expect.poll(() => voir.locator('.pc-av-j').innerText().catch(() => '')).toMatch(/Peut-être déjà saisie\.[\s\S]*FA-0919/);
    expect(await voir.locator('.btn-primary').allInnerTexts()).toEqual(['C\'est la même : joindre à FA-0919']);
    expect(await voir.locator('.pc-clavier').innerText()).toMatch(/Entrée joindre à FA-0919$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-pieces-entree-joindre.png') });
    await p.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#toast').innerText().catch(() => '')).toMatch(/« facture-steg\.png » est jointe à FA-0919 : rien n'est saisi deux fois/);
    expect(await p.evaluate(() => location.hash)).toBe('#/pieces');
    await expect.poll(() => lignes.count()).toBe(2);
    // Une facture que rien ne relie : le bouton vert est « Saisir l'achat », Entrée aussi.
    await lignes.filter({ hasText: 'facture-farine.png' }).click();
    await expect.poll(() => voir.locator('.pc-clavier').innerText().catch(() => '')).toMatch(/Entrée saisir l'achat$/);
    await p.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await p.keyboard.press('Enter');
    await expect.poll(() => p.evaluate(() => location.hash)).toMatch(/\/comptabilite\/saisie/);
    expect(await p.locator('#sa-libelle').inputValue()).toBe('Facture farine');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('(revue du 23/12) un relevé reçu en PDF : la Banque dit qu\'il est arrivé et demande au client le fichier qu\'elle sait lire', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const annee = ANNEE;
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${boulangerie.ent}`, associe, { contenu: { contact: 'Sarra Mansour', forme: 'SARL' }, revision: null })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${boulangerie.ent}/compta/ecritures`, associe, { date: `${annee}-01-15`, journal: 'OD', piece: 'OD-1', libelle: 'Ouverture',
      lignes: [{ compte: '6226', debit: '100,000' }, { compte: '4286', credit: '100,000' }] })).statut).toBe(201);
    const f = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, boulangerie.j, { cote: 'entreprise', nom: 'releve-biat-novembre.pdf', contenu: PDF });
    expect((await api('POST', `/entreprises/${boulangerie.ent}/messages`, boulangerie.j, { cote: 'entreprise', texte: '', fichier: f.corps.id })).statut).toBe(201);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    await ouvrir(p, cab.id, '#/pieces');
    await p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'releve-biat-novembre.pdf' }).click({ timeout: 15_000 });
    const voir = p.locator('#pc-voir');
    // Pièces reçues garde son geste ; c'est la Banque, où il mène, qui ne dit plus « pas encore là ».
    await expect.poll(() => voir.locator('#pc-geste').innerText().catch(() => '')).toBe('Rapprocher dans la Banque');
    await voir.locator('#pc-geste').click();
    await expect.poll(() => p.locator('#bq-vide-t').innerText().catch(() => ''), { timeout: 20_000 }).toBe('Le relevé de Sarra est arrivé en PDF');
    expect(net(await p.locator('.apx-c p').innerText())).toMatch(/^La Banque lit l'Excel et le CSV, pas encore le PDF\. Importe le fichier/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-releve-pdf-banque.png') });
    await p.getByRole('button', { name: 'Demander l\'Excel ou le CSV à Sarra…' }).click();
    const dm = p.locator('#modal-root .modal').last();
    await expect.poll(() => dm.locator('#dm-texte').inputValue().then(net).catch(() => '')).toBe('Bonjour Sarra, j\'ai bien reçu votre relevé, merci. Pour rapprocher chaque ligne, il me faut aussi le fichier Excel ou CSV que votre banque propose sur son site. Pouvez-vous me l\'envoyer par e-mail ? Merci.');
    // La conversation ne prend que les photos et les PDF : la fenêtre le dit, au lieu d'annoncer « sa photo arrive ».
    expect(net(await dm.locator('#dm-aide').innerText())).toMatch(/On n'y joint que des photos et des PDF : Sarra t'envoie ce fichier par e-mail, et tu l'importes dans la Banque\./);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-releve-pdf-demande.png') });
    await dm.getByRole('button', { name: 'Annuler' }).click();
    // Classé, il ne se compte plus comme arrivé : la Banque redevient l'écran d'un relevé qui manque.
    await p.getByRole('link', { name: /Voir « releve-biat-novembre\.pdf »/ }).click();
    await p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'releve-biat-novembre.pdf' }).click({ timeout: 15_000 });
    await p.locator('#pc-menu').click();
    await p.locator('[data-pc-raison="rien"]').click();
    await expect.poll(() => p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'releve-biat-novembre.pdf' }).count()).toBe(0);
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${boulangerie.ent}/comptabilite/banque`);
    await expect.poll(() => p.locator('#bq-vide-t').innerText().catch(() => ''), { timeout: 20_000 }).toBe('Le relevé n\'est pas encore là');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues, l\'aide de la page : d\'où viennent les pièces, ses quatre gestes guidés ; un fichier abîmé se redemande, il ne se saisit pas', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    // Un PDF coupé pendant l'envoi : son en-tête est là, le reste non.
    const f = await api('POST', `/entreprises/${boulangerie.ent}/messages/fichiers`, boulangerie.j, { cote: 'entreprise', nom: 'facture-abimee.pdf', contenu: Buffer.from('%PDF-1.4\nabîmée pendant l\'envoi').toString('base64') });
    expect((await api('POST', `/entreprises/${boulangerie.ent}/messages`, boulangerie.j, { cote: 'entreprise', texte: '', fichier: f.corps.id })).statut).toBe(201);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    // La bulle « i » du titre : les six chemins, et ce qui n'arrive pas ici.
    await p.locator('#page-pieces h1 .i[data-info="pc.page"]').click();
    await expect.poll(() => p.locator('body').innerText()).toMatch(/D'où viennent ces pièces[\s\S]*Six chemins[\s\S]*N'arrivent pas ici/);
    await p.keyboard.press('Escape');
    // « Guide-moi » : la visite de la page, et les quatre gestes de la maquette.
    await p.locator('#guide-moi').click();
    const menu = p.getByRole('menuitem');
    for (const t of ['Visite de la page', 'Saisir une facture d\'achat reçue', 'Vérifier une photo rangée par le client', 'Déposer des pièces reçues ailleurs', 'Redemander une pièce illisible']) {
      await expect.poll(() => menu.filter({ hasText: t }).count()).toBeGreaterThan(0);
    }
    await p.keyboard.press('Escape');
    // Le fichier abîmé : la page le dit, et son geste est de le redemander (pas de le saisir).
    await p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'facture-abimee.pdf' }).click();
    await expect.poll(() => p.locator('#pc-papier').innerText().catch(() => '')).toMatch(/Ce fichier ne s'ouvre pas[\s\S]*un message prêt pour Sarra/);
    await expect.poll(() => p.locator('#pc-geste').innerText()).toBe('Le redemander à Sarra');
    expect(await p.locator('#pc-geste').getAttribute('class')).toMatch(/btn-primary/);
    await p.locator('#pc-geste').click();
    await expect.poll(() => p.locator('#modal-root').innerText().catch(() => '')).toMatch(/Redemander la pièce à Boulangerie El Amal[\s\S]*facture-abimee\.pdf/);
    // Une pièce lisible garde son geste.
    await p.locator('#modal-root').getByRole('button', { name: 'Annuler' }).click();
    await p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'facture-farine.png' }).click();
    await expect.poll(() => p.locator('#pc-geste').innerText()).toBe('Saisir l\'achat');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues : ce que le cabinet dépose lui-même (WhatsApp, papier) s\'y classe comme le reste, sans paraître deux fois dans le classeur', async () => {
    const { associe, cab, tenu } = await unCabinet();
    // Anis dépose une photo reçue par WhatsApp dans le dossier tenu (la Menuiserie), à classer.
    const d = await api('POST', `/cabinets/${cab.id}/classeur/${tenu}/documents`, associe, { rubrique: 'piece', periode: CE_MOIS,
      titre: 'WhatsApp Image bois', provenance: 'WhatsApp du gérant', nom: 'WhatsApp-bois.png', contenu: PNG });
    expect(d.statut).toBe(201);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    // Elle est là, avec les deux pièces de la boulangerie, et le compte les dit trois.
    await expect.poll(() => lignes.count()).toBe(3);
    expect(await p.locator('[data-onglet-pr="aclasser"] .compte').innerText()).toBe('3');
    // Le classeur du dossier la montre une seule fois (il la lit parmi ses documents, pas aussi parmi les pièces reçues).
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/dossier/${tenu}/classeur`);
    await p.locator('#page-cl .cl-res').first().waitFor({ timeout: 25_000 });
    // Le classeur la range à sa période (ce mois-ci), une seule fois. Il s'ouvre sur le mois à traiter : on choisit le sien dans l'arbre.
    await p.locator(`[data-cl-m="${CE_MOIS}"]`).first().click();
    await expect.poll(() => p.locator('.cl-res-t').first().innerText()).toMatch(new RegExp(`^${NOM_DU_MOIS} \\d{4}\\s+1 pièce(?!\\p{L})`, 'iu'));
    expect(await p.locator('#page-cl li[data-cl-k]').filter({ hasText: 'WhatsApp' }).count()).toBe(1);
    // (CABPORTEFEUILLE-6) « À faire » dit d'où vient la pièce : déposée au cabinet, pas « envoyée par le client ».
    await ouvrir(p, cab.id, '#/production');
    await p.locator('#tb-afaire').waitFor({ timeout: 20_000 });
    if (await p.locator('#tb-avoir[aria-expanded="false"]').count()) await p.locator('#tb-avoir').click();
    const lignePc = p.locator('#tb-afaire .afaire-ligne').filter({ hasText: 'Menuiserie du Sahel' }).filter({ hasText: /pièce reçue/ });
    await expect.poll(() => lignePc.innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/1 pièce reçue à classer[\s\S]*Menuiserie du Sahel · déposée au cabinet/);
    await ouvrir(p, cab.id, '#/pieces');
    await expect.poll(() => lignes.count()).toBe(3);
    const la = lignes.filter({ hasText: 'WhatsApp-bois.png' });
    expect(await la.innerText()).toMatch(/WhatsApp du gérant · déposée par Anis/);
    await la.click();
    // Ce qu'on en sait : qui l'a déposée, d'où elle vient ; pas de « Répondre » (ce n'est pas le client qui l'a envoyée).
    await expect.poll(() => p.locator('#pc-voir .pc-mot').innerText().catch(() => '')).toMatch(/Déposée par Anis, reçue par WhatsApp du gérant[\s\S]*Dossier tenu : personne d'autre ne la voit/);
    expect(await p.locator('#pc-voir .pc-mot a', { hasText: 'Répondre' }).count()).toBe(0);
    // Son fichier s'ouvre (le classeur le garde) ; un dossier tenu n'a pas de conversation où la redemander.
    await expect.poll(() => p.locator('#pc-papier img').count()).toBe(1);
    await p.locator('#pc-menu').click();
    expect(await p.locator('[data-pc-raison="illisible"]').count()).toBe(0);
    // Classée « rien à saisir » : elle sort, et le classeur du dossier la dit classée, une seule fois.
    await p.locator('[data-pc-raison="rien"]').click();
    await expect.poll(() => lignes.count()).toBe(2);
    const docs = (await api('GET', `/cabinets/${cab.id}/classeur/${tenu}/documents`, associe)).corps.documents as { id: string; raison: string | null }[];
    expect(docs.find((x) => x.id === d.corps.id)?.raison).toBe('rien');
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('les pièces reçues, les autres états : en double (laquelle), déjà saisie (où), plusieurs d\'un coup, un achat que le client saisit lui-même, la recherche vide, sans réseau', async () => {
    const { associe, cab, boulangerie, cafe } = await unCabinet();
    // (1.168.0) Le café ne confie au cabinet que sa comptabilité et ses déclarations : il saisit ses achats lui-même.
    expect((await api('PUT', `/entreprises/${cafe.ent}/mandat/perimetre`, cafe.j, { perimetre: ['comptabilite', 'declarations'] })).statut).toBe(200);
    const f = await api('POST', `/entreprises/${cafe.ent}/messages/fichiers`, cafe.j, { cote: 'entreprise', nom: 'facture-lait.png', contenu: PNG });
    expect((await api('POST', `/entreprises/${cafe.ent}/messages`, cafe.j, { cote: 'entreprise', texte: '', fichier: f.corps.id })).statut).toBe(201);
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    const p = await ctx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    const lignes = p.locator('#page-pieces .pc-r[data-piece]');
    const ligne = (nom: string) => lignes.filter({ has: p.locator('.pc-rt b', { hasText: nom }) });
    const voir = p.locator('#pc-voir');
    const fen = p.locator('#modal-root');
    await expect.poll(() => lignes.count()).toBe(3);
    // L'achat du café : le geste principal le lui laisse, saisir soi-même reste possible, l'avertissement se lit avant.
    await ligne('facture-lait.png').click();
    expect(await voir.locator('.pc-nc').innerText()).toMatch(/Café Dar Zitouna saisit ses achats dans SkanFact.+saisie deux fois/);
    // (1.335.0) … et AVANT la pièce, à l'écran : posé sous le document, il restait hors de la fenêtre, sous la barre des gestes.
    const haut = async (s: string) => (await voir.locator(s).boundingBox())?.y ?? Infinity;
    expect(await haut('.pc-nc')).toBeLessThan(await haut('#pc-papier'));
    expect(await haut('.pc-nc')).toBeLessThan(900);
    expect(await voir.locator('#pc-geste').innerText()).toBe('Lui laisser la saisie');
    expect(await voir.getByRole('button', { name: 'La saisir moi-même' }).count()).toBe(1);
    // Un achat de la boulangerie (saisie confiée) n'a pas cet avertissement.
    await ligne('facture-farine.png').click();
    expect(await voir.locator('.pc-nc').count()).toBe(0);
    // « En double » demande laquelle est l'originale : l'autre pièce du même dossier, gardée avec le classement.
    await voir.getByRole('button', { name: /Classer sans saisir/ }).click();
    await voir.getByRole('menuitem', { name: /En double/ }).click();
    await expect.poll(() => fen.locator('h2').innerText()).toBe('De quelle pièce est-ce la copie ?');
    expect(await fen.locator('[data-pc-orig]').allInnerTexts()).toEqual([expect.stringMatching(/^ticket-agil\.png\n/)]);
    await fen.getByRole('button', { name: 'Classer en double' }).click();
    await expect.poll(() => lignes.count()).toBe(2);
    // « Déjà saisie » demande où, et le garde aussi.
    await ligne('ticket-agil.png').click();
    await voir.getByRole('button', { name: /Classer sans saisir/ }).click();
    await voir.getByRole('menuitem', { name: /Déjà saisie/ }).click();
    await fen.locator('#pc-ds').fill('Achat FA-0919');
    await fen.getByRole('button', { name: 'Classer : déjà saisie' }).click();
    await expect.poll(() => lignes.count()).toBe(1);
    await p.getByRole('tab', { name: 'Classées' }).click();
    await expect.poll(() => lignes.count()).toBe(2);
    await ligne('facture-farine.png').click();
    expect(await voir.locator('.pc-mot').innerText()).toMatch(/^En double : la même que ticket-agil\.png · par Anis Gharbi, .+$/);
    await ligne('ticket-agil.png').click();
    expect(await voir.locator('.pc-mot').innerText()).toMatch(/^Déjà saisie dans Achat FA-0919 · par Anis Gharbi, .+$/);
    // Les deux remises à classer, puis choisies avec la troisième : un geste pour les trois, « Annuler » pour les trois.
    for (const nom of ['ticket-agil.png', 'facture-farine.png']) {
      await ligne(nom).click();
      await voir.getByRole('button', { name: 'Remettre à classer' }).click();
      await expect.poll(() => ligne(nom).count()).toBe(0);
    }
    await p.getByRole('tab', { name: /À classer/ }).click();
    await expect.poll(() => lignes.count()).toBe(3);
    for (const c of await p.locator('[data-pc-choix]').all()) await c.check();
    const lot = p.locator('.pc-lot');
    expect(await lot.innerText()).toMatch(/^3 pièces choisies\nde 2 dossiers/);
    await lot.getByRole('button', { name: 'Classer : rien à saisir' }).click();
    await expect.poll(() => lignes.count()).toBe(0);
    await expect.poll(() => p.locator('#page-pieces .vide-pr').innerText()).toMatch(/^Rien à classer\n+Aujourd'hui, 3 pièces ont été classées\./);
    expect(await lien(p, 'Pièces reçues').locator('.compte').isHidden()).toBe(true);
    await p.locator('#toast').getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(() => lignes.count()).toBe(3);
    expect(await p.locator('.pc-lot').count()).toBe(0);
    // La recherche sans résultat : elle propose de chercher dans les classées, ou d'effacer.
    await p.locator('#pc-q').fill('loyer');
    await expect.poll(() => p.locator('#page-pieces .vide-pr b').innerText()).toBe('Aucune pièce ne correspond à « loyer »');
    await p.getByRole('button', { name: 'Chercher dans les classées' }).click();
    await expect.poll(() => p.getByRole('tab', { name: 'Classées' }).getAttribute('aria-selected')).toBe('true');
    expect(await p.locator('#pc-q').inputValue()).toBe('loyer');
    await p.getByRole('button', { name: 'Effacer la recherche' }).click();
    expect(await p.locator('#pc-q').inputValue()).toBe('');
    // Sans réseau : la page dit ce qu'elle savait et à quelle heure ; saisir et classer attendent.
    await p.getByRole('tab', { name: /À classer/ }).click();
    await expect.poll(() => lignes.count()).toBe(3);
    await ctx.setOffline(true);
    await p.evaluate(() => window.dispatchEvent(new Event('offline')));
    await ligne('facture-farine.png').click();
    await expect.poll(() => p.locator('#page-pieces .pr-ban').innerText()).toMatch(/^Pas de réseau : ce poste montre ce qu'il savait à \d{1,2} h \d{2}\./);
    expect(await voir.locator('#pc-geste').isDisabled()).toBe(true);
    await ctx.setOffline(false);
    expect(erreurs).toEqual([]);
    void boulangerie;
  }, 60_000);

  it('(1.335.0) les pièces reçues, plus de quinze : « pièce suivante » parcourt tous les dossiers et ouvre ceux repliés d\'office, la pièce d\'après un classement aussi ; la pièce qui répond à une demande garde le mot du client ; « Tes demandes »', async () => {
    const { associe, cab, boulangerie, cafe } = await unCabinet();
    const j = await personne('Walid Ferchichi');
    const ent = String((await api('POST', '/entreprises', j, { raisonSociale: 'Menuiserie Ennour' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, j, { codeCabinet: cab.code })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const menuiserie = { j, ent };
    // Anis demande une meilleure photo ; Sarra la renvoie, avec un mot.
    const dem = await api('POST', `/entreprises/${boulangerie.ent}/messages`, associe, { cote: 'cabinet', texte: 'La photo ne se lit pas.', demande: 'Une meilleure photo de la facture STEG' });
    expect(dem.statut).toBe(201);
    const envoyer = async (c: { j: string; ent: string }, nom: string, texte: string, repondA: string | null = null) => {
      const f = await api('POST', `/entreprises/${c.ent}/messages/fichiers`, c.j, { cote: 'entreprise', nom, contenu: PNG });
      expect((await api('POST', `/entreprises/${c.ent}/messages`, c.j, { cote: 'entreprise', texte, fichier: f.corps.id, repondA })).statut).toBe(201);
    };
    await envoyer(boulangerie, 'steg-reprise.png', 'Reprise à plat, en pleine lumière.', String(dem.corps.id));
    for (let i = 1; i <= 5; i++) await envoyer(boulangerie, `ticket-${i}.png`, '');
    for (let i = 1; i <= 5; i++) await envoyer(cafe, `cafe-${i}.png`, '');
    for (let i = 1; i <= 4; i++) await envoyer(menuiserie, `bois-${i}.png`, '');
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    const p = await ctx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/pieces');
    const voir = p.locator('#pc-voir');
    const rang = () => voir.locator('.pc-nav span').innerText();
    const ouverts = () => p.locator('#page-pieces .pc-gh[aria-expanded="true"]').count();
    // Dix-sept pièces de trois dossiers : les deux premiers ouverts, le troisième replié d'office.
    await expect.poll(() => p.locator('#page-pieces .pc-gh').count()).toBe(3);
    expect(await ouverts()).toBe(2);
    await expect.poll(rang).toBe('1 sur 17');
    // La flèche parcourt les dix-sept, et le dossier replié s'ouvre quand on y arrive (elle s'arrêtait à la dernière pièce
    // des dossiers ouverts, « 13 sur 13 »).
    for (let i = 2; i <= 17; i++) { await p.keyboard.press('ArrowDown'); await expect.poll(rang).toBe(`${i} sur 17`); }
    expect(await ouverts()).toBe(3);
    expect(await voir.locator('[data-pc-pas="1"]').isDisabled()).toBe(true);
    // La pièce qui répond à la demande : la demande ET le mot de Sarra.
    await p.locator('#page-pieces .pc-r[data-piece]').filter({ has: p.locator('.pc-rt b', { hasText: 'steg-reprise.png' }) }).click();
    await expect.poll(() => voir.locator('.pc-mot').innerText().then((x) => x.replace(/\s+/g, ' ')))
      .toMatch(/^Répond à ta demande : « Une meilleure photo de la facture STEG » · Sarra : « Reprise à plat, en pleine lumière\. » · /);
    // « Tes demandes » : celle-ci est reçue, elle n'est plus « en cours ».
    expect((await voir.locator('.pc-dl').innerText()).replace(/\s+/g, ' ')).toMatch(/^Tes demandes : Une meilleure photo de la facture STEG/);
    // Après un classement, la pièce d'après est la suivante du parcours, même dans un dossier replié d'office.
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await expect.poll(ouverts).toBe(2);
    const n12 = await p.locator('#page-pieces .pc-g2:not(.pc-replies) .pc-r[data-piece]').count();
    await p.locator('#page-pieces .pc-g2:not(.pc-replies) .pc-r[data-piece]').last().click();
    await expect.poll(rang).toBe(`${n12} sur 17`);
    await voir.getByRole('button', { name: /Classer sans saisir/ }).click();
    await voir.getByRole('menuitem', { name: /Rien à saisir/ }).click();
    await expect.poll(rang).toBe(`${n12} sur 16`);
    expect(await ouverts()).toBe(3);
    expect(erreurs).toEqual([]);
    await ctx.close();
  }, 180_000);

  it('(issue 6, CAB-5) Ctrl K trouve une pièce reçue : elle s\'ouvre elle-même, dans son dossier ; une écriture se cherche dans le dossier', async () => {
    const { associe, cab, boulangerie } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/dossiers');
    await expect.poll(() => lien(p, 'Pièces reçues').locator('.compte').innerText(), { timeout: 15_000 }).toBe('2');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('agil');
    const res = p.locator('#pal-res .res[data-i]').filter({ hasText: 'ticket-agil.png' });
    await expect.poll(() => res.count()).toBe(1);
    expect(await res.locator('.kind').textContent()).toBe('pièce');
    expect(await res.locator('.sub').textContent()).toBe('Pièces reçues · Boulangerie El Amal');
    await res.click();
    await expect.poll(() => p.url()).toContain(`#/pieces/${boulangerie.ent}`);
    // C'est la pièce choisie qui s'ouvre, pas la farine, arrivée la première et ouverte d'office.
    await expect.poll(() => p.locator('#pc-voir .pc-vt b').innerText(), { timeout: 15_000 }).toBe('ticket-agil.png');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('zzqx');
    // (1.390.385, N40) Les livres de tous ses dossiers ont été cherchés aussi : la phrase le dit, une fois la réponse venue.
    await expect.poll(() => p.locator('#pal-rien').innerText(), { timeout: 10_000 }).toMatch(/^Rien ne correspond, dans tes dossiers ni dans leurs livres\. Un mot d'un libellé se cherche dans son dossier/);
    // (CABPORTEFEUILLE-14) Un dossier s'y range sous « dossier », le mot de tout le Cabinet, pas « client ».
    await p.locator('#pal-q').fill('boulang');
    const dos = p.locator('#pal-res .res[data-i]').filter({ has: p.locator('.main', { hasText: /^Boulangerie El Amal$/ }) });
    await expect.poll(() => dos.count()).toBeGreaterThan(0);
    expect((await dos.first().locator('.kind').textContent())?.trim().toLowerCase()).toBe('dossier');
    expect(await p.locator('#pal-q').getAttribute('placeholder')).toBe('Chercher un dossier, une pièce reçue, ou taper une action…');
    await p.keyboard.press('Escape');
    // L'aide des raccourcis dit ce que la palette cherche vraiment : pas d'écriture.
    await p.locator('#view h1').first().click();
    await p.keyboard.press('?');
    await expect.poll(() => p.locator('.sb-raccourcis').innerText().catch(() => '')).toMatch(/Rechercher un dossier, un écran, une pièce reçue/);
    expect(await p.locator('.sb-raccourcis').innerText()).not.toMatch(/une écriture/);
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 60_000);

  it('(1.186.0) épingler une page du volet « Le cabinet » dans « Mon cabinet », la ranger, la retirer', async () => {
    const { associe, cab } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/production');
    const routes = () => p.locator('#nav .nav-quotidien > a.lien').evaluateAll((l) => l.map((a) => (a as HTMLElement).dataset.route));
    expect(await routes()).toEqual(['production', 'pieces', 'echeances', 'messages']);
    // Le volet dit comment faire, et chaque page qu'on peut épingler porte son épingle.
    await p.locator('#nav .nav-volet[data-famille="Le cabinet"]').click();
    const volet = p.locator('.sb-panneau');
    expect(await volet.locator('.panneau-pied').innerText()).toContain('épingle une page pour l\'avoir dans « Mon cabinet »');
    expect(await volet.locator('[data-epingle]').evaluateAll((l) => l.map((b) => (b as HTMLElement).dataset.epingle))).toEqual(['dossiers', 'relances', 'ecritures', 'equipe', 'modeles', 'reglages']);
    await volet.locator('[data-epingle="relances"]').click();
    await volet.locator('[data-epingle="dossiers"]').click();
    // Le volet reste ouvert, la ligne se lit « Dans « Mon cabinet » » et sa coche la retirera.
    const ligne = volet.locator('.ligne').filter({ hasText: 'Relances' });
    expect(await ligne.innerText()).toMatch(/^Relances\s*Dans « Mon cabinet »$/);
    expect(await ligne.locator('[data-epingle]').getAttribute('aria-label')).toBe('Retirer de « Mon cabinet » : Relances');
    await p.keyboard.press('Escape');
    expect(await routes()).toEqual(['production', 'pieces', 'echeances', 'messages', 'relances', 'dossiers']);
    // Rangée en la glissant, elle garde sa place au rechargement, et mène à sa page.
    await p.locator('#nav .nav-quotidien > a.lien[data-route="dossiers"]').dragTo(p.locator('#nav .nav-quotidien > a.lien[data-route="production"]'));
    await expect.poll(routes).toEqual(['dossiers', 'production', 'pieces', 'echeances', 'messages', 'relances']);
    await ouvrir(p, cab.id, '#/production');
    expect(await routes()).toEqual(['dossiers', 'production', 'pieces', 'echeances', 'messages', 'relances']);
    await p.locator('#nav .nav-quotidien > a.lien[data-route="relances"]').click();
    await expect.poll(() => p.url()).toMatch(/#\/relances$/);
    await expect.poll(() => p.locator('#nav .nav-quotidien > a.lien[data-route="relances"]').getAttribute('aria-current')).toBe('page');
    // La coche la retire ; le volet la propose de nouveau, avec sa phrase.
    await p.locator('#nav .nav-volet[data-famille="Le cabinet"]').click();
    await volet.locator('[data-epingle="relances"]').click();
    expect(await volet.locator('.ligne').filter({ hasText: 'Relances' }).innerText()).toMatch(/^Relances\s*Les clients à qui des mois manquent/);
    await p.keyboard.press('Escape');
    expect(await routes()).toEqual(['dossiers', 'production', 'pieces', 'echeances', 'messages']);
    // (1.390.131, CP-26) L'équipe s'épingle aussi : épinglée, elle rejoue son geste.
    await p.locator('#nav .nav-volet[data-famille="Le cabinet"]').click();
    await volet.locator('[data-epingle="equipe"]').click();
    await p.keyboard.press('Escape');
    const equipe = p.locator('#nav .nav-quotidien > button.lien[data-cab-action="equipe"]');
    expect(await equipe.innerText()).toContain('Équipe');
    await equipe.click();
    // (23/12/2026) Elle mène à la page Équipe ; les personnes et leurs rôles, dans les Réglages, y sont à un clic.
    await expect.poll(() => p.url()).toMatch(/#\/equipe$/);
    await p.locator('#eq-personnes').click();
    await expect.poll(() => p.locator('#pan-equipe').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
  });

  it('au téléphone : Tableau (de bord), Messages, « + », Échéances, Plus ; le dossier ouvert dans « Plus »', async () => {
    const { associe, cab } = await unCabinet();
    const p = await (await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'fr-FR' })).newPage();
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id, '#/production');
    const onglets = p.locator('.sb-onglets');
    await expect.poll(() => onglets.locator('.sb-onglet .nom').allInnerTexts()).toEqual(['Tableau', 'Messages', 'Échéances', 'Plus']);
    expect(await onglets.locator('.sb-onglet[aria-current="page"] .nom').innerText()).toBe('Tableau');
    // Rien de la barre du bureau ne reste, sauf le haut.
    expect(await p.locator('#barre .barre-milieu').isVisible()).toBe(false);
    expect(await p.locator('#barre .tete-barre').isVisible()).toBe(true);
    await onglets.locator('[data-tel="creer"]').click();
    expect(await p.locator('.sb-feuille .grille-creer b').allInnerTexts()).toEqual(expect.arrayContaining(['Écriture', 'Importer un relevé', 'Ajouter un client…']));
    await p.locator('.sb-feuille-voile').click({ position: { x: 10, y: 10 } });
    await onglets.locator('[data-tel="plus"]').click();
    const plus = p.locator('.sb-plus');
    expect(await plus.locator('.plus-titre').allInnerTexts()).toEqual(expect.arrayContaining(['Le cabinet', 'Tout le dossier', 'Mon compte']));
    for (const b of await plus.locator('.liste-tel > a, .liste-tel > button').all()) expect((await b.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await p.screenshot({ path: path.join(PHOTOS, 'barre-cabinet-tel.png') });
  });
});
