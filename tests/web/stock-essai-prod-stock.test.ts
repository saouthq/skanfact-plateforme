// Ce que l'essai « stock » de la production (Hatem, un négociant de Sfax, 14/12/2026) a trouvé à l'écran, et ce que les
// écrans tiennent depuis, joué à la souris :
//   - la nouvelle facture d'un client réglé à 60 jours sur sa fiche reste « à 60 jours » (elle repartait à 30 à la frappe
//     suivante : le champ caché gardait l'échéance des réglages) ; le client de passage, qui paie sur place, est « à réception » ;
//   - un dépôt en négatif se voit dans « Stocks négatifs » et dans les alertes, avec « Transférer… » prérempli depuis le
//     dépôt qui en a ; la fenêtre dit ce que le dépôt de départ a ; le message nomme l'article et l'unité, élidé ;
//   - filtrée sur un dépôt, la colonne « Valeur » est celle du dépôt ;
//   - la référence d'un règlement par traite demande le n° de la traite, pas « n° du virement, du chèque… » ;
//   - la pastille d'une relance dit « Relance à envoyer » ; « Le lien seul », quand le navigateur refuse le presse-papiers,
//     montre le lien à copier à la main (il ne disait que « Impossible d'accéder au presse-papiers »).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
const jourTunis = (decalage = 0) => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const fr = (iso: string) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;

describe('essai « stock » (14/12/2026) : l\'échéance du client, le négatif d\'un dépôt, la valeur d\'un dépôt', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-stock-essai-'));
  let jeton = '';
  let ent = '';
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
    const email = `hatem-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hatem', motDePasse: 'Un-bon-mot-de-passe' });
    jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    ent = String((await api('POST', '/entreprises-essai', jeton)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const auj = jourTunis();
    const disj = { label: 'Disjoncteur 16 A', description: '', unit: 'pièce', vatRate: 19, itemId: 'dj16' };
    // 120 disjoncteurs reçus à Sakiet Ezzit (17,385 l'un) ; 27 sortis du dépôt principal, qui n'en avait aucun.
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'depots', cle: 'sakiet', rang: 0, revision: null, contenu: { id: 'sakiet', nom: 'Entrepôt Sakiet Ezzit' } },
      { collection: 'clients', cle: 'jasmins', rang: 0, revision: null, contenu: { id: 'jasmins', name: 'Hôtel Les Jasmins', paymentTermsDays: 60 } },
      { collection: 'clients', cle: 'sud', rang: 1, revision: null, contenu: { id: 'sud', name: 'Chantiers du Sud', paymentTermsDays: '' } },
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Électro Distribution Tunis' } },
      { collection: 'catalog', cle: 'dj16', rang: 0, revision: null, contenu: { id: 'dj16', label: 'Disjoncteur 16 A', unit: 'pièce', unitPrice: { '~n': '24.65' }, vatRate: 19, tracked: true } },
      { collection: 'purchases', cle: 'p1', rang: 0, revision: null, contenu: { id: 'p1', kind: 'facture', number: 'FA-7731', date: auj, supplierId: 's1', currency: 'DT', category: 'Achats de marchandises',
        fees: 0, withholdingRate: 0, depotId: 'sakiet', createdAt: Date.now(), lines: [{ ...disj, qty: 120, unitPrice: { '~n': '17.385' }, destination: 'stock' }] } },
      { collection: 'stockAdjustments', cle: 'casse', rang: 0, revision: null, contenu: { id: 'casse', date: auj, itemId: 'dj16', qty: -27, unitCost: '', source: 'casse', depotId: 'principal', reference: '', note: 'Sortie au comptoir', createdAt: Date.now() } },
    ] })).statut).toBe(200);
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  async function api(methode: string, chemin: string, jet?: string, corps?: unknown) {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jet ? { authorization: `Bearer ${jet}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  }
  const contexte = async (): Promise<BrowserContext> => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    return cx;
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
  };
  const ouvrir = async (p: Page, route: string) => {
    await p.goto(`${serveur.adresse}/v10/?e=${ent}${route}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(p);
  };

  it('la facture de l\'Hôtel Les Jasmins reste à 60 jours après la frappe ; le client de passage est à réception', async () => {
    const cx = await contexte();
    let p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/doc/new/facture');
    await p.locator('#ed-pq-q').fill('Jasmins');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    const echeance = () => p.locator('#ed-ech').innerText().then(net);
    await expect.poll(echeance, { timeout: 10_000 }).toBe(`à 60 jours · ${fr(jourTunis(60))}`);
    // La frappe suivante dans l'en-tête relit tout le formulaire : l'échéance ne repart pas à 30 jours.
    await p.locator('input[name=subject]').fill('Fournitures électriques de décembre');
    await p.locator('input[name=subject]').press('Tab');
    await expect.poll(echeance).toBe(`à 60 jours · ${fr(jourTunis(60))}`);
    expect(await p.locator('input[name=dueDate]').inputValue()).toBe(jourTunis(60));
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-1-facture-60-jours.png') });
    // « Changer » pour Chantiers du Sud, sans délai à lui : l'échéance que l'application avait posée reprend celle des
    // réglages (elle gardait les 60 jours de l'hôtel).
    await p.locator('#ed-client').getByRole('button', { name: 'Changer', exact: true }).click();
    await p.locator('#ed-pq-q').fill('Chantiers');
    await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    await expect.poll(echeance, { timeout: 10_000 }).toBe(`à 30 jours · ${fr(jourTunis(30))}`);
    expect(await p.locator('input[name=dueDate]').inputValue()).toBe(jourTunis(30));

    // Le client de passage paie sur place : sa facture est à réception, et le reste après la frappe (un autre poste : la
    // facture commencée ici se proposerait à « Nouvelle facture »).
    await cx.close();
    const cx2 = await contexte();
    p = await cx2.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/doc/new/facture');
    await p.locator('#ed-pq-q').fill('Comptoir');
    await p.locator('#ed-pq-passage').click();
    await expect.poll(echeance, { timeout: 10_000 }).toBe(`à réception · ${fr(jourTunis())}`);
    await p.locator('input[name=subject]').fill('Vente au comptoir');
    await p.locator('input[name=subject]').press('Tab');
    await expect.poll(echeance).toBe(`à réception · ${fr(jourTunis())}`);
    expect(await p.locator('input[name=dueDate]').inputValue()).toBe(jourTunis());
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-2-passage.png') });
    expect(erreurs).toEqual([]);
    await cx2.close();
  }, 120_000);

  it('l\'entrepôt principal à −27 : le compteur et l\'alerte le disent, « Transférer… » le comble ; la valeur se lit dépôt par dépôt', async () => {
    const cx = await contexte();
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/stock');
    await expect.poll(async () => net(await p.locator('#st-resume [data-stat=neg]').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Stocks négatifs.* 1 /);

    // L'état filtré sur l'entrepôt de Sakiet Ezzit : 120 × 17,385 = 2 086,200, pas la valeur des 93 de tous les dépôts.
    await p.locator('#st-depot').selectOption({ label: 'Entrepôt Sakiet Ezzit' });
    await expect.poll(async () => net(await p.locator('#st-body thead').innerText()), { timeout: 10_000 }).toContain('Valeur du dépôt');
    const ligne = net(await p.locator('#st-body tr[data-iid="dj16"]').innerText());
    expect(ligne).toContain('2 086,200');
    expect(ligne).not.toContain('1 616,805');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-3-valeur-depot.png') });
    // (1.390.356, essai C) L'export suit l'écran : filtré sur Sakiet Ezzit, la quantité et la valeur du dépôt ; tous les
    // dépôts, une colonne par dépôt. Il n'en disait que le total (93).
    const exporter = async () => {
      const [t] = await Promise.all([p.waitForEvent('download'), p.locator('#st-csv').click()]);
      return { nom: t.suggestedFilename(), lignes: fs.readFileSync(String(await t.path()), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean) };
    };
    const filtre = await exporter();
    expect(filtre.nom).toMatch(/^stock-entrepot-sakiet-ezzit-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(filtre.lignes).toEqual(['Article;Emplacement;Entrepôt Sakiet Ezzit;Tous dépôts;Unité;Seuil;Coût moyen;Valeur du dépôt;Prix de vente',
      'Disjoncteur 16 A;;120;93;pièce;0;17,385;2086,200;24,650']);
    await p.locator('#st-depot').selectOption({ label: 'Tous les dépôts' });
    await expect.poll(async () => net(await p.locator('#st-body thead').innerText()), { timeout: 10_000 }).not.toContain('Valeur du dépôt');
    const tous = await exporter();
    expect(tous.nom).toMatch(/^stock-\d{4}-\d{2}-\d{2}\.csv$/);
    // Le dépôt négatif s'écrit en nombre (-27), pas en texte protégé ('-27) que le tableur n'additionne pas.
    expect(tous.lignes).toEqual(['Article;Emplacement;Dépôt principal;Entrepôt Sakiet Ezzit;Tous dépôts;Unité;Seuil;Coût moyen;Valeur;Prix de vente',
      'Disjoncteur 16 A;;-27;120;93;pièce;0;17,385;1616,805;24,650']);
    await p.locator('#st-depot').selectOption({ label: 'Entrepôt Sakiet Ezzit' });

    await p.locator('#st-tabs button[data-tab="alertes"]').click();
    const alerte = p.locator('#st-body tr[data-see="dj16"]');
    await expect.poll(async () => net(await alerte.innerText().catch(() => '')), { timeout: 10_000 }).toContain('Négatif dans un dépôt : -27 pièces dans Dépôt principal');
    expect(net(await alerte.innerText())).toContain('120 sont dans Entrepôt Sakiet Ezzit');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-4-alerte-depot.png') });
    await alerte.locator('[data-transferer]').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(() => fen.locator('#tr-dispo').innerText().then(net), { timeout: 10_000 }).toBe(`Entrepôt Sakiet Ezzit en a 120 pièces le ${fr(jourTunis())}.`);
    expect(await fen.locator('select[name=de] option:checked').innerText()).toBe('Entrepôt Sakiet Ezzit');
    expect(await fen.locator('select[name=vers] option:checked').innerText()).toBe('Dépôt principal');
    expect(await fen.locator('input[name=qty]').inputValue()).toBe('27');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-5-transfert.png') });
    await fen.locator('#tr-ok').click();
    await expect.poll(() => p.locator('#toast .toast-txt').innerText().then(net), { timeout: 10_000 })
      .toBe('Transfert enregistré : Disjoncteur 16 A, 27 pièces, d\'Entrepôt Sakiet Ezzit vers Dépôt principal.');
    await expect.poll(() => p.locator('#st-body tr[data-see="dj16"]').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => net(await p.locator('#st-resume [data-stat=neg]').count().then(String))).toBe('0');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('régler l\'achat par traite : la référence demande le n° de la traite', async () => {
    const cx = await contexte();
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/achat/p1');
    await p.locator('#pay2').click({ timeout: 15_000 });
    const fen = p.locator('#modal-root .modal').last();
    await fen.locator('[data-mode=traite]').click();
    expect(await fen.locator('input[name=reference]').getAttribute('placeholder')).toBe('n° de la traite');
    await fen.locator('[data-mode=cheque]').click();
    expect(await fen.locator('input[name=reference]').getAttribute('placeholder')).toBe('n° du chèque');
    await fen.locator('[data-mode=traite]').click();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-6-traite.png') });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 90_000);

  it('le presse-papiers refusé : « Le lien seul » montre le lien à copier à la main ; la pastille dit « Relance à envoyer »', async () => {
    const jour = (n: number) => jourTunis(n);
    const client = { id: 'jasmins', name: 'Hôtel Les Jasmins', paymentTermsDays: 60 };
    const f = { id: 'f-rel', type: 'facture', number: '', date: jour(-75), dueDate: jour(-15), clientId: 'jasmins', subject: 'Fournitures électriques', status: 'brouillon',
      lines: [{ label: 'Disjoncteur 16 A', description: '', qty: 20, unit: 'pièce', unitPrice: { '~n': '24.65' }, vatRate: 19 }], discountRate: 0,
      applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], stampFee: 0, regimeTva: 'reel' };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'documents', cle: f.id, rang: 9, revision: null, contenu: f }] })).statut).toBe(200);
    const e = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: f, client, revision: 1, rang: 9, netAPayer: '586.670' });
    expect(e.statut, JSON.stringify(e.corps)).toBe(200);
    const cx = await contexte();
    // Le navigateur refuse d'écrire dans le presse-papiers (une page sans permission, un navigateur ancien).
    await cx.addInitScript(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new DOMException('refusé', 'NotAllowedError')) } }); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await ouvrir(p, '#/relances');
    const ligne = p.locator('#view tr').filter({ has: p.locator('[data-relancer]') }).first();
    await expect.poll(async () => net(await ligne.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/15 j (Rappel|Relance|Dernière relance) à envoyer/);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-8-pastille.png') });
    await ligne.locator('[data-relancer][data-par="email"]').click();
    await p.locator('#modal-root [data-canal=lien]').click({ timeout: 10_000 });
    const copie = p.locator('#modal-root #copie-main');
    await expect.poll(() => copie.inputValue().catch(() => ''), { timeout: 15_000 }).toMatch(/^https?:\/\/\S+$/);
    expect(net(await p.locator('#modal-root .modal').last().innerText())).toContain('Le texte est sélectionné');
    expect(await p.evaluate(() => { const c = document.querySelector('#copie-main') as HTMLInputElement | null; return c ? c.value.slice(c.selectionStart ?? 0, c.selectionEnd ?? 0) === c.value : false; })).toBe(true);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-7-lien-a-copier.png') });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.356, essai C) « Un seul article par transfert » : le réassort d'un magasin en porte plusieurs. Depuis Stock, la
  // fenêtre prend une ligne par article ; tout se vérifie avant d'écrire (une ligne refusée n'en laisse passer aucune) ;
  // un article en double se dit.
  it('Walid transfère deux articles d\'un coup vers le dépôt principal ; trop demandé sur une ligne, rien ne part', async () => {
    const auj = jourTunis();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'catalog', cle: 'dj32', rang: 1, revision: null, contenu: { id: 'dj32', label: 'Disjoncteur 32 A', unit: 'pièce', unitPrice: { '~n': '29.9' }, vatRate: 19, tracked: true } },
      { collection: 'purchases', cle: 'p2', rang: 1, revision: null, contenu: { id: 'p2', kind: 'facture', number: 'FA-7790', date: auj, supplierId: 's1', currency: 'DT', category: 'Achats de marchandises',
        fees: 0, withholdingRate: 0, depotId: 'sakiet', createdAt: Date.now(), lines: [{ label: 'Disjoncteur 32 A', description: '', unit: 'pièce', vatRate: 19, itemId: 'dj32', qty: 50, unitPrice: { '~n': '21.12' }, destination: 'stock' }] } },
    ] })).statut).toBe(200);
    const cx = await contexte();
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/stock');
    const transferts = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .filter((o) => o.collection === 'stockAdjustments' && o.contenu.source === 'transfert')).length;
    const avant = await transferts();
    await p.locator('#st-transfert').click({ timeout: 15_000 });
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(() => fen.locator('h2').innerText().then(net), { timeout: 10_000 }).toBe('Transférer de la marchandise');
    await fen.locator('select[name=de]').selectOption({ label: 'Entrepôt Sakiet Ezzit' });
    await fen.locator('select[name=vers]').selectOption({ label: 'Dépôt principal' });
    const article = async (i: number, nom: string) => {
      await fen.locator(`[data-combo=item${i}] .combo-btn`).click();
      await fen.locator(`[data-combo=item${i}] .combo-it`).filter({ hasText: nom }).first().click();
    };
    await article(0, 'Disjoncteur 16 A');
    await expect.poll(() => fen.locator('[data-dispo="0"]').innerText().then(net)).toMatch(/^Entrepôt Sakiet Ezzit en a \d+ pièces/);
    const sakiet16 = Number(/en a (\d+) pièces/.exec(net(await fen.locator('[data-dispo="0"]').innerText()))?.[1]);
    await fen.locator('input[name=qty0]').fill('10');
    await fen.locator('#tr-plus').click();
    await article(1, 'Disjoncteur 32 A');
    await expect.poll(() => fen.locator('[data-dispo="1"]').innerText().then(net)).toBe(`Entrepôt Sakiet Ezzit en a 50 pièces le ${fr(auj)}.`);
    // 60 de la seconde : Sakiet n'en a que 50, et RIEN ne part (pas même les 10 de la première).
    await fen.locator('input[name=qty1]').fill('60');
    await fen.locator('#tr-ok').click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 5_000 }).toBe(1);
    await expect.poll(async () => net(await fen.innerText()), { timeout: 5_000 }).toContain('Disjoncteur 32 A :');
    await p.waitForTimeout(500);
    expect(await transferts()).toBe(avant);
    // La même ligne deux fois : on le dit, au lieu de vérifier chacune contre un stock qui ne compte pas l'autre.
    await fen.locator('#tr-plus').click();
    await article(2, 'Disjoncteur 16 A');
    await fen.locator('input[name=qty2]').fill('1');
    await fen.locator('#tr-ok').click();
    await expect.poll(async () => net(await fen.innerText()), { timeout: 5_000 }).toContain('« Disjoncteur 16 A » est déjà sur une autre ligne');
    // La ligne en trop se retire ; 30 au lieu de 60, et les deux partent ensemble.
    await fen.locator('[data-retirer="2"]').click();
    expect(await fen.locator('[data-ligne]').count()).toBe(2);
    await fen.locator('input[name=qty1]').fill('30');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-8-transfert-lignes.png') });
    await fen.locator('#tr-ok').click();
    await expect.poll(() => p.locator('#toast .toast-txt').innerText().then(net), { timeout: 10_000 })
      .toBe('Transfert enregistré : 2 articles, d\'Entrepôt Sakiet Ezzit vers Dépôt principal.');
    // (1.390.363) Le bon à faire signer s'imprime d'ici, et se retrouve dans les mouvements : les deux articles sur le même.
    const envoye = p.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/pdf'));
    const [bon] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), p.locator('#toast .toast-undo').click()]);
    const surLeBon = String((JSON.parse((await envoye).postData() ?? '{}') as { html?: string }).html);
    expect(surLeBon.match(/Disjoncteur \d+ A/g)).toEqual(['Disjoncteur 16 A', 'Disjoncteur 32 A']);
    expect(bon.suggestedFilename()).toBe(`bon-de-transfert-${jourTunis()}.pdf`);
    fs.copyFileSync(String(await bon.path()), path.join(PHOTOS, 'stock-essai-bon-transfert.pdf'));
    await expect.poll(transferts, { timeout: 15_000 }).toBe(avant + 4);
    await p.locator('#st-tabs button[data-tab="mouvements"]').click();
    await p.locator('#st-mvnat').selectOption('transfert');
    const [encore] = await Promise.all([p.waitForEvent('download', { timeout: 30_000 }), p.locator('#st-body [data-mv-bon]').first().click()]);
    expect(encore.suggestedFilename()).toBe(`bon-de-transfert-${jourTunis()}.pdf`);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-bon-mouvements.png') });
    await p.locator('#st-tabs button[data-tab="etat"]').click();
    await p.locator('#st-depot').selectOption({ label: 'Entrepôt Sakiet Ezzit' });
    await expect.poll(async () => net(await p.locator('#st-body tr[data-iid="dj32"]').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Disjoncteur 32 A .*\b20 pièces 50 pièces /);
    // Ce que Sakiet Ezzit avait, moins les 10 partis (les autres tests de ce fichier font varier le reste).
    expect(net(await p.locator('#st-body tr[data-iid="dj16"]').innerText())).toMatch(new RegExp(`^Disjoncteur 16 A .*\\b${sakiet16 - 10} pièces `));
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.358, essai C : « l'inventaire sans import de comptage, 53 pages à saisir à la main ») La feuille de comptage
  // s'exporte rangée par emplacement, se remplit en rayon, et se réimporte : la colonne « Compté » se remplit, rien n'est
  // enregistré avant « Enregistrer les écarts ». Une ligne qui ne nomme aucun article suivi se dit.
  it('Walid exporte sa feuille de comptage, la remplit en rayon et la réimporte : le comptage se remplit, sans rien enregistrer', async () => {
    const cx = await contexte();
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/stock');
    await p.locator('#st-tabs button[data-tab="inventaire"]').click();
    await p.locator('#inv-import').waitFor({ timeout: 15_000 });
    if (await p.locator('#inv-depot').count()) await p.locator('#inv-depot').selectOption({ label: 'Entrepôt Sakiet Ezzit' });
    const [t] = await Promise.all([p.waitForEvent('download'), p.locator('#st-csv').click()]);
    const feuille = fs.readFileSync(String(await t.path()), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/).filter(Boolean);
    expect(feuille[0]).toBe('Référence;Article;Emplacement;Unité;Selon SkanFact;Compté;Écart;Valeur de l\'écart');
    const ligneDe = (nom: string) => feuille.find((l) => l.split(';')[1] === nom) ?? '';
    const livres16 = Number(ligneDe('Disjoncteur 16 A').split(';')[4]), livres32 = Number(ligneDe('Disjoncteur 32 A').split(';')[4]);
    expect(livres16).toBeGreaterThan(5);
    // En rayon : 3 disjoncteurs 16 A de moins que les livres ; le 32 A juste ; une boîte que SkanFact ne suit pas.
    const remplie = [feuille[0], ...feuille.slice(1).map((l) => {
      const c = l.split(';');
      if (c[1] === 'Disjoncteur 16 A') c[5] = String(livres16 - 3);
      if (c[1] === 'Disjoncteur 32 A') c[5] = String(livres32);
      return c.join(';');
    }), ';Boîte de dérivation;Allée D;;7'].join('\r\n');
    const fichier = path.join(dossier, 'comptage-sakiet.csv');
    fs.writeFileSync(fichier, '\uFEFF' + remplie);
    const selecteur = p.waitForEvent('filechooser');
    await p.locator('#inv-import').click();
    await (await selecteur).setFiles(fichier);
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(() => fen.locator('h2').innerText().then(net), { timeout: 10_000 }).toBe('Importer ce comptage ?');
    const dit = net(await fen.innerText());
    expect(dit).toContain('« comptage-sakiet.csv » donne le comptage de 2 articles pour Entrepôt Sakiet Ezzit');
    expect(dit).toContain('rien n\'est enregistré avant « Enregistrer les écarts »');
    expect(dit).toMatch(/1 ligne ne nomme aucun article suivi en stock .*- ligne \d+ : « Boîte de dérivation »/);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-9-comptage-importe.png') });
    const ecrits = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .filter((o) => o.collection === 'stockAdjustments' && o.contenu.source === 'inventaire')).length;
    const avant = await ecrits();
    await fen.locator('#ok').click();
    await expect.poll(() => p.locator('#st-body .inv-in[data-iid="dj16"]').inputValue(), { timeout: 10_000 }).toBe(String(livres16 - 3));
    expect(await p.locator('#st-body .inv-in[data-iid="dj32"]').inputValue()).toBe(String(livres32));
    expect(net(await p.locator('#inv-apply').innerText())).toBe('Enregistrer 1 écart');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-10-comptage-rempli.png') });
    await p.waitForTimeout(500);
    expect(await ecrits()).toBe(avant);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.360, essai C : « le coût de revient d'un conteneur, douane, FODEC, transit ») La quittance de douane, saisie à
  // part, se rattache à l'achat des disjoncteurs : leur coût de revient la porte, l'achat le dit, l'état du stock aussi.
  it('Walid rattache la quittance de douane à l\'achat des disjoncteurs : leur coût de revient passe de 17,385 à 20,823', async () => {
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'suppliers', cle: 'tr', rang: 1, revision: null, contenu: { id: 'tr', name: 'Transit Sfax' } },
      { collection: 'purchases', cle: 'qd88', rang: 2, revision: null, contenu: { id: 'qd88', kind: 'facture', number: 'QD-88', date: jourTunis(), supplierId: 'tr', currency: 'DT', category: 'Frais accessoires',
        fees: 0, withholdingRate: 0, tvaRecuperable: true, createdAt: Date.now(), payments: [], lines: [{ label: 'Droits de douane et FODEC', qty: 1, unitPrice: { '~n': '412.6' }, vatRate: 0, destination: 'charge' }] } },
    ] })).statut).toBe(200);
    const cx = await contexte();
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await ouvrir(p, '#/achat/qd88');
    await plusTard(p);
    // Depuis le résumé, comme l'affaire : « Rattacher à un achat de marchandises », puis l'achat dans la bulle.
    await expect.poll(async () => net(await p.locator('#lp-approche').innerText().catch(() => '')), { timeout: 15_000 }).toContain('Aucun achat · Rattacher à un achat de marchandises');
    await p.locator('#lp-appr-b').click();
    await p.locator('[data-appr]').filter({ hasText: 'FA-7731' }).first().click();
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 10_000 })
      .toBe('Rattachée à l\'achat FA-7731 : ses articles la portent dans leur coût de revient.');
    expect(net(await p.locator('#lp-approche').innerText())).toContain('FA-7731 · Changer');
    const lie = async () => ((((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === 'purchases' && o.cle === 'qd88'))?.contenu.approchePour);
    await expect.poll(lie, { timeout: 15_000 }).toBe('p1');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-11-frais-approche.png') });
    await p.evaluate(() => { location.hash = '#/achat/p1'; });
    const recu = p.locator('#ac-approche-recue');
    await expect.poll(async () => net(await recu.innerText().catch(() => '')), { timeout: 15_000 }).toContain('Frais d\'approche : 412,600 DT, QD-88 (Transit Sfax, 412,600 DT).');
    // 17,385 + 412,600 / 120 = 20,823 l'unité (une seule ligne en stock : elle prend tout).
    expect(net(await recu.innerText())).toContain('Disjoncteur 16 A : 17,385 DT → 20,823 DT l\'unité');
    // Lu, pas seulement écrit : le bloc se voit sous le résumé de l'achat (le résumé cachait tout ce qui le suivait).
    expect(await recu.isVisible()).toBe(true);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'stock-essai-12-cout-de-revient.png') });
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.locator('#st-tabs button[data-tab="etat"]').click({ timeout: 15_000 });
    await expect.poll(async () => net(await p.locator('#st-body tr[data-iid="dj16"]').innerText().catch(() => '')), { timeout: 10_000 }).toContain('20,823');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
