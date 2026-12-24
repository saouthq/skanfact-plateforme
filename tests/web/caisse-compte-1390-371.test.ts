// La vente sur le compte du client, à l'écran (1.390.371 ; docs/caisse.md, « Sur le compte du client »). Sami met trois pains
// sur le compte de Hédi, puis trois autres avec le code de Nadia (l'encours est dépassé) ; Hédi revient payer une partie ; il
// rend un pain qu'il n'avait pas payé. Le Z tombe juste.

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

describe('la vente sur le compte du client, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-compte-'));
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

  it('trois pains sur le compte de Hédi, l\'accord de Nadia au-delà, un règlement, un pain repris, et le Z', async () => {
    const email = `nadia-compte-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boulangerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'clients', cle: 'hedi', rang: 0, revision: null, contenu: { id: 'hedi', name: 'Hédi Trabelsi', creditLimit: 5 } },
      // (1.390.404) Un traiteur qui n'a rien à payer, mais 100 pains commandés (128,400 DT) et un bon de 10 à facturer (12,840) : 150 permis.
      { collection: 'clients', cle: 'slim', rang: 1, revision: null, contenu: { id: 'slim', name: 'Slim Traiteur', creditLimit: 150 } },
      ...[['commande', 'BC-1', 'reçue', 100], ['livraison', 'BL-1', 'émis', 10]].map(([type, number, status, qty], i) => ({ collection: 'documents', cle: `s${i}`, rang: i, revision: null, contenu: { id: `s${i}`, type, number, status, date: `${annee}-01-05`, clientId: 'slim', createdAt: 1,
        lines: [{ label: 'Pain de mie', description: '', qty, unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 }], discountRate: 0, withholdingRate: 0, currency: 'DT', payments: [] } })),
      { collection: 'catalog', cle: 'pain', rang: 0, revision: null, contenu: { id: 'pain', label: 'Pain de mie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
    ] })).statut).toBe(200);
    const emailSami = `sami-compte-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email: emailSami, nom: 'Sami', motDePasse: 'Un-bon-mot-de-passe' });
    const sami = String((await api('POST', '/connexion', undefined, { email: emailSami, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } })).corps.jeton);
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, nadia, { email: emailSami, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', sami, { jeton: inv })).statut).toBe(200);

    expect((await api('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia, { code: '1357' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrir(sami, ent);
    const toast = async () => net(await p.locator('#toast').innerText().catch(() => ''));
    const menu = async (geste: string) => { await p.locator('#cs-menu-bouton').click(); await p.locator(geste).click(); };
    await p.locator('#cs-fond').fill('20');
    await p.locator('#cs-ouvrir').click();
    await expect.poll(async () => net(await p.locator('#cs-ouverte').innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    const pains = async (combien: number) => { for (let i = 0; i < combien; i++) await p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click(); await p.locator('#cs-encaisser').click(); };

    // Trois pains (3,852) « sur son compte » : sans client, l'écran le demande ; Hédi choisi, son compte se lit.
    await pains(3);
    await p.locator('[data-mode=compte]').click();
    expect(net(await p.locator('#cs-compte-client').innerText())).toContain('Qui doit cette vente ?');
    expect(await p.locator('#cs-valider').isDisabled()).toBe(true);
    await p.locator('#cs-choisir-client').click();
    await p.locator('#modal-root [data-client=slim]').click();
    await expect.poll(async () => net(await p.locator('#cs-compte-client').innerText()), { timeout: 10_000 }).toContain('Il en est à 141,240 DT, sans facture ni ticket à payer, pour un encours autorisé de 150,000 DT. Avec cette vente : 145,092 DT.');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'compte-0-commande.png') });
    await p.locator('#cs-choisir-client').click();
    await p.locator('#modal-root [data-client=hedi]').click();
    await expect.poll(async () => net(await p.locator('#cs-compte-client').innerText()), { timeout: 10_000 }).toContain('Rien sur son compte, pour un encours autorisé de 5,000 DT. Avec cette vente : 3,852 DT.');
    expect(net(await p.locator('#cs-valider').innerText())).toBe('Mettre 3,852 DT sur son compte');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'compte-1-payer.png') });
    await p.locator('#cs-valider').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-001 : 3,852 DT sur le compte de Hédi Trabelsi`);
    expect(net(await p.locator('#cs-credit').innerText())).toBe('3,852 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'compte-2-fait.png') });
    await plusTard(p);
    await p.locator('#cs-nouvelle').click();

    // Trois autres, dont 1 DT payé : 6,704 en tout, au-delà de 5. Le code de Nadia.
    await pains(3);
    await p.locator('#cs-recu').fill('1');
    await p.locator('#cs-partie').click();
    await p.locator('[data-mode=compte]').click();
    await p.locator('#cs-choisir-client').click();
    await p.locator('#modal-root [data-client=hedi]').click();
    await expect.poll(async () => net(await p.locator('#cs-compte-client').innerText()), { timeout: 10_000 }).toContain('Déjà 3,852 DT sur son compte, pour un encours autorisé de 5,000 DT. Avec cette vente : 6,704 DT. Un responsable présent');
    await p.locator('#cs-valider').click();
    await expect.poll(() => p.locator('#modal-root #rd-resp option').count(), { timeout: 10_000 }).toBe(1);
    expect(net(await p.locator('#modal-root .modal').innerText())).toContain('Hédi Trabelsi en sera à 6,704 DT, au-delà de son encours autorisé.');
    await p.locator('#modal-root #rd-code').fill('1357');
    await p.locator('#modal-root #rs-ok').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-002 : 2,852 DT sur le compte de Hédi Trabelsi`);
    await p.locator('#cs-voir-ticket').click();
    await expect.poll(async () => net(await p.frameLocator('#modal-root iframe').locator('body').innerText()), { timeout: 5_000 }).toMatch(/Espèces 1,000 DT Sur son compte 2,852 DT/);
    await p.locator('#modal-root [data-close]').first().click();

    // Hédi revient et paie 4 DT sur les 6,704 : trop, l'écran le dit ; 4, oui, et le reçu dit ce qui reste.
    await menu('#cs-dette');
    await p.locator('#modal-root [data-client=hedi]').click();
    await expect.poll(async () => net(await p.locator('#modal-root #dt-compte').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Hédi Trabelsi doit 6,704 DT');
    await p.locator('#modal-root #dt-montant').fill('60');
    expect(net(await p.locator('#modal-root #dt-refus').innerText())).toBe('Son compte n\'est que de 6,704 DT.');
    expect(await p.locator('#modal-root #dt-ok').isDisabled()).toBe(true);
    await p.locator('#modal-root #dt-montant').fill('4');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'compte-3-dette.png') });
    await p.locator('#modal-root #dt-ok').click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').innerText().catch(() => '')), { timeout: 10_000 }).toContain('4,000 DT en espèces. Reste à payer : 2,704 DT.');
    await p.locator('#modal-root [data-close]').click();

    // Il rend un pain du second ticket, encore dû : son compte diminue, rien ne sort du tiroir.
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    expect(net(await p.locator('#cs-resume').innerText())).toContain('Les totaux se lisent au Z');
    await p.locator('#cs-liste [data-tk]', { hasText: `TIC-${annee}-002` }).click();
    await p.locator('#modal-root #tk-rendre').click();
    await p.locator('#modal-root [data-rd]').first().fill('1');
    await expect.poll(async () => net(await p.locator('#modal-root #rd-annonce').innerText()), { timeout: 5_000 }).toBe('Son compte diminue de 1,284 DT. Rien à rendre : il ne l\'avait pas encore payé.');
    await expect.poll(() => p.locator('#modal-root #rd-resp option').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#modal-root #rd-code').fill('1357');
    expect(net(await p.locator('#modal-root #ok').innerText())).toBe('Reprendre l\'article');
    await p.locator('#modal-root #ok').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Avoir AVO-${annee}-001 : 1,284 DT de moins sur son compte.`);

    // Le Z : 20 + 1 + 4 = 25 dans le tiroir ; 6,704 sur le compte ; le règlement de Hédi est nommé.
    await plusTard(p);
    await menu('#cs-fermer');
    await p.locator('#cs-tape summary').click();
    await p.locator('#cs-compte').fill('25');
    await p.locator('#cs-z').click();
    await expect.poll(async () => net(await p.locator('#modal-root #cs-z-table').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Écart 0,000 DT');
    const z = net(await p.locator('#modal-root #cs-z-table').innerText());
    expect(z).toContain('Sur le compte des clients (non payé) 6,704 DT');
    expect(z).not.toContain('Rendu');
    expect(z).toMatch(/Compte réglé : Hédi Trabelsi \(\d\d:\d\d, Sami, en espèces\) 4,000 DT/);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'compte-4-z.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
