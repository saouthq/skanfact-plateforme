// La douchette dans une facture d'achat (1.390.386, S5 ; docs/achats.md). Salma reçoit une livraison, le bip à la main : les codes
// se lisent à la suite, le même code relu ajoute 1, un code inconnu crée l'article à sa place. Un article archivé ne se propose plus
// sur une pièce ; son stock, lui, se sort encore.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la douchette dans les achats', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-douchette-'));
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

  it('les codes se lisent à la suite, l\'inconnu se crée avec son code, l\'archivé ne se propose qu\'au stock', async () => {
    const email = `salma-douchette-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Salma', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Boutique El Ons' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const article = (id: string, rang: number, label: string, code: string, autre = {}) => ({ collection: 'catalog', cle: id, rang, revision: null, contenu: { id, label, code, unit: 'u', unitPrice: 30, unitCost: 12, vatRate: 19, tracked: true, ...autre } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      article('sandale', 0, 'Sandale Fleur', '6194100001686'), article('ceinture', 1, 'Ceinture tressée', '6194100001754', { famille: 'Accessoires' }),
      article('tong', 2, 'Tong corail', '6194100009999', { archived: true, initialQty: 3 }),
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Grossiste du Sahel' } },
    ] })).statut).toBe(200);

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const plusTard = async () => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
    const valeurs = (sel: string) => p.locator(sel).evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value));
    const lire = async (sel: string) => net(await p.locator(sel).innerText().catch(() => ''));
    const biper = async (code: string) => { await p.keyboard.type(code); await p.keyboard.press('Enter'); };
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/new`);
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture d\'achat' }).waitFor({ timeout: 20_000 });
    await plusTard();
    await p.locator('#ac-main').click();
    // Ctrl L ouvre la liste ; ensuite, plus un clic : deux articles, puis le second une fois de plus.
    await p.keyboard.press('Control+l');
    await expect.poll(() => p.evaluate(() => document.activeElement?.className), { timeout: 5_000 }).toBe('combo-q');
    await biper('6194100001686'); await biper('6194100001754'); await biper('6194100001754');
    await expect.poll(() => valeurs('#view input[data-k=label]')).toEqual(['Sandale Fleur', 'Ceinture tressée']);
    expect(await valeurs('#view input[data-k=qty]')).toEqual(['1', '2']);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'douchette-1-achat.png') });
    // Un code inconnu : rien ne s'ajoute, la liste le dit, et le suivant l'efface.
    await biper('6194100005555');
    expect(await lire('#b-cat .combo-list')).toBe('Aucun article ne porte le code 6194100005555.');
    expect(await valeurs('#view input[data-k=label]')).toHaveLength(2);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'douchette-2-inconnu.png') });
    // « + Nouvel article » : le code va dans sa case, le nom reste à donner. Relu ensuite, il compte une pièce de plus.
    await p.locator('#b-cat .combo-add').click();
    const fiche = p.locator('.modal').filter({ hasText: 'Nouvel article' });
    await fiche.waitFor({ timeout: 10_000 });
    expect([await fiche.locator('[name=code]').inputValue(), await fiche.locator('[name=label]').inputValue()]).toEqual(['6194100005555', '']);
    await fiche.locator('[name=label]').fill('Espadrille rayée');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => valeurs('#view input[data-k=label]'), { timeout: 10_000 }).toEqual(['Sandale Fleur', 'Ceinture tressée', 'Espadrille rayée']);
    await expect.poll(() => p.evaluate(() => document.activeElement?.className), { timeout: 5_000 }).toBe('combo-q');
    await biper('6194100005555');
    await expect.poll(() => valeurs('#view input[data-k=qty]')).toEqual(['1', '2', '2']);
    expect(await p.locator('.modal').count()).toBe(0);
    // L'article archivé ne se propose pas sur la pièce, ni par son nom ni par son code ; la famille, elle, se cherche.
    await p.keyboard.type('tong');
    expect(await lire('#b-cat .combo-list')).toBe('Aucun résultat');
    await p.locator('#b-cat .combo-q').fill('accessoires');
    expect(await lire('#b-cat .combo-list')).toContain('Ceinture tressée');
    await p.keyboard.press('Escape');

    // La commande fournisseur : la même liste, le même geste.
    await p.evaluate(() => { location.hash = '#/commandef/new'; });
    await p.getByRole('button', { name: 'Quitter sans enregistrer', exact: true }).click({ timeout: 15_000 });
    await p.locator('#cf-cat .combo-btn').click({ timeout: 20_000 });
    await biper('6194100001754'); await biper('6194100001754'); await biper('6194100001686');
    await expect.poll(() => valeurs('#cf-lines input[data-k=label]')).toEqual(['Ceinture tressée', 'Sandale Fleur']);
    expect(await valeurs('#cf-lines input[data-k=qty]')).toEqual(['2', '1']);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'douchette-3-commande.png') });
    await p.keyboard.press('Escape');

    // Au Stock, on cherche par le code ; les trois tongs archivées se sortent encore, dites archivées.
    await p.evaluate(() => { location.hash = '#/stock'; });
    await p.getByRole('button', { name: 'Quitter sans enregistrer', exact: true }).click({ timeout: 15_000 });
    await p.locator('#st-q').waitFor({ timeout: 15_000 });
    await plusTard();
    await p.locator('#st-q').fill('6194100001686');
    await expect.poll(async () => (await p.locator('#st-body tr[data-iid]').allInnerTexts()).map((t) => net(t).slice(0, 13)), { timeout: 5_000 }).toEqual(['Sandale Fleur']);
    await p.locator('#st-adj').click();
    await p.locator('.modal [data-combo=itemId] .combo-btn').click();
    await p.keyboard.type('6194100009999');
    expect(await lire('.modal .combo-list')).toBe('Tong corail u · archivé');
    await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
    // La recherche générale aussi connaît le code.
    await p.keyboard.press('Control+k');
    await p.locator('#palette-root #pal-q').fill('6194100001754');
    await expect.poll(() => lire('#palette-root'), { timeout: 5_000 }).toContain('Ceinture tressée');
    await p.keyboard.press('Escape');

    // (1.390.391) La tong archivée revient en livraison : la liste la nomme au lieu de dire que personne ne porte ce code (sa fiche
    // neuve était refusée, le code étant pris), et la remet au catalogue et sur la facture d'un geste.
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    await p.locator('#ac-main').click({ timeout: 20_000 });
    await p.keyboard.press('Control+l');
    await biper('6194100009999');
    expect(await lire('#b-cat .combo-list')).toBe('« Tong corail » est archivé : il ne se propose plus. Le remettre au catalogue');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'douchette-4-archive.png') });
    await p.locator('#b-cat .combo-add').click();
    await fiche.locator('[name=label]').fill('Tong neuve');
    await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(() => lire('#toast'), { timeout: 5_000 }).toBe('Ce code est déjà celui de « Tong corail », un article archivé : remets-le au catalogue plutôt que d\'en créer un second (Catalogue, « Archivés »).');
    await fiche.locator('[name=label]').fill('');
    await fiche.locator('[data-close]').first().click();
    await p.getByRole('button', { name: 'Abandonner la saisie' }).click({ timeout: 3_000 }).catch(() => undefined);
    await expect.poll(() => p.locator('.modal').count(), { timeout: 5_000 }).toBe(0);
    await p.keyboard.press('Control+l');
    await biper('6194100009999');
    await p.locator('#b-cat [data-remettre]').click();
    await expect.poll(() => valeurs('#view input[data-k=label]'), { timeout: 5_000 }).toEqual(['Tong corail']);
    // Remise, la liste s'est rouverte : le même code en compte une de plus.
    await biper('6194100009999');
    await expect.poll(() => valeurs('#view input[data-k=qty]')).toEqual(['2']);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
