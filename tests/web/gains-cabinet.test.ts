// Les gains rapides du Cabinet (la revue du 23/12/2026, UC8, UC18, UC22 à UC25), à la souris et au clavier, chacun
// sur l'écran où le défaut se voyait. Le 10 décembre 2026 : un cabinet de deux personnes, trois clients reliés.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const LE_10 = new Date('2026-12-10T09:00:00Z');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('les gains rapides du Cabinet, revue du 23/12/2026', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-gains-cab-'));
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
    const email = `${(nom.split(' ')[0] ?? '').normalize('NFD').replace(/[^a-z]/gi, '')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return { jeton, email };
  };
  const ouvrir = async (jeton: string, cabinet: string, hash: string) => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_10);
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    return { p, erreurs };
  };
  const aller = (p: Page, h: string) => p.evaluate((x) => { location.hash = x; }, h);

  // Leïla (associée) et Rim (saisie) ; la menuiserie, confiée à Rim, a des écritures en août, septembre et novembre : octobre
  // manque. La librairie et le garage ne sont confiés à personne, et n'ont rien écrit depuis septembre.
  async function unCabinet() {
    const { jeton: associe } = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const rim = await personne('Rim Toumi');
    const inv = (await api('POST', `/cabinets/${cab.id}/invitations`, associe, { email: rim.email, role: 'saisie' })).corps as { jeton: string };
    expect((await api('POST', '/invitations/accepter', rim.jeton, { jeton: inv.jeton })).statut).toBe(200);
    const client = async (nom: string, gerant: string, mois: string[]) => {
      const { jeton: j } = await personne(gerant);
      const ent = String((await api('POST', '/entreprises', j, { raisonSociale: nom })).corps.id);
      const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, j, { codeCabinet: cab.code })).corps.mandat);
      expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
      for (const [i, m] of mois.entries()) {
        expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: `${m}-14`, journal: 'OD', piece: `OD-${i + 1}`, libelle: 'Honoraires',
          lignes: [{ compte: '6226', debit: '100,125' }, { compte: '401', credit: '100,125' }] })).statut).toBe(201);
      }
      expect((await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, associe, { contenu: { contact: gerant, forme: 'SARL', from: '2026-08' }, revision: null })).statut).toBeLessThan(300);
      return { ent, mandat };
    };
    const menuiserie = await client('Menuiserie Ben Ali', 'Hédi Ben Ali', ['2026-08', '2026-09', '2026-11']);
    const librairie = await client('Librairie Ennour', 'Amel Nouri', ['2026-08']);
    const garage = await client('Garage Triki', 'Sami Triki', ['2026-08']);
    const eq = (await api('GET', `/cabinets/${cab.id}/equipe`, associe)).corps as { membres: { membre: string; nom: string }[] };
    const membreRim = eq.membres.find((m) => m.nom === 'Rim Toumi')?.membre;
    const confier = (mandat: string) => api('PUT', `/cabinets/${cab.id}/mandats/${mandat}/affectations/${membreRim}`, associe, { role: 'saisie' });
    expect((await confier(menuiserie.mandat)).statut).toBeLessThan(300);
    return { associe, cab, menuiserie, librairie, garage, confier };
  }

  it('« Il manque octobre » se dit à l\'écran qu\'il concerne ; un seul « Reprendre les soldes » sur l\'Exercice ; « déposé » est vert', async () => {
    const { associe, cab, menuiserie } = await unCabinet();
    const base = `#/dossier/${menuiserie.ent}/comptabilite`;
    const { p, erreurs } = await ouvrir(associe, cab.id, `${base}/journal/2026`);
    const alerte = () => p.locator('#c-livres .c-alerte').innerText({ timeout: 500 }).then(net).catch(() => '');
    // Le livre-journal de l'année le dit.
    await expect.poll(alerte, { timeout: 20_000 }).toMatch(/^Il manque octobre 2026 : ces livres sont incomplets\. Relancer le client/);
    await aller(p, `${base}/declaration/2026-08`);
    // La déclaration d'août n'a que faire d'octobre ; celle de novembre, si : il en manque un avant elle.
    await expect.poll(() => p.locator('#dc-etat').count(), { timeout: 20_000 }).toBe(1);
    await expect.poll(() => p.locator('#cp-titre').innerText()).toBe('Déclaration');
    expect(await alerte()).toBe('');
    await aller(p, `${base}/declaration/2026-11`);
    await expect.poll(alerte, { timeout: 15_000 }).toMatch(/^Il manque octobre 2026 : ces livres sont incomplets\. Relancer le client/);
    // La Recherche cherche dans tout le livre : rien à y réclamer. L'Exercice arrête l'année : il le dit, même venu de novembre.
    await aller(p, `${base}/recherche/2026`);
    await p.locator('#re-q').waitFor({ timeout: 15_000 });
    expect(await alerte()).toBe('');
    await aller(p, `${base}/exercice/2026`);
    await expect.poll(alerte, { timeout: 15_000 }).toMatch(/^Il manque octobre 2026/);
    // La révision d'un mois ne parle que de lui ; celle de l'année, d'octobre.
    await aller(p, `${base}/revision/2026`);
    await expect.poll(alerte, { timeout: 15_000 }).toMatch(/^Il manque octobre 2026/);
    const per = p.locator('#rv-periode');
    await per.waitFor({ timeout: 15_000 });
    await per.selectOption('2026-11');
    await expect.poll(alerte, { timeout: 15_000 }).toBe('');

    // L'Exercice d'un livre commencé sans balance : la reprise des soldes s'offre UNE fois, en haut de la page.
    await aller(p, `${base}/exercice/2026`);
    await p.locator('#cl-reprise-haut').waitFor({ timeout: 15_000 });
    expect(await p.getByRole('button', { name: /Reprendre les soldes d'ouverture/ }).count()).toBe(1);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-exercice-un-bouton.png') });
    await p.locator('#cl-reprise-haut').click();
    await expect.poll(() => p.locator('#modal-root h2').first().innerText().catch(() => '')).toMatch(/soldes d'ouverture/);
    await p.keyboard.press('Escape');

    // Août préparé, déposé, puis payé : vert, et vert avec sa coche.
    expect((await api('PUT', `/entreprises/${menuiserie.ent}/compta/declarations/2026-08`, associe, { cases: { tvaCollectee: '19,024' } })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${menuiserie.ent}/compta/declarations/2026-08/pointer`, associe, { quoi: 'deposee', le: '2026-09-25' })).statut).toBe(200);
    const pastille = async () => p.locator('#dc-etat').evaluate((e) => [e.textContent, e.className, getComputedStyle(e, '::before').content.includes('✓')]);
    const { p: p2, erreurs: e2 } = await ouvrir(associe, cab.id, `${base}/declaration/2026-08`);
    const pastille2 = async () => p2.locator('#dc-etat').evaluate((e) => [e.textContent, e.className, getComputedStyle(e, '::before').content.includes('✓')]);
    await expect.poll(pastille2, { timeout: 20_000 }).toEqual(['déposé', 'badge b-paid', false]);
    expect((await api('POST', `/entreprises/${menuiserie.ent}/compta/declarations/2026-08/pointer`, associe, { quoi: 'payee', le: '2026-09-25' })).statut).toBe(200);
    await p.reload();
    await aller(p, `${base}/declaration/2026-08`);
    await expect.poll(pastille, { timeout: 20_000 }).toEqual(['déposé et payé', 'badge b-paid b-coche', true]);
    expect(erreurs).toEqual([]);
    expect(e2).toEqual([]);
  }, 120_000);

  it('qui s\'en occupe : les initiales sur « À faire maintenant », le nombre de dossiers confiés à chacun, « Pas encore confiés »', async () => {
    const { associe, cab, librairie, garage, confier } = await unCabinet();
    const { p, erreurs } = await ouvrir(associe, cab.id, '#/production');
    await p.locator('#tb-grille').waitFor({ timeout: 20_000 });
    const ligne = (t: RegExp) => p.locator('#tb-afaire .afaire-ligne').filter({ hasText: t });
    // La menuiserie est suivie par Rim : sa ligne le dit ; la librairie, par personne : rien.
    const men = ligne(/Menuiserie Ben Ali/).filter({ hasText: /mois sans écriture/ });
    await expect.poll(() => men.locator('.tb-suivi').getAttribute('title').catch(() => ''), { timeout: 15_000 }).toBe('Suivi par Rim Toumi');
    expect(await ligne(/Librairie Ennour · /).filter({ hasText: /mois sans écriture/ }).locator('.tb-suivi').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-afaire-qui.png') });
    // Le travail de Rim : c'est elle partout, on ne le redit pas.
    await p.locator('.tb-qui [data-tb-qui]').filter({ hasText: 'Rim' }).click();
    await expect.poll(() => p.locator('.tb-qui [aria-pressed="true"]').innerText().then(net)).toMatch(/^Rim/);
    expect(await p.locator('#tb-afaire .tb-suivi').count()).toBe(0);

    // Réglages, l'équipe : combien de dossiers chacun tient, et lesquels d'un clic.
    await aller(p, '#/reglages');
    const table = p.locator('#eq-panel table').first();
    await expect.poll(() => table.locator('tbody tr').filter({ hasText: 'Rim Toumi' }).locator('[data-eq-dossiers]').innerText().catch(() => ''), { timeout: 15_000 }).toBe('1 dossier');
    expect(await table.locator('thead').innerText().then(net)).toMatch(/dossiers confiés/i);
    expect(net(await table.locator('tbody tr').filter({ hasText: 'Leïla Jlassi' }).innerText())).toMatch(/aucun/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-dossiers.png') });
    await table.locator('[data-eq-dossiers]').click();
    const noms = () => p.locator('#page-tb tbody tr[data-id] .cl-i b').allInnerTexts().then((l) => l.map(net));
    await expect.poll(noms, { timeout: 15_000 }).toEqual(['Menuiserie Ben Ali']);
    // « Pas encore confiés » : les deux autres ; confiés à leur tour, la liste vide dit pourquoi elle l'est.
    await p.locator('#cd-suivi').selectOption({ label: 'Pas encore confiés' });
    await expect.poll(noms).toEqual(['Garage Triki', 'Librairie Ennour']);
    for (const m of [librairie.mandat, garage.mandat]) expect((await confier(m)).statut).toBeLessThan(300);
    await p.reload();
    await p.locator('#cd-suivi').selectOption({ label: 'Pas encore confiés' }, { timeout: 20_000 });
    await expect.poll(() => p.locator('#page-tb .vide-f').innerText().then(net).catch(() => '')).toBe('Tous tes dossiers sont confiés Chacun a quelqu\'un du cabinet qui le suit.');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-tous-confies.png') });
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un cabinet qui démarre, un client et aucune écriture : ses premiers pas se lisent sans rien déplier', async () => {
    const { jeton } = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', jeton, { nom: 'Jlassi Conseil' })).corps as { id: string };
    expect((await api('POST', `/cabinets/${cab.id}/dossiers`, jeton, { raisonSociale: 'Menuiserie Ben Ali' })).statut).toBe(201);
    const { p, erreurs } = await ouvrir(jeton, cab.id, '#/production');
    await expect.poll(() => p.locator('#tb-pas').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/^JC Tes premiers pas — \d sur \d : tenir un premier livre .* Me guider pas à pas$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-premiers-pas.png') });
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('le message de réussite se pose en haut (CABSAISIE-29) : il ne prend aucun clic à la page, défilée ou non, barre repliée ou non ; au téléphone, en pleine largeur', async () => {
    const { associe, cab, menuiserie } = await unCabinet();
    const { p, erreurs } = await ouvrir(associe, cab.id, '#/relances');
    // Un vrai geste d'abord : l'appel noté, dit en haut.
    await p.locator('#page-rel [data-rel]').first().click({ timeout: 15_000 });
    await p.locator('#ec-appel').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await p.locator('#toast').getAttribute('class')) || '', { timeout: 10_000 }).toMatch(/show/);
    await p.waitForTimeout(300);
    expect((await p.locator('#toast').boundingBox())?.y).toBeLessThan(12);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-message-en-haut.png') });
    // Puis le plus long des messages courants, avec « Annuler », sur chaque page. Ce qu'il recouvre répond encore : un clic
    // passe à travers sa phrase. Sous « Annuler », rien de cliquable (aucun message des Réglages n'en porte).
    const bouche = async (q: Page, bouton = true) => q.evaluate((avec) => {
      const t = document.querySelector('#toast') as HTMLElement;
      t.className = avec ? 'show avec-bouton' : 'show';
      t.innerHTML = '<span class="toast-txt">« facture-steg.png » est jointe à FA-0919 : rien n\'est saisi deux fois.</span>' + (avec ? '<button type="button" class="toast-undo">Annuler</button>' : '');
      t.style.transition = 'none';
      const r = t.getBoundingClientRect();
      if (r.width < 200 || r.top > 20 || r.bottom > 62) return [`mal posé : ${Math.round(r.top)} à ${Math.round(r.bottom)}, ${Math.round(r.width)}`];
      return [...document.querySelectorAll('#view button, #view a, #view input, #view select, #barre button, #barre a')].filter((x) => {
        const c = x.getBoundingClientRect();
        if (c.width <= 1 || c.height <= 1 || getComputedStyle(x).visibility === 'hidden') return false;
        const [g, d, h, b] = [Math.max(c.left, r.left), Math.min(c.right, r.right), Math.max(c.top, r.top, 0), Math.min(c.bottom, r.bottom)];
        if (d - g < 2 || b - h < 2) return false;
        // Le milieu de ce qui est recouvert, et ses deux bouts : le clic doit l'atteindre, lui ou ce qu'il contient.
        return [g + 1, (g + d) / 2, d - 1].some((X) => !!document.elementFromPoint(X, (h + b) / 2)?.closest('#toast'));
      }).map((x) => (x.textContent || x.id || x.className).trim().slice(0, 40));
    }, bouton);
    const base = `#/dossier/${menuiserie.ent}`;
    const faux: string[] = [];
    for (const [l, repliee] of [[1440, false], [1440, true], [1240, false]] as [number, boolean][]) {
      await p.setViewportSize({ width: l, height: 900 });
      await p.evaluate((x) => document.body.classList.toggle('barre-repliee', x), repliee);
      for (const h of ['#/production', '#/pieces', '#/echeances', '#/messages', '#/dossiers', '#/relances', '#/reglages', base, `${base}/classeur`, `${base}/comptabilite/saisie/2026`, `${base}/comptabilite/banque/2026`, `${base}/comptabilite/balance/2026`, `${base}/comptabilite/exercice/2026`]) {
        await aller(p, h);
        await p.waitForTimeout(700);
        for (const y of [0, 300]) {
          await p.evaluate((d) => { const v = document.querySelector('#view'); if (v) v.scrollTop = d; }, y);
          await p.waitForTimeout(60);
          faux.push(...(await bouche(p, h !== '#/reglages')).map((x) => `${l}${repliee ? ' repliée' : ''} ${h.replace(menuiserie.ent, '…')} ${y} : ${x}`));
        }
      }
    }
    expect(faux).toEqual([]);
    // Au téléphone il y était déjà : en haut, d'un bord à l'autre.
    await p.setViewportSize({ width: 390, height: 844 });
    await bouche(p);
    const t = await p.locator('#toast').boundingBox();
    expect([Math.round(t?.x ?? -1), Math.round(t?.y ?? -1), Math.round(t?.width ?? 0)]).toEqual([12, 10, 366]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('le tri par les titres de colonnes (CAB-24) : Tous les dossiers et le brouillard se trient avant de se couper en pages', async () => {
    const { associe, cab, menuiserie } = await unCabinet();
    // Trente clients, vingt-cinq par page. Les deux plus gros honoraires sont en fin d'alphabet ; 1 250,500 et 900 : rangés
    // comme des mots, 900 passerait devant.
    const honoraires: [string, number][] = [['Zitouna Bois', 1_250_500], ['Yasmine Couture', 900_000], ...Array.from({ length: 25 }, (_, i): [string, number] => [`Client ${String(i + 1).padStart(2, '0')}`, 95_000 + i * 7_000])];
    for (const [raisonSociale, fees] of honoraires) expect((await api('POST', `/cabinets/${cab.id}/dossiers`, associe, { raisonSociale, fiche: { fees, contact: `M. ${raisonSociale}`, from: '2026-08' } })).statut).toBe(201);
    const { p, erreurs } = await ouvrir(associe, cab.id, '#/dossiers');
    const noms = () => p.locator('#page-tb tbody tr[data-id] .cl-i b').allInnerTexts();
    const titres = () => p.locator('#view th[data-sort]').evaluateAll((l) => l.map((x) => {
      const c = x.cloneNode(true) as HTMLElement;
      c.querySelectorAll('.i').forEach((i) => i.remove());
      return (c.textContent || '').replace(/\s+/g, ' ').replace(/ ?([↑↓⇅])/, ' $1').trim();
    }));
    const tri = () => p.locator('#cd-tri').evaluate((x) => (x as HTMLSelectElement).selectedOptions[0]?.textContent);
    await expect.poll(async () => (await noms()).length, { timeout: 20_000 }).toBe(25);
    expect((await noms()).slice(0, 2)).toEqual(['Client 01', 'Client 02']);
    expect(await titres()).toEqual(['Client ↑', 'Le mois ⇅', 'Mission ⇅', 'Suivi ⇅', 'Contact ⇅', 'Honoraires ⇅', 'Lien ⇅']);
    await p.locator('[data-cd-pg="1"]').click();
    await expect.poll(async () => (await noms()).length).toBe(5);
    // Depuis la page 2 : les plus gros honoraires de TOUS les dossiers, en tête de la page 1.
    await p.locator('th[data-sort="honoraires"]').click();
    await expect.poll(async () => (await noms()).slice(0, 3)).toEqual(['Zitouna Bois', 'Yasmine Couture', 'Client 25']);
    expect([(await noms()).length, await tri(), (await titres())[5]]).toEqual([25, 'Par honoraires', 'Honoraires ↓']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-tri-dossiers.png') });
    // Au clavier : le curseur est resté sur le titre, Entrée inverse (et n'ouvre pas un dossier).
    await p.keyboard.press('Enter');
    await expect.poll(async () => (await titres())[5]).toBe('Honoraires ↑');
    expect(await p.evaluate(() => [(document.activeElement as HTMLElement | null)?.dataset.sort, location.hash])).toEqual(['honoraires', '#/dossiers']);
    // « Le mois », c'est « Par urgence » : la liste déroulante le dit, et les trois clients reliés en retard viennent d'abord.
    await p.locator('th[data-sort="mois"]').click({ position: { x: 20, y: 12 } });
    await expect.poll(tri).toBe('Par urgence');
    const parMois = await noms();
    await p.locator('#cd-tri').selectOption('nom');
    await expect.poll(async () => (await noms())[0]).toBe('Client 01');
    await p.locator('#cd-tri').selectOption('urgence');
    await expect.poll(noms).toEqual(parMois);
    // « Pièces manquantes » range toujours par urgence, même après un tri.
    await p.locator('th[data-sort="client"]').click();
    await p.locator('[data-cd-vue="manque"]').click();
    await expect.poll(tri).toBe('Par urgence');

    // Le brouillard : trente écritures, les deux plus grosses à la dernière date.
    const ecrire = async (jour: string, piece: string, montant: string) => expect((await api('POST', `/entreprises/${menuiserie.ent}/compta/ecritures`, associe, { date: jour, journal: 'OD', piece, libelle: `Écriture ${piece}`,
      lignes: [{ compte: '6226', debit: montant }, { compte: '401', credit: montant }] })).statut).toBe(201);
    for (let i = 0; i < 25; i++) await ecrire(`2026-09-${String(i + 1).padStart(2, '0')}`, `S-${i + 1}`, `${95 + i},250`);
    await ecrire('2026-11-28', 'N-1', '900,000');
    await ecrire('2026-11-29', 'N-2', '1250,500');
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await aller(p, `#/dossier/${menuiserie.ent}/comptabilite/saisie/2026/brouillard`);
    const pieces = () => p.locator('.sx-bl tbody tr[data-br] td:nth-child(3)').allInnerTexts().then((t) => t.map(net));
    await expect.poll(async () => (await pieces()).length, { timeout: 20_000 }).toBe(25);
    expect((await pieces()).includes('N-2')).toBe(false);
    expect(await titres()).toEqual(['Date ↑', 'Journal ⇅', 'Pièce ⇅', 'Libellé ⇅', 'Par ⇅', 'Montant ⇅']);
    await p.locator('.sx-bl th[data-sort="montant"]').click();
    await expect.poll(async () => (await pieces()).slice(0, 3)).toEqual(['N-2', 'N-1', 'S-25']);
    await p.waitForTimeout(300);
    expect(await p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.sort)).toBe('montant');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-tri-brouillard.png') });
    await p.keyboard.press('Enter');
    await expect.poll(async () => (await pieces()).slice(0, 2)).toEqual(['S-1', 'S-2']);
    // S-2 avant S-10 : un numéro se range par sa valeur ; la page suivante continue le même tri.
    await p.locator('.sx-bl th[data-sort="piece"]').click();
    await expect.poll(async () => (await pieces()).slice(-3)).toEqual(['S-18', 'S-19', 'S-20']);
    await p.locator('#pg-next').click();
    await expect.poll(pieces).toEqual(['S-21', 'S-22', 'S-23', 'S-24', 'S-25']);
    // Le livre-journal garde l'ordre de ses pièces : aucun titre n'y trie.
    await aller(p, `#/dossier/${menuiserie.ent}/comptabilite/journal/2026`);
    await expect.poll(() => p.locator('#cp-titre').innerText()).toBe('Livre-journal');
    expect(await p.locator('#view th[data-sort]').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la page Équipe : une colonne par personne, les nombres du Tableau de bord, « Confier à… » au clavier et en glissant, ce qui attend l\'associée', async () => {
    const { associe, cab, menuiserie } = await unCabinet();
    const anis = await personne('Anis Gharbi');
    const inv = (await api('POST', `/cabinets/${cab.id}/invitations`, associe, { email: anis.email, role: 'revision' })).corps as { jeton: string };
    expect((await api('POST', '/invitations/accepter', anis.jeton, { jeton: inv.jeton })).statut).toBe(200);
    // Le 10 décembre : août, septembre et octobre sont en retard chez les trois clients. Cinq écritures au brouillard : trois à la
    // menuiserie, que Rim saisit sans pouvoir valider, une chez chacun des deux autres, que personne ne suit.
    const { p, erreurs } = await ouvrir(associe, cab.id, '#/production');
    await p.locator('.tb-qui [data-tb-qui]').filter({ hasText: 'Rim' }).click({ timeout: 20_000 });
    await expect.poll(() => p.locator('#tb-retard').innerText()).toBe('3 mois en retard');
    await p.locator('.tb-qui [data-tb-qui=""]').click();
    // Sa charge ne compte plus « à réviser » chez Rim : Leïla valide pour elle, et la note le dit.
    await expect.poll(() => p.locator('#tb-charge .tb-note').innerText()).toContain('Leïla pour les dossiers de Rim');
    // La barre sur « Les miens » : la page Équipe garde tout le cabinet, sinon elle ne répartirait rien.
    await p.locator('#nav [data-portee="miens"]').click();
    await aller(p, '#/equipe');
    await p.waitForTimeout(600); // la page entre en fondu
    const col = (nom: string) => p.locator('.eq-col').filter({ has: p.locator('.eq-qui b', { hasText: nom }) });
    const nombres = (nom: string) => col(nom).locator('.eq-n b').allInnerTexts();
    const dossiers = (nom: string) => col(nom).locator('.eq-d .eq-t b').allInnerTexts();
    await expect.poll(() => p.locator('.eq-col').count(), { timeout: 20_000 }).toBe(3);
    expect(await nombres('Rim')).toEqual(['3', '0', '0']);
    expect(await nombres('Leïla')).toEqual(['0', '0', '5']);
    expect(await nombres('Anis')).toEqual(['0', '0', '0']);
    expect(await dossiers('Rim')).toEqual(['Menuiserie Ben Ali']);
    expect(net(await col('Rim').locator('.eq-d').innerText())).toMatch(/3 mois en retard · 3 écritures au brouillard .* 73 j$/);
    expect(await p.locator('#eq-sans .eq-t b').allInnerTexts()).toEqual(['Garage Triki', 'Librairie Ennour']);
    // Ce qui attend Leïla, le plus vieux mois d'abord ; « Réviser » mène au brouillard de ce mois.
    const attend = p.locator('#eq-attend');
    expect(await attend.locator('.muted').first().innerText()).toBe('5 écritures au brouillard');
    expect(net(await attend.locator('.eq-a').filter({ hasText: 'Menuiserie' }).innerText())).toBe('Menuiserie Ben Ali 3 mois, depuis août · 3 écritures · suivi par Rim Réviser');
    expect(await attend.locator('.eq-a').filter({ hasText: 'Menuiserie' }).locator('a').getAttribute('href')).toBe(`#/dossier/${menuiserie.ent}/comptabilite/saisie/2026-08/brouillard`);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe.png') });

    // Au clavier : « Confier à… » dit ce que cela change ; Échap referme et rend le curseur ; Entrée confie.
    const bouton = p.locator('#eq-sans .eq-d').filter({ hasText: 'Librairie' }).locator('[data-eq-confier]');
    await bouton.focus();
    await p.keyboard.press('Enter');
    const choix = (nom: string) => p.locator('.cd-cf .cd-cf-i').filter({ hasText: nom });
    expect(net(await choix('Rim').innerText())).toMatch(/suit 1 dossier · 3 mois en retard, 6 avec celui-ci$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-confier.png') });
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('.cd-cf').count()).toBe(0);
    expect(await p.evaluate(() => (document.activeElement as HTMLElement | null)?.getAttribute('aria-label'))).toBe('Confier Librairie Ennour à…');
    await p.keyboard.press('Enter');
    await choix('Rim').focus();
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#toast').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Librairie Ennour confié à Rim\./);
    await expect.poll(() => nombres('Rim')).toEqual(['6', '0', '0']);
    // À retard égal, la menuiserie passe devant : plus d'écritures y attendent.
    expect(await dossiers('Rim')).toEqual(['Menuiserie Ben Ali', 'Librairie Ennour']);
    // Un dossier qu'on lui reprendrait : le menu dit aussi ce qu'elle quitte.
    await col('Rim').locator('.eq-d').filter({ hasText: 'Menuiserie' }).locator('[data-eq-confier]').click();
    expect(net(await p.locator('.cd-cf .cd-cf-n').innerText())).toMatch(/^Rim passe de 6 à 3 mois en retard\. La conversation de chaque client suit le dossier\. Rim Toumi le suit aujourd'hui/);
    await p.keyboard.press('Escape');

    // En glissant : la colonne d'Anis dit ce que cela change avant qu'on lâche. Anis valide : l'écriture du garage quitte Leïla.
    const de = await p.locator('#eq-sans .eq-d').boundingBox(), vers = await col('Anis').boundingBox();
    if (!de || !vers) throw new Error('rien à glisser');
    await p.mouse.move(de.x + 60, de.y + de.height / 2);
    await p.mouse.down();
    await p.mouse.move(de.x + 40, de.y + de.height / 2 + 10, { steps: 4 });
    await p.mouse.move(vers.x + 80, vers.y + 60, { steps: 12 });
    await expect.poll(() => col('Anis').locator('.eq-effet').innerText().then(net)).toBe('Confier à Anis Anis passe de 0 à 3 mois en retard · 1 écriture au brouillard attendra Anis');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-glisser.png') });
    await p.mouse.up();
    await expect.poll(() => nombres('Anis'), { timeout: 15_000 }).toEqual(['3', '0', '1']);
    expect(await nombres('Leïla')).toEqual(['0', '0', '4']);
    expect(await p.locator('#eq-sans').count()).toBe(0);
    // « Annuler » le reprend.
    await p.locator('#toast').getByRole('button', { name: 'Annuler' }).click();
    await expect.poll(() => p.locator('#eq-sans .eq-t b').allInnerTexts(), { timeout: 15_000 }).toEqual(['Garage Triki']);
    expect(await nombres('Anis')).toEqual(['0', '0', '0']);

    // Au téléphone : l'une sous l'autre, rien ne déborde. La liste des personnes et de leurs rôles reste à un clic.
    await p.setViewportSize({ width: 390, height: 844 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-390.png'), fullPage: true });
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.locator('#eq-personnes').click();
    await expect.poll(() => p.locator('#pan-equipe').isVisible(), { timeout: 15_000 }).toBe(true);
    await expect.poll(() => p.locator('#eq-panel').innerText().then(net)).toContain('Rim Toumi');
    expect(erreurs).toEqual([]);

    // Anis n'est pas associé : l'adresse le mène à ses réglages, pas à la répartition.
    const { p: a2 } = await ouvrir(anis.jeton, cab.id, '#/equipe');
    await expect.poll(() => a2.url(), { timeout: 15_000 }).toMatch(/#\/reglages/);
    expect(await a2.locator('#page-eq').count()).toBe(0);
  }, 180_000);

  it('au clavier : le premier Tab mène à la page ; une tournée de relances dit où elle en est', async () => {
    const { associe, cab } = await unCabinet();
    const { p, erreurs } = await ouvrir(associe, cab.id, '#/relances');
    await expect.poll(() => p.locator('#rl-phrase').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^3 clients/);
    // « Aller au contenu » : invisible, le premier Tab le montre, Entrée pose le curseur dans la page, l'adresse ne bouge pas.
    const saut = p.locator('#aller-contenu');
    expect((await saut.boundingBox())?.width).toBeLessThanOrEqual(1);
    await p.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); });
    await p.keyboard.press('Tab');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('aller-contenu');
    expect((await saut.boundingBox())?.width).toBeGreaterThan(100);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-aller-au-contenu.png') });
    await p.keyboard.press('Enter');
    expect(await p.evaluate(() => [document.activeElement?.id, location.hash])).toEqual(['view', '#/relances']);
    await p.keyboard.press('Tab');
    expect(await p.evaluate(() => !!document.activeElement?.closest('#view') && document.activeElement?.id !== 'view')).toBe(true);
    // Trois clients à relancer d'affilée : « 1 sur 3 », puis « 2 sur 3 ».
    await p.locator('#group').click();
    const titre = () => p.locator('#modal-root h2').first().innerText().then(net).catch(() => '');
    await expect.poll(titre).toMatch(/^Relancer .+ 1 sur 3$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relance-1-sur-3.png') });
    await p.locator('#ec-rel-non').click();
    await expect.poll(titre).toMatch(/^Relancer .+ 2 sur 3$/);
    await p.locator('#ec-rel-non').click();
    await expect.poll(titre).toMatch(/^Relancer .+ 3 sur 3$/);
    await p.keyboard.press('Escape');
    // Une relance seule n'a pas de rang.
    await p.locator('#page-rel [data-rel]').first().click();
    await expect.poll(titre).toMatch(/^Relancer [^\d]+$/);
    expect(erreurs).toEqual([]);
  }, 90_000);
});
