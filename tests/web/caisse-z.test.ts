// Le Z imprimé et relu, à l'écran (brique 126 ; docs/caisse.md, Z1 à Z3). Sami a déjà fermé vingt caisses ; il vend un
// pain, ferme la caisse : le Z dit qu'il l'a fermée, s'imprime sur la bande (avec les chiffres figés), puis se relit dans
// « Tickets et bilan du jour », parmi les Z passés, 20 par page (« Plus de Z… » lit la suite).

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

describe('le Z imprimé et relu, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-z-'));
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

  it('Sami ferme la caisse : le Z dit qu\'il l\'a fermée, s\'imprime, et se relit parmi les Z passés', async () => {
    const email = `nadia-z-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 30, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
    ] })).statut).toBe(200);
    const emailSami = `sami-z-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const sami = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami, { jeton: inv })).statut).toBe(200);
    // Vingt caisses déjà fermées par Sami (le fond dit leur rang).
    for (let i = 1; i <= 20; i++) {
      expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, sami, { fond: String(i), ...(i === 20 ? { origine: 'a_preciser' } : {}) })).statut).toBe(200);
      expect((await api('POST', `/entreprises/${ent}/caisse/fermer`, sami, { compte: String(i) })).statut).toBe(200);
    }

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, sami);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    // Le fond proposé est ce que le tiroir contient déjà, pas 0 (vu sur le serveur d'essai le 05/10/2026). Sami ne lit pas
    // les mouvements : le serveur lui dit ce qu'il garde pour le tiroir (1.390.386), pas les 30 du solde de départ ; il ouvre.
    await expect.poll(() => p.locator('#cs-fond').inputValue()).toBe('20,000');
    await p.locator('#cs-ouvrir').click();
    await expect.poll(async () => net(await p.locator('#cs-ouverte').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click();
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-valider').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ticket TIC-\d{4}-001 encaissé/);

    // Le soir : 20 + 1,284 attendus ; il tape le total compté, 21,284. Le Z dit qu'il l'a fermée.
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click();
    await p.locator('#cs-compte').fill('21.284');
    await p.locator('#cs-z').click();
    await expect.poll(async () => net(await p.locator('#modal-root #cs-z-qui').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/, fermée par Sami le \d{2}\/\d{2} \d{2}:\d{2} ; 1 ticket/);
    // Il s'imprime : la bande lit les chiffres figés. (La bande s'imprime par une fenêtre du navigateur : on la lit.)
    await p.evaluate(() => { const w = window as unknown as { __imprime?: string; open: unknown };
      w.open = () => ({ document: { write: (html: string) => { w.__imprime = html; }, close: () => undefined }, print: () => undefined }); });
    await p.locator('#modal-root #cs-z-imprimer').click();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __imprime?: string }).__imprime ?? ''), { timeout: 5_000 }).toContain('Z de caisse');
    const bande = net((await p.evaluate(() => (window as unknown as { __imprime?: string }).__imprime ?? '')).replace(/<[^>]+>/g, ' '));
    expect(bande).toMatch(/Ouverte le \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} par Sami Fermée le \d{2}\/\d{2}\/\d{4} \d{2}:\d{2} par Sami Poste : /);
    expect(bande).toContain('Ventes TTC 1,284 DT');
    expect(bande).toContain('Fond de caisse 20,000 DT Le tiroir devait contenir 21,284 DT Espèces comptées 21,284 DT Écart 0,000 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'z-1-ferme.png') });
    await p.locator('#modal-root #cs-z-ok').click();

    // Les Z passés : 20 par page, le plus récent d'abord ; « Plus de Z… » lit le dernier.
    await plusTard(p);
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    await expect.poll(() => p.locator('#cs-z-liste tbody tr').count(), { timeout: 10_000 }).toBe(20);
    expect(net(await p.locator('#cs-z-liste tbody tr').first().innerText())).toMatch(/Sami Sami 1 1,284 DT 0,000 DT$/);
    await p.locator('#cs-z-plus').click();
    await expect.poll(() => p.locator('#cs-z-liste tbody tr').count(), { timeout: 10_000 }).toBe(21);
    expect(await p.locator('#cs-z-plus').count()).toBe(0);
    // Un Z passé se rouvre (et se réimprimerait) : celui du jour.
    await p.locator('#cs-z-liste tbody tr').first().click();
    await expect.poll(async () => net(await p.locator('#modal-root #cs-z-table').innerText().catch(() => '')), { timeout: 5_000 }).toContain('Le tiroir devait contenir 21,284 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'z-2-relu.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(1.82.0) l\'excédent du Z rejoint la caisse de la Trésorerie sans recharger la page', async () => {
    const email = `nadia-z2-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Comptoir de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 30, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, nadia);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    await p.locator('#cs-ouvrir').click();
    await expect.poll(async () => net(await p.locator('#cs-ouverte').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ouverte par Nadia/);
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click();
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-valider').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ticket TIC-\d{4}-001 encaissé/);
    // 31,284 attendus, 32,000 comptés : un excédent de 0,716, que le serveur pose en mouvement de la caisse.
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click();
    await p.locator('#cs-compte').fill('32');
    await p.locator('#cs-z').click();
    await expect.poll(async () => net(await p.locator('#modal-root #cs-z-table').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Écart 0,716 DT');
    await p.locator('#modal-root #cs-z-ok').click();
    // La Trésorerie, sans recharger : la caisse tient les 32,000 du tiroir compté.
    await p.evaluate(() => { location.hash = '#/tresorerie'; });
    // (1.266.0) Chaque compte est une carte : son solde est le grand chiffre de la carte.
    const caisse = p.locator('#tr-comptes .tr-compte', { hasText: 'Caisse espèces' }).first().locator('.tr-c-solde > b');
    await expect.poll(async () => net(await caisse.innerText().catch(() => '')), { timeout: 10_000 }).toBe('32,000 DT');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(1.87.14) la caisse tenue sur un appareil perdu : la propriétaire la ferme d\'ici, le caissier sait à qui le demander', async () => {
    const email = `nadia-z3-${Date.now()}@exemple.tn`;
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
    const emailSami = `sami-z3-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const comptoir = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Téléphone du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', comptoir, { jeton: inv })).statut).toBe(200);
    // Sami ouvre la caisse sur le téléphone du comptoir, qui se perd ensuite.
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, comptoir, { fond: '12.345' })).statut).toBe(200);
    const ouvrir = async (jeton: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
      await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
      const p = await cx.newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
      await expect.poll(() => p.locator('#cs-ailleurs').count(), { timeout: 20_000 }).toBe(1);
      await plusTard(p);
      return { cx, p };
    };
    const erreurs: string[] = [];

    // Sami, d'un autre appareil : la caisse ne se ferme pas d'ici pour un caissier ; l'écran dit à qui le demander.
    const autre = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Ordinateur du fond', type: 'navigateur' } })).corps.jeton);
    const s = await ouvrir(autre);
    expect(net(await s.p.locator('#cs-ailleurs').innerText())).toContain('demande au propriétaire ou à un administrateur de la fermer d\'ici');
    expect(await s.p.locator('#cs-fermer-ici').count()).toBe(0);
    await s.p.locator('#cs-menu-bouton').click();
    expect(await s.p.locator('#cs-fermer').count()).toBe(0);
    await s.cx.close();

    // Nadia, la propriétaire, de son bureau : le bouton qui débloque, le même comptage du tiroir, et le Z de la session.
    const n = await ouvrir(nadia);
    await n.p.locator('#cs-fermer-ici').click();
    await n.p.locator('#cs-tape summary').click();
    await n.p.locator('#cs-compte').fill('12.3');
    await n.p.locator('#cs-z').click();
    await expect.poll(async () => net(await n.p.locator('#modal-root #cs-z-qui').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/sur « Téléphone du comptoir », fermée par Nadia le /);
    expect(net(await n.p.locator('#modal-root #cs-z-table').innerText())).toContain('Fond de caisse 12,345 DT Le tiroir devait contenir 12,345 DT Espèces comptées 12,300 DT Écart − 0,045 DT');
    await n.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'z-3-ferme-d-ici.png') });
    await n.p.locator('#modal-root #cs-z-ok').click();
    // Fermée : la caisse s'ouvre maintenant ici.
    await expect.poll(() => n.p.locator('#cs-fond').count(), { timeout: 10_000 }).toBe(1);
    await n.cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('(16 § 10.1, urgence 5) l\'avance donnée du tiroir, caisse ouverte : le Z la dit, tombe juste, et la caisse de la Trésorerie est le tiroir compté', async () => {
    const email = `nadia-z4-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Comptoir de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 30, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
      { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Karim Essai', grossSalary: 900 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, nadia);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    await p.locator('#cs-ouvrir').click();
    await expect.poll(async () => net(await p.locator('#cs-ouverte').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ouverte par Nadia/);
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click();
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-valider').click();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ticket TIC-\d{4}-001 encaissé/);
    // À 23 h, 7,321 DT sortent du tiroir pour Karim : l'avance, notée par la Paie (en espèces, depuis la caisse).
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'advances', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', employeeId: 'e1', date: jour, amount: { '~n': '7.321' }, monthly: 10, accountId: 'k-caisse', method: 'especes' } },
    ] })).statut).toBe(200);
    // Le tiroir : 30 + 1,284 − 7,321 = 23,963. Compté juste, le Z tombe juste et dit pourquoi.
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click();
    await p.locator('#cs-compte').fill('23.963');
    await p.locator('#cs-z').click();
    await expect.poll(async () => net(await p.locator('#modal-root #cs-z-table').innerText().catch(() => '')), { timeout: 10_000 })
      .toContain('Payé du tiroir pour la paie (salaires, avances) − 7,321 DT Fond de caisse 30,000 DT Le tiroir devait contenir 23,963 DT Espèces comptées 23,963 DT Écart 0,000 DT');
    expect(net(await p.locator('#modal-root #cs-z-table').innerText())).not.toContain('Karim');
    await p.evaluate(() => { const w = window as unknown as { __imprime?: string; open: unknown };
      w.open = () => ({ document: { write: (html: string) => { w.__imprime = html; }, close: () => undefined }, print: () => undefined }); });
    await p.locator('#modal-root #cs-z-imprimer').click();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __imprime?: string }).__imprime ?? ''), { timeout: 5_000 }).toContain('Z de caisse');
    expect(net((await p.evaluate(() => (window as unknown as { __imprime?: string }).__imprime ?? '')).replace(/<[^>]+>/g, ' ')))
      .toContain('Payé du tiroir pour la paie − 7,321 DT Fond de caisse 30,000 DT Le tiroir devait contenir 23,963 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'z-4-sortie-paie.png') });
    await p.locator('#modal-root #cs-z-ok').click();
    // Deux chemins, un chiffre : la caisse de la Trésorerie est le tiroir compté (l'avance n'en sort qu'une fois).
    await p.reload();
    await p.evaluate(() => { location.hash = '#/tresorerie'; });
    const caisse = p.locator('#tr-comptes .tr-compte', { hasText: 'Caisse espèces' }).first().locator('.tr-c-solde > b');
    await expect.poll(async () => net(await caisse.innerText().catch(() => '')), { timeout: 10_000 }).toBe('23,963 DT');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
