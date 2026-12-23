// Le tiroir, à l'écran (1.390.369 ; docs/caisse.md, « Le tiroir »). Sami, le caissier, paie le café du tiroir avec le code de
// Nadia présente, change un billet (le tiroir s'ouvre, le Z le dira), lit le relevé en cours de journée, retrouve un ticket
// par son article, puis fait le Z : il tombe juste et nomme chaque geste.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le tiroir de la caisse, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-tiroir-'));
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
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  const annee = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4);
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
  const ouvrir = async (jeton: string, ent: string) => {
    // Le navigateur d'un commerçant est à l'heure de Tunis, comme le serveur : entre 23 h et minuit (UTC), un navigateur
    // à l'heure UTC daterait la caisse de la veille (CI rouge du 01/10/2026 sur 6bf2b1b).
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    // L'application de bureau, avec un tiroir branché : on compte ses ouvertures.
    await cx.addInitScript(() => { const w = window as unknown as { __tiroir: number; skanfactBureau: unknown }; w.__tiroir = 0;
      w.skanfactBureau = { imprimante: async () => ({ branchement: 'reseau', hote: '192.0.2.1', port: 9100 }), imprimerTicket: async () => ({ ok: true }), ouvrirTiroir: async () => { w.__tiroir += 1; return { ok: true }; } }; });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    // L'état de la caisse, lu au serveur, se dit dans la barre du haut.
    await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    return { cx, p, erreurs };
  };

  it('le café payé du tiroir, une ouverture sans vente, le relevé, un ticket retrouvé, et le Z qui tombe juste', async () => {
    const email = `nadia-tiroir-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
    ] })).statut).toBe(200);
    const emailSami = `sami-tiroir-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const sami = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami, { jeton: inv })).statut).toBe(200);

    expect((await api('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia, { code: '1357' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrir(sami, ent);
    const toast = async () => net(await p.locator('#toast').innerText().catch(() => ''));
    const menu = async (geste: string) => { await p.locator('#cs-menu-bouton').click(); await p.locator(geste).click(); };
    const ouvertures = () => p.evaluate(() => (window as unknown as { __tiroir: number }).__tiroir);
    // Caisse fermée : ces gestes ne se proposent pas.
    await p.locator('#cs-menu-bouton').click();
    expect(await p.locator('#cs-tiroir-argent, #cs-tiroir-ouvrir, #cs-x').count()).toBe(0);
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-fond').fill('20');
    await p.locator('#cs-ouvrir').click();
    await expect.poll(async () => net(await p.locator('#cs-ouverte').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    for (let i = 0; i < 3; i++) await p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click();
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-valider').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-001 encaissé`);
    await plusTard(p);

    // Le café : le montant et la raison manquent, l'écran les demande ; un code faux ne note rien.
    await menu('#cs-tiroir-argent');
    await expect.poll(() => p.locator('#modal-root #rd-resp option').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#modal-root #tr-ok').click();
    await expect.poll(toast, { timeout: 5_000 }).toContain('Écris le montant en chiffres');
    await p.locator('#modal-root #tr-montant').fill('2,5');
    await p.locator('#modal-root #tr-motif').fill('Café');
    await p.locator('#modal-root #rd-code').fill('1358');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroir-1-argent.png') });
    // Ce qui entre ne demande pas de code : la place reste, rien ne bouge sous le doigt.
    const hauteur = async () => (await p.locator('#modal-root #tr-ok').boundingBox())?.y;
    const avant = await hauteur();
    await p.locator('#modal-root input[value=monnaie]').check();
    expect(await p.locator('#modal-root #rd-responsable').isVisible()).toBe(false);
    expect(await hauteur()).toBe(avant);
    await p.locator('#modal-root input[value=depense]').check();
    await p.locator('#modal-root #tr-ok').click();
    await expect.poll(async () => net(await p.locator('#modal-root #tr-refus').innerText()), { timeout: 10_000 }).toContain('Ce code de responsable ne correspond pas');
    expect(await ouvertures()).toBe(0);
    await p.locator('#modal-root #rd-code').fill('1357');
    await p.locator('#modal-root #tr-ok').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe('Sortie de 2,500 DT notée : le Z la comptera.');
    await expect.poll(ouvertures, { timeout: 5_000 }).toBe(1);

    // Changer un billet : le tiroir s'ouvre une fois le geste noté.
    await menu('#cs-tiroir-ouvrir');
    await expect.poll(() => p.locator('#modal-root #rd-resp option').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#modal-root #tr-motif').fill('Changer un billet de 50');
    expect(await ouvertures()).toBe(1);
    await p.locator('#modal-root #rd-code').fill('1357');
    await p.locator('#modal-root #tr-ok').click();
    await expect.poll(ouvertures, { timeout: 10_000 }).toBe(2);

    // Le relevé en cours de journée : Sami ne lit pas ce que le tiroir doit contenir ; la caisse reste ouverte.
    await menu('#cs-x');
    await expect.poll(async () => net(await p.locator('#modal-root .modal').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Relevé en cours de journée (X)');
    const releve = net(await p.locator('#modal-root .modal').innerText());
    expect(releve).toContain('Dépense : Café');
    expect(releve).toContain('Tiroir ouvert sans vente : 1 fois.');
    expect(releve).toContain('Les totaux se lisent au Z, une fois le tiroir compté');
    expect(releve).not.toMatch(/doit contenir \d|Écart|comptées|Ventes TTC|Espèces|NaN|undefined/);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroir-2-releve.png') });
    await p.locator('#modal-root #cs-z-ok').click();

    // Le client revient sans son ticket : son article, ou ce qu'il a payé, le retrouve.
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    await p.locator('#cs-cherche').fill('3,852');
    await expect.poll(() => p.locator('[data-trouve]').count(), { timeout: 5_000 }).toBe(1);
    expect(await p.locator('#cs-du-jour').isVisible()).toBe(false);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroir-3-retrouver.png') });
    await p.locator('[data-trouve]').click();
    expect(net(await p.locator('#modal-root h2').first().innerText())).toBe(`Ticket TIC-${annee}-001`);
    await p.locator('#modal-root [data-close]').first().click();
    await p.locator('#cs-cherche').fill('croissant');
    await expect.poll(async () => net(await p.locator('#cs-trouves').innerText()), { timeout: 5_000 }).toContain('Aucun ticket ne correspond');
    await p.locator('#cs-cherche').fill('');
    expect(await p.locator('#cs-du-jour').isVisible()).toBe(true);
    // Au téléphone, la fenêtre du tiroir tient dans l'écran.
    await p.setViewportSize({ width: 390, height: 844 });
    await menu('#cs-tiroir-argent');
    await p.locator('#modal-root #tr-ok').scrollIntoViewIfNeeded();
    expect(await p.evaluate(() => { const m = document.querySelector('#modal-root .modal') as HTMLElement; return m.scrollWidth - m.clientWidth; })).toBeLessThanOrEqual(0);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroir-4-telephone.png') });
    await p.locator('#modal-root [data-close]').first().click();
    await p.setViewportSize({ width: 1440, height: 900 });

    // Le Z : 20 + 3,852 − 2,500 = 21,352.
    await menu('#cs-fermer');
    await p.locator('#cs-tape summary').click();
    await p.locator('#cs-compte').fill('21,352');
    await p.locator('#cs-z').click();
    await expect.poll(async () => net(await p.locator('#modal-root #cs-z-table').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Écart 0,000 DT');
    expect(net(await p.locator('#modal-root #cs-z-table').innerText())).toMatch(/Dépense : Café \(\d\d:\d\d, Sami, accord de Nadia\) − 2,500 DT/);
    expect(net(await p.locator('#modal-root #cs-z-ouvertures').innerText())).toContain('Changer un billet de 50');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroir-5-z.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
