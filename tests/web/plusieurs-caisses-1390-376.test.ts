// Plusieurs caisses, à l'écran (1.390.376 ; docs/caisse.md, « Plusieurs caisses »). Nadia ajoute la Terrasse ; Sami et elle
// encaissent en même temps, chacun avec sa série et son tiroir ; elle ferme la caisse de Sami depuis son poste.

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

describe('plusieurs caisses, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-multi-'));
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

  it('Nadia ajoute la Terrasse ; Sami et elle encaissent en même temps, chacun sa série et son tiroir ; elle ferme la caisse de Sami d\'ici', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-multi-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
    };
    const n = await inscrire('Nadia', 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', n.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: n.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boutique Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    const compte = (id: string, name: string, kind: string, isDefault: boolean) => ({ collection: 'accounts', cle: id, rang: isDefault ? 1 : 0, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault, statementBalance: null, statementDate: '' } });
    const article = (id: string, label: string, unitPrice: number, rang: number) => ({ collection: 'catalog', cle: id, rang, revision: null, contenu: { id, label, unit: 'u', unitPrice, vatRate: 0 } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      compte('k-caisse', 'Caisse', 'caisse', false), compte('k-banque', 'Banque', 'banque', true), article('chemise', 'Chemise', 25, 0), article('foulard', 'Foulard', 18, 1),
    ] })).statut).toBe(200);
    const sami = await inscrire('Sami', 'Caisse du comptoir');
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: sami.email, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami.jeton, { jeton: inv })).statut).toBe(200);

    const de = (p: Page) => async (sel: string) => net(await p.locator(sel).innerText().catch(() => ''));
    const vendre = async (p: Page, nom: string, numero: string) => {
      await p.locator('#cs-familles [data-famille=tout]').click(); await p.locator('#cs-articles .cs-art', { hasText: nom }).click();
      await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
      await expect.poll(() => de(p)('#cs-rendu-ecran'), { timeout: 10_000 }).toContain(numero);
      await plusTard(p); await p.locator('#cs-nouvelle').click();
    };
    // Une seule caisse : rien ne se nomme. Sami l'ouvre.
    const s1 = await ouvrir(sami.jeton, ent), n1 = await ouvrir(nadia, ent);
    await s1.p.locator('#cs-fond').fill('20'); await s1.p.locator('#cs-ouvrir').click();
    await expect.poll(() => de(s1.p)('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    await vendre(s1.p, 'Chemise', `TIC-${annee}-001`);

    // Nadia ajoute la Terrasse depuis le menu.
    const p = n1.p, lire = de(p);
    await p.reload();
    await expect.poll(() => lire('#cs-ailleurs'), { timeout: 20_000 }).toContain('ouverte sur un autre appareil');
    await plusTard(p);
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-caisses-menu').click();
    await expect.poll(() => lire('#modal-root #cs-les-caisses'), { timeout: 10_000 }).toContain('Caisse 1');
    expect(await lire('#modal-root #cs-caisse-prix')).toMatch(/Essentiel comprend une caisse, Complet en comprend deux ; chacune au-delà s'ajoute à l'abonnement, 120 DT hors taxes par an\./);
    await p.locator('#modal-root #cs-ajouter').click();
    expect(await lire('#modal-root #cs-caisse-refus')).toContain('Donne un nom à la caisse');
    await p.locator('#modal-root [name=nom]').fill('Terrasse');
    await p.locator('#modal-root #cs-ajouter').click();
    await expect.poll(() => lire('#modal-root #cs-les-caisses'), { timeout: 10_000 }).toContain('Terrasse');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'caisses-1-liste.png') });
    await p.locator('#modal-root [data-close]').click();

    // La sienne se propose, celle de Sami est prise. Elle ouvre la Terrasse avec 10 DT apportés.
    await expect.poll(() => lire('#cs-fermee'), { timeout: 10_000 }).toContain('Quelle caisse ouvrir ici ?');
    expect(await p.locator('[data-caisse]').evaluateAll((l) => l.map((b) => [(b as HTMLButtonElement).disabled, b.getAttribute('aria-checked')]))).toEqual([[true, 'false'], [false, 'true']]);
    await p.locator('#cs-fond').fill('10');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'caisses-2-choisir.png') });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'caisses-2-telephone.png') });
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Terrasse, ouverte par Nadia/);
    await vendre(p, 'Foulard', `TIC2-${annee}-001`);
    await vendre(s1.p, 'Foulard', `TIC-${annee}-002`);

    // Le Z de la Terrasse : 10 + 18, rien de Sami.
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click(); await p.locator('#cs-compte').fill('28'); await p.locator('#cs-z').click();
    await expect.poll(() => lire('#modal-root #cs-z-table'), { timeout: 10_000 }).toContain('Écart 0,000 DT');
    expect(await lire('#modal-root h2')).toBe('Z de caisse · Terrasse');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'caisses-3-z.png') });
    await p.locator('#modal-root #cs-z-ok').click();

    // La tablette de Sami ne répond plus : Nadia ferme sa caisse d'ici (20 + 25 + 18).
    await expect.poll(() => p.locator('[data-fermer-caisse]').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('[data-fermer-caisse]').click();
    await p.locator('#cs-revenir-vente').click();
    expect(await lire('#cs-fermee')).toContain('Quelle caisse ouvrir ici ?');
    await p.locator('[data-fermer-caisse]').click();
    await p.locator('#cs-tape summary').click(); await p.locator('#cs-compte').fill('63'); await p.locator('#cs-z').click();
    await expect.poll(() => lire('#modal-root h2'), { timeout: 10_000 }).toBe('Z de caisse · Caisse 1');
    expect(await lire('#modal-root #cs-z-table')).toContain('Écart 0,000 DT');
    await p.locator('#modal-root #cs-z-ok').click();
    await expect.poll(() => p.locator('[data-caisse]:not([disabled])').count(), { timeout: 10_000 }).toBe(2);
    // Chaque tiroir garde son argent, et se propose à la réouverture.
    expect(await lire('.ct-choix-caisses')).toContain('63,000 DT au dernier Z');
    expect(await lire('.ct-choix-caisses')).toContain('28,000 DT au dernier Z');
    await p.locator('[data-caisse]').first().click();
    expect(await lire('#cs-fond-z')).toContain('63,000 DT');
    await p.locator('[data-caisse]').nth(1).click();
    expect(await lire('#cs-fond-z')).toContain('28,000 DT');
    expect(await p.locator('#cs-fond').inputValue()).toBe('28,000');
    // (1.390.386, S18) Le soir, chaque tiroir se dit, nommé, avec ce que SON Z attendait (« devait contenir 0,000 DT »).
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    await expect.poll(() => lire('#cs-tiroir'), { timeout: 10_000 }).toBe('Au Z de « Caisse 1 », le tiroir devait contenir 63,000 DT ; compté : 63,000 DT. Au Z de « Terrasse », le tiroir devait contenir 28,000 DT ; compté : 28,000 DT.');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'caisses-4-tickets.png') });
    await s1.cx.close(); await n1.cx.close();
    expect([...s1.erreurs, ...n1.erreurs]).toEqual([]);
  }, 180_000);
});
