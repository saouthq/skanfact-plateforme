// (1.390.332) Les retours d'écran de Skander, le 17/12/2026 :
//   - au téléphone, la dernière carte touchée d'une liste gardait le gris du survol, case par case (des blocs gris dans la
//     carte), et la carte « Total de la sélection » peignait chaque case de son fond ;
//   - au téléphone, le bandeau « Décembre est clôturé » d'un DEVIS disait « cette facture datée du 16/12 », et son texte
//     tenait sur une colonne d'un mot à côté de « Refaire à la date d'aujourd'hui » ;
//   - Réglages › Équipe : la page restait étroite au milieu d'un grand écran, et les boutons d'une demande d'accès comme
//     la pastille du rôle au-dessus n'étaient pas à droite.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les retours d\'écran du 17/12 : cartes au téléphone, bandeau du mois clôturé, Réglages › Équipe', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-ecran-332-'));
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
  const personne = async (prenom: string) => {
    const email = `${prenom.toLowerCase()}-332-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: `${prenom} Mansour`, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    return { email, jeton };
  };
  const plusTard = async (p: Page) => {
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 }).catch(() => undefined);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const net = (s: string) => s.replace(/\s+/g, ' ').trim();
  const jour = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

  it('au téléphone : le devis d\'un mois clôturé se nomme, son bandeau passe ses boutons dessous ; les cartes ne gardent aucun gris', async () => {
    const sarra = await personne('Sarra');
    const ent = String((await api('POST', '/entreprises-essai', sarra.jeton)).corps.id);
    await api('POST', '/moi/code', sarra.jeton, { methode: 'application' });
    expect((await api('GET', `/entreprises/${ent}/dossier-v10`, sarra.jeton)).statut).toBe(200);
    const client = { id: 'c-jas', name: 'Clinique Les Jasmins' };
    const date = `${jour(-62).slice(0, 7)}-16`;
    const devis = (id: string, numero: string, pu: string) => ({ collection: 'documents', cle: id, rang: 2, revision: null, contenu: { id, type: 'devis', number: numero, status: 'envoyé',
      date, validUntil: date, createdAt: 5, subject: 'Câblage', discountRate: 0, withholdingRate: 0, applyStamp: false, payments: [], clientId: client.id, currency: 'DT',
      lines: [{ label: 'Câble réseau', description: '', qty: 3, unit: 'u', unitPrice: { '~n': pu }, vatRate: 19 }] } });
    const fin = new Date(Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) + 1, 0)).toISOString().slice(0, 10);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, sarra.jeton, { changements: [
      { collection: 'clients', cle: client.id, rang: 20, revision: null, contenu: client },
      devis('d1', 'DEV-2026-019', '12.375'), devis('d2', 'DEV-2026-020', '7.125'),
      { collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: fin },
    ] })).statut).toBe(200);

    const cx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, sarra.jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));

    // 1. Le devis se nomme « ce devis daté du 16/.. », et « Refais-le » ; le texte prend toute la largeur, les boutons dessous.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/d1`);
    await plusTard(p);
    const clos = p.locator('#clos-banner');
    await clos.waitFor({ timeout: 20_000 });
    expect(net(await clos.locator('.txt').innerText())).toMatch(/^\S+ est clôturé : ce devis daté du 16\/\d\d ne se modifie plus Une saisie dans un mois clôturé changerait une TVA déjà déclarée\. Refais-le à la date d'aujourd'hui : rien n'est perdu\.$/);
    const txt = await clos.locator('.txt').boundingBox(), bouton = await clos.locator('#clos-dup').boundingBox(), bandeau = await clos.boundingBox();
    expect(txt && bouton && bandeau).toBeTruthy();
    if (!txt || !bouton || !bandeau) return;
    expect(bouton.y).toBeGreaterThanOrEqual(txt.y + txt.height - 1);
    expect(txt.width).toBeGreaterThan(bandeau.width * 0.7);
    await clos.screenshot({ path: path.join(PHOTOS, 'ecran-332-devis-clos-telephone.png') });

    // 2. La liste des devis en cartes : la carte sous le doigt et la carte du total n'ont aucune case grise.
    await p.evaluate(() => { location.hash = '#/devis'; });
    const table = p.locator('.lf table.list.lf-table[data-cartes="oui"]');
    await table.waitFor({ timeout: 20_000 });
    const carte = table.locator('tbody tr.clickable').first();
    await carte.hover();
    const fondsCases = (sel: string) => p.locator(sel).evaluateAll((tds) => tds.map((td) => getComputedStyle(td).backgroundColor));
    expect(new Set(await fondsCases('.lf table.list.lf-table[data-cartes="oui"] tbody tr.clickable:hover > td'))).toEqual(new Set(['rgba(0, 0, 0, 0)']));
    expect(await table.locator('tfoot').count()).toBe(1);
    expect(new Set(await fondsCases('.lf table.list.lf-table[data-cartes="oui"] tfoot td'))).toEqual(new Set(['rgba(0, 0, 0, 0)']));
    expect(await table.locator('tfoot tr').evaluate((tr) => getComputedStyle(tr).backgroundColor)).not.toBe('rgba(0, 0, 0, 0)');
    await p.screenshot({ path: path.join(PHOTOS, 'ecran-332-devis-cartes.png'), fullPage: true });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('Réglages › Équipe sur un grand écran : la page s\'élargit, pastilles et boutons d\'une demande sont à droite', async () => {
    const nadia = await personne('Nadia');
    const matricule = `${String(1000000 + Math.floor(Math.random() * 8999999))}${'ABCDEFGHJKLMNPQRSTVWXYZ'[Math.floor(Math.random() * 23)]}/A/M/000`;
    const cree = await api('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Librairie du Golfe', matriculeFiscal: matricule });
    const ent = String(cree.corps.id);
    expect(cree.statut, JSON.stringify(cree.corps)).toBe(201);
    const hedi = await personne('Hedi');
    const d = await api('POST', '/demandes-acces', hedi.jeton, { matriculeFiscal: matricule });
    expect(d.statut, JSON.stringify(d.corps)).toBe(201);

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, nadia.jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres`);
    await plusTard(p);
    await p.locator('#set-tabs [data-tab="equipe"]').click();
    const demande = p.locator('#eqp-demandes .eqp-ligne').first();
    await demande.waitFor({ timeout: 20_000 });
    // La page prend la place d'un grand écran (900 px de large la laissaient serrée au milieu).
    const page = await p.locator('.rg-page').first().boundingBox();
    expect(page?.width ?? 0).toBeGreaterThan(1000);
    // Les boutons de la demande finissent au bord droit de la ligne, comme la pastille « Propriétaire » au-dessus.
    const bordDroit = async (ligne: ReturnType<Page['locator']>, quoi: string) => {
      const l = await ligne.boundingBox(), x = await ligne.locator(quoi).last().boundingBox();
      return l && x ? (l.x + l.width) - (x.x + x.width) : 999;
    };
    expect(await bordDroit(demande, '[data-eqp-refuser]')).toBeLessThan(24);
    const moi = p.locator('#eqp-membres .eqp-ligne').first();
    expect(await bordDroit(moi, '.eqp-roles > *')).toBeLessThan(24);
    await p.screenshot({ path: path.join(PHOTOS, 'ecran-332-equipe.png') });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
