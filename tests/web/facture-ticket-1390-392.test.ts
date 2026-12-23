// La facture d'un ticket, à l'écran (1.390.392 ; docs/caisse.md, « La facture d'un ticket »). Au comptoir, Sami encaisse, puis fait la
// facture de l'Hôtel Carthage et celle d'un particulier (au téléphone, en sombre) ; un article rendu donne un avoir qui la cite. Au bureau,
// Nadia les retrouve sous ses factures, lit celle du ticket, en fait une, et ne peut plus dupliquer un ticket.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const annee = aujourdhui.slice(0, 4), jour = aujourdhui.split('-').reverse().join('/');

describe('la facture d\'un ticket, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-ft-'));
  beforeAll(async () => {
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    for (const [code, valeur, debut] of [['timbre.facture', '1000', '2000-01-01'], ['timbre.ticket', '100', '2022-02-01']]) {
      await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source) select $1, $2::jsonb, $3::date, 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = $1)`, [code, valeur, debut]);
    }
    await admin.end();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
  const ouvrir = async (jeton: string, ent: string, page: string) => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    // Ce qui part à l'imprimante se lit : la fenêtre d'impression du navigateur garde sa page.
    await cx.addInitScript(() => { const w = window as unknown as { __imprime: string; open: unknown }; w.__imprime = '';
      w.open = () => ({ document: { write: (html: string) => { w.__imprime = html; }, close: () => undefined }, focus: () => undefined, print: () => undefined }); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}${page}`);
    return { cx, p, erreurs };
  };

  it('le comptoir la fait en trois gestes, l\'avoir la cite, le bureau la retrouve ; la vente ne compte qu\'une fois', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-ft-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
    };
    const n = await inscrire('Nadia', 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', n.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: n.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Maison Essai' })).corps.id);
    type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, nadia)).corps.objets as Objet[];
    const co = (await objets()).find((x) => x.collection === '_racine' && x.cle === 'company') as Objet;
    const compte = (id: string, name: string, kind: string, isDefault: boolean) => ({ collection: 'accounts', cle: id, rang: isDefault ? 1 : 0, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening: 0, openingDate: `${annee}-01-01`, isDefault, statementBalance: null, statementDate: '' } });
    const article = (id: string, label: string, ht: string, vatRate: number, rang: number) => ({ collection: 'catalog', cle: id, rang, revision: null, contenu: { id, label, unit: 'u', unitPrice: { '~n': ht }, vatRate } });
    const client = (id: string, name: string, matricule: string, address: string, rang: number) => ({ collection: 'clients', cle: id, rang, revision: null, contenu: { id, name, matricule, address } });
    const pose = await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: co.revision, contenu: { ...co.contenu, name: 'Maison Essai', currency: 'DT', matricule: '1111111A/A/M/000', address: '4 avenue de Carthage\n1000 Tunis', caisseTimbre: true, remiseCaisseAuDela: 20 } },
      compte('k-caisse', 'Caisse', 'caisse', false), compte('k-banque', 'Banque', 'banque', true),
      article('i1', 'Biscuit', '1.008403', 19, 0), article('i2', 'Jus', '2.196262', 7, 1), article('i3', 'Ceinture', '41.176471', 19, 2), article('i4', 'Pain', '0.25', 0, 3), article('i5', 'Cahier', '2.787611', 13, 4),
      client('c-hotel', 'Hôtel Carthage', '1234567A/A/M/000', '12 rue de Rome\nTunis', 0), client('c-vide', 'Garage Ben Ali', '', '', 1),
    ] });
    expect(pose.statut, JSON.stringify(pose.corps)).toBe(200);
    expect((await api('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia, { code: '4826' })).statut).toBe(200);
    const sami = await inscrire('Sami', 'Caisse du comptoir');
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: sami.email, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami.jeton, { jeton: inv })).statut).toBe(200);

    // ── Au comptoir ──
    const b = await ouvrir(sami.jeton, ent, '#/caisse');
    let p = b.p;
    const lire = async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
    const feuille = async (sel: string) => net(await p.frameLocator(sel).locator('body').innerText().catch(() => ''));
    const photo = (nom: string) => p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, `facture-ticket-${nom}.png`) });
    await expect.poll(() => p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    await p.locator('#cs-fond').fill('20'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    const vendre = async (articles: [string, number][], remise?: string) => {
      await p.locator('#cs-familles [data-famille=tout]').click();
      for (const [nom, fois] of articles) for (let i = 0; i < fois; i++) await p.locator('#cs-articles .cs-art', { hasText: nom }).click();
      if (remise) { await p.locator('#cs-remise-bouton').click(); await p.locator('#pv-valeur').fill(remise); await p.locator('#pv-ok').click(); }
      await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
      await expect.poll(() => p.locator('#cs-facture').count(), { timeout: 10_000 }).toBe(1);
    };
    await vendre([['Biscuit', 3], ['Ceinture', 1], ['Pain', 4], ['Cahier', 7]], '10');
    // 3,600 + 49,000 + 1,000 + 22,050 = 75,650, moins 10 % (7,565) : 68,085, et le timbre du ticket (0,100).
    expect(await lire('#cs-paye')).toBe('68,185 DT');
    await plusTard(p);
    await photo('1-encaisse');
    expect(await p.locator('.ct-rendu .ct-principal').count()).toBe(1);
    await p.locator('#cs-facture').click();
    await expect.poll(() => lire('.modal h2'), { timeout: 10_000 }).toBe(`Facture du ticket TIC-${annee}-001`);
    expect(await lire('.modal p')).toBe(`Vente du ${jour}, 68,185 DT, déjà payée en espèces.`);
    // Le bouton sans client : le refus dit quoi faire et montre où.
    await p.locator('#ft-ok').click();
    expect(await lire('#ft-refus')).toBe('Choisis l\'entreprise, ou ajoute-la : sa facture est à son nom.');
    await p.locator('#ft-client .combo-btn').click();
    await p.locator('#ft-client .combo-q').fill('carth');
    await p.locator('#ft-client .combo-it', { hasText: 'Hôtel Carthage' }).click();
    await expect.poll(() => lire('.ft-fiche'), { timeout: 10_000 }).toBe('Hôtel Carthage MF 1234567A/A/M/000 12 rue de Rome, Tunis');
    expect(await lire('#ft-recap')).toBe('Ticket 68,085 Timbre 1,000 Total de la facture 69,085 Déjà payé − 68,085 À encaisser maintenant 1,000 Le ticket portait aussi son timbre de 0,100 : il se paie avec lui, en plus de la facture.');
    expect(await lire('#ft-ok')).toBe('Encaisser 1,000 DT et faire la facture');
    await photo('2-entreprise');
    await p.locator('#ft-ok').click();
    await expect.poll(() => lire('.modal h2'), { timeout: 15_000 }).toBe(`Facture FAC-${annee}-001`);
    expect(await lire('#ft-suite')).toBe('Facture faite. Mets 1,000 DT dans le tiroir.');
    const imprimee = await (async () => { await expect.poll(() => feuille('.ft-apercu'), { timeout: 5_000 }).toContain('Hôtel Carthage'); return feuille('.ft-apercu'); })();
    // Les lignes s'additionnent sous les yeux du client, et il retrouve ses 68,185 payés : 68,085 et le timbre du ticket.
    for (const x of [`ticket TIC-${annee}-001`, '1234567A/A/M/000', '75,650', '7,565', '68,085', 'Total de la facture', '69,085', 'Timbre du ticket (0,100) réglé au comptoir', 'Reste à payer']) expect(imprimee.toLowerCase()).toContain(x.toLowerCase());
    await photo('3-facture');
    await p.locator('#ft-imprimer').click();
    expect(await p.evaluate(() => (window as unknown as { __imprime: string }).__imprime)).toContain(`FAC-${annee}-001`);
    await p.locator('.modal [data-close]').click();
    expect(await lire('#cs-facture')).toBe('Voir la facture');

    // Le ticket la nomme, et le bouton la montre au lieu d'en faire une seconde.
    await p.locator('#cs-voir-ticket').click();
    await expect.poll(() => feuille('.cs-apercu'), { timeout: 5_000 }).toContain(`Facturé : FAC-${annee}-001`);
    expect(await lire('#tk-facture')).toBe(`Voir la facture FAC-${annee}-001`);
    await photo('4-ticket');
    await p.locator('#tk-facture').click();
    await expect.poll(() => lire('.modal h2'), { timeout: 5_000 }).toBe(`Facture FAC-${annee}-001`);
    await p.locator('.modal [data-close]').click();

    // Un particulier, au téléphone, en sombre : son nom et son adresse, et le timbre par carte.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.evaluate(() => document.body.classList.add('dark'));
    await p.locator('#cs-nouvelle').click();
    await vendre([['Jus', 2]]);
    await photo('5-telephone-encaisse');
    await p.locator('#cs-facture').click();
    await expect.poll(() => p.locator('input[name="ft-sorte"][value=particulier]').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('.ft-carte', { hasText: 'Un particulier' }).click();
    await p.locator('#ft-client [name=nom]').fill('Rym Trabelsi');
    await p.locator('.ft-carte', { hasText: 'Carte' }).click();
    await p.locator('#ft-ok').click();
    expect(await lire('#ft-refus')).toBe('Il manque son adresse : la loi la demande sur une facture.');
    expect(await p.evaluate(() => (document.activeElement as HTMLTextAreaElement | null)?.name)).toBe('adresse');
    await photo('6-telephone-particulier');
    await p.locator('#ft-client [name=adresse]').fill('8 rue des Orangers, Nabeul');
    await p.locator('#ft-ok').click();
    await expect.poll(() => lire('.modal h2'), { timeout: 15_000 }).toBe(`Facture FAC-${annee}-002`);
    expect(await lire('#ft-suite')).toBe('Facture faite.');
    await expect.poll(() => feuille('.ft-apercu'), { timeout: 5_000 }).toContain('8 rue des Orangers');
    await photo('7-telephone-facture');
    await p.locator('.modal [data-close]').click();
    await p.evaluate(() => document.body.classList.remove('dark'));
    await p.setViewportSize({ width: 1440, height: 900 });

    // La ceinture revient : la fenêtre dit que l'avoir citera la facture, puis l'avoir s'imprime.
    await p.locator('#cs-nouvelle').click();
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    await p.locator('#cs-liste [data-tk]', { hasText: `TIC-${annee}-001` }).click();
    await p.locator('#tk-rendre').click();
    expect(await lire('#rd-facture')).toBe(`Ce ticket a sa facture FAC-${annee}-001 : l'avoir la citera. Donne-le au client avec son argent.`);
    await p.locator('[data-rd]').nth(1).fill('1');
    await expect.poll(() => p.locator('#rd-code').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#rd-code').fill('4826');
    await photo('8-rendre');
    await p.locator('.modal #ok').click();
    await expect.poll(() => lire('.modal h2'), { timeout: 15_000 }).toBe(`Avoir AVO-${annee}-001`);
    expect(await lire('#ft-suite')).toBe(`44,100 DT à rendre au client. Cet avoir cite la facture FAC-${annee}-001 : donne-le au client.`);
    await expect.poll(() => feuille('.ft-apercu'), { timeout: 5_000 }).toContain(`FAC-${annee}-001 ticket TIC-${annee}-001`);
    expect(await feuille('.ft-apercu')).toContain('Hôtel Carthage');
    expect(await feuille('.ft-apercu')).toContain(`Cet avoir vient en déduction de la facture FAC-${annee}-001 (ticket TIC-${annee}-001).`);
    await photo('9-avoir');
    await p.locator('.modal [data-close]').click();

    // Un troisième ticket, que le bureau facturera.
    await p.locator('#cs-tabs [data-tab=vendre]').click();
    await vendre([['Pain', 10]]);
    await b.cx.close();

    // ── Au bureau ──
    const na = await ouvrir(nadia, ent, '#/factures');
    p = na.p;
    await expect.poll(() => p.locator('#factures-tickets [data-fdt]').count(), { timeout: 20_000 }).toBe(2);
    await plusTard(p);
    expect(await lire('#factures-tickets tbody')).toBe(`FAC-${annee}-002 Rym Trabelsi ${jour} TIC-${annee}-002 5,700 DT FAC-${annee}-001 Hôtel Carthage ${jour} TIC-${annee}-001 69,085 DT`);
    await photo('10-bureau-factures');
    // La recherche les suit, par le numéro du ticket aussi.
    if (await p.locator('#q').count()) {
      await p.locator('#q').fill(`TIC-${annee}-002`);
      await expect.poll(() => p.locator('#factures-tickets [data-fdt]').count(), { timeout: 5_000 }).toBe(1);
      await p.locator('#q').fill('');
      await expect.poll(() => p.locator('#factures-tickets [data-fdt]').count(), { timeout: 5_000 }).toBe(2);
    }
    await p.locator('#factures-tickets [data-fdt]').nth(1).click();
    await expect.poll(() => lire('#fdt-dit'), { timeout: 10_000 }).toBe(`Faite le ${jour} sur le ticket TIC-${annee}-001, déjà compté dans tes ventes. Un article rendu se rend sur le ticket, à la caisse.`);
    await expect.poll(async () => (await feuille('.ft-apercu')).toLowerCase(), { timeout: 10_000 }).toContain('total de la facture');
    await photo('11-bureau-facture');

    // Le ticket du bureau : « Faire la facture… » dans l'en-tête ; ni « Dupliquer », ni avoir, ni contrat dans ses gestes.
    const tickets = (await objets()).filter((o) => o.collection === 'documents' && o.contenu.ticket === true);
    const troisieme = tickets.find((o) => o.contenu.number === `TIC-${annee}-003`) as Objet;
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/${troisieme.cle}`);
    await expect.poll(() => lire('#ticket-facture'), { timeout: 10_000 }).toBe('Faire la facture…');
    expect(await p.locator('#dup, #as-template, #make-recurring, #credit, #teif, #lock-credit, #ed-frise').count()).toBe(0);
    expect(await lire('#ticket-banner')).toBe('Ticket encaissé : il ne se modifie plus Un article rendu se rend à la caisse, sur ce ticket. Ton client veut une facture : fais celle de ce ticket, la vente ne compte qu\'une fois.');
    // Son papier s'intitule « Ticket », jamais « Facture ».
    await expect.poll(async () => net(await p.frameLocator('#preview').locator('body').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/Ticket TIC-\d+-003/);
    await photo('12-bureau-ticket');
    await p.locator('#more-btn').click();
    await photo('13-bureau-gestes');
    const gestes = net(await p.locator('.gestes-menu').first().innerText().catch(() => ''));
    expect(gestes).toContain('Faire la facture…');
    for (const x of ['Dupliquer', 'Créer un avoir', 'Avoir total', 'Rendre récurrente', 'El Fatoora']) expect(gestes).not.toContain(x);
    await p.keyboard.press('Escape');
    // Une entreprise neuve dont le matricule est déjà connu : c'est la fiche qu'on prend, dite avant la facture.
    await p.locator('#ticket-facture').click();
    await expect.poll(() => p.locator('#ft-client .combo-btn').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#ft-client .combo-btn').click();
    await p.locator('#ft-client .combo-add').click();
    await p.locator('#ft-client [name=nom]').fill('Hotel Carthage SARL');
    await p.locator('#ft-client [name=matricule]').fill('1234567A/A/M/000');
    await p.locator('#ft-client [name=matricule]').press('Tab');
    await expect.poll(() => lire('.ft-fiche b'), { timeout: 10_000 }).toBe('Hôtel Carthage');
    // Une fiche à qui il manque deux choses : elles se tapent ici, et restent sur la fiche.
    await p.locator('#ft-client .combo-btn').click();
    await p.locator('#ft-client .combo-it', { hasText: 'Garage Ben Ali' }).click();
    await expect.poll(() => lire('.ft-manque'), { timeout: 10_000 }).toBe('Il manque son matricule et son adresse. Tape-les : ils seront gardés sur sa fiche.');
    await p.locator('#ft-client [name=matricule]').fill('7654321B/A/M/000');
    await p.locator('#ft-client [name=adresse]').fill('Route de Sousse\nMégrine');
    await photo('14-bureau-complement');
    await p.locator('#ft-ok').click();
    await expect.poll(() => lire('.modal h2'), { timeout: 15_000 }).toBe(`Facture FAC-${annee}-003`);
    await p.locator('.modal [data-close]').click();
    await expect.poll(() => lire('#ticket-facture'), { timeout: 10_000 }).toBe(`Voir la facture FAC-${annee}-003`);
    const garage = (await objets()).find((o) => o.cle === 'c-vide') as Objet;
    expect([garage.contenu.matricule, garage.contenu.address]).toEqual(['7654321B/A/M/000', 'Route de Sousse\nMégrine']);

    // Ctrl K la trouve par son numéro ; la fiche du client la montre, sans rien ajouter à ce qu'il a acheté.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/client/c-hotel`);
    await expect.poll(() => p.locator('#cl-tickets [data-fdt]').count(), { timeout: 10_000 }).toBe(1);
    await photo('15-fiche-client');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill(`FAC-${annee}-001`);
    await expect.poll(() => lire('#pal-res'), { timeout: 5_000 }).toContain('Hôtel Carthage');
    await p.keyboard.press('Escape');

    // La vente ne compte qu'une fois : le journal des ventes a les trois tickets, l'avoir, et des trois factures leur seul timbre.
    const C = await p.evaluate(() => { const w = window as unknown as { SkanCore: { salesJournal(d: unknown, c: unknown, p: unknown): { number: string; ht: number; ttc: number }[]; today(): string }; __data: { company: unknown } };
      const j = w.SkanCore.today(); return w.SkanCore.salesJournal(w.__data, w.__data.company, { from: j, to: j }).map((x) => [x.number, x.ttc]); });
    expect(Object.fromEntries(C)).toEqual({ [`TIC-${annee}-001`]: 68.185, [`TIC-${annee}-002`]: 4.8, [`TIC-${annee}-003`]: 2.6, [`AVO-${annee}-001`]: -44.1, [`FAC-${annee}-001`]: 1, [`FAC-${annee}-002`]: 1, [`FAC-${annee}-003`]: 1 });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
    await expect.poll(() => p.locator('#factures-tickets [data-fdt]').count(), { timeout: 20_000 }).toBe(3);
    // Au téléphone comme à l'ordinateur, les factures de tickets suivent la liste : elles passaient au-dessus des factures.
    expect(await p.evaluate(() => (document.querySelector('#factures-tickets')?.getBoundingClientRect().top ?? -1) - (document.querySelector('#lf #list-wrap')?.getBoundingClientRect().bottom ?? 1e6))).toBeGreaterThanOrEqual(0);
    await p.evaluate(() => document.body.classList.add('dark'));
    await p.locator('#factures-tickets').scrollIntoViewIfNeeded();
    await photo('16-telephone-factures');

    // (1.390.396) La fiche du client et les réglages changent après coup : les mêmes papiers, au texte près. Les trois factures (une
    // entreprise, un passant, une fiche complétée au comptoir), et l'avoir qui en cite une.
    await p.evaluate(() => document.body.classList.remove('dark'));
    await p.setViewportSize({ width: 1440, height: 900 });
    const avoir = (await objets()).find((o) => o.contenu.number === `AVO-${annee}-001`) as Objet;
    const papiers = async () => {
      const lus: string[] = [];
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
      await p.reload();
      for (const k of [1, 2, 3]) {
        const numero = `FAC-${annee}-00${k}`;
        await p.evaluate(() => { location.hash = '#/factures'; });
        await p.locator('#factures-tickets [data-fdt]', { hasText: numero }).click({ timeout: 20_000 });
        await expect.poll(() => feuille('.ft-apercu'), { timeout: 10_000 }).toContain(numero);
        lus.push(await feuille('.ft-apercu'));
      }
      await p.evaluate((id) => { location.hash = `#/doc/${id}`; }, avoir.cle);
      await expect.poll(() => feuille('#preview'), { timeout: 20_000 }).toContain(`AVO-${annee}-001`);
      return [...lus, await feuille('#preview')];
    };
    const partis = await papiers();
    expect(partis.map((x) => ['Hôtel Carthage', 'Rym Trabelsi', 'Garage Ben Ali'].filter((nom) => x.includes(nom)))).toEqual([['Hôtel Carthage'], ['Rym Trabelsi'], ['Garage Ben Ali'], ['Hôtel Carthage']]);
    const lu = await objets(), un = (cle: string) => lu.find((o) => o.cle === cle && ['clients', '_racine'].includes(o.collection)) as Objet;
    const changes = await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: ([['company', { name: 'Maison Essai et Fils', matricule: '2222222B/A/M/000', address: '9 avenue Neuve\nSousse', phone: '73 999 999', tagline: 'Un nouveau slogan', footer: 'Un nouveau pied' }],
      ['c-hotel', { name: 'Hôtel Hannibal', matricule: '5555555E/A/M/000', address: '1 rue Neuve\nSfax', phone: '20 000 000' }], ['c-vide', { name: 'Garage du Sud', address: 'Gabès' }]] as [string, Record<string, unknown>][])
      .map(([cle, plus]) => ({ collection: un(cle).collection, cle, rang: null, revision: un(cle).revision, contenu: { ...un(cle).contenu, ...plus } })) });
    expect(changes.statut, JSON.stringify(changes.corps)).toBe(200);
    expect(await papiers()).toEqual(partis);
    // Et c'est bien le jour d'après : la fiche a changé de nom.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/client/c-hotel`);
    await expect.poll(() => lire('#view h1'), { timeout: 10_000 }).toContain('Hôtel Hannibal');
    await na.cx.close();
    expect([...na.erreurs, ...b.erreurs]).toEqual([]);
  }, 240_000);
});
