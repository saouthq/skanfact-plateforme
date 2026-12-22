// L'échange au comptoir, à l'écran (1.390.374 ; docs/caisse.md, « L'échange »). Un client rapporte une chemise à 25 DT : il prend
// un pantalon à 40 et complète par carte ; un autre prend un foulard à 18 et repart avec 7 DT ; un troisième ne prend rien. Le
// tiroir tombe juste au Z.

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

describe('l\'échange, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-echange-'));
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

  it('plus cher (la carte complète), moins cher (7 DT rendus), rien du tout (l\'argent rendu), et le Z juste', async () => {
    const email = `nadia-echange-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Nadia', type: 'navigateur' } });
    const nadia = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', nadia, { raisonSociale: 'Boutique Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nadia);
    const compte = (id: string, name: string, kind: string, isDefault: boolean) => ({ collection: 'accounts', cle: id, rang: isDefault ? 1 : 0, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault, statementBalance: null, statementDate: '' } });
    const article = (id: string, label: string, unitPrice: number, rang: number) => ({ collection: 'catalog', cle: id, rang, revision: null, contenu: { id, label, unit: 'u', unitPrice, vatRate: 0 } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nadia, { changements: [
      compte('k-caisse', 'Caisse', 'caisse', false), compte('k-banque', 'Banque', 'banque', true),
      article('chemise', 'Chemise', 25, 0), article('pantalon', 'Pantalon', 40, 1), article('foulard', 'Foulard', 18, 2),
    ] })).statut).toBe(200);

    const { cx, p, erreurs } = await ouvrir(nadia, ent);
    const lire = async (sel: string) => net(await p.locator(sel).innerText().catch(() => ''));
    await p.locator('#cs-fond').fill('50');
    await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Nadia/);
    const toucher = (nom: string) => p.locator('#cs-articles .cs-art', { hasText: nom }).click();
    // Trois chemises vendues, une par ticket, en espèces.
    for (let i = 1; i <= 3; i++) {
      await toucher('Chemise'); await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
      await expect.poll(() => lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain(`Ticket TIC-${annee}-00${i}`);
      await plusTard(p); await p.locator('#cs-nouvelle').click();
    }
    const tiroir = () => p.evaluate(() => (window as unknown as { __tiroir: number }).__tiroir);
    const echanger = async (n: number) => {
      await p.locator('#cs-tabs [data-tab=tickets]').click();
      await p.locator('#cs-liste [data-tk]', { hasText: `TIC-${annee}-00${n}` }).click();
      await p.locator('#modal-root #tk-rendre').click();
      expect(await p.locator('#modal-root #rd-echanger').isDisabled()).toBe(true);
      await p.locator('#modal-root [data-rd]').first().fill('1');
      if (n === 1) await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'echange-1-rendre.png') });
      await p.locator('#modal-root #rd-echanger').click();
      await expect.poll(() => lire('#cs-echange'), { timeout: 10_000 }).toBe(`Article repris, avoir AVO-${annee}-00${n} − 25,000 DT`);
    };

    // 1. Un pantalon à la place : 15 DT à compléter, par carte. L'échange survit à un rechargement de la page.
    await echanger(1);
    expect(await lire('#cs-zone')).toContain('Que prend-il à la place ?');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'echange-2-choisir.png') });
    await p.reload();
    await expect.poll(() => lire('#cs-echange'), { timeout: 20_000 }).toContain('25,000 DT');
    await plusTard(p);
    await p.locator('#cs-familles [data-famille=tout]').click();
    await toucher('Pantalon');
    expect(await lire('#cs-encaisser')).toBe('Encaisser le reste · 15,000 DT');
    await p.setViewportSize({ width: 390, height: 844 });
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'echange-2-telephone.png') });
    await p.setViewportSize({ width: 1440, height: 900 });
    await p.locator('#cs-encaisser').click();
    await p.locator('[data-mode=carte]').click();
    expect(await lire('#cs-verses')).toBe('Article repris 25,000 DT');
    expect(await lire('#cs-valider')).toBe('Valider · 15,000 DT par carte');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'echange-3-payer.png') });
    await p.locator('#cs-valider').click();
    await expect.poll(() => lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain('Échange fait : rien à rendre');
    expect(await lire('#cs-rendu-ecran')).toContain('25,000 DT de l\'article repris et 15,000 DT par carte');
    await plusTard(p); await p.locator('#cs-nouvelle').click();

    // 2. Un foulard à la place : 7 DT à rendre. La caisse ne se ferme pas au milieu.
    await echanger(2);
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
    await expect.poll(() => lire('#toast'), { timeout: 10_000 }).toContain('Un échange n\'est pas fini : le client a encore 25,000 DT');
    // Le message se lit en haut : il ne cache pas le bouton d'encaissement.
    const [m, b] = [await p.locator('#toast').boundingBox(), await p.locator('#cs-encaisser').boundingBox()];
    expect((m?.y ?? 0) + (m?.height ?? 0)).toBeLessThan(b?.y ?? 0);
    await toucher('Foulard');
    expect(await lire('#cs-encaisser')).toBe('Échanger · rendre 7,000 DT');
    await p.locator('#cs-encaisser').click();
    expect(await lire('#cs-paiement .ct-autre')).toContain('Il vaut 25,000 DT, la vente fait 18,000 DT : rends 7,000 DT au client en espèces.');
    expect(await p.locator('[data-mode]').count()).toBe(0);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'echange-4-moins-cher.png') });
    await p.locator('#cs-valider').click();
    await expect.poll(() => lire('#cs-a-rendre'), { timeout: 10_000 }).toBe('7,000 DT');
    await plusTard(p); await p.locator('#cs-nouvelle').click();

    // 3. Rien ne plaît : l'échange s'annule, l'écran dit combien rendre et ouvre le tiroir.
    await echanger(3);
    const avant = await tiroir();
    await p.locator('#cs-vider').click();
    expect(await lire('#modal-root .modal')).toContain(`L'article est déjà repris (avoir AVO-${annee}-003) : rends au client 25,000 DT en espèces.`);
    await p.locator('#modal-root [data-close]').click();
    expect(await lire('#cs-echange')).toContain('25,000 DT');
    await p.locator('#cs-vider').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#cs-echange').count(), { timeout: 5_000 }).toBe(0);
    await expect.poll(tiroir, { timeout: 5_000 }).toBe(avant + 1);

    // Le Z : 50 + 75 encaissés − 7 − 25 rendus = 93 dans le tiroir, 15 par carte.
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click();
    await p.locator('#cs-compte').fill('93');
    await p.locator('#cs-z').click();
    await expect.poll(() => lire('#modal-root #cs-z-table'), { timeout: 10_000 }).toContain('Écart 0,000 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'echange-5-z.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
