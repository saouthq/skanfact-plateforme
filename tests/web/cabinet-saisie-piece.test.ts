// La Saisie du Cabinet face à la pièce (1.210.0, maquette « Saisie… », lots S1 à S6), à la souris. Ce que le parcours
// vérifie, le 31/10/2026 :
//   - septembre : la bande « Pièce i sur N », chaque pièce dit ce qu'elle demande (à vérifier, à saisir, déjà saisie ?,
//     à reclasser, en devises) ;
//   - S1 : la facture que Sarra a saisie elle-même, ses contrôles, « Ne plus me faire vérifier » (la fiche du dossier),
//     « Marquer vérifiée » ;
//   - S3 : le ticket lu (fournisseur, date, total), sans TVA (un ticket n'est pas une facture, À VÉRIFIER), payé par carte :
//     Entrée écrit l'achat, joint la pièce, écrit son règlement et le rapproche de sa ligne du relevé ;
//   - la photo STEG déjà au livre : « Joindre à FA-0919 » ;
//   - S2 : la facture du 29/08 saisie au 10/09 : l'effet sur la TVA des deux mois, et la demande à Sarra (l'écriture suit
//     l'achat du client, le cabinet ne la réécrit pas) ;
//   - S5 : la facture en euros, sa contre-valeur en millimes (2 350,00 € × 3,3812 = 7 945,820) ;
//   - S6 : le mois vide, son geste, et la grille dessous ; S4 : le même numéro dans le même journal, dit pendant la frappe.
// Puis, le 31/10/2026 (1.211.0, lot S7 « la fiche finie ») :
//   - la direction : « Enregistrer et valider » (l'achat et son règlement validés du même geste) ; « Au brouillard » à côté ;
//   - la photo illisible reste dans la bande, redemandée, avec « Relancer Sarra » ;
//   - « Joindre » dit la TVA justifiée et ce qui attend ; le mauvais mois dit la TVA à payer des deux mois et le dépôt ;
//   - le libellé en euros mis en forme ; un collaborateur en saisie (Rim) : « Leïla valide le brouillard », « Leïla la vérifie ».

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { pdfTelecharge } from '../pdf-telecharge.ts';
import { boutonTenu } from './outils-bouton.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const LE_28 = new Date('2026-10-28T10:00:00+01:00');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const net = (t: string) => t.replace(/[\u202f\u00a0]/g, ' ').replace(/\s+/g, ' ').trim();
// (1.211.0) Ce que l'IA « lit » sur la photo qu'on croyait illisible (le test ne paie pas l'appel : une réponse écrite ici).
const EL_AMEN: ReponseIA = {
  estUneFacture: true, fournisseur: 'Fournitures El Amen', matricules: [], numero: 'FA-0921', date: '2026-09-22', echeance: null, objet: null, devise: 'TND',
  lignes: [{ designation: 'Fournitures diverses', quantite: '1', prixUnitaire: '92.300', remise: null, tauxTva: '0', totalHT: '92.300' }],
  totalHT: '92.300', totalTVA: '0', timbre: null, fodec: null, retenue: null, totalTTC: '92.300', netAPayer: '92.300', ou: [], doutes: [],
};
const ia: AppelIA = async () => ({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(EL_AMEN) }] });

describe('la Saisie du Cabinet face à la pièce, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-saisie-piece-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia });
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
  type Ecriture = { id: string; journal: string; piece: string; date: string; statut: string; lignes: { compte: string; debit: string; credit: string; tiers?: string }[] };

  // La boulangerie de Sarra : ses achats de septembre saisis dans SkanFact (l'électricité sans justificatif), ses pièces
  // envoyées au cabinet, ce que SkanFact y a lu, et le relevé BIAT de septembre.
  async function laBoulangerie(avecRim = false) {
    const { jeton: associe, email: courriel } = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const { jeton: sarra } = await personne('Sarra Ben Salah');
    const ent = String((await api('POST', '/entreprises', sarra, { raisonSociale: 'Boulangerie El Amal' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, sarra, { codeCabinet: cab.code })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, associe, { contenu: { contact: 'Sarra', from: '2026-09' }, revision: null })).statut).toBeLessThan(300);
    // Rim, en saisie sur ce dossier : elle saisit, la direction valide.
    let rim = '';
    if (avecRim) {
      const r = await personne('Rim Toumi');
      const inv = await api('POST', `/cabinets/${cab.id}/invitations`, associe, { email: r.email, role: 'saisie' });
      expect((await api('POST', '/invitations/accepter', r.jeton, { jeton: inv.corps.jeton })).statut).toBeLessThan(300);
      const membres = (await api('GET', `/cabinets/${cab.id}/equipe`, associe)).corps.membres as { membre: string; nom: string }[];
      const id = membres.find((m) => m.nom === 'Rim Toumi')?.membre ?? '';
      expect((await api('PUT', `/cabinets/${cab.id}/mandats/${mandat}/affectations/${id}`, associe, { role: 'saisie' })).statut).toBeLessThan(300);
      rim = r.jeton;
    }
    await api('GET', `/entreprises/${ent}/dossier-v10`, sarra);
    const achat = (id: string, fournisseur: string, numero: string, date: string, label: string, prix: string, tva: number, justifie: boolean) => ({
      collection: 'purchases', cle: id, rang: 1, revision: null, contenu: { id, kind: 'facture', number: numero, date, supplierId: fournisseur, currency: 'DT', category: 'Matières premières',
        fees: 0, withholdingRate: 0, createdAt: 1, attachments: justifie ? [] : [], lines: [{ id: `${id}-l`, label, qty: 1, unitPrice: { '~n': prix }, vatRate: tva, destination: 'charge' }] } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, sarra, { changements: [
      ...[['s-min', 'Minoterie du Cap Bon'], ['s-lev', 'Levures du Sahel'], ['s-steg', 'STEG']].map(([id, name], rang) => ({ collection: 'suppliers', cle: id, rang, revision: null, contenu: { id, name } })),
      // Deux factures de farine d'avant : la charge habituelle de la Minoterie.
      achat('p-0701', 's-min', 'FA-0701', '2026-07-03', 'Farine T55', '1200.000', 19, true),
      achat('p-0801', 's-min', 'FA-0801', '2026-08-03', 'Farine T55', '1300.000', 19, true),
      achat('p-0914', 's-min', 'FA-0914', '2026-09-03', 'Farine T55, 40 sacs', '1551.428', 19, true),
      achat('p-0913', 's-lev', 'FA-0913', '2026-09-10', 'Levure fraîche', '380.340', 7, true),
      achat('p-0919', 's-steg', 'FA-0919', '2026-09-30', 'Électricité et gaz', '164.973', 13, false),
    ] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/releves`, associe, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'septembre.csv', empreinte: 'c'.repeat(64),
      soldeDebut: '0', soldeFin: '-85,000', lignes: [{ date: '2026-09-24', libelle: 'CARTE TOTAL ENNASR 24/09', reference: '', montant: '-85,000' }] })).statut).toBe(201);
    const envoyer = async (nom: string) => {
      const f = await api('POST', `/entreprises/${ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom, contenu: PNG });
      const m = await api('POST', `/entreprises/${ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id });
      expect(m.statut).toBe(201);
      return String(m.corps.id);
    };
    const ticket = await envoyer('ticket-carburant-24-09.png');
    const steg = await envoyer('facture-electricite-septembre.png');
    const farine = await envoyer('facture-farine-0903.png');
    const levure = await envoyer('facture-levure.png');
    const matfer = await envoyer('Matfer-FR-26-118842.png');
    // Une photo illisible, redemandée à Sarra : elle reste dans la bande du mois.
    const floue = await envoyer('IMG_8790.png');
    expect((await api('POST', `/entreprises/${ent}/messages/${floue}/classee`, associe, { classee: true, raison: 'illisible', note: 'Peux-tu la reprendre ?' })).statut).toBeLessThan(300);
    // Sarra range elle-même la farine et la levure dans leurs achats : elles sont « à vérifier ».
    expect((await api('POST', `/entreprises/${ent}/messages/${farine}/achat`, sarra, { achat: 'p-0914', libelle: 'FA-0914 · Minoterie du Cap Bon' })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/messages/${levure}/achat`, sarra, { achat: 'p-0913', libelle: 'FA-0913 · Levures du Sahel' })).statut).toBe(200);
    // Ce que SkanFact a lu (le test ne paie pas l'appel au service de lecture).
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try {
      const lire = (m: string, f: string, n: string | null, d: string, t: string, dv: string) => admin.query(`insert into cabinet.lecture (cabinet, entreprise, message, fournisseur, numero, date_piece, total, devise, lu_par)
        values ($1, $2, $3, $4, $5, $6, $7, $8, (select id from socle.utilisateur where lower(email) = lower($9)))`, [cab.id, ent, m, f, n, d, t, dv, courriel]);
      // Les pièces arrivent la veille du jour de l'essai (le 27/10, fixe) : le mois où elles tombent ne dépend pas de
      // l'heure à laquelle l'essai tourne (le 01/11 à Tunis, elles tombaient en octobre).
      await admin.query(`update messagerie.message set ecrit_le = '2026-10-27T18:12:00+01:00' where entreprise = $1`, [ent]);
      await lire(ticket, 'Total Ennasr', null, '2026-09-24', '85.000', 'TND');
      await lire(farine, 'Minoterie du Cap Bon', 'F-2026-0903', '2026-09-03', '1846.199', 'TND');
      // La levure : facturée le 29/08, saisie au 10/09 par Sarra.
      await lire(levure, 'Levures du Sahel', 'LS-7702', '2026-08-29', '406.964', 'TND');
      await lire(matfer, 'Matfer Bourgeat', 'FR-26-118842', '2026-09-20', '2350.00', 'EUR');
    } finally { await admin.end(); }
    return { associe, cab, ent, sarra, ticket, steg, farine, levure, matfer, floue, rim };
  }
  async function ouvrir(jeton: string, cabinet: string, ent: string, tel = false, largeur = 1440) {
    const cx = await navigateur.newContext({ viewport: tel ? { width: 390, height: 844 } : { width: largeur, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(tel ? { isMobile: true, hasTouch: true } : {}) });
    await cx.clock.setFixedTime(LE_28);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/saisie/2026`);
    await p.locator('[data-cp-mois="2026-09"]').waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('[data-cp-mois="2026-09"]').click();
    await p.locator('#sx-rang').waitFor({ timeout: 20_000 });
    return { p, erreurs };
  }
  const puce = (p: Page, texte: string) => p.locator('[data-sx-k]').filter({ hasText: texte });
  const fiche = (p: Page) => p.locator('#sx-fiche');

  it('septembre, pièce par pièce : vérifier, saisir payée par carte, joindre, le mauvais mois, les euros, le mois vide', async () => {
    const { associe, cab, ent, ticket, steg, farine } = await laBoulangerie();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    // La bande : six pièces, chacune dit ce qu'elle demande (la photo illisible comprise).
    expect(await p.locator('#sx-rang').innerText()).toBe('Pièce 1 sur 6');
    const titres = (await p.locator('[data-sx-k]').evaluateAll((l) => l.map((b) => b.getAttribute('title') ?? ''))).sort();
    expect(titres).toEqual(['IMG_8790.png · illisible', 'Levures du Sahel · à reclasser', 'Matfer Bourgeat · en devises', 'Minoterie du Cap Bon · à vérifier', 'Total Ennasr · à saisir', 'facture-electricite-septembre.png · déjà saisie ?'].sort());
    // (S7) La photo illisible : redemandée, « Relancer Sarra » ; rien ne s'en saisit.
    await puce(p, 'IMG_8790').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/Redemandée à Sarra Marquée illisible par .* et redemandée à Sarra le \d\d\/\d\d\. Rien ne s'en saisit/);
    expect(await p.locator('#sx-relancer').innerText()).toMatch(/^Relancer Sarra/);
    await p.locator('#sx-relancer').click();
    await expect.poll(() => p.locator('#pc-redem').inputValue().catch(() => '')).toMatch(/^Bonjour Sarra, la pièce « IMG_8790\.png »/);
    await p.locator('#pc-redem-non').click();
    // « Elle se lit : la saisir » : pas encore lue, la fiche propose « Lire la pièce » ; lue, elle repart de ce qu'elle dit.
    await p.locator('#sx-lisible').click();
    await expect.poll(() => p.locator('#sx-lire').innerText().catch(() => '')).toBe('Lire la pièce');
    // (1.215.0) Une fiche déjà touchée prend quand même ce que l'IA a lu (avant, la lecture ne se voyait nulle part).
    await p.locator('#sx-four').fill('Un fournisseur tapé avant');
    expect(await boutonTenu(p.locator('#sx-lire'), (b) => b.click())).toBe(true);   // la fiche attend la fin du clic pour se redessiner
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#sx-four').inputValue().catch(() => ''), { timeout: 15_000 }).toBe('Fournitures El Amen');
    expect(net(await p.locator('#sx-ttc').inputValue())).toBe('92,300');
    expect(await p.locator('#sx-date').inputValue()).toBe('22/09/2026');
    // La grille est là, cachée : « Au kilomètre » la montre (1.211.0 : aussi après un geste qui relit les pièces).
    // (1.288.0, rouge GitHub de 27ac55d) Les pièces se relisent après la lecture : sur une machine lente, la grille était
    // encore cachée quand on regardait, et réapparaissait au dessin suivant. Elle doit le rester, une fois tout relu.
    await expect.poll(() => p.locator('.sx-km').isHidden()).toBe(true);
    await p.waitForLoadState('networkidle');
    await p.waitForTimeout(1_500);
    expect(await p.locator('.sx-km').isHidden()).toBe(true);

    // S1 : la farine, saisie par Sarra. Ses contrôles, et la charge « comme ses 2 factures d'avant ».
    await puce(p, 'Minoterie').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/Sarra l'a saisie elle-même/);
    const ck = net(await p.locator('#sx-fiche .sx-ck').innerText());
    expect(ck).toMatch(/Le fournisseur et son compte Minoterie du Cap Bon · 401/);
    expect(ck).toMatch(/La charge, comme ses 2 factures d'avant/);
    expect(ck).toMatch(/Le total lu = le total écrit 1 846,199 DT/);
    expect(ck).toMatch(/Le numéro F-2026-0903 n'est saisi qu'une fois/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-verifier.png') });
    // (S7) « Corriger… » : l'achat de Sarra suit sa pièce ; la demande nomme ce qui reste à regarder, Sarra corrige, l'écriture suit.
    await p.locator('#sx-corriger').click();
    await expect.poll(() => p.locator('#modal-root textarea').first().inputValue().then(net).catch(() => '')).toMatch(/^Bonjour Sarra, sur votre achat FA-0914 \(Minoterie du Cap Bon, 1 846,199 DT, du 03\/09\) : .+Pouvez-vous le corriger dans SkanFact \? L'écriture suivra\.$/);
    await p.keyboard.press('Escape');
    // « Ne plus me faire vérifier » : un réglage de la fiche du dossier, gardé au serveur.
    await p.locator('#sx-conf-oui').click();
    await expect.poll(async () => ((await api('GET', `/cabinets/${cab.id}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { sansVerifier?: string[] } }[])
      .find((f) => f.entreprise === ent)?.contenu.sansVerifier).toEqual(['Minoterie du Cap Bon']);
    await expect.poll(() => puce(p, 'Minoterie').getAttribute('title')).toBe('Minoterie du Cap Bon · de confiance');
    await puce(p, 'Minoterie').click();
    await p.locator('#sx-verifiee').click();
    const raison = async (m: string) => {
      const admin = new pg.Client({ connectionString: inject('pgAdmin') });
      await admin.connect();
      try { return (await admin.query('select classee_raison r, jointe_ecriture j from messagerie.message where id = $1', [m])).rows[0] as { r: string | null; j: string | null }; } finally { await admin.end(); }
    };
    await expect.poll(async () => (await raison(farine)).r, { timeout: 10_000 }).toBe('verifiee');
    await expect.poll(() => p.locator('#sx-rang').innerText()).toMatch(/sur 5$/);
    // (1.324.2) Après le geste, la Saisie se redessine pendant que les documents du dossier se relisent : la grille, posée
    // visible à ce moment-là, se recache quand tout est relu (la preuve « saisie 20 » restait verte la nuit : on ne la
    // regardait qu'après « Lire la pièce »).
    await p.waitForLoadState('networkidle');
    await expect.poll(() => p.locator('.sx-km').isHidden(), { timeout: 5_000 }).toBe(true);

    // S3 : le ticket lu. Fournisseur, date et total « lus » ; sans TVA (un ticket) ; payé par carte le 24/09.
    await puce(p, 'Total Ennasr').click();
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Total Ennasr');
    expect(await p.locator('#sx-date').inputValue()).toBe('24/09/2026');
    expect(net(await p.locator('#sx-ttc').inputValue())).toBe('85,000');
    expect(await p.locator('#sx-tva').inputValue()).toBe('sans');
    expect(net(await fiche(p).innerText())).toMatch(/Payée par carte le 24\/09 « CARTE TOTAL ENNASR 24\/09 85,000 » est sur le relevé BIAT/);
    // La direction valide du même geste ; « Au brouillard » reste à côté. Sans compte, le refus nomme le champ et y met le curseur.
    expect(await p.locator('#sx-ok-valider').innerText()).toMatch(/^Enregistrer et valider/);
    expect(await p.locator('#sx-ok').innerText()).toBe('Au brouillard');
    expect(await p.locator('#sx-qui-valide').count()).toBe(0);
    await p.locator('#sx-ok').click();
    expect(await p.locator('#sx-refus').innerText()).toBe('Le compte de la charge manque : son numéro (6061, 6066…).');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('sx-compte');
    await p.locator('#sx-compte').fill('6066');
    await p.locator('#sx-compte').press('Escape');
    expect(net(await p.locator('#sx-ec-l').innerText())).toMatch(/^6066 .* 85,000 401 Total Ennasr 85,000 401 Règlement du 24\/09 · rapproché 85,000 532 BIAT 85,000$/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-ticket.png') });
    await p.locator('#sx-four').focus();
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toBe('Total Ennasr · 85,000 DT : validée, la pièce jointe, son règlement du 24/09 rapproché.');
    const ecritures = (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[];
    const ac = ecritures.find((e) => e.journal === 'AC' && e.lignes.some((l) => l.compte === '6066'));
    expect(ac?.lignes.map((l) => [l.compte, l.debit, l.credit, l.tiers ?? ''])).toEqual([['6066', '85.000', '0.000', ''], ['401', '0.000', '85.000', 'Total Ennasr']]);
    const bq = ecritures.find((e) => e.journal === 'BQ' && e.date === '2026-09-24');
    expect(bq?.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual([['401', '85.000', '0.000'], ['532', '0.000', '85.000']]);
    // (S7) L'achat et son règlement : validés tous les deux.
    expect([ac?.statut, bq?.statut]).toEqual(['validee', 'validee']);
    expect((await raison(ticket)).j).toBe(ac?.id);
    const R = (await api('GET', `/entreprises/${ent}/compta/releves?annee=2026`, associe)).corps.releves as { lignes: { rapprochement: { ecriture: string } | null }[] }[];
    expect(R[0]?.lignes[0]?.rapprochement?.ecriture).toBeTruthy();

    // La photo STEG : FA-0919 l'attend (sans justificatif) ; « Joindre à FA-0919 ».
    await puce(p, 'STEG').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/Peut-être déjà au livre : FA-0919, sans justificatif/);
    // (1.216.0) La photo n'est pas lue : pas de colonne « à lire sur la pièce » répétée, la fiche le dit une fois.
    expect(net(await p.locator('.sx-cmp').innerText())).toMatch(/Total TTC 186,419/);
    expect(net(await fiche(p).innerText())).toContain('La pièce n\'est pas encore lue');
    await p.locator('#sx-joindre').click();
    const fa0919 = ecritures.find((e) => e.piece === 'FA-0919');
    await expect.poll(async () => (await raison(steg)).j, { timeout: 10_000 }).toBe(fa0919?.id);
    // (S7) Le message dit la TVA que la pièce justifie (164,973 à 13 % : 21,446) et ce qui attend encore.
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 10_000 }).toMatch(/^La photo est jointe à FA-0919 · 21,446 DT de TVA justifiée · 3 pièces attendent\./);

    // S2 : la levure, facturée le 29/08 et saisie au 10/09. L'effet sur la TVA des deux mois, avant le geste.
    await puce(p, 'Levures').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/La facture est du 29\/08, l'écriture du 10\/09/);
    const mv = net(await p.locator('.sx-mv').innerText());
    expect(mv).toMatch(/^Septembre TVA déductible ([\d ]+,\d{3}) → ([\d ]+,\d{3}) .* Août TVA déductible ([\d ]+,\d{3}) → ([\d ]+,\d{3})/);
    const [, s1, s2, a1, a2] = mv.match(/^Septembre TVA déductible ([\d ]+,\d{3}) → ([\d ]+,\d{3}) .* Août TVA déductible ([\d ]+,\d{3}) → ([\d ]+,\d{3})/) ?? [];
    const millimes = (t?: string) => Math.round(Number(String(t).replace(/ /g, '').replace(',', '.')) * 1000);
    // La TVA de la levure (380,340 à 7 % : 26,624) quitte septembre et arrive en août, au millime.
    expect(millimes(s1) - millimes(s2)).toBe(26_624);
    expect(millimes(a2) - millimes(a1)).toBe(26_624);
    expect(net(await fiche(p).innerText())).toMatch(/FA-0913 suit l'achat de Sarra elle ne se change pas dans les livres/);
    // (S7) La TVA à payer des deux mois bouge du même montant ; le dépôt d'août est dit (passé le 28/09, À VÉRIFIER).
    const aPayer = async (id: string) => (net(await p.locator(id).innerText()).match(/TVA à payer (?:crédit )?([\d ]+,\d{3}) → (?:crédit )?([\d ]+,\d{3})/) ?? []).slice(1);
    const [pe1, pe2] = await aPayer('#sx-mv-payer-e'), [pp1, pp2] = await aPayer('#sx-mv-payer-p');
    expect(Math.abs(millimes(pe2) - millimes(pe1))).toBe(26_624);
    expect(Math.abs(millimes(pp1) - millimes(pp2))).toBe(26_624);
    expect(net(await p.locator('#sx-mv-depot').innerText())).toBe('Août devait se déposer le 28/09');
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-mois.png') });
    await p.locator('#sx-demander-date').click();
    await expect.poll(() => p.locator('#modal-root textarea').inputValue().catch(() => '')).toMatch(/^Bonjour Sarra, votre achat FA-0913 \(Levures du Sahel, 406,964 DT\) est daté du 10\/09, mais la facture est du 29\/08\./);
    // (1.220.0, l'épreuve d'un mois) Envoyée, la demande passe à la pièce suivante ; revenue sur la pièce, elle dit qu'elle
    // attend Sarra et n'a plus de geste principal : un Entrée ne renvoie pas la même demande.
    // L'horloge de ce navigateur est au 28/10 ; celle du serveur, au jour du test : « sans date » ne dépend d'aucune des deux.
    await p.locator('#dm-pour button[data-j=""]').click();
    await p.locator('#modal-root').getByRole('button', { name: 'Envoyer la demande' }).click();
    await expect.poll(() => fiche(p).innerText().then(net)).not.toMatch(/FA-0913/);
    await puce(p, 'Levures').click();
    await expect.poll(() => p.locator('#sx-date-demandee').innerText().then(net).catch(() => '')).toMatch(/^Demandée à Sarra le \d\d\/\d\d : elle corrige la date dans SkanFact, l'écriture suit\. FA-0913 reste au brouillard d'ici là\.$/);
    expect(await fiche(p).locator('.btn-primary').count()).toBe(0);
    expect(await p.locator('#sx-demander-date').innerText()).toBe('Relancer Sarra');

    // S5 : la facture en euros. Le taux tapé, la contre-valeur en millimes, l'écriture sans TVA (payée à la douane).
    await puce(p, 'Matfer').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/Matfer Bourgeat · facture en euros/);
    expect(net(await p.locator('#sx-mdev-v').innerText())).toBe('2 350,00 EUR');
    await p.locator('#sx-taux').fill('3,3812');
    expect(net(await p.locator('#sx-cv').innerText())).toBe('7 945,820 DT');
    await p.locator('#sx-compte').fill('6063');
    await p.locator('#sx-compte').press('Escape');
    expect(net(await p.locator('#sx-ec-l').innerText())).toMatch(/^6063 .* 7 945,820 401 Matfer Bourgeat 7 945,820$/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-euros.png') });
    // (S7) Au brouillard : le libellé dit le montant en euros mis en forme et le taux.
    await p.locator('#sx-ok').click();
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as (Ecriture & { libelle: string })[])
      .find((e) => e.lignes.some((l) => l.compte === '6063'))?.libelle, { timeout: 15_000 }).toBe('Matfer Bourgeat · FR-26-118842 · 2 350,00 EUR à 3,3812');

    // (S8) Le brouillard de septembre : ce mois seul, qui l'a saisie, et la fenêtre de validation qui liste et vérifie avant.
    await expect.poll(() => p.locator('#sa-brouillard').innerText().then(net)).toMatch(/^Le brouillard de septembre/);
    expect(await p.locator('.sx-bl-t + * th, table.list th').filter({ hasText: /^Par\s*⇅$/ }).count()).toBeGreaterThan(0);
    // (1.342.0) « Par » nomme le collaborateur qui a saisi (le serveur rend saisiePar), plus « le cabinet » pour tous.
    expect(await p.locator('tr.br-ligne').filter({ hasText: 'Matfer' }).locator('.sx-par').getAttribute('title')).toBe('Leïla Jlassi');
    await p.locator('.sx-bl-t [data-lot-mois]').click();
    const lot = p.locator('#modal-root .modal').last();
    await expect.poll(() => lot.locator('#lot-liste tr').count()).toBeGreaterThan(0);
    expect(net(await lot.locator('#lot-liste').innerText())).toMatch(/Matfer Bourgeat · FR-26-118842 · 2 350,00 EUR à 3,3812 7 945,820/);
    expect(net(await lot.locator('#lot-verif').innerText())).toMatch(/^(Toutes sont équilibrées ; aucune ne tombe sur un mois déposé\.|Elle est équilibrée et ne tombe pas sur un mois déposé\.)$/);
    expect(await lot.getByRole('button', { name: /^Valider (l'écriture|les \d+ écritures)$/ }).count()).toBe(1);
    // (1.220.0) L'achat dont la date est demandée reste au brouillard, et la fenêtre le dit.
    expect(net(await lot.locator('#lot-demande').innerText())).toBe('FA-0913 reste au brouillard Sa date est demandée à Sarra : validée, elle ne changerait plus de mois.');
    expect(net(await lot.locator('#lot-liste').innerText())).not.toMatch(/Levures/);
    await lot.getByRole('button', { name: 'Annuler', exact: true }).click();

    // (S9) « Au kilomètre », le journal du mois : une pièce par ligne, sa charge et sa TVA dessous, le justificatif ; la ligne
    // en cours : le fournisseur et le TTC suffisent, la charge et la TVA reprennent sa dernière pièce.
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    expect(net(await p.locator('#sx-jm .sx-jm-l').innerText())).toMatch(/30 FA-0919 401 STEG 186,419 606 .* 164,973 4366 TVA déductible 13 % 21,446/);
    // (1.215.0, la maquette) Débit et crédit, la pièce de la ligne à droite, la grille au clavier derrière « Une écriture à la main ».
    expect(await p.locator('.sx-jm-g #sx-km-d').count()).toBe(1);
    expect(await p.locator('.sx-km').isHidden()).toBe(true);
    // FA-0919 a reçu la photo STEG plus haut : elle porte son justificatif.
    expect(await p.locator('tr.sx-jm-e', { hasText: 'FA-0919' }).locator('.sx-jm-j').count()).toBe(1);
    expect(await p.locator('#sx-jm-refus').isHidden()).toBe(true);
    await p.locator('#sx-jm-jour').fill('26');
    await p.locator('#sx-jm-four').fill('Total Ennasr');
    await p.locator('#sx-jm-ttc').fill('70,000');
    await expect.poll(() => p.locator('#sx-jm-prop').innerText().then(net)).toMatch(/^6066 .* 70,000 · sans TVA · 401 70,000/);
    await p.locator('#sx-jm-ttc').press('Enter');
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toBe('Total Ennasr · 70,000 DT : au brouillard.');
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[])
      .find((e) => e.date === '2026-09-26')?.lignes.map((l) => [l.compte, l.debit, l.credit]), { timeout: 15_000 }).toEqual([['6066', '70.000', '0.000'], ['401', '0.000', '70.000']]);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sx-jm-four');
    expect(net(await p.locator('#sx-jm-bilan').innerText())).toMatch(/pièces · débit = crédit$/);
    // Un fournisseur sans pièce d'avant : rien ne s'invente, la grille le prend.
    await p.locator('#sx-jm-four').fill('Emballages du Sahel');
    await p.locator('#sx-jm-ttc').fill('50,000');
    await expect.poll(() => p.locator('#sx-jm-refus').innerText().then(net).catch(() => '')).toBe('Emballages du Sahel n\'a pas de pièce d\'avant : rien ne se propose. « Ouvrir en lignes » la saisit dans la grille.');
    await p.locator('#sx-jm-lignes').click();
    await expect.poll(() => p.locator('#sa-libelle').inputValue()).toBe('Emballages du Sahel');
    await p.locator('#sa-libelle').fill('');

    // S4 : au kilomètre, le même numéro dans le même journal se dit pendant la frappe.
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sa-piece').waitFor();
    expect(await p.locator('#sa-journal').inputValue()).toBe('AC');
    await p.locator('#sa-piece').fill('FA-0919');
    expect(net(await p.locator('#sa-double').innerText())).toMatch(/^Déjà au livre : AC FA-0919 du 30\/09\/2026/);
    await p.locator('#sa-piece').fill('FA-0999');
    expect(await p.locator('#sa-double').isHidden()).toBe(true);

    // S6 (1.217.0, maquette « savide ») : octobre n'a rien reçu. Une carte au milieu de la page grisée : la phrase, le geste,
    // le mois d'avant ; la grille derrière « Une écriture à la main », le curseur dans la date.
    // La pièce commencée dans la grille la garde visible (rien de commencé ne se cache) : on la vide d'abord.
    await p.locator('#sa-vider').click();
    await p.locator('[data-cp-mois="2026-10"]').click();
    await expect.poll(() => p.locator('#sx-vide').innerText().then(net).catch(() => '')).toMatch(/^Octobre : aucune pièce à saisir pour l'instant.*Ses ventes et sa caisse arrivent seules au livre\./);
    expect(await p.locator('#sx-demander-mois').innerText()).toBe('Demander les pièces d\'octobre à Sarra');
    expect(net(await p.locator('#sx-vide-av').innerText())).toMatch(/^Septembre : \d+ pièces? saisies?/);
    expect(await p.locator('#sa-lignes').isVisible()).toBe(false);
    await p.locator('#sx-vide-main').click();
    await p.locator('#sa-lignes').waitFor({ state: 'visible' });
    expect(await p.evaluate(() => document.activeElement && document.activeElement.id)).toBe('sa-date');
    expect(erreurs).toEqual([]);
  }, 240_000);

  // (1.221.0, l'épreuve d'un mois) Ce que le mois complet, joué au clavier, a trouvé dans la Saisie.
  it('(1.390.396) au kilomètre, le total d\'une pièce enregistrée ne passe pas à la suivante : Entrée avant le total le demande, rien ne s\'enregistre', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    const toast = () => p.locator('#toast').innerText().then(net).catch(() => '');
    const lignes = async (montant: RegExp) => (net(await p.locator('#sx-jm').innerText()).match(montant) || []).length;
    await p.locator('#sx-jm-jour').fill('12');
    await p.locator('#sx-jm-four').fill('Levures du Sahel');
    await p.locator('#sx-jm-ttc').click();
    await p.keyboard.type('107');
    await p.keyboard.press('Enter');
    await expect.poll(toast, { timeout: 15_000 }).toBe('Levures du Sahel · 107,000 DT : au brouillard.');
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sx-jm-four');
    // La suivante, Entrée tapée trop tôt : la case du total est vide, elle se demande. La Minoterie s'enregistrait à 107,000.
    await p.keyboard.type('Minoterie du Cap Bon');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#sx-jm-refus').innerText().then(net).catch(() => '')).toBe('Le total TTC manque : celui de la pièce, en dinars.');
    expect(await p.locator('#sx-jm-ttc').inputValue()).toBe('');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('sx-jm-ttc');
    expect(await lignes(/107,000/g)).toBe(1);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-km-total-suivant.png') });
    // Son total tapé, elle s'enregistre au sien.
    await p.keyboard.type('250,5');
    await p.keyboard.press('Enter');
    await expect.poll(toast, { timeout: 15_000 }).toBe('Minoterie du Cap Bon · 250,500 DT : au brouillard.');
    expect([await lignes(/107,000/g), await lignes(/250,500/g)]).toEqual([1, 1]);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('(1.390.396) au kilomètre, une ligne commencée chez un client ne suit pas chez le suivant', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    // Une pizzeria, le même fournisseur connu : sans quoi Entrée ouvrirait la grille au lieu d'enregistrer.
    const { jeton: anis } = await personne('Anis Gharbi');
    const autre = String((await api('POST', '/entreprises', anis, { raisonSociale: 'Pizzeria du Port' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${autre}/mandat`, anis, { codeCabinet: cab.code })).corps.mandat);
    expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${autre}`, associe, { contenu: { contact: 'Anis', from: '2026-08' }, revision: null })).statut).toBeLessThan(300);
    await api('GET', `/entreprises/${autre}/dossier-v10`, anis);
    expect((await api('POST', `/entreprises/${autre}/dossier-v10`, anis, { changements: [
      { collection: 'suppliers', cle: 's-min', rang: 0, revision: null, contenu: { id: 's-min', name: 'Minoterie du Cap Bon' } },
      { collection: 'purchases', cle: 'p1', rang: 0, revision: null, contenu: { id: 'p1', kind: 'facture', number: 'FA-9001', date: '2026-09-02', supplierId: 's-min', currency: 'DT', category: 'Matières premières', fees: 0, withholdingRate: 0, createdAt: 1, attachments: [],
        lines: [{ id: 'l1', label: 'Farine 00', qty: 1, unitPrice: { '~n': '410.500' }, vatRate: 19, destination: 'charge' }] } },
    ] })).statut).toBe(200);
    // Une pièce reçue de chacun : c'est elle qui offre « Au kilomètre ».
    const f = await api('POST', `/entreprises/${autre}/messages/fichiers`, anis, { cote: 'entreprise', nom: 'facture-farine.png', contenu: PNG });
    const recue = await api('POST', `/entreprises/${autre}/messages`, anis, { cote: 'entreprise', texte: '', fichier: f.corps.id });
    expect(recue.statut).toBe(201);
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try {
      await admin.query(`update messagerie.message set ecrit_le = '2026-10-27T18:12:00+01:00' where entreprise = $1`, [autre]);
      await admin.query(`insert into cabinet.lecture (cabinet, entreprise, message, fournisseur, numero, date_piece, total, devise, lu_par) select cabinet, $1, $2, 'Minoterie du Cap Bon', 'F-77', '2026-09-05', '99.000', 'TND', lu_par from cabinet.lecture where cabinet = $3 limit 1`, [autre, recue.corps.id, cab.id]);
    } finally { await admin.end(); }
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    const cases = () => Promise.all(['jour', 'four', 'ttc'].map((k) => p.locator(`#sx-jm-${k}`).inputValue()));
    const chez = async (dossier: string, nom: string, piece: string) => {
      await p.evaluate((e) => { location.hash = `#/dossier/${e}/comptabilite/saisie/2026`; }, dossier);
      await expect.poll(async () => net(await p.locator('#view').innerText().catch(() => '')), { timeout: 20_000 }).toContain(nom);
      // Le mois choisi reste choisi d'un client à l'autre ; un second clic l'enlèverait.
      const septembre = p.locator('[data-cp-mois="2026-09"]');
      if (await septembre.getAttribute('aria-pressed') !== 'true') await septembre.click();
      await p.locator('[data-sx-mode="km"]').click({ timeout: 15_000 });
      await expect.poll(async () => net(await p.locator('#sx-jm').innerText().catch(() => '')), { timeout: 20_000 }).toContain(piece);
    };
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    await p.locator('#sx-jm-jour').fill('12');
    await p.locator('#sx-jm-four').fill('Minoterie du Cap Bon');
    await p.locator('#sx-jm-ttc').click();
    await p.keyboard.type('107');
    await chez(autre, 'Pizzeria du Port', 'FA-9001');
    expect(await cases()).toEqual(['', '', '']);
    await p.locator('#sx-jm-ttc').click();
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#sx-jm-refus').isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await p.locator('#sx-jm').innerText())).not.toContain('107,000');
    // (1.390.397) Elle ne vit que dans la page : d'ici non plus, une mise à jour ne se recharge pas dessus, et fermer l'onglet demande.
    await p.locator('#sx-jm-four').fill('Minoterie');
    await p.locator('#sx-jm-four').fill('');
    expect(await p.evaluate(async () => [await (window as unknown as { __rechargeable: () => Promise<boolean> }).__rechargeable(), typeof window.onbeforeunload])).toEqual([false, 'function']);
    // Rien n'est perdu : la ligne attend chez son client.
    await chez(ent, 'Boulangerie El Amal', 'FA-0914');
    expect(await cases()).toEqual(['12', 'Minoterie du Cap Bon', '107,000']);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('(1.390.264) saisie depuis « Pièces reçues » : la date proposée est celle lue sur la pièce, pas le jour de son arrivée', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    await p.evaluate((e) => { location.hash = `#/pieces/${encodeURIComponent(e)}`; }, ent);
    const ligne = p.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'ticket-carburant-24-09' });
    await ligne.click({ timeout: 20_000 });
    // Le ticket est arrivé le 27/10 ; SkanFact y a lu le 24/09 : la saisie part du 24/09, et le bandeau le dit.
    await expect.poll(() => p.locator('#pc-geste').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^Saisir/);
    await p.locator('#pc-geste').click();
    await p.locator('#sa-date').waitFor({ timeout: 15_000 });
    expect(await p.locator('#sa-date').inputValue()).toBe('24/09/2026');
    expect(net(await p.locator('.sa-depuis').innerText())).toMatch(/La date proposée est celle que SkanFact a lue sur la facture\./);
    expect(await p.locator('.sa-depuis').innerText()).not.toMatch(/celle de son arrivée/);
    expect(erreurs).toEqual([]);
  });

  it('(revue du 23/12) le mois demandé : « Voir les N au brouillard » arrive aux écritures du mois ; une pièce que personne n\'a lue ne se redemande pas au client', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_28);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    // Du tableau de bord : la case de septembre, puis son bouton.
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/production`);
    const casE = p.locator(`#tb-grille tr[data-tb-id="${ent}"] [data-tb-case="2026-09"]`);
    await casE.waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await casE.click();
    const versBr = p.locator('#tb-fiche [data-tb-ouvrir="saisie"]');
    await expect.poll(() => versBr.innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^Voir les \d+ au brouillard$/);
    await versBr.click();
    // La frise est sur septembre, le brouillard est celui de septembre, et il est à l'écran une fois les pièces lues.
    await expect.poll(() => p.locator('.cp-mo.on').getAttribute('data-cp-mois').catch(() => ''), { timeout: 20_000 }).toBe('2026-09');
    await p.locator('#sx-rang').waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('#sa-brouillard').innerText().then(net)).toMatch(/^Le brouillard de septembre/);
    // Ses trois écritures sont à l'écran, entières (la page est au plus bas, ou leur titre en haut).
    await expect.poll(() => p.locator('.sx-bl tr[data-br]').evaluateAll((l) => l.filter((t) => { const r = t.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }).length), { timeout: 10_000 }).toBe(3);
    expect(await p.evaluate(() => location.hash)).toBe(`#/dossier/${ent}/comptabilite/saisie/2026`);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-voir-brouillard-septembre.png') });
    // La frise garde la main : un autre mois choisi tient, l'adresse ne ramène pas le premier.
    await p.locator('[data-cp-mois="2026-08"]').click();
    await expect.poll(() => p.locator('.cp-mo.on').getAttribute('data-cp-mois')).toBe('2026-08');
    // Août n'a pas de pièce à lui, mais la photo d'électricité, arrivée depuis, n'est lue par personne : on la montre
    // avant de rien redemander à Sarra.
    const vide = p.locator('#sx-vide');
    await expect.poll(() => vide.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Août : 1 pièce attend, son mois n'est pas encore connu .*Regarde-la avant de redemander quoi que ce soit à Sarra\./);
    expect(await vide.locator('.btn-primary').allInnerTexts()).toEqual(['Voir la pièce']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-mois-pieces-devinees.png') });
    await p.locator('#sx-voir-devinees').click();
    await expect.poll(() => p.locator('[data-sx-k][aria-pressed="true"], [data-sx-k].on').first().getAttribute('title').catch(() => ''), { timeout: 10_000 }).toMatch(/^facture-electricite-septembre\.png/);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('(revue du 23/12) au kilomètre, sans souris : le curseur au jour, « levu » puis Tab écrit Levures du Sahel ; deux fournisseurs qui commencent pareil ne se devinent pas', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    // Un second fournisseur en « lev » : le début ne suffit plus à en désigner un.
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-08-05', journal: 'AC', piece: 'LV-1', libelle: 'Achat LV-1 — Levant Papier',
      lignes: [{ compte: '606', debit: '40,000' }, { compte: '401', tiers: 'Levant Papier', credit: '40,000' }] })).statut).toBe(201);
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    // Le mode choisi, le curseur est dans la première case : on tape tout de suite.
    const ici = () => p.evaluate(() => document.activeElement?.id);
    await expect.poll(ici).toBe('sx-jm-jour');
    await p.keyboard.type('12');
    await p.keyboard.press('Tab');
    await p.keyboard.type('L-9');
    await p.keyboard.press('Tab');
    await p.keyboard.type('lev');
    await p.keyboard.press('Tab');
    expect(await p.locator('#sx-jm-four').inputValue()).toBe('lev');
    expect(await ici()).toBe('sx-jm-ttc');
    await p.keyboard.press('Shift+Tab');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('levu');
    // Avant même Tab, la ligne dit qui elle propose.
    await expect.poll(() => p.locator('#sx-jm-prop').innerText().then(net)).toMatch(/^Levures du Sahel : la charge 606\d* .* et la TVA à 7 % se proposent/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-saisie-km-levures.png') });
    await p.keyboard.press('Tab');
    expect(await p.locator('#sx-jm-four').inputValue()).toBe('Levures du Sahel');
    await p.keyboard.type('107');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toBe('Levures du Sahel · 107,000 DT : au brouillard.');
    // La suivante, Entrée dès le nom : le nom se complète, il manque le total, et rien n'ouvre la grille du dessous. Rien ne
    // s'enregistre non plus : le total de Levures (107,000) passait à la ligne neuve, sous une case vide.
    await expect.poll(ici).toBe('sx-jm-four');
    await p.keyboard.type('minot');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#sx-jm-four').inputValue()).toBe('Minoterie du Cap Bon');
    await expect.poll(ici).toBe('sx-jm-ttc');
    expect(net(await p.locator('#sx-jm-refus').innerText())).toBe('Le total TTC manque : celui de la pièce, en dinars.');
    expect((net(await p.locator('#sx-jm').innerText()).match(/107,000/g) || []).length).toBe(1);
    expect(await p.locator('.sx-km').isHidden()).toBe(true);
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('(1.221.0) la photo renvoyée prend la place de l\'illisible ; la facture tapée : le fournisseur complété, la date, le timbre hors de la TVA ; l\'achat comparé à lui-même, pas à son règlement', async () => {
    const { associe, cab, ent, sarra, floue } = await laBoulangerie();
    // Le règlement de la farine porte le même numéro que l'achat (écrit depuis la Banque), en octobre.
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-10-08', journal: 'BQ', piece: 'FA-0914', libelle: 'Règlement de FA-0914',
      lignes: [{ compte: '401', tiers: 'Minoterie du Cap Bon', debit: '1846,199' }, { compte: '532', credit: '1846,199' }] })).statut).toBe(201);
    // Sarra renvoie la photo, en réponse à la demande du cabinet ; elle arrive le 01/11 (en novembre : sans la règle, elle irait en octobre).
    const dem = await api('POST', `/entreprises/${ent}/messages`, associe, { cote: 'cabinet', texte: 'Bonjour Sarra, peux-tu reprendre IMG_8790 ?', demande: 'Une photo lisible de IMG_8790.png' });
    expect(dem.statut).toBe(201);
    const f = await api('POST', `/entreprises/${ent}/messages/fichiers`, sarra, { cote: 'entreprise', nom: 'IMG_8790-bis.png', contenu: PNG });
    const bis = await api('POST', `/entreprises/${ent}/messages`, sarra, { cote: 'entreprise', texte: '', fichier: f.corps.id, repondA: dem.corps.id });
    expect(bis.statut).toBe(201);
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    try { await admin.query(`update messagerie.message set ecrit_le = '2026-11-01T09:00:00+01:00' where id = $1`, [bis.corps.id]); } finally { await admin.end(); }
    expect(floue).toBeTruthy();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    // La photo renvoyée est dans septembre, à saisir ; l'illisible ne demande plus rien.
    await expect.poll(() => puce(p, 'IMG_8790-bis').getAttribute('title').catch(() => '')).toBe('IMG_8790-bis.png · à saisir');
    const titres = await p.locator('[data-sx-k]').evaluateAll((l) => l.map((x) => x.getAttribute('title') ?? ''));
    expect(titres.filter((t) => t.startsWith('IMG_8790'))).toEqual(['IMG_8790-bis.png · à saisir']);
    expect(await p.locator('#sx-rang').innerText()).toMatch(/sur 6$/);
    // La farine se compare à son achat (septembre), pas à son règlement d'octobre : « à vérifier », pas « à reclasser ».
    expect(titres).toContain('Minoterie du Cap Bon · à vérifier');
    // La facture tapée : « Minoterie », Entrée, et le nom connu se complète ; le curseur va sur la date (celle d'arrivée).
    await puce(p, 'IMG_8790-bis').click();
    await p.locator('#sx-four').click();
    await p.keyboard.type('Minoterie');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Minoterie du Cap Bon');
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sx-date');
    await p.keyboard.press('Control+A');
    await p.keyboard.type('11/09/2026');
    await p.keyboard.press('Tab');
    await p.keyboard.type('1199,400');
    await p.keyboard.press('Tab');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('sx-timbre');
    await p.keyboard.type('1');
    await p.keyboard.press('Tab');
    await p.locator('#sx-tva').selectOption('7');
    // Le timbre n'a pas de TVA : 1 199,400 − 1 = 1 198,400, dont 78,400 de TVA à 7 % (et non 78,465 sur le tout).
    await expect.poll(() => p.locator('#sx-ec-l').innerText().then(net)).toMatch(/1 121,000 4366 .*78,400 401 Minoterie du Cap Bon 1 199,400$/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-timbre.png') });
    // Un timbre plus grand que le total se refuse, et le curseur y va.
    await p.locator('#sx-timbre').fill('2000');
    await p.locator('#sx-ok').click();
    expect(await p.locator('#sx-refus').innerText()).toMatch(/^Le timbre dépasse le total/);
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('sx-timbre');
    await p.locator('#sx-timbre').fill('1,000');
    // (02/01/2027) Les pièces reçues se relisent toutes les trente secondes et la fiche se redessine : tombée entre l'appui et le relâché, la relecture remplaçait le bouton, et
    // « Enregistrer et valider » n'écrivait rien, sans un mot (vu une fois sur GitHub). Elle tombe ici à chaque fois, et l'écriture part quand même.
    const valider = p.locator('#sx-ok-valider'), marque = { ancien: true };
    await valider.evaluate((x, m) => { Object.assign(x, m); x.scrollIntoView({ block: 'center' }); }, marque);
    const ou = await valider.boundingBox();
    await p.mouse.move((ou?.x ?? 0) + (ou?.width ?? 0) / 2, (ou?.y ?? 0) + (ou?.height ?? 0) / 2);
    await p.mouse.down();
    await p.evaluate(() => { document.dispatchEvent(new Event('visibilitychange')); });
    await expect.poll(() => valider.evaluate((x) => 'ancien' in x), { timeout: 15_000 }).toBe(false);
    await p.mouse.up();
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[])
      .find((e) => e.date === '2026-09-11' && e.lignes.some((l) => l.compte === '4366'))?.lignes.map((l) => [l.compte, l.debit, l.credit]).sort(), { timeout: 15_000 })
      .toEqual(expect.arrayContaining([['4366', '78.400', '0.000'], ['401', '0.000', '1199.400']]));
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la farine payée net de sa retenue : le détail de la retenue se prépare depuis la pièce, et ne se donne pas pour l\'attestation officielle', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    // Le règlement de la Minoterie : le TTC de la pièce au fournisseur, 27,693 de retenue opérée, le reste à la banque.
    const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-09-08', journal: 'BQ', piece: 'BQ-0908', libelle: 'VIR Minoterie du Cap Bon',
      lignes: [{ compte: '401', tiers: 'Minoterie du Cap Bon', debit: '1846,199' }, { compte: '532', credit: '1818,506' }, { compte: '4352', credit: '27,693' }] });
    expect(r.statut).toBe(201);
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    // (1.215.0, U11) Le brouillard : des lignes droites, un « ⋯ » par ligne (le menu de toutes les listes, sans le mot).
    const bl = p.locator('table.sx-bl tr.br-ligne').first();
    expect(await bl.locator('.sx-bl-plus').innerText()).toBe('⋯');
    expect(await bl.locator('td').first().evaluate((td) => getComputedStyle(td).fontStyle)).toBe('normal');
    await puce(p, 'Minoterie').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/L'attestation de retenue à remettre Sarra a retenu 27,693 DT : Minoterie du Cap Bon attend son attestation, qui s'établit sur TEJ/);
    expect(net(await fiche(p).innerText())).toMatch(/Payée le 08\/09 BQ-0908 · net de sa retenue 1 818,506/);
    await p.locator('#sx-certif').click();
    const f = p.locator('#modal-root .modal').last();
    expect(net(await f.locator('#sx-certif-l').innerText())).toMatch(/Payeur Boulangerie El Amal Bénéficiaire Minoterie du Cap Bon Pièce F-2026-0903 du 03\/09\/2026 Montant de la pièce 1 846,199 DT TTC Retenue 27,693 DT · 1,5 % Réglée le 08\/09\/2026/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-certificat.png') });
    const pdf = await pdfTelecharge(p, () => f.locator('#sx-certif-pdf').click());
    expect(pdf.nom).toBe('Detail-retenue_F-2026-0903.pdf');
    // (1.390.402) L'attestation officielle se fait sur TEJ : ce papier dit ce qu'il est, sans une phrase écrite pour le cabinet.
    expect(pdf.texte).toContain('Détail de la retenue à la source');
    expect(net(pdf.texte)).toContain('Il ne remplace pas l\'attestation officielle de retenue à la source.');
    expect(pdf.texte).not.toMatch(/Certificat|à vérifier/i);
    expect(pdf.texte).toContain('Retenue 27,693');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(1.357.2) un avoir fournisseur au kilomètre : le fournisseur au débit, ce qu\'il reprend au crédit ; les habitudes restent celles des factures', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    // Deux sacs abîmés repris par la Minoterie : 100,000 HT et 19,000 de TVA, le fournisseur au débit.
    const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-09-20', journal: 'AC', piece: 'AV-0920', libelle: 'Avoir Minoterie du Cap Bon',
      lignes: [{ compte: '401', tiers: 'Minoterie du Cap Bon', debit: '119,000' }, { compte: '606', credit: '100,000' }, { compte: '4366', credit: '19,000' }] });
    expect(r.statut).toBe(201);
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    // Il s'affichait « 0,000 » au crédit, sans aucune ligne dessous (seuls les débits y passaient).
    const av = p.locator('tr.sx-jm-e', { hasText: 'AV-0920' });
    expect((await av.locator('td').allInnerTexts()).slice(0, 6).map(net)).toEqual(['20', 'AV-0920', '401', 'Minoterie du Cap Bon · avoir', '119,000', '']);
    const dessous = (i: number) => av.locator(`xpath=following-sibling::tr[${i}]`).locator('td').allInnerTexts().then((t) => t.map(net));
    expect((await dessous(1)).filter((_, k) => [2, 4, 5].includes(k))).toEqual(['606', '', '100,000']);
    expect((await dessous(2)).slice(2, 6)).toEqual(['4366', 'TVA déductible 19 %', '', '19,000']);
    expect(net(await p.locator('#sx-jm-bilan').innerText())).toMatch(/débit = crédit$/);
    // Venu après la farine de septembre, l'avoir ne prend pas la place de sa dernière facture : la Minoterie propose
    // toujours sa charge et sa TVA (un avoir n'a pas de charge au débit : la proposition était vide).
    await p.locator('#sx-jm-jour').fill('25');
    await p.locator('#sx-jm-four').fill('Minoterie du Cap Bon');
    await p.locator('#sx-jm-ttc').fill('119,000');
    await expect.poll(() => p.locator('#sx-jm-prop').innerText().then(net)).toMatch(/^6\d* .* 100,000 · TVA 19 % 19,000 · 401 119,000/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  // (1.390.10, issue 6, CAB-6) Une quatrième décimale tapée : la case montre le millime, et une note reste SOUS la grille
  // tant que la case n'est pas retouchée — pareil « Au kilomètre » et « Une écriture à la main » (au kilomètre, rien ne
  // le disait ; à la main, un message passager à coche verte le présentait comme une réussite).
  it('(1.390.278) la pièce lue contre la saisie : un total ou un fournisseur qui ne correspond pas se dit avant d\'écrire, dans la fiche et dans la grille', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const ecrituresAC = async () => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[]).filter((e) => e.journal === 'AC' && e.lignes.some((l) => l.compte === '6066'));
    // La grille, depuis Pièces reçues : le ticket lu (Total Ennasr, 85,000) saisi au nom d'un autre fournisseur. « Corriger » n'écrit rien.
    const { p: q, erreurs: e2 } = await ouvrir(associe, cab.id, ent);
    await q.evaluate((x) => { location.hash = `#/pieces/${encodeURIComponent(x)}`; }, ent);
    await q.locator('#page-pieces .pc-r[data-piece]').filter({ hasText: 'ticket-carburant-24-09' }).click({ timeout: 20_000 });
    await expect.poll(() => q.locator('#pc-geste').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^Saisir/);
    await q.locator('#pc-geste').click();
    await q.locator('#sa-date').waitFor({ timeout: 15_000 });
    await q.locator('#sa-libelle').fill('Carburant Shell');
    await q.locator('#sa-piece').fill('T-24');
    await q.locator('#sa-lignes input[data-k="compte"]').nth(0).fill('6066');
    await q.locator('#sa-lignes input[data-k="debit"]').nth(0).fill('85,000');
    await q.locator('#sa-lignes input[data-k="compte"]').nth(1).fill('532');
    await q.locator('#sa-lignes input[data-k="credit"]').nth(1).fill('85,000');
    await q.locator('#sa-lignes input[data-k="credit"]').nth(1).press('Tab');
    await q.locator('#sa-ok').click();
    const fen2 = q.locator('#modal-root .modal').last();
    await expect.poll(() => fen2.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/le fournisseur : la pièce dit Total Ennasr, l'écriture ne le nomme pas/);
    expect(net(await fen2.innerText())).not.toMatch(/le total/);
    await fen2.getByRole('button', { name: 'Corriger', exact: true }).click();
    expect(await q.evaluate(() => document.activeElement?.id)).toBe('sa-libelle');
    expect(await ecrituresAC()).toEqual([]);
    expect(e2).toEqual([]);
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    // La fiche, face au ticket lu (Total Ennasr, 85,000) : 58,000 tapé par erreur.
    await puce(p, 'Total Ennasr').click();
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Total Ennasr');
    await p.locator('#sx-compte').fill('6066');
    await p.locator('#sx-compte').press('Escape');
    await p.locator('#sx-ttc').fill('58,000');
    await p.locator('#sx-ttc').press('Tab');
    // Tapé à la main, le total ne se dit plus « lu ».
    expect(net(await p.locator('#sx-ttc').locator('xpath=ancestor::*[contains(@class,"sx-fi-r")][1]').locator('.sx-src').innerText())).toBe('');
    await p.locator('#sx-ok').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(() => fen.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^La pièce dit autre chose Ce que SkanFact a lu sur .* ne correspond pas à cette écriture : le total : la pièce dit 85,000 DT, l'écriture 58,000 DT La lecture peut se tromper/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-ecart-lu.png') });
    await fen.getByRole('button', { name: 'Corriger', exact: true }).click();
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('sx-ttc');
    expect(await ecrituresAC()).toEqual([]);
    // Juste : rien ne se demande, l'achat s'écrit.
    await p.locator('#sx-ttc').fill('85,000');
    await p.locator('#sx-ttc').press('Tab');
    await p.locator('#sx-ok').click();
    await expect.poll(async () => (await ecrituresAC()).length, { timeout: 15_000 }).toBe(1);
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    expect(erreurs).toEqual([]);

  }, 180_000);

  it('(1.390.385) deux Entrée de suite n\'écrivent qu\'un achat ; la même facture, sous un nom écrit autrement, se demande avant', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    // Deux achats importés de l'ancien logiciel, sans leur pièce : la même maison, écrite comme au registre.
    const importer = async (date: string, piece: string, libelle: string, tiers: string, ttc: string) => expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal: 'AC', piece, libelle,
      lignes: [{ compte: '601', debit: ttc }, { compte: '401', tiers, credit: ttc }] })).statut).toBe(201);
    await importer('2026-09-12', 'AC-0077', 'Facture MC-410 farine', 'MINOTERIE DU CAP BON SUARL', '595,000');
    await importer('2026-09-24', 'AC-0088', 'Carburant', 'TOTAL ENNASR SARL', '85,000');
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    const achats = async (test: (e: Ecriture) => boolean) => ((await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, associe)).corps.ecritures as Ecriture[]).filter((e) => e.journal === 'AC' && test(e)).length;
    const fenetre = p.locator('#modal-root .modal').last();

    // La photo du ticket : même maison, même total, même jour qu'un achat importé. « Peut-être », et le vert ne joint pas d'office.
    await expect.poll(() => puce(p, 'Total Ennasr').getAttribute('title')).toBe('Total Ennasr · déjà saisie ?');
    await puce(p, 'Total Ennasr').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/Peut-être déjà au livre : AC-0088, sans justificatif Cet achat du 24\/09 est au livre, au brouillard, saisi ou importé au cabinet, sans sa pièce\./);
    expect(await p.locator('#sx-joindre').getAttribute('class')).not.toMatch(/btn-primary/);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-385-ressemble.png') });

    // Au kilomètre : deux Entrée pendant que l'écriture part (le réseau est lent), un seul achat.
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    await p.route('**/compta/ecritures', async (r) => { if (r.request().method() === 'POST') await new Promise((ok) => setTimeout(ok, 1_200)); await r.continue(); });
    const taper = async (jour: string, piece: string, four: string, ttc: string) => {
      await p.locator('#sx-jm-jour').fill(jour);
      await p.locator('#sx-jm-piece').fill(piece);
      await p.locator('#sx-jm-four').fill(four);
      await p.locator('#sx-jm-ttc').fill(ttc);
      await expect.poll(() => p.locator('#sx-jm-prop').innerText().then(net)).toContain(`401 ${ttc}`);
    };
    await taper('11', 'MC-411', 'Minoterie du Cap Bon', '119,000');
    await p.locator('#sx-jm-ttc').press('Enter');
    await p.waitForTimeout(150);
    await p.locator('#sx-jm-ttc').press('Enter');
    await expect.poll(() => achats((e) => e.piece === 'MC-411'), { timeout: 15_000 }).toBe(1);
    await p.waitForTimeout(2_000);
    expect(await achats((e) => e.piece === 'MC-411')).toBe(1);

    // MC-410 est au livre sous « MINOTERIE DU CAP BON SUARL » : la question se pose avant d'écrire, et « Annuler » n'écrit rien.
    await taper('12', 'MC-410', 'Minoterie du Cap Bon', '595,000');
    await p.locator('#sx-jm-ttc').press('Enter');
    await expect.poll(() => fenetre.innerText().then(net).catch(() => '')).toMatch(/^Déjà au livre \? AC-0077 de MINOTERIE DU CAP BON SUARL, du 12\/09\/2026, 595,000 DT, porte déjà le numéro MC-410\. L'écrire encore compterait la facture et sa TVA deux fois\./);
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-385-deja.png') });
    await fenetre.getByRole('button', { name: 'Annuler', exact: true }).click();
    await p.waitForTimeout(1_500);
    expect(await achats((e) => e.lignes.some((l) => l.credit === '595.000'))).toBe(1);
    // Une autre facture de la même maison ne demande rien.
    await taper('14', 'MC-412', 'Minoterie du Cap Bon', '238,000');
    await p.locator('#sx-jm-ttc').press('Enter');
    await expect.poll(() => achats((e) => e.piece === 'MC-412'), { timeout: 15_000 }).toBe(1);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('quatre décimales tapées : l\'arrondi au millime se dit sous la grille, dans les deux saisies', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent);
    await p.locator('[data-sx-mode="km"]').click();
    await p.locator('#sx-jm').waitFor();
    const ttc = p.locator('#sx-jm-ttc');
    await ttc.click(); await p.keyboard.type('100,5555'); await p.keyboard.press('Tab');
    expect(await ttc.inputValue()).toBe('100,556');
    await expect.poll(() => p.locator('#sx-jm-arrondi').isVisible()).toBe(true);
    expect(net(await p.locator('#sx-jm-arrondi').innerText())).toBe('Tapé « 100,5555 » : le livre compte au millime, la pièce portera 100,556.');
    expect(await ttc.evaluate((e) => e.classList.contains('sa-arrondi'))).toBe(true);
    expect(net(await p.locator('#toast').innerText().catch(() => ''))).not.toMatch(/millime/);
    // Retouchée sans quatrième décimale, la case efface sa note.
    await ttc.click(); await p.keyboard.press('Control+A'); await p.keyboard.type('100,5'); await p.keyboard.press('Tab');
    expect(await ttc.inputValue()).toBe('100,500');
    await expect.poll(() => p.locator('#sx-jm-arrondi').isVisible()).toBe(false);
    // À la main : la même note, sous la grille.
    await p.locator('#sx-jm-main').click();
    await p.locator('#sa-lignes').waitFor({ state: 'visible' });
    const debit = p.locator('#sa-lignes input[data-k="debit"]').first();
    await debit.click(); await p.keyboard.type('100,5555'); await p.keyboard.press('Tab');
    expect(await debit.inputValue()).toBe('100,556');
    await expect.poll(() => p.locator('#sa-arrondi').isVisible()).toBe(true);
    expect(net(await p.locator('#sa-arrondi').innerText())).toBe('Tapé « 100,5555 » : le livre compte au millime, la pièce portera 100,556.');
    expect(net(await p.locator('#toast').innerText().catch(() => ''))).not.toMatch(/millime/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('Rim, en saisie : elle enregistre au brouillard, la direction valide et vérifie', async () => {
    const { rim, cab, ent } = await laBoulangerie(true);
    const { p, erreurs } = await ouvrir(rim, cab.id, ent);
    await puce(p, 'Total Ennasr').click();
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Total Ennasr');
    expect(await p.locator('#sx-ok-valider').count()).toBe(0);
    expect(await p.locator('#sx-ok').innerText()).toMatch(/^Enregistrer au brouillard/);
    expect(await p.locator('#sx-qui-valide').innerText()).toBe('Leïla valide le brouillard');
    await puce(p, 'Minoterie').click();
    await expect.poll(() => p.locator('#sx-qui-verifie').innerText().catch(() => '')).toBe('Leïla la vérifie');
    expect(await p.locator('#sx-verifiee').count()).toBe(0);
    await puce(p, 'IMG_8790').click();
    await expect.poll(() => fiche(p).innerText().then(net)).toMatch(/Leïla relance Sarra/);
    expect(await p.locator('#sx-relancer').count()).toBe(0);
    // (S8) Le brouillard du mois : la saisie n'a pas de bouton pour valider ; la page dit qui le fait.
    await expect.poll(() => p.locator('#sx-qui-lot').innerText().catch(() => '')).toMatch(/^Leïla (les|la) valide$/);
    expect(await p.locator('[data-lot-mois], .sa-lot button').count()).toBe(0);
    // (issue 6, CAB-9) La déclaration du mois : Rim la lit. La page ne lui propose pas « Déclarer et clôturer » (la barre
    // l'ôtait déjà) ; ouverte par son adresse, elle dit AVANT le clic à qui reviennent ses quatre gestes, sans vert.
    expect(await p.locator('#c-groupes [data-groupe="cloturer"]').count()).toBe(0);
    await p.evaluate((e) => { location.hash = `#/dossier/${e}/comptabilite/declaration/2026`; }, ent);
    const suite = p.locator('#dc-suite');
    await expect.poll(() => suite.locator('.dc-motif').innerText().catch(() => ''), { timeout: 20_000 })
      .toBe('Ton rôle sur ce dossier (Saisie) te laisse lire la déclaration. Leïla la prépare, en écrit l\'écriture, la marque déposée puis payée.');
    expect(await suite.locator('.btn-primary').count()).toBe(0);
    expect(net(await suite.locator('#dc-brouillard-avant').innerText().catch(() => ''))).not.toMatch(/valide-(les|la) d'abord/);
    for (const id of ['#dc-preparer', '#dc-ecriture', '#dc-deposee', '#dc-payee']) {
      expect(await suite.locator(id).isDisabled(), id).toBe(true);
      expect(await suite.locator(id).getAttribute('title'), id).toBe('Leïla le fait : ton rôle sur ce dossier te laisse lire la déclaration.');
    }
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('au téléphone : la pièce puis sa fiche, sur toute la largeur, sans rien qui déborde', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent, true);
    await puce(p, 'Total Ennasr').evaluate((b: HTMLElement) => b.click());
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Total Ennasr');
    // La page posée : sur une machine occupée, la mesure tombait pendant que la pièce et sa fiche se dessinaient.
    await expect.poll(() => p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    // La pièce et sa fiche se mesurent d'un seul coup, la page posée : deux mesures séparées pouvaient lire la pièce après
    // qu'elle a grandi (son image arrivée) et la fiche avant qu'elle soit descendue (rouge GitHub de 1.323.0).
    await expect.poll(() => p.evaluate(() => {
      const dv = document.querySelector('.sx-dv')?.getBoundingClientRect();
      const fi = document.querySelector('#sx-fiche')?.getBoundingClientRect();
      return !!dv && !!fi && dv.height > 0 && fi.top > dv.bottom - 1;
    })).toBe(true);
    // Au pixel près : le téléphone de GitHub mesurait 43,9998 pour une case posée à 44 (rouge de 1.328.0).
    for (const b of await p.locator('#sx-fiche .sx-gestes .btn').all()) expect(Math.round((await b.boundingBox())?.height ?? 0)).toBeGreaterThanOrEqual(44);
    await p.locator('#sx-fiche').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'saisie-piece-tel.png') });
    // (1.214.0) Les douze mois tiennent sur une rangée qui défile, ouverte sur septembre (ils prenaient trois rangées).
    const frise = await p.locator('.cp-an').evaluate((e) => ({ h: e.getBoundingClientRect().height, defile: e.scrollWidth > e.clientWidth }));
    expect(frise.h).toBeLessThan(80);
    expect(frise.defile).toBe(true);
    // Rouverte, sans un clic (un clic fait défiler la frise de lui-même) : elle s'ouvre sur le mois choisi, en retard ou à
    // déposer, pas sur janvier.
    // (1.317.1) Rouverte par son adresse, pas rechargée : « Recharger » peut rendre à la frise la place où le clic de
    // septembre l'avait laissée, et la preuve restait verte sur GitHub, le code du défilement retiré. Et la frise défile
    // bel et bien quand on la regarde (sur une rangée qui ne déborde pas, tout mois est « visible »).
    const adresse = p.url();
    await p.goto('about:blank');
    await p.goto(adresse);
    await p.locator('.cp-an').waitFor({ timeout: 25_000 });
    await expect.poll(() => p.locator('.cp-an').evaluate((e) => {
      if (e.scrollWidth <= e.clientWidth + 4) return false;
      const m = e.querySelector('.cp-mo.on') || e.querySelector('.cp-mo.rouge') || e.querySelector('.cp-mo.ambre'); if (!m) return false;
      const a = e.getBoundingClientRect(), b = m.getBoundingClientRect();
      return b.left >= a.left - 1 && b.right <= a.right + 1;
    }), { timeout: 10_000 }).toBe(true);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('à 1 024 pixels : la pièce reste face à sa fiche, et rien ne se coupe', async () => {
    const { associe, cab, ent } = await laBoulangerie();
    const { p, erreurs } = await ouvrir(associe, cab.id, ent, false, 1024);
    await puce(p, 'Total Ennasr').click();
    await expect.poll(() => p.locator('#sx-four').inputValue()).toBe('Total Ennasr');
    const [dv, fi] = await Promise.all([p.locator('.sx-dv').boundingBox(), p.locator('#sx-fiche').boundingBox()]);
    expect((fi?.x ?? 0)).toBeGreaterThan((dv?.x ?? 0) + (dv?.width ?? 0) - 1);
    // L'état d'un mois se lit entier (« en retard » devenait « en ret… »).
    expect(await p.locator('.cp-mo small').evaluateAll((l) => l.filter((e) => e.scrollWidth > e.clientWidth + 1).length)).toBe(0);
    // (1.215.0, la maquette) « Face à la pièce · Au kilomètre » sous la bande des pièces, à gauche ; la bande tient sur une ligne.
    const [n, mode, pil] = await Promise.all([p.locator('#sx-rang').boundingBox(), p.locator('.sx-mode').boundingBox(), p.locator('.sx-p').boundingBox()]);
    expect((mode?.y ?? 0)).toBeGreaterThan((n?.y ?? 0) + 20);
    expect(Math.abs((pil?.y ?? 0) - (n?.y ?? 0))).toBeLessThan(12);
    expect((mode?.x ?? 999)).toBeLessThan((n?.x ?? 0) + 60);
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1)).toBe(true);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
