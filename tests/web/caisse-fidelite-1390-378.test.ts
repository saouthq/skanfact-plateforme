// La fidélité à la caisse, à l'écran (1.390.378 ; docs/caisse.md, « La fidélité »). Nadia l'allume ; Sami crée Mouna au comptoir
// avec son téléphone ; elle gagne 125 points, puis paie 20 DT une chemise à 25.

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

describe('la fidélité, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-fid-'));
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

  it('Nadia l\'allume dans les réglages ; Sami crée une cliente au comptoir, elle gagne ses points, puis 5 DT sur la vente suivante', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-fid-${Date.now()}@exemple.tn`;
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

    const na = await ouvrir(nadia, ent);
    let p = na.p;
    const lire = async (sel: string) => net(await p.locator(sel).innerText().catch(() => ''));
    // Éteinte au départ. Nadia l'allume, et garde la règle de départ.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres/caisse`);
    await expect.poll(() => p.locator('[name=fideliteActive]').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    expect(await p.locator('[name=fideliteActive]').isChecked()).toBe(false);
    await p.locator('[name=fideliteActive]').check();
    expect(await Promise.all(['fideliteParDinar', 'fideliteSeuil', 'fideliteValeur'].map((x) => p.locator(`[name=${x}]`).inputValue()))).toEqual(['1', '100', '5,000']);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fidelite-1-reglages.png'), fullPage: true });
    await p.locator('#save-bar #save').click();
    await expect.poll(async () => JSON.stringify((await api('GET', `/entreprises/${ent}/dossier-v10`, nadia)).corps).includes('"fideliteActive":true'), { timeout: 15_000 }).toBe(true);
    expect((await api('GET', `/entreprises/${ent}/caisse/fidelite/personne`, nadia)).corps).toEqual({ actif: true, parDinar: 1, seuil: 100, valeur: 5, solde: 0 });
    await na.cx.close();

    const b = await ouvrir(sami.jeton, ent);
    p = b.p;
    await p.locator('#cs-fond').fill('0'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    const toucher = async (nom: string, fois = 1) => { await p.locator('#cs-familles [data-famille=tout]').click(); for (let i = 0; i < fois; i++) await p.locator('#cs-articles .cs-art', { hasText: nom }).click(); };
    // Mouna n'est pas cliente : son téléphone tapé dans la recherche devient sa fiche.
    await toucher('Chemise', 5);
    await p.locator('#cs-client-bouton').click();
    await p.locator('#cs-cl-q').fill('22 333 444');
    await p.locator('#cs-cl-neuf').click();
    expect(await p.locator('#cs-nc [name=telephone]').inputValue()).toBe('22 333 444');
    await p.locator('#cs-nc [name=nom]').fill('Mouna');
    await p.locator('#cs-nc-ok').click();
    await expect.poll(() => lire('#cs-client-bouton'), { timeout: 10_000 }).toContain('Mouna');
    await expect.poll(() => lire('#cs-fidelite'), { timeout: 10_000 }).toMatch(/^Fidélité i : 0 points?$/);
    await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
    await expect.poll(() => lire('#cs-points'), { timeout: 10_000 }).toBe('+125 points : Mouna a maintenant 125 points');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fidelite-2-gagnes.png') });
    await plusTard(p); await p.locator('#cs-nouvelle').click();

    // La fois d'après : 25 DT, moins 5 pour 100 points. La récompense se retire, puis se reprend.
    await toucher('Chemise');
    await p.locator('#cs-client-bouton').click(); await p.locator('#cs-cl-q').fill('22333444'); await p.locator('[data-client]', { hasText: 'Mouna' }).click();
    await expect.poll(() => lire('#cs-fid-prendre'), { timeout: 10_000 }).toBe('− 5,000 DT pour 100 points');
    await p.locator('#cs-fid-prendre').click();
    expect(await lire('#cs-fidelite')).toMatch(/: 25 points, 100 utilisés − 5,000 DT ×$/);
    expect(await lire('#cs-total')).toBe('20,000 DT');
    expect(await p.locator('#cs-fid-prendre').count()).toBe(0);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fidelite-3-vente.png') });
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fidelite-3-telephone.png') });
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.locator('#cs-fid-retirer').click();
    expect(await lire('#cs-total')).toBe('25,000 DT');
    await p.locator('#cs-fid-prendre').click();
    await p.locator('#cs-encaisser').click();
    expect(await lire('.ct-recap-pied')).toContain('Fidélité, 100 points − 5,000 DT');
    await p.locator('#cs-valider').click();
    // Sans le code d'un responsable, bien que la caisse n'en permette aucune remise. 125 − 100 + 20.
    await expect.poll(() => lire('#cs-points'), { timeout: 10_000 }).toBe('+20 points : Mouna a maintenant 45 points');
    await p.locator('#cs-voir-ticket').click();
    const imprime = p.frameLocator('#modal-root iframe').locator('body');
    await expect.poll(async () => net(await imprime.innerText()), { timeout: 5_000 }).toContain('Fidélité (100 points) − 5,000 DT');
    expect(net(await imprime.innerText())).toContain('Fidélité : +20 points, 45 points au total');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'fidelite-4-ticket.png') });
    await b.cx.close();
    expect([...na.erreurs, ...b.erreurs]).toEqual([]);
  }, 180_000);
});
