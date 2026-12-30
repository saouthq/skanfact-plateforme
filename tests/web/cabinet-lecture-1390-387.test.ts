// (1.390.387) Au Cabinet, la fiche d'une pièce lue part de ce que la pièce DIT, à la souris (docs/cabinet.md, « La fiche part
// de ce que la pièce dit »). Essai comptable du 23/12/2026, refait ici sur un dossier inventé :
//   - la facture de gasoil : son timbre et sa TVA se remplissent seuls, au millime (sans le timbre, la TVA avait 0,160 de
//     trop), et la case « Pièce » porte le numéro de la facture, pas la suite de celles d'un autre fournisseur ;
//   - la facture d'épicerie à trois taux : une ligne de TVA par taux ; « 9,9 % », le rapport d'une facture importée sur une
//     seule ligne de TVA, ne se propose plus nulle part ; pas lue, elle se tape taux par taux ;
//   - un total mal lu : la ligne ambre, et la question avant d'écrire ; le total corrigé, sa TVA se recalcule ;
//   - un avoir s'écrit à l'envers, un ticket reste sans TVA ; un clic revient sur chacun ;
//   - une pièce lue avant la 1.390.387 se relit.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const LE_28 = new Date('2026-10-28T10:00:00+01:00');
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const net = (t: string) => t.replace(/[\u202f\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
type L = [string, string, string | null, string | null, string?];
const piece = (fournisseur: string, numero: string, date: string, lignes: L[], o: Partial<ReponseIA> = {}): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur, matricules: [], numero, date, echeance: null, objet: null, refFacture: null, devise: 'TND', prixLignes: '',
  lignes: lignes.map(([designation, quantite, prixUnitaire, montant, tauxTva]) => ({ designation, quantite, prixUnitaire, montant, tauxTva: tauxTva || null, remise: null })),
  totalHT: null, totalTVA: null, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: null, netAPayer: null, ou: [], doutes: [], ...o,
});
// 8 412,300 hors taxes, 1 598,337 de TVA à 19 %, un timbre : 10 011,637 (1 598,497 de TVA si le timbre reste dans sa base).
const GASOIL = piece('STATION DU LAC SARL', 'S-1377', '2026-09-12', [['Gasoil', '3505.125', '2.400', '8412.300', '19']],
  { totalHT: '8412.300', totalTVA: '1598.337', timbre: '1.000', totalTTC: '10011.637', netAPayer: '10011.637' });
const EPICERIE = piece('Grossiste Central', '3391', '2026-09-14', [['Lait', '1', '61.500', '61.500'], ['Conserves', '1', '1120.400', '1120.400'], ['Boissons', '1', '512.700', '512.700']],
  { totalHT: '1694.600', totalTVA: '175.841', timbre: '1.000', totalTTC: '1871.441', netAPayer: '1871.441',
    tvas: [{ taux: '0', base: '61.500', montant: '0' }, { taux: '7', base: '1120.400', montant: '78.428' }, { taux: '19', base: '512.700', montant: '97.413' }] });
const PNEUS = piece('Pneus Rapides', 'PR-588', '2026-09-18', [['Pneus', '4', '210.000', '840.000', '19']],
  // Le total mal lu : 1 080,600 au lieu de 1 000,600.
  { totalHT: '840.000', totalTVA: '159.600', timbre: '1.000', totalTTC: '1080.600', netAPayer: '1080.600', doutes: [{ champ: 'numero', ligne: null, valeurs: ['PR-588', 'PR-568'], raison: 'pli' }] });
// (1.390.446) 1 000,600 de total, 700,600 demandés : 300,000 déjà versés. Et une facture en yuans, une autre sans devise connue.
const SOLDE = piece('Pneus Rapides', 'PR-601', '2026-09-19', [['Pneus', '4', '210.000', '840.000', '19']], { totalHT: '840.000', totalTVA: '159.600', timbre: '1.000', totalTTC: '1000.600', netAPayer: '700.600' });
const YUANS = piece('Ningbo Sunrise', 'NB-77', '2026-09-20', [['Poulies', '100', '90.00', '9000.00']], { devise: 'CNY', totalHT: '9000.00', totalTTC: '9000.00', netAPayer: '9000.00' });
const OSAKA: ReponseIA = { ...YUANS, fournisseur: 'Osaka Tools', numero: 'OT-5', devise: 'autre' };
// (1.390.504) Un dinar libyen se compte au millième : arrondi au centime, son total n'était plus celui de la pièce.
const TRIPOLI = piece('Ateliers de Tripoli', 'TR-9', '2026-09-21', [['Filtres', '10', '120.0755', '1200.755']], { devise: 'LYD', totalHT: '1200.755', totalTTC: '1200.755', netAPayer: '1200.755' });
const AVOIR = piece('Pneus Rapides', 'AV-31', '2026-09-22', [['Pneu rendu', '1', '-210.000', '-210.000', '19']],
  { nature: 'avoir', refFacture: 'PR-588', totalHT: '-210.000', totalTVA: '-39.900', totalTTC: '-249.900', netAPayer: '-249.900' });
const TICKET = piece('Quincaillerie du Port', 'C-12', '2026-09-24', [['Colliers', '3', '5.950', '17.850']],
  { nature: 'ticket', prixLignes: 'TTC', tvas: [{ taux: '19', base: '15.000', montant: '2.850' }], totalTTC: '17.850' });

describe('au Cabinet, la fiche part de ce que la pièce dit', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-lecture-'));
  const lues = new Map<string, ReponseIA>();
  // La photo porte à sa fin le nom de la pièce qu'elle montre : la lecture simulée le retrouve.
  const ia: AppelIA = async ({ fichier }) => {
    const nom = /PIECE:(\S+)$/.exec(fichier.subarray(-60).toString('latin1'))?.[1] ?? '';
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(lues.get(nom)) }] };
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
  const personne = async (nom: string) => {
    const email = `${(nom.split(' ')[0] ?? '').normalize('NFD').replace(/[^a-z]/gi, '')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return { jeton };
  };
  type Ecriture = { journal: string; piece: string; libelle: string; lignes: { compte: string; debit: string; credit: string; tiers?: string }[] };
  type Livre = { date: string; piece: string; four: string; lignes: [string, string, string?][] };

  // Un livre qui n'a rien à dire des pièces : la frise des mois attend une première écriture.
  const LOYER: Livre[] = [{ date: '2026-08-31', piece: 'L-8', four: 'Location Sud', lignes: [['613', '100,000'], ['4366', '19,000']] }];
  // Un cabinet, un client, les achats déjà au livre et les pièces envoyées (lues par le serveur quand `lue` est donnée).
  async function unDossier(livre: Livre[], pieces: { nom: string; lue?: ReponseIA }[], fiche: Record<string, string> = {}) {
    const { jeton } = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', jeton, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const { jeton: client } = await personne('Karim Ennour');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Transports Ennour' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: cab.code })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, jeton)).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, jeton, { contenu: { contact: 'Karim', from: '2026-09', ...fiche }, revision: null })).statut).toBeLessThan(300);
    for (const e of livre) {
      const debit = e.lignes.map(([compte, montant, libelle]) => ({ compte, debit: montant, libelle: libelle ?? '' }));
      const total = e.lignes.reduce((t, [, m]) => t + Math.round(Number(m.replace(',', '.')) * 1000), 0);
      const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, jeton, { date: e.date, journal: 'AC', piece: e.piece, libelle: e.four, lignes: [...debit, { compte: '401', tiers: e.four, credit: (total / 1000).toFixed(3).replace('.', ',') }] });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    }
    const messages = new Map<string, string>();
    for (const p of pieces) {
      if (p.lue) lues.set(p.nom, p.lue);
      const f = await api('POST', `/entreprises/${ent}/messages/fichiers`, client, { cote: 'entreprise', nom: `${p.nom}.png`, contenu: Buffer.concat([PNG, Buffer.from(`PIECE:${p.nom}`)]).toString('base64') });
      const m = await api('POST', `/entreprises/${ent}/messages`, client, { cote: 'entreprise', texte: '', fichier: f.corps.id });
      expect(m.statut).toBe(201);
      messages.set(p.nom, String(m.corps.id));
      if (p.lue) {
        const r = await api('POST', `/cabinets/${cab.id}/classeur/${ent}/lectures`, jeton, { message: m.corps.id, ia: true });
        expect(r.statut, JSON.stringify(r.corps)).toBe(200);
      }
    }
    await admin.query(`update messagerie.message set ecrit_le = '2026-09-27T18:12:00+01:00' where entreprise = $1`, [ent]);
    return { jeton, cab: cab.id, ent, messages };
  }
  async function ouvrir(d: { jeton: string; cab: string; ent: string }, tel = false) {
    const cx = await navigateur.newContext({ viewport: tel ? { width: 390, height: 844 } : { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(tel ? { isMobile: true, hasTouch: true } : {}) });
    await cx.clock.setFixedTime(LE_28);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, d.jeton);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${d.cab}#/dossier/${d.ent}/comptabilite/saisie/2026`);
    await p.locator('[data-cp-mois="2026-09"]').waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('[data-cp-mois="2026-09"]').click();
    await p.locator('#sx-fiche').waitFor({ timeout: 20_000 });
    return { p, erreurs };
  }
  const puce = (p: Page, texte: string) => p.locator('[data-sx-k]').filter({ hasText: texte });
  const source = (p: Page, id: string) => p.locator(id).evaluate((c) => c.closest('.sx-fi-r')?.querySelector('.sx-src')?.textContent ?? '').then(net);
  const ecriture = (p: Page) => p.locator('#sx-ec-l').innerText().then(net);
  const achats = async (d: { jeton: string; ent: string }) => ((await api('GET', `/entreprises/${d.ent}/compta/ecritures?limite=500`, d.jeton)).corps.ecritures as Ecriture[]).filter((e) => e.journal === 'AC');
  const lignes = (e?: Ecriture) => e?.lignes.map((l) => [l.compte, l.debit, l.credit]);
  const fen = (p: Page) => p.locator('#modal-root .modal').last();
  const compte = async (p: Page, n: string) => { await p.locator('#sx-compte').fill(n); await p.locator('#sx-compte').press('Escape'); };

  it('la facture de gasoil : le timbre, la TVA et le numéro de la pièce, sans rien taper ; une pièce pas lue ne prend pas la suite d\'un autre', async () => {
    // Le livre l'écrit en minuscules, la facture en capitales : un seul fournisseur.
    const d = await unDossier([{ date: '2026-08-10', piece: 'S-1290', four: 'Station du Lac', lignes: [['6063', '8001,000'], ['4366', '1520,000']] }],
      [{ nom: 'gasoil', lue: GASOIL }, { nom: 'inconnue' }]);
    const { p, erreurs } = await ouvrir(d);
    await puce(p, 'STATION DU LAC').click();
    await expect.poll(() => p.locator('#sx-timbre').inputValue().then(net)).toBe('1,000');
    expect(await source(p, '#sx-timbre')).toBe('lu · sans TVA');
    expect(net(await p.locator('#sx-tva option:checked').innerText())).toBe('Celle de la pièce : 19 %');
    expect(await source(p, '#sx-tva')).toBe('19 % : 1 598,337');
    expect(await p.locator('#sx-compte').inputValue()).toBe('6063');
    expect(await p.locator('#sx-piece').inputValue()).toBe('S-1377');
    expect(await source(p, '#sx-piece')).toBe('lu');
    expect(await ecriture(p)).toMatch(/^6063 .* 8 413,300 4366 .* 1 598,337 401 STATION DU LAC SARL 10 011,637$/);
    expect(net(await p.locator('#sx-pied-ck').innerText())).toBe('Les montants de la pièce se retrouvent, au millime HT 8 412,300 + TVA 1 598,337 + timbre 1,000 = 10 011,637');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-1-gasoil.png') });
    await p.locator('#sx-ok').click();
    await expect.poll(async () => lignes((await achats(d)).find((e) => e.piece === 'S-1377')), { timeout: 15_000 }).toEqual([['6063', '8413.300', '0.000'], ['4366', '1598.337', '0.000'], ['401', '0.000', '10011.637']]);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    // Pas lue : aucune suite ne se propose, la série « S- » n'est que celle de la station (deux façons d'écrire son nom).
    await puce(p, 'inconnue').click();
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('');
    expect(await p.locator('#sx-piece').inputValue()).toBe('');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un cabinet qui numérote lui-même garde sa suite, une facture numérotée pareil garde son numéro ; une case « Pièce » fausse se dit', async () => {
    const lue = (n: string, four: string) => piece(four, n, '2026-09-20', [['Papier', '1', '100.000', '100.000', '19']], { totalHT: '100.000', totalTVA: '19.000', totalTTC: '119.000' });
    const d = await unDossier([{ date: '2026-08-10', piece: 'FA-0918', four: 'Papeterie Jasmin', lignes: [['6064', '50,000'], ['4366', '9,500']] },
      { date: '2026-08-12', piece: 'FA-0919', four: 'Imprimerie du Port', lignes: [['6064', '80,000'], ['4366', '15,200']] }],
    [{ nom: 'jasmin', lue: lue('2026/77', 'Papeterie Jasmin') }, { nom: 'port', lue: lue('FA-1033', 'Imprimerie du Port') }]);
    const { p, erreurs } = await ouvrir(d);
    await puce(p, 'Papeterie Jasmin').click();
    await expect.poll(() => p.locator('#sx-piece').inputValue()).toBe('FA-0920');
    expect(await source(p, '#sx-piece')).toBe('= numéro suivant · journal AC');
    await puce(p, 'Imprimerie du Port').click();
    await expect.poll(() => p.locator('#sx-piece').inputValue()).toBe('FA-1033');
    // Une faute de frappe dans la case : le libellé la suit, et l'écart avec la pièce se dit avant d'écrire.
    await p.locator('#sx-piece').fill('FA-1303');
    await p.locator('#sx-ok').click();
    await expect.poll(() => fen(p).innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/le numéro : la pièce porte le n° FA-1033, l'écriture le n° FA-1303/);
    await fen(p).getByRole('button', { name: 'Corriger', exact: true }).click();
    await p.locator('#sx-piece').fill('FA-1033');
    await p.locator('#sx-ok').click();
    await expect.poll(async () => (await achats(d)).filter((e) => e.piece === 'FA-1033').map((e) => e.libelle), { timeout: 15_000 }).toEqual(['Imprimerie du Port · FA-1033']);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la facture à trois taux : une ligne de TVA par taux ; « 9,9 % » ne se propose nulle part ; pas lue, elle se tape taux par taux', async () => {
    // Sa facture d'août, importée sur une seule ligne de TVA : 149,850 sur 1 500,000, aucun taux ne vaut 9,99 %.
    const d = await unDossier([{ date: '2026-08-10', piece: '3104', four: 'Grossiste Central', lignes: [['607', '1500,000'], ['4366', '149,850']] },
      { date: '2026-08-11', piece: 'L-1', four: 'Location Sud', lignes: [['613', '100,000'], ['4366', '12,000', 'TVA 12 % · Location Sud']] }],
    [{ nom: 'epicerie', lue: EPICERIE }, { nom: 'grossiste-central-sept' }]);
    const { p, erreurs } = await ouvrir(d);
    await puce(p, 'Grossiste Central').first().click();
    await expect.poll(() => p.locator('#sx-tva').inputValue().catch(() => '')).toBe('piece');
    // Les taux proposés : les vrais (7, 13, 19), et celui qu'une ligne du dossier écrit (12).
    expect((await p.locator('#sx-tva option').allInnerTexts()).map(net)).toEqual(['Celles de la pièce : 19 % et 7 %', 'À choisir', 'Sans TVA récupérable', '7 % de TVA', '12 % de TVA', '13 % de TVA', '19 % de TVA', 'Plusieurs taux…', 'Autre taux…']);
    expect(await ecriture(p)).toMatch(/^607 .* 1 695,600 4366 .* 97,413 4366 .* 78,428 401 Grossiste Central 1 871,441$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-2-epicerie.png') });
    await p.locator('#sx-ok').click();
    await expect.poll(async () => lignes((await achats(d)).find((e) => e.piece === '3391')), { timeout: 15_000 }).toEqual([['607', '1695.600', '0.000'], ['4366', '97.413', '0.000'], ['4366', '78.428', '0.000'], ['401', '0.000', '1871.441']]);
    // La suivante, pas encore lue : le nom du fichier donne le fournisseur, sa dernière facture donne ses deux taux. Celle qu'on vient
    // d'enregistrer quitte d'abord la barre (sur une machine chargée, les deux y restaient un instant).
    await expect.poll(() => puce(p, 'Grossiste Central').count(), { timeout: 15_000 }).toBe(1);
    await puce(p, 'Grossiste Central').click();
    await expect.poll(() => p.locator('#sx-tva').inputValue()).toBe('lignes');
    expect(await p.locator('[data-sx-tt]').evaluateAll((l) => l.map((c) => (c as HTMLInputElement).value))).toEqual(['19', '7']);
    await p.locator('#sx-date').fill('25/09/2026');
    await p.locator('#sx-ttc').fill('331,000');
    await p.locator('#sx-piece').fill('3420');
    await p.locator('#sx-ok').click();
    expect(net(await p.locator('#sx-refus').innerText())).toBe('La TVA à 19 % manque : son montant sur la pièce (0 si elle n\'en a pas).');
    expect(await p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.sxTm)).toBe('0');
    await p.keyboard.type('19,000');
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.press('Tab');
    await p.keyboard.type('14,000');
    await expect.poll(() => ecriture(p)).toMatch(/^607 .* 298,000 4366 .* 19,000 4366 .* 14,000 401 Grossiste Central 331,000$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-3-plusieurs-taux.png') });
    await p.locator('#sx-ok').click();
    await expect.poll(async () => lignes((await achats(d)).find((e) => e.piece === '3420')), { timeout: 15_000 }).toEqual([['607', '298.000', '0.000'], ['4366', '19.000', '0.000'], ['4366', '14.000', '0.000'], ['401', '0.000', '331.000']]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('au kilomètre, un fournisseur à plusieurs taux ne se propose pas « sans TVA » : il s\'écrit en lignes', async () => {
    const d = await unDossier([{ date: '2026-08-10', piece: '3104', four: 'Grossiste Central', lignes: [['607', '1500,000'], ['4366', '149,850']] }], [{ nom: 'autre' }]);
    const { p, erreurs } = await ouvrir(d);
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm-jour').fill('25');
    await p.locator('#sx-jm-four').fill('Grossiste Central');
    await p.locator('#sx-jm-ttc').fill('331,000');
    await expect.poll(() => p.locator('#sx-jm-prop').innerText().then(net)).toMatch(/^la charge 607 .* se propose ; sa TVA s'écrit en lignes, un taux par ligne/);
    // Le journal du mois d'août ne nomme aucun taux non plus.
    await p.locator('#sx-jm-lignes').click();
    await expect.poll(() => p.locator('#sa-lignes input[data-k="compte"]').first().inputValue().catch(() => '')).toBe('607');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un total mal lu : la ligne ambre et la question ; corrigé, la TVA se recalcule', async () => {
    const d = await unDossier(LOYER, [{ nom: 'pneus', lue: PNEUS }]);
    const { p, erreurs } = await ouvrir(d);
    await expect.poll(() => p.locator('#sx-pied-ck').innerText().then(net).catch(() => '')).toBe('! Les montants lus ne se retrouvent pas le total écrit est 1 080,600, ses lignes font 1 000,600 : compare avec la pièce ! La lecture hésite sur le numéro PR-588 ou PR-568 ?');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-4-ambre.png') });
    // Ni le total ni le numéro n'ont la coche de ce qui est lu sûrement ; la date, si.
    expect([await source(p, '#sx-ttc'), await source(p, '#sx-piece'), await source(p, '#sx-date')]).toEqual(['! lu : à vérifier', '! lu : à vérifier', 'lu']);
    // Le timbre lu est là ; la TVA ne se dit pas lue.
    expect(net(await p.locator('#sx-timbre').inputValue())).toBe('1,000');
    expect(await p.locator('#sx-tva').inputValue()).toBe('');
    await p.locator('#sx-tva').selectOption('19');
    await compte(p, '6155');
    await p.locator('#sx-ok').click();
    await expect.poll(() => fen(p).innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^La lecture n'est pas sûre Avant d'écrire, compare avec .* la TVA : la pièce dit 159,600 DT, l'écriture 172,373 DT les montants : le total écrit est 1 080,600, ses lignes font 1 000,600 le numéro : la lecture hésite, PR-588 ou PR-568 \?/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-5-question.png') });
    await fen(p).getByRole('button', { name: 'Vérifier', exact: true }).click();
    expect((await achats(d)).length).toBe(1);
    // Le bon total, puis la TVA de la pièce : son montant, au millime.
    await p.locator('#sx-ttc').fill('1000,600');
    await p.locator('#sx-ttc').press('Tab');
    await expect.poll(() => ecriture(p)).toMatch(/841,000 4366 .* 159,600 401 Pneus Rapides 1 000,600$/);
    expect(net(await p.locator('#sx-pied-ck').innerText())).toMatch(/^! Le total n'est plus celui lu sur la pièce \(1 080,600\) compare-le avec la pièce/);
    await p.locator('#sx-piece').fill('PR-588');
    await p.locator('#sx-ok').click();
    await expect.poll(() => fen(p).innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^La pièce dit autre chose .* le total : la pièce dit 1 080,600 DT, l'écriture 1 000,600 DT/);
    await fen(p).getByRole('button', { name: 'L\'enregistrer quand même', exact: true }).click();
    await expect.poll(async () => lignes((await achats(d)).find((e) => e.piece === 'PR-588')), { timeout: 15_000 }).toEqual([['6155', '841.000', '0.000'], ['4366', '159.600', '0.000'], ['401', '0.000', '1000.600']]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(1.390.446) un acompte déjà versé ne se dit pas « mal lu » ; une facture en yuans, ou dans une devise inconnue, ne se propose jamais en dinars', async () => {
    const d = await unDossier(LOYER, [{ nom: 'solde', lue: SOLDE }, { nom: 'ningbo', lue: YUANS }, { nom: 'osaka', lue: OSAKA }, { nom: 'tripoli', lue: TRIPOLI }]);
    const { p, erreurs } = await ouvrir(d);
    await puce(p, 'Pneus Rapides').first().click();
    await expect.poll(() => p.locator('#sx-pied-ck').innerText().then(net).catch(() => '')).toBe('! La pièce demande moins que son total elle demande 700,600 sur un total de 1 000,600 : 300,000 déjà versés, sans doute un acompte ou une retenue ; l\'écriture garde le total');
    expect(net(await p.locator('#sx-ttc').inputValue())).toBe('1 000,600');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-9-acompte.png') });
    for (const [qui, titre, montant] of [['Ningbo Sunrise', 'Ningbo Sunrise · facture en CNY', '9 000,00 CNY'], ['Osaka Tools', 'Osaka Tools · facture en devise', '9 000,00 devise'], ['Ateliers de Tripoli', 'Ateliers de Tripoli · facture en LYD', '1 200,755 LYD']] as const) {
      await puce(p, qui).first().click();
      await expect.poll(() => p.locator('#sx-fiche .sx-fi-t b').first().innerText().then(net).catch(() => '')).toBe(titre);
      expect(net(await p.locator('#sx-mdev-v').innerText())).toBe(montant);
      expect(await p.locator('#sx-ttc').count()).toBe(0);
    }
    // Sa contre-valeur aussi : trois décimales au montant, six au cours. 1 200,755 × 0,473312 = 568,332.
    await p.locator('#sx-taux').fill('0,473312');
    await expect.poll(async () => net(await p.locator('#sx-cv').innerText())).toBe('568,332 DT');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-10-devise.png') });
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('une pièce qui n\'écrit pas sa TVA : le taux de ses factures d\'avant se propose sans se dire lu, et se redemande', async () => {
    const d = await unDossier(LOYER, [{ nom: 'loyer', lue: piece('Location Sud', 'L-9', '2026-09-30', [['Loyer de septembre', '1', '100.000', '100.000']], { totalTTC: '119.000' }) },
      { nom: 'forfait', lue: piece('Peinture Hédi', '41', '2026-09-29', [['Peinture', '1', '250.000', '250.000']], { totalHT: '250.000', netAPayer: '250.000' }) }]);
    const { p, erreurs } = await ouvrir(d);
    await puce(p, 'Location Sud').click();
    await expect.poll(() => p.locator('#sx-pied-ck').innerText().then(net).catch(() => '')).toContain('La pièce n\'écrit pas sa TVA 19 % vient de ses factures d\'avant, pas de la pièce : à trancher');
    expect(await source(p, '#sx-tva')).toBe('comme sa facture');
    await p.locator('#sx-ok').click();
    await expect.poll(() => fen(p).innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/la TVA : la pièce ne l'écrit pas, 19 % vient de ses factures d'avant/);
    await fen(p).getByRole('button', { name: 'Vérifier', exact: true }).click();
    expect((await achats(d)).length).toBe(1);
    // Un fournisseur au forfait : aucune TVA sur la pièce, aucune dans l'écriture, et rien à redemander.
    await puce(p, 'Peinture Hédi').click();
    await expect.poll(() => p.locator('#sx-tva').inputValue()).toBe('sans');
    expect(await source(p, '#sx-tva')).toBe('la pièce n\'en porte aucune');
    await compte(p, '6155');
    await p.locator('#sx-ok').click();
    await expect.poll(async () => lignes((await achats(d)).find((e) => e.piece === '41')), { timeout: 15_000 }).toEqual([['6155', '250.000', '0.000'], ['401', '0.000', '250.000']]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(1.390.390) un dossier qui ne récupère pas la TVA : la facture d\'un nouveau fournisseur va toute à la charge, par la fiche et par la grille', async () => {
    const facture = (four: string, n: string) => piece(four, n, '2026-09-21', [['Vitrine', '1', '100.000', '100.000', '19']], { totalHT: '100.000', totalTVA: '19.000', timbre: '1.000', totalTTC: '120.000', netAPayer: '120.000' });
    const d = await unDossier(LOYER, [{ nom: 'vitrine', lue: facture('Vitrerie du Port', 'V-31') }, { nom: 'miroir', lue: facture('Miroiterie Sud', 'M-8') }], { tvaPeriod: 'non-assujetti' });
    const { p, erreurs } = await ouvrir(d);
    await puce(p, 'Vitrerie du Port').click();
    await expect.poll(() => p.locator('#sx-tva').inputValue()).toBe('sans');
    expect(await source(p, '#sx-tva')).toBe('ce dossier ne récupère pas la TVA');
    expect(net(await p.locator('#sx-pied-ck').innerText())).toContain('La pièce porte 19,000 de TVA ce dossier ne récupère pas la TVA, elle reste dans la charge : « Celle de la pièce » la reprend');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-7-sans-tva.png') });
    await compte(p, '6155');
    await p.locator('#sx-ok').click();
    await expect.poll(async () => lignes((await achats(d)).find((e) => e.piece === 'V-31')), { timeout: 15_000 }).toEqual([['6155', '120.000', '0.000'], ['401', '0.000', '120.000']]);
    // « Celle de la pièce » reste au choix ; au kilomètre, la grille part de la même règle.
    await puce(p, 'Miroiterie Sud').click();
    await p.locator('#sx-tva').selectOption('piece');
    await expect.poll(() => ecriture(p)).toMatch(/101,000 4366 .* 19,000 401 Miroiterie Sud 120,000$/);
    await p.locator('#sx-tva').selectOption('sans');
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-km-prendre').click();
    const cases = (k: string) => p.locator(`#sa-lignes input[data-k="${k}"]`).evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value.replace(/\s/g, '')).filter(Boolean));
    // Les montants effacés, « La reporter dans la grille » les repose depuis la pièce, sur la même règle.
    await expect.poll(() => cases('debit')).toEqual(['120,000']);
    for (const k of ['debit', 'credit']) for (const c of await p.locator(`#sa-lignes input[data-k="${k}"]`).all()) { await c.fill(''); await c.press('Tab'); }
    await expect.poll(async () => [...await cases('debit'), ...await cases('credit')]).toEqual([]);
    await p.locator('#sx-lu-remplir').click();
    await expect.poll(() => cases('debit')).toEqual(['120,000']);
    expect(await cases('credit')).toEqual(['120,000']);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un avoir s\'écrit à l\'envers, un ticket reste sans TVA : un clic revient sur chacun ; une lecture d\'avant se relit', async () => {
    const d = await unDossier(LOYER, [{ nom: 'avoir', lue: AVOIR }, { nom: 'recu', lue: TICKET }, { nom: 'gasoil', lue: GASOIL }]);
    // La lecture du gasoil date d'avant la 1.390.387 : son total seul.
    await admin.query('update cabinet.lecture set detail = null where message = $1', [d.messages.get('gasoil')]);
    const { p, erreurs } = await ouvrir(d, true);
    await p.locator('#sx-rang').waitFor();
    const jusqua = async (four: string) => { for (let i = 0; i < 3 && await p.locator('#sx-four').inputValue() !== four; i++) { await p.locator('#sx-suiv').click(); await p.waitForTimeout(300); } expect(await p.locator('#sx-four').inputValue()).toBe(four); };
    // Au téléphone, l'une après l'autre.
    await jusqua('STATION DU LAC SARL');
    expect(await p.locator('#sx-timbre').inputValue()).toBe('');
    expect(net(await p.locator('#sx-lire').innerText())).toBe('Relire la pièce, avec son timbre et sa TVA');
    await p.locator('#sx-lire').click();
    // (1.390.390) Tout ce que le cabinet garde, compté (serveur/cabinet/detail-lecture.ts ; docs/cadrage/README.md, 23/12/2026).
    expect(net(await fen(p).innerText())).toContain('Ce qui revient : le fournisseur, le numéro, la date, la nature de la pièce (et la facture qu\'un avoir corrige), le hors taxes, la TVA de chaque taux, la FODEC, le timbre, le total, et ce que la lecture n\'a pas su lire ou recalculer, gardés pour le cabinet.');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#sx-timbre').inputValue().then(net), { timeout: 15_000 }).toBe('1,000');
    expect(await p.locator('#sx-lire').count()).toBe(0);
    await jusqua('Pneus Rapides');
    expect(net(await p.locator('#sx-pied-ck').innerText())).toMatch(/La pièce se lit comme un avoir : l'écriture est à l'envers il diminue la facture PR-588/);
    await compte(p, '6155');
    // Le fournisseur au débit, la charge et la TVA reprises.
    const cases = () => p.locator('#sx-ec-l tr').evaluateAll((l) => l.map((r) => [...r.querySelectorAll('td')].map((c) => (c.textContent ?? '').replace(/\s/g, ' ').trim()).filter((_, i) => i !== 1)));
    expect(await cases()).toEqual([['6155', '', '210,000'], ['4366', '', '39,900'], ['401', '249,900', '']]);
    await p.locator('#sx-pied-ck').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-lecture-6-avoir-tel.png') });
    await p.locator('#sx-avoir').click();
    await expect.poll(() => p.locator('#sx-avoir').innerText()).toBe('C\'est un avoir');
    expect(await cases()).toEqual([['6155', '210,000', ''], ['4366', '39,900', ''], ['401', '', '249,900']]);
    await p.locator('#sx-avoir').click();
    await expect.poll(() => p.locator('#sx-avoir').innerText()).toBe('C\'est une facture');
    await jusqua('Quincaillerie du Port');
    expect(await p.locator('#sx-tva').inputValue()).toBe('sans');
    expect(net(await p.locator('#sx-pied-ck').innerText())).toMatch(/La pièce porte 2,850 de TVA un ticket n'est pas une facture \(à vérifier\) : « Celle de la pièce » la reprend/);
    await p.locator('#sx-tva').selectOption('piece');
    await expect.poll(() => ecriture(p)).toMatch(/15,000 4366 .* 2,850 401 Quincaillerie du Port 17,850$/);
    // Rien ne dépasse de l'écran du téléphone.
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
