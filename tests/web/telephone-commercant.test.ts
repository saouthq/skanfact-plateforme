// Le lot téléphone (06/10/2026 ; docs/telephone.md) : le parcours d'un commerçant tunisien au téléphone (390 × 844, au
// doigt), puis la caisse sur la tablette du comptoir (1 180 × 820) et sur un écran tactile de 1 024 × 768. Chaque point
// avait été vu sur le serveur d'essai ; on le refait au doigt :
//   - les listes (factures, accueil) : une carte par ligne, chaque case sous le titre de sa colonne ; le montant et le
//     reste dû dans l'écran, sans faire glisser un tableau ; « Actions » dans sa carte ; les titres trient encore ;
//   - une fenêtre longue (un nouveau client) garde « Enregistrer » au bas de l'écran pendant qu'on la parcourt ;
//   - « Plus ▾ » s'ouvre au bas de l'écran, sur toute sa largeur (accroché à son bouton, il sortait par la gauche) ;
//   - sur une pièce : l'étape suivante au bas de l'écran (1.155.0), sur toute la largeur ; « WhatsApp » en tête, qui envoie ;
//   - une bulle « i » reste avec son bouton ou sa case, et celle d'un bouton caché se cache avec lui ;
//   - les lignes d'un achat et d'une photo relue se rangent comme celles d'une facture : prix, TVA et total visibles ;
//   - une pièce émise : le bandeau tient en quelques lignes ; la première émission : « Je facturais déjà » tient ;
//   - « Documents récents » se dit au singulier ; « Ctrl K » ne se montre pas au doigt ;
//   - la caisse : la pastille « Ouverte » jamais tranchée à 1 180 points, « billets » / « pièces » jamais tranchés, et à
//     1 024 × 768 le comptage tient au-dessus de « Fermer la caisse et faire le Z ».
// Sur un ordinateur (1 440), rien de cela ne change : les listes restent des tableaux, « WhatsApp » reste dans « Plus ».

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { iaQuincaillerie } from '../donnees/lecture/ia-quincaillerie.ts';
import { AN } from './outils-annee.ts';
import { ouvrirOnglet } from './livres.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PHOTO_ACHAT = path.join(RACINE, 'tests/donnees/lecture/quincaillerie-photo.jpg');

describe('le lot téléphone : un commerçant au téléphone, la caisse sur la tablette', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-telephone-'));
  let n = 0;

  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await admin.end();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    // (27/10/2026) Seule l'IA lit les pièces : elle est jouée ici par un essai (aucun appel réel ne part).
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia: iaQuincaillerie });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => (await (await fetch(`${serveur.adresse}/v1${chemin}`, {
    method: methode, headers: { ...(corps === undefined ? {} : { 'content-type': 'application/json' }), ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(30_000),
  })).json()) as Record<string, unknown>;
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  // (1.390.64) « Ajouter une ligne » juste après le choix du client : ce choix redessine la liste des lignes (et son bouton)
  // un instant plus tard ; un clic tombé entre les deux ne fait rien. Un humain ne touche pas l'écran si vite ; le test
  // attend la feuille et retouche le bouton si elle n'est pas venue (révélé par l'en-tête d'une rangée, plus court).
  const ajouterLigneTel = async (p: Page) => {
    const champ = p.locator('.t-feuille input[type=search]');
    for (let essai = 0; essai < 5 && !(await champ.count()); essai++) {
      await p.locator('#ed-tel-ajout').click();
      await champ.waitFor({ timeout: 2_000 }).catch(() => undefined);
    }
    await champ.waitFor({ timeout: 5_000 });
  };
  // (1.390.216) « Pour qui ? » au téléphone : toucher le champ le fait remonter en haut de l'écran, en douceur (le clavier
  // couvre le bas). Le client touché pendant ce défilement ne l'était pas : le doigt de l'automate tombait à côté de
  // l'option, et l'émission disait « Choisis un client » (rouge de la CI, Node 24 ; un passage sur trois en local). Le
  // test attend que le champ ne bouge plus, comme un humain qui lit la liste avant de toucher.
  const choisirClientTel = async (p: Page, nom: string) => {
    await p.locator('#ed-pq-q').fill(nom);
    for (let i = 0; i < 40; i++) {
      const immobile = await p.locator('#ed-pq-q').evaluate((el) => new Promise<boolean>((r) => { const y = el.getBoundingClientRect().top; setTimeout(() => r(el.getBoundingClientRect().top === y), 150); }));
      if (immobile) break;
    }
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    await expect.poll(() => p.locator('#ed-pourqui').isHidden(), { timeout: 5_000 }).toBe(true);
  };
  const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
  const ligne = { label: 'Ciment gris 50 kg — livraison sur chantier', description: '', qty: 12, unit: 'sac', unitPrice: 25, vatRate: 19, itemId: 'ciment' };
  const clients = [
    { id: 'c-smmc', name: 'Société Méditerranéenne de Matériaux de Construction', address: 'Zone industrielle, Sfax', matricule: '1234567A/M/A/000' },
    { id: 'c-pins', name: 'Hôtel Les Pins', address: 'Route touristique, Hammamet' },
  ];

  // Une commerçante, son entreprise d'essai (le code du téléphone posé) ; `pieces` : les clients, un article, un devis, un
  // fournisseur et son achat, un contrat dont la prochaine facture est dans quarante jours ; `factures` : combien de factures émises par le serveur ; `caisse` : la caisse ouverte sur
  // l'appareil de la commerçante.
  async function commercante(o: { pieces?: boolean; factures?: number; caisse?: boolean } = {}) {
    const email = `telephone-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia Ben Salah', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Téléphone', type: 'navigateur' } })).jeton);
    const ent = String((await api('POST', '/entreprises-essai', jeton)).id);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const changements = [
      ...clients.map((c, i) => ({ collection: 'clients', cle: c.id, rang: 20 + i, revision: null, contenu: c })),
      ...(o.pieces ? [
        { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 25, vatRate: 19, tracked: true, initialQty: 100 } },
        { collection: 'documents', cle: 'dv1', rang: 0, revision: null, contenu: { id: 'dv1', type: 'devis', number: 'DEV-2026-001', status: 'envoyé', date: aujourdhui, clientId: 'c-pins', createdAt: 1, lines: [ligne], discountRate: 0, withholdingRate: 0, payments: [] } },
        { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Les Ciments de Bizerte' } },
        { collection: 'purchases', cle: 'p1', rang: 0, revision: null, contenu: { id: 'p1', kind: 'facture', number: 'CB-2026-0457', supplierId: 's1', date: aujourdhui, createdAt: 1, lines: [{ ...ligne, unitPrice: 18, destination: 'stock' }], payments: [] } },
        { collection: 'recurring', cle: 'rc1', rang: 0, revision: null, contenu: { id: 'rc1', clientId: 'c-pins', subject: 'Livraison de ciment', every: 'month', nextDate: new Date(Date.now() + 40 * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }), active: true, lines: [ligne] } },
      ] : []),
    ];
    await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
    for (let i = 1; i <= (o.factures ?? 0); i++) {
      const c = clients[(i - 1) % clients.length];
      if (!c) throw new Error('aucun client');
      const e = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: { id: `f${i}`, type: 'facture', number: '', status: 'brouillon', date: aujourdhui, clientId: c.id, createdAt: 10 + i,
        lines: [{ ...ligne, qty: 12 * i }], discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [] }, client: c, revision: null, rang: i, netAPayer: (12 * i * 25 * 1.19).toFixed(3) });
      expect(String((e.contenu as Record<string, unknown> | undefined)?.number ?? e.motif)).toMatch(/^FAC-/);
    }
    if (o.caisse) expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '53.4' })).fond).toBe('53.400');
    return { jeton, ent };
  }
  type Ecran = { largeur: number; hauteur: number; doigt: boolean };
  const TELEPHONE: Ecran = { largeur: 390, hauteur: 844, doigt: true };
  const ORDINATEUR: Ecran = { largeur: 1440, hauteur: 900, doigt: false };
  async function ouvrir(c: { jeton: string; ent: string }, hash: string, e: Ecran) {
    const cx = await navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: e.doigt, hasTouch: e.doigt });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, c.jeton);
    // L'entreprise d'essai sert ici d'entreprise de travail (ses tiers d'essai, sans l'exemple de cinq ans) : elle s'ouvre
    // telle quelle, comme après « Ouvrir telle quelle » ; vide de pièces, elle partirait vers « On prépare l'exemple ».
    await cx.addInitScript(() => { const e = new URLSearchParams(location.search).get('e'); if (e) sessionStorage.setItem('skanfact.essai_tel_quel', e); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${c.ent}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    return { cx, p, erreurs };
  }
  const plusTard = async (p: Page) => {
    await p.waitForTimeout(300);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  const aller = async (p: Page, hash: string, titre: RegExp) => {
    await p.evaluate((h) => { location.hash = h; }, hash);
    await p.locator('#view h1').filter({ hasText: titre }).first().waitFor({ timeout: 15_000 });
    await plusTard(p);
  };
  const rect = (p: Page, sel: string) => p.locator(sel).first().evaluate((el) => { const r = el.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }; });

  it('les listes au téléphone : une carte par ligne, chaque case sous le titre de sa colonne ; à l\'ordinateur, un tableau', async () => {
    const c = await commercante({ factures: 2, pieces: true });
    const { cx, p, erreurs } = await ouvrir(c, '#/factures', TELEPHONE);
    await p.locator('table.list tbody tr').first().waitFor();
    // (« Oui pour ce dessin », 23/12/2026) Une pièce par ligne : le client et le montant, le numéro et l'objet, où ça en est ; son menu
    // dans la ligne, à droite, sur 44 points. Rien ne dépasse. Les repères de mois (`tr.mois`) ne sont pas des lignes.
    const lignes = p.locator('table.list > tbody > tr:not(.mois)');
    const lues = await lignes.evaluateAll((trs) => trs.map((tr) => {
      const r = tr.getBoundingClientRect(), a = tr.querySelector('.row-menu-btn')?.getBoundingClientRect(), m = tr.querySelector('b.tl-d')?.getBoundingClientRect();
      return { texte: (tr as HTMLElement).innerText.replace(/[\s\u202f\u00a0]+/g, ' ').trim(), haut: Math.round(r.height), menu: !!a && a.left >= r.left && a.right <= r.right + 0.5 && a.top >= r.top && a.width >= 44 && a.height >= 44, montant: !!m && m.left >= r.left && m.right <= 390 };
    }));
    expect(lues.map((x) => [x.haut <= 63, x.menu, x.montant])).toEqual([[true, true, true], [true, true, true]]);
    expect(lues[0]?.texte).toMatch(/ 714,000 002( |$).*(retard|jours?|aujourd'hui|à encaisser)$/);
    // (1.143.0) Le doigt laisse la carte touchée « survolée » : son menu ne s'allume pas seul.
    await lignes.nth(1).locator('td.cl').hover();
    expect(new Set(await p.locator('table.list > tbody > tr td.row-actions .row-menu-btn').evaluateAll((bs) => bs.map((b) => getComputedStyle(b).backgroundColor))).size).toBe(1);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    await p.screenshot({ path: path.join(PHOTOS, 'telephone-factures-cartes.png'), fullPage: true });
    // Le tri est dans « Filtres » : « Client » trie, un second toucher inverse.
    const ordre = () => lignes.evaluateAll((l) => l.map((e) => (e as HTMLElement).dataset.id));
    await p.locator('#lf-tfil').click();
    await p.locator('#lf-feuille [data-tri="client"]').click();
    await expect.poll(ordre).toEqual(['f2', 'f1']);
    await p.locator('#lf-feuille [data-tri="client"]').click();
    await expect.poll(ordre).toEqual(['f1', 'f2']);
    await p.locator('#lf-voir').click();
    expect(net(await lignes.first().innerText())).toMatch(/357,000/);
    // Une carte se touche : la facture s'ouvre.
    await lignes.first().locator('.tl-l').click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe('#/doc/f1');
    // (1.149.0) La facture émise : sa désignation se lit en entier, en texte (le champ éteint coupait ce qui dépassait).
    // (1.155.0) Au téléphone, une ligne est une carte (#ed-tel-l) : sa désignation en tête, en entier.
    const lue = p.locator('#ed-tel-l .t-l > b').first();
    await lue.waitFor({ timeout: 15_000 });
    expect(net(await lue.innerText())).toBe('Ciment gris 50 kg — livraison sur chantier');
    expect(await lue.evaluate((e) => e.scrollWidth <= e.clientWidth + 1 && e.getBoundingClientRect().right <= 390)).toBe(true);
    expect(await p.locator('table.lines-edit input[data-k="label"]').first().isVisible()).toBe(false);
    // (1.156.0, maquette « Accueil ») L'accueil au téléphone : les chiffres et « À faire » ; les dernières pièces restent à
    // l'ordinateur (elles sont dans Factures, à un doigt), et rien ne déborde.
    await aller(p, '#/dashboard', /./);
    expect(await p.locator('[data-stat=encaisser]').isVisible()).toBe(true);
    expect(await p.locator('#view .a-der').isVisible()).toBe(false);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // (1.139.0, UX 3) Une carte qui n'a pas sa grille à elle (« Autres pièces » ; les factures ont la leur depuis la 1.388.26, les
    // devis depuis la 1.390.439) : les montants d'abord, juste sous ce qui nomme la ligne, puis le client, puis le reste.
    expect((await api('POST', `/entreprises/${c.ent}/dossier-v10`, c.jeton, { changements: [{ collection: 'documents', cle: 'pf1', rang: 0, revision: null, contenu: { id: 'pf1', type: 'proforma', number: 'PRO-2026-001', status: 'envoyé', date: aujourdhui, clientId: 'c-pins', createdAt: 2, lines: [{ label: 'Ciment gris 50 kg', qty: 12, unit: 'sac', unitPrice: 25, vatRate: 19 }], discountRate: 0, withholdingRate: 0, payments: [] } }] })).motif).toBeUndefined();
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
    await aller(p, '#/autres', /Autres pièces/);
    await p.locator('table.list > tbody > tr:not(.mois)').first().waitFor();
    const etages = await p.locator('table.list > tbody > tr:not(.mois)').first().evaluate((tr) => {
      const haut = (sel: string) => [...tr.querySelectorAll<HTMLElement>(sel)].filter((x) => x.offsetParent !== null).map((x) => Math.round(x.getBoundingClientRect().top));
      return { montants: haut(':scope > td.r:not([data-tel="titre"])'), tiers: haut(':scope > td[data-tel-tiers="oui"]'),
        reste: haut(':scope > td:not(.r):not([data-tel="titre"]):not(.row-actions):not([data-tel-tiers="oui"])') };
    });
    expect(etages.montants.length && etages.tiers.length && etages.reste.length, JSON.stringify(etages)).toBeTruthy();
    expect(Math.max(...etages.montants), JSON.stringify(etages)).toBeLessThanOrEqual(Math.min(...etages.tiers));
    expect(Math.max(...etages.tiers), JSON.stringify(etages)).toBeLessThanOrEqual(Math.min(...etages.reste));
    // (1.390.437) La carte de tous les autres tableaux (les contrats ; le catalogue a ses lignes à lui depuis la 1.390.468) : chaque case sous le
    // titre de sa colonne, « Actions » dans la carte.
    await aller(p, '#/contrats', /récurrente/);
    const contrat = p.locator('table.list[data-cartes="oui"] > tbody > tr', { hasText: 'Hôtel Les Pins' });
    await contrat.locator('td.row-actions button').waitFor();
    expect(await contrat.evaluate((tr) => [...tr.querySelectorAll('td[data-label]')].map((td) => getComputedStyle(td, '::before').content)))
      .toEqual(expect.arrayContaining(['"Objet"', '"Période"', '"Prochaine facture"', '"HT / facture"', '"État"']));
    expect(await contrat.evaluate((tr) => { const r = tr.getBoundingClientRect(), a = tr.querySelector('td.row-actions')?.getBoundingClientRect(); return !!a && a.width >= 44 && a.left >= r.left && a.right <= r.right && a.top >= r.top; })).toBe(true);
    // (1.390.67) La place des boutons se mesure : une ligne qui en porte deux garde son titre à côté d'eux, jamais dessous.
    await contrat.evaluate((tr) => { const td = tr.querySelector('td.row-actions') as HTMLElement, b = document.createElement('button'); b.className = 'btn btn-sm'; b.textContent = 'Remettre en vente'; td.prepend(b);
      const nom = [...(tr.querySelector('[data-tel="titre"]') as HTMLElement).querySelectorAll('*')].concat(tr.querySelector('[data-tel="titre"]') as HTMLElement).find((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent?.includes('Hôtel'))) as HTMLElement; nom.textContent = 'Hôtel Les Pins, ses annexes et son restaurant de la route touristique'; });
    await expect.poll(() => contrat.evaluate((tr) => { const a = (tr.querySelector('td.row-actions') as HTMLElement).getBoundingClientRect(), g = document.createRange(); g.selectNodeContents(tr.querySelector('[data-tel="titre"]') as HTMLElement);
      return [a.width > 130, [...g.getClientRects()].filter((r) => r.width > 0 && r.right > a.left + 0.5 && r.top < a.bottom - 0.5 && r.bottom > a.top + 0.5).length]; }), { timeout: 5_000 }).toEqual([true, 0]);
    expect(erreurs).toEqual([]);
    await cx.close();

    // À l'ordinateur : la même liste reste un tableau (ses titres en tête, aucune case titrée).
    const o = await ouvrir(c, '#/factures', ORDINATEUR);
    await o.p.locator('table.list tbody tr').first().waitFor();
    expect(await o.p.locator('table.list thead th[data-sort=amount]').isVisible()).toBe(true);
    expect(await o.p.locator('table.list > tbody > tr > td').first().evaluate((td) => [getComputedStyle(td).display, getComputedStyle(td, '::before').content])).toEqual(['table-cell', 'none']);
    await o.cx.close();
  }, 180_000);

  it('une fenêtre longue garde ses boutons au bas de l\'écran ; « Plus ▾ » s\'ouvre au bas de l\'écran, sur toute sa largeur', async () => {
    const c = await commercante({ factures: 1 });
    const { cx, p, erreurs } = await ouvrir(c, '#/clients', TELEPHONE);
    await p.getByRole('button', { name: 'Nouveau client' }).click();
    await p.locator('#modal-root #cf').waitFor();
    // (1.132.0) Un client neuf ouvre court : « Plus de détails » déplié, la fenêtre dépasse l'écran du téléphone.
    await p.locator('#cf-plus > summary').click();
    // À l'ouverture comme au milieu de la fenêtre : « Enregistrer » dans l'écran, sans rien faire défiler. La fenêtre doit
    // être plus haute que l'écran et défiler vraiment : sinon le bouton se verrait sans être collé en bas, et le test ne
    // prouverait rien (preuve restée verte sur GitHub, 21/10/2026).
    expect(await p.locator('#modal-root .modal').evaluate((m) => m.scrollHeight - m.clientHeight)).toBeGreaterThan(400);
    for (const defile of [0, 400]) {
      await p.locator('#modal-root .modal').evaluate((m, d) => { m.scrollTop = d; }, defile);
      await p.waitForTimeout(150);
      expect(await p.locator('#modal-root .modal').evaluate((m) => m.scrollTop)).toBe(defile);
      const r = await rect(p, '#modal-root #ok');
      expect(r.top).toBeGreaterThanOrEqual(0);
      expect(r.bottom).toBeLessThanOrEqual(844);
      expect(await p.locator('#modal-root #ok').evaluate((b) => { const q = b.getBoundingClientRect(); return document.elementFromPoint(q.left + q.width / 2, q.top + q.height / 2) === b; })).toBe(true);
    }
    await p.screenshot({ path: path.join(PHOTOS, 'telephone-fenetre-client.png') });
    await p.locator('#modal-root [name=name]').fill('Café Bleu');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    // (1.199.0) Au téléphone, la liste des clients est une carte par client (maquette clients.html).
    await expect.poll(() => p.locator('.lc-carte .lc-c-n > b').allInnerTexts()).toContain('Café Bleu');

    // « Plus ▾ » d'une facture émise : une feuille au bas de l'écran, sur toute sa largeur ; ses gestes y sont.
    await aller(p, '#/doc/f1', new RegExp(`^FAC-${AN}-001`));
    await p.getByRole('button', { name: 'Autres actions' }).click();
    // (1.155.0) « ⋯ » d'une pièce ouvre le menu de tous ses gestes (.gestes-menu).
    const l = await rect(p, '.gestes-menu');
    expect(l.left).toBeGreaterThanOrEqual(0);
    expect(l.right).toBeLessThanOrEqual(390);
    expect(l.width).toBeGreaterThanOrEqual(360);
    expect(l.bottom).toBeGreaterThanOrEqual(844 - 24);
    expect(l.bottom).toBeLessThanOrEqual(844);
    await p.screenshot({ path: path.join(PHOTOS, 'telephone-plus.png') });
    await p.getByRole('menuitem', { name: /^Par WhatsApp/ }).click();
    await expect.poll(() => p.locator('#modal-root h2').allInnerTexts()).toEqual([`Envoyer la facture FAC-${AN}-001`]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  it('une pièce au téléphone : l\'étape suivante dans la barre du bas, « WhatsApp » en tête, chaque bulle avec son bouton ; le bandeau d\'une pièce émise tient', async () => {
    const c = await commercante({ pieces: true, factures: 1 });
    const { cx, p, erreurs } = await ouvrir(c, '#/doc/f1', TELEPHONE);
    // (1.155.0, maquette de la facture) L'étape suivante est au bas de l'écran, sur toute sa largeur, au-dessus des onglets,
    // avec le net à payer ; l'en-tête ne la répète pas.
    const paiement = await rect(p, '#ed-geste #pay');
    expect(paiement.width).toBeGreaterThanOrEqual(TELEPHONE.largeur * 0.85);
    expect(paiement.bottom).toBeLessThanOrEqual(TELEPHONE.hauteur - 84);
    expect(paiement.top).toBeGreaterThan(TELEPHONE.hauteur / 2);
    expect(await p.locator('#ed-geste #pay').innerText()).toBe('Enregistrer un paiement');
    expect(await p.locator('#ed-geste .ed-net-tel').innerText()).toMatch(/^Net à payer\s+\d/);
    expect(await p.locator('#view .page-head .btn-primary').count()).toBe(0);
    // (1.388.26, DIR-1) La feuille « Plus » passe au-dessus du pied de la pièce, et le pied revient quand elle se ferme.
    await p.locator('.sb-onglets [data-tel="plus"]').click();
    await p.locator('.sb-plus').waitFor();
    expect(await p.locator('#ed-geste').isVisible()).toBe(false);
    await p.locator('.sb-onglets [data-tel="plus"]').click();
    await expect.poll(() => p.locator('#ed-geste').isVisible()).toBe(true);
    // « WhatsApp » se voit, et envoie.
    expect(await p.locator('#wa-tel').isVisible()).toBe(true);
    // (1.390.64) L'en-tête d'une pièce enregistrée tient sur UNE rangée : « Guide-moi » et WhatsApp n'y gardent que leur
    // dessin (leur nom reste lu), Aperçu et PDF leur mot. Avant, « Envoyer par… » partait seul sur une seconde ligne.
    await p.locator('#view .ed-tete .guide-moi').waitFor();
    const rangs = await p.evaluate(() => [...document.querySelectorAll('#view .ed-tete .actions > *')]
      .filter((x) => (x as HTMLElement).offsetParent).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(rangs.length).toBeGreaterThanOrEqual(5);
    expect(new Set(rangs).size).toBe(1);
    expect((await rect(p, '#view .ed-tete .guide-moi')).width).toBeLessThanOrEqual(48);
    expect(await p.locator('#view .ed-tete').getByRole('button', { name: 'Guide-moi', exact: true }).isVisible()).toBe(true);
    expect(await p.locator('#view .ed-tete').getByRole('button', { name: 'WhatsApp', exact: true }).isVisible()).toBe(true);
    expect(net(await p.locator('#view .ed-tete #ed-grand').innerText())).toBe('Aperçu');
    await p.locator('#wa-tel').click();
    await expect.poll(() => p.locator('#modal-root h2').allInnerTexts()).toEqual([`Envoyer la facture FAC-${AN}-001`]);
    await p.getByRole('button', { name: 'Annuler', exact: true }).click();
    // « Aperçu » ouvre la pièce en grand (1.87.12) : il masquait l'aperçu du bas de page, sans que rien ne bouge.
    await p.locator('#ed-grand').click();
    await expect.poll(() => p.locator('#pv-full').count()).toBe(1);
    expect(await p.locator('.editor').evaluate((e) => e.classList.contains('no-preview'))).toBe(false);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#pv-full').count()).toBe(0);
    // Le bandeau : la phrase et « Corriger par un avoir… » ; le pourquoi se tait au téléphone (maquette 1.155.0 : pas de bulle).
    const bandeau = await rect(p, '#view .lock-banner');
    expect(bandeau.height).toBeLessThanOrEqual(170);
    expect(await p.locator('#view .lock-banner').getByText('Un numéro ne désigne jamais deux contenus', { exact: false }).isVisible()).toBe(false);
    expect(await p.locator('#view .lock-banner #lock-credit').isVisible()).toBe(true);
    const phrase = await rect(p, '#view .lock-banner b');
    expect(phrase.right).toBeLessThanOrEqual(390);
    await p.screenshot({ path: path.join(PHOTOS, 'telephone-facture-emise.png') });

    // Le devis envoyé : « Le client a accepté… » au bas de l'écran ; « Facturer ▾ » ouvre « Facturer ce devis », sa bulle
    // sur la même rangée, et les autres chemins dessous. (1.166.2 : le test mesurait le menu FERMÉ, où tout vaut 0.)
    await aller(p, '#/doc/dv1', /^Devis DEV-2026-001/);
    await p.locator('#ed-geste #bill-btn').click();
    await p.locator('#bill-list #convert').waitFor();
    const bouton = await rect(p, '#convert');
    expect(bouton.width).toBeGreaterThan(0);
    const bulleDevis = await rect(p, '[data-info="ed.convert"]');
    // (1.155.12, maquette du devis) Les autres chemins (« Facture d'acompte… », « Transformer ») passent sous le bouton.
    const fleche = await rect(p, '#deposit');
    expect(Math.abs((bulleDevis.top + bulleDevis.bottom) / 2 - (bouton.top + bouton.bottom) / 2)).toBeLessThanOrEqual(6);
    expect(fleche.top).toBeGreaterThanOrEqual(bouton.bottom);
    expect(fleche.right).toBeLessThanOrEqual(390.5);
    expect(bulleDevis.right).toBeLessThanOrEqual(390.5);

    // Sous les filtres d'une liste, la bulle est à côté de la case qui la précède, pas seule sur une ligne. (1.154.0 : la
    // liste des factures range ses filtres dans sa feuille, au téléphone ; 1.260.0 : celle des devis aussi. La règle se
    // lit sur « Où est la marge », qui garde les siens.)
    // (1.289.0) Les Marges ont leurs propres règles depuis 1.261.0, le Catalogue depuis la 1.390.468 : la règle commune se lit sur les contrats.
    await aller(p, '#/contrats', /récurrente/);
    const ecarts = await p.locator('#view .filters button.i').evaluateAll((bs) => bs.filter((b) => (b as HTMLElement).offsetParent).map((b) => { const v = (b.previousElementSibling ?? b).getBoundingClientRect(); const r = b.getBoundingClientRect(); return Math.round(Math.abs((v.top + v.bottom) / 2 - (r.top + r.bottom) / 2)); }));
    expect(ecarts.length).toBeGreaterThan(0);
    expect(Math.max(...ecarts)).toBeLessThanOrEqual(6);

    // L'achat : la bulle de « Lire avec l'IA » se cache avec lui.
    await aller(p, '#/achat/new', /^Nouvelle facture d'achat/);
    await p.locator('#photo').evaluate((b) => { (b as HTMLButtonElement).hidden = true; });
    expect(await p.locator('[data-info="ocr.photo"]').isVisible()).toBe(false);
    // Sa case non plus ne garde pas sa place dans la barre (sans la règle : 80 points vides à côté des autres boutons).
    expect((await rect(p, '.colle-bouton:has(> #photo)')).width).toBe(0);
    await p.locator('#photo').evaluate((b) => { (b as HTMLButtonElement).hidden = false; });
    expect(await p.locator('[data-info="ocr.photo"]').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();

    // (1.390.64) Un devis enregistré, encore modifiable, a six boutons (le retour en arrière en plus) : ils tiennent sur une
    // rangée parce qu'à côté de WhatsApp, Aperçu et PDF ne gardent que leur mot.
    const d = await ouvrir(c, '#/doc/dv1', TELEPHONE);
    await d.p.locator('#view .ed-tete #wa-tel').waitFor();
    await d.p.locator('#view .ed-tete .guide-moi').waitFor();
    const rangsDevis = await d.p.evaluate(() => [...document.querySelectorAll('#view .ed-tete .actions > *')]
      .filter((x) => (x as HTMLElement).offsetParent).map((x) => Math.round(x.getBoundingClientRect().top)));
    expect(rangsDevis.length).toBeGreaterThanOrEqual(6);
    expect(new Set(rangsDevis).size).toBe(1);
    await d.cx.close();

    // À l'ordinateur : « WhatsApp » reste dans « Plus », le bandeau dit son pourquoi.
    const o = await ouvrir(c, '#/doc/f1', ORDINATEUR);
    expect(await o.p.locator('#wa-tel').isVisible()).toBe(false);
    expect(await o.p.locator('#view .lock-banner').getByText('Un numéro ne désigne jamais deux contenus', { exact: false }).isVisible()).toBe(true);
    await o.cx.close();
  }, 180_000);

  // Au téléphone, l'invitation « Première fois sur cette page ? » couvrait le tiers de l'écran à chaque page neuve (1.87.3 la
  // refermait au défilement) : (1.388.26, DIR-16) elle ne se pose plus, la visite reste dans « Guide-moi ». Et (DIR-2) chercher
  // le client d'une facture neuve cache le pied, et la case n'a pas de rectangle en sombre.
  it('(DIR-16) au téléphone, « Première fois sur cette page ? » ne se pose pas ; chercher le client cache le pied', async () => {
    const c = await commercante();
    const cx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, c.jeton);
    await cx.addInitScript(() => { const e = new URLSearchParams(location.search).get('e'); if (e) sessionStorage.setItem('skanfact.essai_tel_quel', e); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${c.ent}#/doc/new/facture`);
    await p.locator('#ed-pq-q').waitFor({ timeout: 20_000 });
    await p.waitForTimeout(1_500);
    expect(await p.locator('#guide-appel').count()).toBe(0);
    expect(await p.locator('#ed-geste').isVisible()).toBe(true);
    await p.locator('#ed-pq-q').tap();
    await p.keyboard.type('a');
    await expect.poll(() => p.locator('#ed-geste').isVisible()).toBe(false);
    // (1.390.223, essai A) Taper dans un autre champ de la pièce retire aussi le pied (il couvrait un tiers de l'écran,
    // clavier ouvert) ; quitter le champ le rend.
    await p.locator('#ed-pq-q').evaluate((e) => (e as HTMLInputElement).blur());
    await expect.poll(() => p.locator('#ed-geste').isVisible()).toBe(true);
    const champ = p.locator('#view .editor :is(input, textarea):not([type=checkbox]):not([type=radio]):not([type=hidden]):not(#ed-pq-q):visible').first();
    await champ.focus();
    await expect.poll(() => p.locator('#ed-geste').isVisible()).toBe(false);
    await champ.evaluate((e) => (e as HTMLInputElement).blur());
    await expect.poll(() => p.locator('#ed-geste').isVisible()).toBe(true);
    await p.evaluate(() => document.body.classList.add('dark'));
    expect(await p.locator('#ed-pq-q').evaluate((e) => getComputedStyle(e).backgroundColor)).toBe('rgba(0, 0, 0, 0)');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.155.12) Le devis de la charte, au téléphone : la ligne se pose dans sa feuille et se lit en carte (désignation, quantité
  // × prix, total) ; le tableau du bureau ne se montre pas, ni sa phrase « Les colonnes ». Le prix tapé, puis « OK » : le
  // second dessin de la feuille faisait planter la page (« The node to be removed is no longer a child of this node »).
  it('MET1-7 : au téléphone, la ligne se tape au prix du rayon (TTC) et dit son total TTC', async () => {
    const c = await commercante({});
    const { cx, p, erreurs } = await ouvrir(c, '#/doc/new/facture', TELEPHONE);
    await choisirClientTel(p, 'Pins');
    await ajouterLigneTel(p);
    await p.locator('.t-feuille input[type=search]').fill('Huile d\'olive 1 L');
    await p.locator('.t-feuille [data-tf-libre]').click();
    await p.locator('.t-feuille [data-tva="19"]').click();
    await p.locator('.t-feuille [data-tf-ttc]').fill('16,5');
    await p.locator('.t-feuille [data-tf-ttc]').dispatchEvent('change');
    // (1.390.386, M15) Le HT se garde à six décimales, comme à l'ordinateur : la case redit le prix tapé, et deux bouteilles font
    // 33,000 (33,001 quand le HT s'arrondissait au millime). Une seule unité garde l'arrondi d'une facture, dit dans le total.
    // (1.390.389) La case du HT dit le prix gardé, entier : relue à 13,866, elle l'aurait changé.
    await expect.poll(async () => net(await p.locator('.t-feuille [data-tf=unitPrice]').inputValue())).toBe('13,865546');
    expect(net(await p.locator('#tf-ttc-tot').innerText())).toBe('soit 16,501 TTC');
    expect(net(await p.locator('.t-feuille [data-tf-ttc]').inputValue())).toBe('16,500');
    await p.locator('.t-feuille [data-pas="1"]').click();
    await expect.poll(async () => net(await p.locator('#tf-ttc-tot').innerText())).toBe('soit 33,000 TTC');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('les lignes d\'un devis au téléphone : une carte par ligne, dans l\'écran, et la feuille qui ne plante pas', async () => {
    const c = await commercante({});
    const { cx, p, erreurs } = await ouvrir(c, '#/doc/new/devis', TELEPHONE);
    await choisirClientTel(p, 'Pins');
    await ajouterLigneTel(p);
    await p.locator('.t-feuille input[type=search]').fill('Nuitée chambre double');
    await p.locator('.t-feuille [data-tf-libre]').click();
    await p.locator('.t-feuille [data-tf=unitPrice]').fill('145,5');
    await p.locator('.t-feuille [data-tf=unitPrice]').dispatchEvent('change');
    await p.locator('.t-feuille [data-tf-ok]').click();
    const carte = p.locator('#ed-tel-l .t-l').first();
    await carte.waitFor();
    expect(net(await carte.locator('b').first().innerText())).toBe('Nuitée chambre double');
    const r = await rect(p, '#ed-tel-l .t-l');
    expect(r.left).toBeGreaterThanOrEqual(0);
    expect(r.right).toBeLessThanOrEqual(390.5);
    expect(await p.locator('table.lignes-doc').isVisible()).toBe(false);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('les lignes d\'un achat et d\'une photo relue au téléphone : la désignation, puis prix, TVA et total dans l\'écran', async () => {
    const c = await commercante({ pieces: true });
    // (1.357.0) Une pièce enregistrée s'ouvre en résumé : ses lignes se saisissent dans « Modifier la pièce ».
    const { cx, p, erreurs } = await ouvrir(c, '#/achat/p1/modifier', TELEPHONE);
    // (1.390.430) Ses lignes se touchent, comme celles d'une facture : la grille du bureau est cachée, la liste dit la
    // désignation et le total, et la feuille de la ligne porte chaque case.
    const premiere = p.locator('#ac-tel-l [data-ac-l="0"]');
    await premiere.waitFor();
    const dansLecran = async (sel: string) => { const r = await rect(p, sel); return r.left >= 0 && r.right <= 390.5 && r.width > 40; };
    expect(await p.locator('table.buy-lines:has(#b-lines)').isVisible()).toBe(false);
    expect(await dansLecran('#ac-tel-l [data-ac-l="0"]')).toBe(true);
    expect(net(await premiere.locator('.m').innerText())).toBe('216,000');
    await premiere.tap();
    for (const sel of ['[data-tf-nom]', '[data-tf="unitPrice"]', '[data-tva="19"]', '[data-tf-dest="stock"]', '[data-tf-ok]']) expect(await dansLecran(`.t-feuille ${sel}`), sel).toBe(true);
    // (1.93.0) Leurs bulles « i » : dans la feuille, à côté de la case qu'elles expliquent.
    expect(await p.locator('.t-feuille .i[data-info]').evaluateAll((x) => x.map((e) => (e as HTMLElement).dataset.info))).toEqual(['buy.destination', 'buy.deductible']);
    await p.locator('.t-feuille [data-tf-ok]').tap();
    expect(await p.locator('.t-feuille').count()).toBe(0);
    // À l'ordinateur, la grille revient, et la liste s'en va.
    await p.setViewportSize({ width: 1280, height: 800 });
    await p.locator('#b-lines tr:first-child [data-k=label]').waitFor();
    expect(await premiere.isVisible()).toBe(false);
    await p.setViewportSize({ width: TELEPHONE.largeur, height: TELEPHONE.hauteur });

    // Une photo relue : ses lignes aussi, et « Remplir la pièce » au bas de l'écran.
    await aller(p, '#/achat/new', /^Nouvelle facture d'achat/);
    await p.locator('#photo:not([hidden])').waitFor({ timeout: 15_000 });
    const choix = p.waitForEvent('filechooser');
    await p.locator('#photo').click();
    await (await choix).setFiles(PHOTO_ACHAT);
    await p.locator('#ac-ia-lire').click({ timeout: 15_000 });
    // (1.155.13) D'abord « Ce que SkanFact a compris » (la page de la maquette) ; elle tient dans l'écran du téléphone.
    await p.locator('#lec-detail').waitFor({ timeout: 90_000 });
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    await p.locator('#lec-detail').click();
    await p.locator('#modal-root h2', { hasText: 'Vérifier case par case' }).waitFor({ timeout: 90_000 });
    await p.locator('#orf-lines tr').first().waitFor();
    for (const sel of ['#orf-lines tr:first-child select', '#orf-lines tr:first-child td:nth-child(3) input', '#orf-lines tr:first-child td:nth-child(5)']) {
      await p.locator(sel).first().scrollIntoViewIfNeeded();
      expect(await dansLecran(sel), sel).toBe(true);
    }
    // (1.87.17) Chaque case porte son titre juste au-dessus d'elle ; l'en-tête calqué sur la grille posait « Qté » trois
    // rangs plus haut que le 3.
    expect(await p.locator('table.buy-lines:has(#orf-lines) > thead').isVisible()).toBe(false);
    expect(await p.locator('#orf-lines tr:first-child').evaluate((tr) => [...tr.children].slice(0, 5).map((td) => getComputedStyle(td, '::before').content)))
      .toEqual(['"Désignation"', '"Qté"', '"P.U. HT"', '"TVA"', '"Total HT"']);
    const ok = await rect(p, '#modal-root #ok');
    expect(ok.bottom).toBeLessThanOrEqual(844);
    await p.screenshot({ path: path.join(PHOTOS, 'telephone-photo-relue.png') });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  // (13/10/2026, reprise en 1.390.437) Un montant ne passe pas à la ligne : trop long pour sa carte, il se resserre.
  it('un montant de dix chiffres tient dans sa carte au téléphone (Comptabilité, les achats)', async () => {
    const c = await commercante({ pieces: true });
    await api('POST', `/entreprises/${c.ent}/dossier-v10`, c.jeton, { changements: [
      { collection: 'purchases', cle: 'p2', rang: 1, revision: null, contenu: { id: 'p2', kind: 'facture', number: 'CB-2026-0458', supplierId: 's1', date: aujourdhui, createdAt: 2, lines: [{ label: 'Rond à béton 12 mm — chantier du port', description: '', qty: 1, unit: '', unitPrice: 1234567, vatRate: 19 }], payments: [] } }] });
    const { cx, p, erreurs } = await ouvrir(c, '#/compta', TELEPHONE);
    await ouvrirOnglet(p, 'achats');
    const cartes = p.locator('#c-body .stats > .stat');
    await cartes.filter({ hasText: 'Reste à régler' }).waitFor();
    await expect.poll(async () => net(await cartes.filter({ hasText: 'Reste à régler' }).locator('.val').innerText())).toBe('1 469 391,770 DT');
    expect(net(await p.locator('#b-wrap tfoot').innerText())).toContain('1 469 391,770');
    await expect.poll(() => cartes.evaluateAll((x) => x.filter((s) => s.scrollWidth > s.clientWidth + 1).map((s) => (s as HTMLElement).innerText))).toEqual([]);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('la première émission au téléphone : « Je facturais déjà » tient dans sa fenêtre ; « Ctrl K » ne se montre qu\'à l\'ordinateur ; « ta seule pièce »', async () => {
    const c = await commercante();
    const { cx, p, erreurs } = await ouvrir(c, '#/doc/new/facture', TELEPHONE);
    // (1.155.0) « Pour qui ? », puis la ligne au doigt : « Ajouter une ligne », une ligne libre, son prix dans sa feuille.
    await choisirClientTel(p, 'Pins');
    await ajouterLigneTel(p);
    await p.locator('.t-feuille input[type=search]').fill('Nuitée chambre double');
    await p.locator('.t-feuille [data-tf-libre]').click();
    await p.locator('.t-feuille [data-tf=unitPrice]').fill('145,5');
    await p.locator('.t-feuille [data-tf=unitPrice]').dispatchEvent('change');
    await p.locator('.t-feuille [data-tf-ok]').click();
    await p.locator('#issue').click();
    await p.locator('#modal-root #num-suite').waitFor();
    const fenetre = await rect(p, '#modal-root .modal');
    const suite = await rect(p, '#modal-root #num-suite');
    expect(suite.left).toBeGreaterThanOrEqual(fenetre.left);
    expect(suite.right).toBeLessThanOrEqual(fenetre.right);
    expect(await p.locator('#modal-root #num-suite').evaluate((b) => b.scrollWidth <= b.clientWidth + 1)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'telephone-emission.png') });
    await p.getByRole('button', { name: /^Émettre/ }).last().click();
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 15_000 }).toMatch(new RegExp(`^FAC-${AN}-001`));
    await aller(p, '#/dashboard', /./);
    // (1.156.0, maquette « Accueil ») Au téléphone, les chiffres d'abord : « 1 facture », pas « 1 factures » ; la devise suit le chiffre.
    expect(net(await p.locator('[data-stat=encaisser] .sub').innerText())).toBe('1 facture');
    expect(net(await p.locator('[data-stat=encaisser] .val').innerText())).toMatch(/,\d{3} DT$/);
    // Au doigt, la recherche (en tête de « Plus », maquette « Barre v3 ») ne montre pas de raccourci de clavier.
    await p.locator('.sb-onglets [data-tel="plus"]').click();
    const chercher = p.locator('.sb-plus [data-plus="chercher"]');
    expect(await chercher.isVisible()).toBe(true);
    expect(await chercher.locator('kbd').count()).toBe(0);
    expect(await p.locator('#nav-search-k').isVisible()).toBe(false);
    expect(erreurs).toEqual([]);
    await cx.close();
    const o = await ouvrir(c, '#/dashboard', ORDINATEUR);
    expect(await o.p.locator('#nav-search-k').isVisible()).toBe(true);
    expect(await o.p.locator('#nav-search-k').innerText()).toBe('Ctrl K');
    await o.cx.close();
  }, 180_000);

  // Navigateurs et appareils (1.112.0, 22/10/2026) : à 360 points tout tenait ; à 320, le plus petit téléphone encore en
  // service, la recherche des Paramètres demandait 320 points pour elle seule et sortait de l'écran, « Guide-moi » avec elle.
  it('au plus étroit (320 points, au doigt), aucun écran du quotidien ne fait glisser la page de côté', async () => {
    const c = await commercante({ pieces: true, factures: 2 });
    const { cx, p, erreurs } = await ouvrir(c, '#/dashboard', { largeur: 320, hauteur: 640, doigt: true });
    const deCote: string[] = [];
    let unSeul = false;
    for (const r of ['dashboard', 'factures', 'devis', 'clients', 'catalogue', 'stock', 'achats', 'fournisseurs', 'caisse', 'tresorerie',
      'compta', 'paie', 'parametres', 'relances', 'client/c-smmc', 'doc/new/facture']) {   // sa fiche : une seule pièce, un total en pied
      await p.goto(`${serveur.adresse}/v10/?e=${c.ent}#/${r}`);
      await p.reload();
      await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
      await plusTard(p);
      const large = await p.evaluate(() => document.scrollingElement?.scrollWidth ?? 0);
      if (large > 320) deCote.push(`${r} : ${large} points`);
      // (1.140.0) Une liste d'une seule ligne ne répète pas ses chiffres dans une carte des totaux.
      deCote.push(...(await p.evaluate((route) => [...document.querySelectorAll('table.list[data-cartes]')].filter((tb) => tb.querySelectorAll(':scope > tbody > tr').length === 1
        && [...tb.querySelectorAll(':scope > tfoot > tr')].some((tr) => (tr as HTMLElement).offsetHeight > 0)).map(() => `${route} : une seule ligne, et sa carte des totaux`), r)));
      // (1.143.0) Une date seule ne titre pas une carte ; « Actions » a le même air sur chaque carte (le doigt laissait la
      // dernière carte touchée allumée).
      deCote.push(...(await p.evaluate((route) => [...document.querySelectorAll('table.list[data-cartes] > tbody > tr > [data-tel="titre"]')]
        .filter((td) => /^\d{2}\/\d{2}\/\d{4}$/.test((td.textContent ?? '').trim())).map((td) => `${route} : une carte titrée « ${(td.textContent ?? '').trim()} »`), r)));
      deCote.push(...(await p.evaluate((route) => [...document.querySelectorAll('table.list[data-cartes]')].filter((tb) => new Set([...tb.querySelectorAll(':scope > tbody > tr > td.row-actions .row-menu-btn:not(.btn)')]
        .map((b) => getComputedStyle(b).backgroundColor)).size > 1).map(() => `${route} : des « Actions » de deux styles`), r)));
      if (r === 'achats') {
        // (1.143.0, 1.202.0) Au téléphone, le bloc « À payer » n'en répète pas les lignes, il en dit la somme ; la pièce se lit
        // sur sa carte, dessous.
        expect((await p.locator('#payables .la-ap-t').innerText()).replace(/\s+/g, ' ')).toMatch(/^À payer .*1 pièce · /);
        expect(await p.locator('#payables li').evaluateAll((lis) => lis.filter((li) => (li as HTMLElement).offsetHeight > 0).length)).toBe(0);
        expect(await p.locator('.la-carte').allInnerTexts()).toEqual([expect.stringContaining('CB-2026-0457')]);
      }
      if (r === 'doc/new/facture') {
        // (1.145.0, 1.155.0 ; « Oui pour ce dessin », 23/12/2026) « Garder » et « Émettre » côte à côte, dans la barre du bas, au-dessus
        // des onglets : le geste suivant reste sous le pouce pendant qu'on remplit la pièce.
        const geste = await p.locator('#ed-geste').evaluate((g) => [...g.querySelectorAll('button')].filter((b) => b.getBoundingClientRect().width > 0)
          .map((b) => ({ id: b.id, prim: b.classList.contains('btn-primary'), gauche: Math.round(b.getBoundingClientRect().left), top: Math.round(b.getBoundingClientRect().top), bas: Math.round(b.getBoundingClientRect().bottom) })));
        expect(geste.map((b) => b.id)).toEqual(['issue', 'save']);
        expect(geste[0]?.prim).toBe(true);
        expect([geste[0]?.top === geste[1]?.top, (geste[1]?.gauche ?? 999) < (geste[0]?.gauche ?? 0)]).toEqual([true, true]);
        expect(geste[1]?.bas ?? 999).toBeLessThanOrEqual(TELEPHONE.hauteur - 84);
      }
      if (r === 'fournisseurs') unSeul = await p.evaluate(() => [...document.querySelectorAll('table.list[data-cartes]')].some((tb) => tb.querySelectorAll(':scope > tbody > tr').length === 1 && tb.querySelector(':scope > tfoot')));
    }
    expect(deCote).toEqual([]);
    expect(unSeul).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 240_000);

  it('la caisse sur la tablette (1 180 × 820) et sur un écran de 1 024 × 768 : rien n\'est tranché, le comptage tient', async () => {
    const c = await commercante({ pieces: true, caisse: true });
    const TABLETTE: Ecran = { largeur: 1180, hauteur: 820, doigt: true };
    const COMPTOIR: Ecran = { largeur: 1024, hauteur: 768, doigt: true };
    const comptage = async (p: Page) => {
      await p.locator('#cs-menu-bouton').click();
      await p.locator('#cs-menu').getByText(/^Fermer la caisse \(Z\)/).click();
      await p.locator('.ct-compte-defile').waitFor();
    };
    const pastille = (p: Page) => p.locator('#cs-ouverte .ct-puce-texte').evaluate((t) => ({ texte: (t as HTMLElement).innerText.replace(/\s+/g, ' ').trim(), entier: t.scrollWidth <= t.clientWidth + 1 }));
    {
      const { cx, p, erreurs } = await ouvrir(c, '#/caisse', TABLETTE);
      await p.locator('#cs-ouverte').waitFor({ timeout: 20_000 });
      expect(await pastille(p)).toEqual({ texte: 'Ouverte · fond 53,400 DT', entier: true });
      await comptage(p);
      expect(await pastille(p)).toEqual({ texte: 'Ouverte · fond 53,400 DT', entier: true });
      // « billets » / « pièces » : dits en entier, ou tus quand la colonne est trop étroite ; jamais tranchés.
      const sortes = await p.locator('.ct-coupure-sorte').evaluateAll((xs) => xs.map((x) => ({ vu: getComputedStyle(x).display !== 'none', entier: x.scrollWidth <= x.clientWidth + 1 })));
      expect(sortes.length).toBe(12);
      expect(sortes.filter((s) => s.vu && !s.entier)).toEqual([]);
      await p.screenshot({ path: path.join(PHOTOS, 'tablette-comptage.png') });
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    {
      const { cx, p, erreurs } = await ouvrir(c, '#/caisse', COMPTOIR);
      await p.locator('#cs-ouverte').waitFor({ timeout: 20_000 });
      await comptage(p);
      const d = await p.locator('.ct-compte-defile').evaluate((x) => ({ deborde: x.scrollHeight > x.clientHeight + 1 }));
      expect(d).toEqual({ deborde: false });
      const aide = await rect(p, '.ct-compte-defile .ct-aide');
      const z = await rect(p, '.ct-compte > .ct-principal');
      expect(aide.bottom).toBeLessThanOrEqual(z.top);
      await p.screenshot({ path: path.join(PHOTOS, 'comptoir-1024-comptage.png') });
      expect(erreurs).toEqual([]);
      await cx.close();
    }
    {
      const { cx, p } = await ouvrir(c, '#/caisse', ORDINATEUR);
      await p.locator('#cs-ouverte').waitFor({ timeout: 20_000 });
      expect((await pastille(p)).texte).toMatch(/^Ouverte par Nadia Ben Salah le \d\d\/\d\d \d\d:\d\d · fond 53,400 DT$/);
      await cx.close();
    }
  }, 180_000);
});
