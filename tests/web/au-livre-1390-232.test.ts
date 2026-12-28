// Le virement compté deux fois (essai A, jeudi 06/07/2028). Le cabinet rapproche le virement du Café Le Corail de sa
// facture : son écriture de banque crédite le client, « lettre FAC-… ». Chez la gérante, la facture restait « en retard » ;
// les relances lui offraient « Paiement reçu », et le serveur écrivait un SECOND encaissement au brouillard du cabinet.
// Maintenant : l'écran de la gérante dit que le cabinet l'a déjà réglée au livre, le paiement noté se marque « déjà au
// livre » et n'écrit aucun encaissement ; le serveur refuse la marque au-delà de ce que les écritures du cabinet portent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('le règlement déjà au livre du cabinet (1.390.232, essai A)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-au-livre-1390-232-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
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
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  const personne = async (qui: string) => {
    const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const contexte = async (jeton: string, largeur = 1440, hauteur = 900): Promise<BrowserContext> => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    return cx;
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  const n = (x: string) => ({ '~n': x });

  it('le virement rapproché par le cabinet : la relance offre de la noter payée, sans second encaissement', async () => {
    const leila = await personne('leila');
    const cab = await api('POST', '/cabinets', leila, { nom: 'Cabinet Jlassi' });
    const nour = await personne('amira');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nour);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, nour, { codeCabinet: String(cab.corps.code), perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.corps.id)}/mandats/${mandat}/accepter`, leila)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, leila, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const client = { id: 'c1', name: 'Café Le Corail', city: 'Sousse', email: 'corail@exemple.tn', paymentTermsDays: 30, withholdingRate: 0 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: n('8000'), openingDate: '2026-01-01', isDefault: true, statementBalance: '' } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client },
    ] })).statut).toBe(200);
    // 84 DT HT, 15,960 de TVA, un timbre : 100,960 DT ; échue le 02/11, donc à relancer.
    const f1 = { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: '2026-10-03', dueDate: '2026-11-02', clientId: 'c1', createdAt: 10, subject: 'Climatiseur, pose',
      lines: [{ label: 'Pose d\'un climatiseur', description: '', qty: n('1'), unit: '', unitPrice: n('84.000'), vatRate: 19 }],
      discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, exchangeRate: '', notes: '', currency: 'DT', regimeTva: 'reel', payments: [] };
    const em = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, nour, { document: f1, client, revision: null, rang: 30, netAPayer: '100.960' });
    expect(em.statut, JSON.stringify(em.corps)).toBe(200);
    const objet = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[]).find((o) => o.collection === 'documents' && o.cle === 'f1') as Obj;
    const numero = String((await objet()).contenu.number);
    expect(numero).toMatch(/^FAC-2026-/);
    // Rien au livre du cabinet : rien à dire, et la marque est refusée.
    expect((await api('GET', `/entreprises/${ent}/reglements-au-livre`, nour)).corps).toEqual({ factures: [] });
    const marque = (montant: string) => ({ id: 'p1', date: '2026-11-20', amount: n(montant), method: 'virement', reference: '', accountId: 'biat', note: '', dejaAuLivre: true });
    const o0 = await objet();
    const sansLivre = await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [{ collection: 'documents', cle: 'f1', rang: o0.rang, revision: o0.revision, contenu: { ...o0.contenu, payments: [marque('100.960')] } }] });
    expect(sansLivre.statut).toBe(403);
    expect(JSON.stringify(sansLivre.corps)).toContain('déjà au livre de ton cabinet');
    // Le cabinet rapproche le virement du 20/11 : son écriture de banque, validée, lettre la facture.
    const ec = await api('POST', `/entreprises/${ent}/compta/ecritures`, leila, { date: '2026-11-20', journal: 'BQ', piece: numero, libelle: 'VIR RECU CAFE LE CORAIL',
      lignes: [{ compte: '532', libelle: 'VIR RECU CAFE LE CORAIL', debit: '100.960' }, { compte: '411', libelle: `Café Le Corail · lettre ${numero}`, credit: '100.960' }] });
    expect(ec.statut, JSON.stringify(ec.corps)).toBe(201);
    const val = await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, leila, { ids: [String(ec.corps.id)] });
    expect((val.corps.validees as Obj[]).length, JSON.stringify(val.corps)).toBe(1);
    expect((await api('GET', `/entreprises/${ent}/reglements-au-livre`, nour)).corps).toEqual({ factures: [{ numero, montant: '100.960', le: '2026-11-20', journal: 'BQ' }] });
    // Au-delà de ce que le livre porte, la marque est refusée.
    const o1 = await objet();
    const trop = await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [{ collection: 'documents', cle: 'f1', rang: o1.rang, revision: o1.revision, contenu: { ...o1.contenu, payments: [marque('150')] } }] });
    expect(trop.statut).toBe(403);

    // L'écran de la gérante : la relance dit que le cabinet l'a déjà réglée, et offre de la noter payée.
    const erreurs: string[] = [];
    const cx = await contexte(nour);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    // (1.390.236, essai A du 17/07/2028) La liste des factures le dit aussi, en retard ou non : la facture n'y restait
    // qu'« Émise · reste … ».
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
    await plusTard(p);
    const ligneF = p.locator('#lf tr').filter({ hasText: numero }).first();
    await expect.poll(async () => net(await ligneF.locator('[data-au-livre]').innerText().catch(() => '')), { timeout: 20_000 }).toBe('réglée au livre de ton cabinet le 20/11/2026');
    expect(await ligneF.locator('[data-enc]').getAttribute('title')).toContain('Déjà au livre de ton cabinet');
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/relances`);
    await plusTard(p);
    const ligne = p.locator('#view tr').filter({ hasText: numero }).first();
    await expect.poll(async () => net(await ligne.innerText().catch(() => '')), { timeout: 20_000 }).toContain('100,960 DT déjà réglés au livre de ton cabinet le 20/11/2026');
    expect(await ligne.locator('[data-rel-client]').count()).toBe(0);
    await ligne.locator('[data-noter-payee]').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.innerText().catch(() => '')), { timeout: 10_000 }).toContain('Ton cabinet a déjà écrit ce règlement au livre : 100,960 DT le 20/11/2026 (journal BQ)');
    expect(await fen.locator('[name=dejaAuLivre]').isChecked()).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'au-livre-1390-232-fenetre.png') });
    await fen.locator('#ok').click();
    await expect.poll(async () => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    // Le règlement est marqué, la facture est payée, et AUCUN encaissement n'est écrit : celui du cabinet est le seul.
    await expect.poll(async () => (await admin.query('select montant::text, deja_au_livre, date_reglement::text le from ventes.reglement where entreprise = $1', [ent])).rows, { timeout: 15_000 })
      .toEqual([{ montant: '100960', deja_au_livre: true, le: '2026-11-20' }]);
    expect(Number((await admin.query(`select count(*) n from compta.ecriture where entreprise = $1 and origine_type = 'encaissement'`, [ent])).rows[0].n)).toBe(0);
    const solde411 = String((await admin.query(`select coalesce(sum(l.debit - l.credit), 0)::text s from compta.ligne l join compta.ecriture e on e.id = l.ecriture where e.entreprise = $1 and l.compte like '411%'`, [ent])).rows[0].s);
    expect(solde411).toBe('0');
    await expect.poll(async () => net(await p.locator('#view').innerText().catch(() => '')), { timeout: 15_000 }).not.toContain(numero);
    // Sur la facture, le paiement le dit.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await expect.poll(async () => net(await p.locator('#pay-body').innerText().catch(() => '')), { timeout: 20_000 }).toContain('déjà au livre de ton cabinet : aucun second encaissement');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  // (1.390.250, essai A du 02/01/2029) Le doublon d'AVANT : la gérante a noté le virement, puis le cabinet l'a rapproché.
  // L'encaissement venu d'elle restait au brouillard du cabinet, sans issue (le cabinet ne supprime pas une pièce de sa
  // cliente), et l'exercice ne se clôturait plus. Elle rouvre son paiement : la case s'offre, décochée ; cochée, le
  // paiement solde toujours la facture et l'encaissement en double quitte le brouillard du cabinet.
  it('un paiement déjà noté se marque « déjà au livre » : le doublon quitte le brouillard du cabinet', async () => {
    const leila = await personne('leila');
    const cab = await api('POST', '/cabinets', leila, { nom: 'Cabinet Jlassi' });
    const nour = await personne('amira');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nour);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, nour, { codeCabinet: String(cab.corps.code), perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.corps.id)}/mandats/${mandat}/accepter`, leila)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, leila, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const client = { id: 'c1', name: 'Café Le Corail', city: 'Sousse', email: 'corail@exemple.tn', paymentTermsDays: 30, withholdingRate: 0 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: n('8000'), openingDate: '2026-01-01', isDefault: true, statementBalance: '' } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client },
    ] })).statut).toBe(200);
    // 84 DT HT, 15,960 de TVA, un timbre : 100,960 DT ; échue le 02/11, donc à relancer.
    const f1 = { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: '2026-10-03', dueDate: '2026-11-02', clientId: 'c1', createdAt: 10, subject: 'Climatiseur, pose',
      lines: [{ label: 'Pose d\'un climatiseur', description: '', qty: n('1'), unit: '', unitPrice: n('84.000'), vatRate: 19 }],
      discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, exchangeRate: '', notes: '', currency: 'DT', regimeTva: 'reel', payments: [] };
    const em = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, nour, { document: f1, client, revision: null, rang: 30, netAPayer: '100.960' });
    expect(em.statut, JSON.stringify(em.corps)).toBe(200);
    const objet = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[]).find((o) => o.collection === 'documents' && o.cle === 'f1') as Obj;
    const numero = String((await objet()).contenu.number);
    expect(numero).toMatch(/^FAC-2026-/);
    const o0 = await objet();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [{ collection: 'documents', cle: 'f1', rang: o0.rang, revision: o0.revision,
      contenu: { ...o0.contenu, payments: [{ id: 'p1', date: '2026-11-20', amount: n('100.960'), method: 'virement', reference: '', accountId: 'biat', note: '' }] } }] })).statut).toBe(200);
    const encaissements = async () => (await admin.query(`select statut from compta.ecriture where entreprise = $1 and origine_type = 'encaissement'`, [ent])).rows.map((r) => String(r.statut));
    await expect.poll(encaissements, { timeout: 15_000 }).toEqual(['brouillard']);
    const ec = await api('POST', `/entreprises/${ent}/compta/ecritures`, leila, { date: '2026-11-20', journal: 'BQ', piece: numero, libelle: 'VIR RECU CAFE LE CORAIL',
      lignes: [{ compte: '532', libelle: 'VIR RECU CAFE LE CORAIL', debit: '100.960' }, { compte: '411', libelle: `Café Le Corail · lettre ${numero}`, credit: '100.960' }] });
    expect(ec.statut, JSON.stringify(ec.corps)).toBe(201);
    const val = await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, leila, { ids: [String(ec.corps.id)] });
    expect((val.corps.validees as Obj[]).length, JSON.stringify(val.corps)).toBe(1);
    const erreurs: string[] = [];
    // Chez le cabinet : le brouillard venu de la cliente offre de le lui dire, avec les mots du geste qu'elle fera.
    const idEnc = String((await admin.query(`select id from compta.ecriture where entreprise = $1 and origine_type = 'encaissement'`, [ent])).rows[0].id);
    const cxL = await contexte(leila);
    const pl = await cxL.newPage();
    pl.on('pageerror', (x) => erreurs.push(x.message));
    await pl.goto(`${serveur.adresse}/v10/cabinet/?c=${String(cab.corps.id)}#/dossier/${ent}/comptabilite/exercice/2026`);
    await pl.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await plusTard(pl);
    await pl.locator('[data-ctrl="brouillard"]').click({ timeout: 20_000 });
    const doublon = pl.getByRole('menuitem').filter({ hasText: 'C\'est un doublon ? Le dire à' });
    await expect.poll(async () => { if (!await doublon.count()) await pl.locator(`[data-rowmenu="B:${idEnc}"]`).first().click({ timeout: 2_000 }).catch(() => {}); return doublon.count(); }, { timeout: 20_000 }).toBe(1);
    await doublon.click();
    await expect.poll(async () => net(await pl.locator('#qf-texte').inputValue().catch(() => '')), { timeout: 10_000 })
      .toBe(`Le règlement de ${numero} du 20/11/2026, de 100,960 DT, est déjà à mon livre : je l'ai rapproché au relevé de banque. Si c'est bien le même argent, ouvrez la facture, « Modifier ce paiement », et cochez « C'est ce règlement-là, déjà au livre ». Il soldera toujours votre facture, et je ne le compterai plus deux fois.`);
    await cxL.close();
    const cx = await contexte(nour);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await plusTard(p);
    await expect.poll(async () => { if (!await p.getByRole('menuitem').filter({ hasText: 'Modifier ce paiement' }).count()) await p.locator('#pay-body [data-rowmenu]').first().click({ timeout: 2_000 }).catch(() => {}); return p.getByRole('menuitem').filter({ hasText: 'Modifier ce paiement' }).count(); }, { timeout: 20_000 }).toBe(1);
    await p.getByRole('menuitem').filter({ hasText: 'Modifier ce paiement' }).click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.locator('#pf-au-livre').innerText().catch(() => '')), { timeout: 10_000 })
      .toContain('Ton cabinet a déjà écrit un règlement de cette facture au livre : 100,960 DT le 20/11/2026 (journal BQ). Si ce paiement est le même argent, coche la case : il solde toujours la facture, et ton cabinet ne le compte plus une seconde fois.');
    // Décochée : rouvrir un paiement pour changer sa référence ne le marque pas à son insu.
    expect(await fen.locator('[name=dejaAuLivre]').isChecked()).toBe(false);
    await fen.locator('[name=dejaAuLivre]').check();
    await fen.locator('#ok').click();
    await expect.poll(async () => p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(async () => (await admin.query('select montant::text, deja_au_livre from ventes.reglement where entreprise = $1', [ent])).rows, { timeout: 15_000 }).toEqual([{ montant: '100960', deja_au_livre: true }]);
    await expect.poll(encaissements, { timeout: 15_000 }).toEqual([]);
    const solde411 = String((await admin.query(`select coalesce(sum(l.debit - l.credit), 0)::text s from compta.ligne l join compta.ecriture e on e.id = l.ecriture where e.entreprise = $1 and l.compte like '411%'`, [ent])).rows[0].s);
    expect(solde411).toBe('0');
    await expect.poll(async () => net(await p.locator('#pay-body').innerText().catch(() => '')), { timeout: 20_000 }).toContain('déjà au livre de ton cabinet : aucun second encaissement');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  // (1.390.256, essai A du 27/11/2028) Dans la liste des factures : ce que le cabinet a encaissé à son livre se note payé
  // d'un geste ; la facture n'est plus « à encaisser », et rien ne s'écrit en double chez le cabinet.
  it('la liste des factures offre de noter payées, d\'un geste, celles que le cabinet a encaissées', async () => {
    const leila = await personne('leila');
    const cab = await api('POST', '/cabinets', leila, { nom: 'Cabinet Jlassi' });
    const nour = await personne('amira');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nour);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, nour, { codeCabinet: String(cab.corps.code), perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.corps.id)}/mandats/${mandat}/accepter`, leila)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, leila, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const client = { id: 'c1', name: 'Café Le Corail', city: 'Sousse', email: 'corail@exemple.tn', paymentTermsDays: 30, withholdingRate: 0 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: n('8000'), openingDate: '2026-01-01', isDefault: true, statementBalance: '' } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client },
    ] })).statut).toBe(200);
    // 84 DT HT, 15,960 de TVA, un timbre : 100,960 DT ; échue le 02/11, donc à relancer.
    const f1 = { id: 'f1', type: 'facture', number: '', status: 'brouillon', date: '2026-10-03', dueDate: '2026-11-02', clientId: 'c1', createdAt: 10, subject: 'Climatiseur, pose',
      lines: [{ label: 'Pose d\'un climatiseur', description: '', qty: n('1'), unit: '', unitPrice: n('84.000'), vatRate: 19 }],
      discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, exchangeRate: '', notes: '', currency: 'DT', regimeTva: 'reel', payments: [] };
    const em = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, nour, { document: f1, client, revision: null, rang: 30, netAPayer: '100.960' });
    expect(em.statut, JSON.stringify(em.corps)).toBe(200);
    const objet = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[]).find((o) => o.collection === 'documents' && o.cle === 'f1') as Obj;
    const numero = String((await objet()).contenu.number);
    expect(numero).toMatch(/^FAC-2026-/);
    const ec = await api('POST', `/entreprises/${ent}/compta/ecritures`, leila, { date: '2026-11-20', journal: 'BQ', piece: numero, libelle: 'VIR RECU CAFE LE CORAIL',
      lignes: [{ compte: '532', libelle: 'VIR RECU CAFE LE CORAIL', debit: '100.960' }, { compte: '411', libelle: `Café Le Corail · lettre ${numero}`, credit: '100.960' }] });
    expect(ec.statut, JSON.stringify(ec.corps)).toBe(201);
    const val = await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, leila, { ids: [String(ec.corps.id)] });
    expect((val.corps.validees as Obj[]).length, JSON.stringify(val.corps)).toBe(1);
    const erreurs: string[] = [];
    const cx = await contexte(nour);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    // (1.390.284, essai A, n° 3) L'accueil le dit aussi, sur « On te doit » : la gérante ne relance pas un client qui a payé.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    await plusTard(p);
    await expect.poll(async () => net(await p.locator('#view').innerText().catch(() => '')), { timeout: 20_000 }).toContain('1 facture déjà encaissée par ton cabinet');
    // (1.390.292, Skander, capture du téléphone) Un « } » égaré s'affichait entre « On te doit » et « Facturé en… ».
    expect(await p.locator('#view').innerText()).not.toMatch(/[{}]/);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
    await plusTard(p);
    await expect.poll(async () => net(await p.locator('#lf-au-livre').innerText().catch(() => '')), { timeout: 20_000 })
      .toBe(`Ton cabinet a déjà encaissé ${numero} à son livre (100,960 DT). Ici, elle reste « à encaisser » tant que tu ne la notes pas. La noter payée…`);
    await p.locator('#lf-noter-au-livre').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.innerText().catch(() => '')), { timeout: 10_000 }).toContain(`${numero} · 100,960 DT · le 20/11/2026`);
    await fen.getByRole('button', { name: 'La noter payée', exact: true }).click();
    await expect.poll(async () => (await admin.query('select montant::text, deja_au_livre, date_reglement::text le from ventes.reglement where entreprise = $1', [ent])).rows, { timeout: 15_000 })
      .toEqual([{ montant: '100960', deja_au_livre: true, le: '2026-11-20' }]);
    expect(Number((await admin.query(`select count(*) n from compta.ecriture where entreprise = $1 and origine_type = 'encaissement'`, [ent])).rows[0].n)).toBe(0);
    await expect.poll(() => p.locator('#lf-au-livre').count(), { timeout: 10_000 }).toBe(0);
    expect(net(await p.locator('#lf tr').filter({ hasText: numero }).first().locator('.st').innerText())).toMatch(/^Payée/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
