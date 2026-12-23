// Une promotion, de sa création à la caisse (1.390.372 ; docs/caisse.md, « Les promotions »). Nadia met le pain en promotion pour
// tout le monde ; Sami, le caissier, voit l'ancien prix barré et vend au nouveau, sans code de responsable ; sa cliente revendeuse
// garde son prix, plus bas.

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

describe('les promotions, à la caisse', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-promo-'));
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
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    // L'état de la caisse, lu au serveur, se dit dans la barre du haut.
    await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    return { cx, p, erreurs };
  };

  it('Nadia met le pain en promotion ; chez Sami la tuile barre l\'ancien prix, le ticket le dit, la revendeuse garde le sien', async () => {
    const email = `nadia-promo-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'clients', cle: 'mouna', rang: 0, revision: null, contenu: { id: 'mouna', name: 'Mouna', categorieTarif: 'Revendeur' } },
      { collection: 'priceLists', cle: 'rev', rang: 0, revision: null, contenu: { id: 'rev', nom: 'Revendeurs', categorie: 'Revendeur', clientIds: [], depuis: '2026-01-01', jusquau: '', lignes: [{ itemId: 'pain', prix: { '~n': '0.8' } }] } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
    ] })).statut).toBe(200);
    const emailSami = `sami-promo-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const sami = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami, { jeton: inv })).statut).toBe(200);

    const { cx, p, erreurs } = await ouvrir(nadia, ent);
    const toast = async () => net(await p.locator('#toast').innerText().catch(() => ''));
    // (1.390.386, S34) « promotion », tapé dans la recherche, y mène ; la page des listes a son bouton, et la liste neuve naît pour
    // tout le monde, au prix TTC.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/listesprix`);
    await p.locator('#lp-promo').waitFor({ timeout: 20_000 });
    await plusTard(p);
    await p.keyboard.press('Control+k');
    await p.locator('#palette-root #pal-q').fill('promotion');
    await expect.poll(async () => net(await p.locator('#palette-root').innerText()), { timeout: 5_000 }).toMatch(/Nouvelle promotion.*Listes de prix et promotions/);
    await p.keyboard.press('Escape');
    await p.locator('#lp-promo').click();
    await p.locator('#lp-head [name=nom]').fill('Semaine du pain');
    expect(await p.locator('#lp-head [name=mode]').inputValue()).toBe('tous');
    expect(await p.locator('#lp-cat').isVisible()).toBe(false);
    expect(await p.locator('#lp-fin-opt').isVisible()).toBe(false);
    // Une liste de revendeurs se tape hors taxe, une promotion TTC : la colonne suit le choix, tant qu'on ne l'a pas réglée soi-même.
    const colonne = async () => net(String(await p.locator('#lp-th-prix').textContent()));
    await p.locator('#lp-head [name=mode]').selectOption('categorie');
    await expect.poll(colonne, { timeout: 5_000 }).toBe('Prix de la liste HT (DT)');
    await p.locator('#lp-head [name=mode]').selectOption('tous');
    await p.locator('#lp-lignes [data-lk=itemId]').first().selectOption('pain');
    // (1.390.386, S34) Le prix d'une promotion se tape TTC : 1,200, qu'aucun hors taxe au millime ne donne à 7 % (1,199 ou 1,201).
    expect(net(String(await p.locator('#lp-th-prix').textContent()))).toBe('Prix de la liste TTC (DT)');
    expect(net(await p.locator('#lp-lignes td[data-lib=Catalogue]').first().innerText())).toBe('1,284 DT');
    await p.locator('#lp-lignes [data-lk=prix]').first().fill('1,2');
    // Sans fin, une promotion deviendrait le prix de tout le monde : la page la demande.
    await p.locator('#save').click();
    await expect.poll(toast, { timeout: 5_000 }).toContain('Une promotion a une fin');
    await p.evaluate(() => { const i = document.querySelector('#lp-head [name=jusquau]') as HTMLInputElement; i.value = '2099-12-31'; i.dispatchEvent(new Event('change', { bubbles: true })); });
    expect(net(await p.locator('#lp-r-noms').innerText())).toContain('Une vente au comptoir comprise');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'promo-1-liste.png') });
    await p.locator('#save').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe('Liste « Semaine du pain » enregistrée : ses prix valent sur les nouvelles lignes des devis et factures de tout le monde, et à la caisse.');
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, nadia)).corps.objets as { collection: string; contenu: Record<string, unknown> }[]).filter((o) => o.collection === 'priceLists' && o.contenu.pourTous === true).length, { timeout: 10_000 }).toBe(1);
    await cx.close();
    expect(erreurs).toEqual([]);

    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, sami, { fond: '20' })).statut).toBe(200);
    const s = await ouvrir(sami, ent);
    const tuile = s.p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' });
    // 1,200 HT à 7 % : 1,284 ; en promotion : le prix TTC tapé, exactement, sur la tuile, la ligne et le total.
    expect([net(await tuile.locator('.cs-art-prix').innerText()), net(await tuile.locator('.cs-art-avant').innerText())]).toEqual(['1,200 DT', '1,284 DT']);
    await tuile.click();
    expect(net(await s.p.locator('.ct-ligne-nom').innerText())).toContain('1,200 DT l\'unité · Semaine du pain, au lieu de 1,284 DT');
    expect(net(await s.p.locator('#cs-total').innerText())).toBe('1,200 DT');
    await s.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'promo-2-caisse.png') });
    // Mouna, revendeuse, a déjà 0,800 : son prix passe avant la promotion.
    await s.p.locator('#cs-client-bouton').click();
    await s.p.locator('#modal-root [data-client=mouna]').click();
    await expect.poll(async () => net(await s.p.locator('#cs-total').innerText()), { timeout: 5_000 }).toBe('0,856 DT');
    await s.p.locator('#cs-client-bouton').click();
    await s.p.locator('#modal-root [data-client=""]').click();
    await s.p.locator('#cs-encaisser').click();
    await s.p.locator('#cs-valider').click();
    // Pas de code de responsable : la promotion n'est pas une remise du caissier.
    await expect.poll(async () => net(await s.p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ticket TIC-\d{4}-001 encaissé/);
    // Le caissier ne trouve pas la page des listes de prix dans son menu.
    expect(await s.p.evaluate(() => document.querySelectorAll('a[href="#/listesprix"]').length)).toBe(0);
    await s.cx.close();
    expect(s.erreurs).toEqual([]);
  }, 180_000);
});
