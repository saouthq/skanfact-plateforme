// Le bon d'achat, à l'écran (1.390.375 ; docs/caisse.md, « Le bon d'achat »). Nadia reprend une chemise et donne un bon de 25 DT ;
// un autre jour, Sami le prend pour un foulard à 18, puis pour le reste d'une chemise. Les deux Z tombent justes.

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

describe('le bon d\'achat, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-bon-'));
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

  it('un bon de 25 DT donné, 18 dépensés chez un autre caissier, le reste plus tard ; le Z tombe juste', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-bon-${Date.now()}@exemple.tn`;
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

    // Nadia vend une chemise, la reprend, et donne un bon.
    const a = await ouvrir(nadia, ent);
    let p = a.p;
    const lire = async (sel: string) => net(await p.locator(sel).innerText().catch(() => ''));
    const toucher = async (nom: string) => { await p.locator('#cs-familles [data-famille=tout]').click(); await p.locator('#cs-articles .cs-art', { hasText: nom }).click(); };
    const fermer = async (compte: string) => {
      await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
      await p.locator('#cs-tape summary').click(); await p.locator('#cs-compte').fill(compte); await p.locator('#cs-z').click();
      await expect.poll(() => lire('#modal-root #cs-z-table'), { timeout: 10_000 }).toContain('Écart 0,000 DT');
      return lire('#modal-root #cs-z-table');
    };
    await p.locator('#cs-fond').fill('50'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Nadia/);
    await toucher('Chemise'); await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
    await expect.poll(() => lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain(`TIC-${annee}-001`);
    await plusTard(p); await p.locator('#cs-nouvelle').click();
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    await p.locator('#cs-liste [data-tk]').first().click(); await p.locator('#modal-root #tk-rendre').click();
    await p.locator('#modal-root [data-rd]').first().fill('1');
    await p.locator('#modal-root [name=mode]').selectOption('bon');
    expect(await lire('#modal-root #rd-annonce')).toBe('Le client repart avec un bon d\'achat de 25,000 DT : rien ne sort du tiroir.');
    expect(await lire('#modal-root #ok')).toBe('Donner un bon de 25,000 DT');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => lire('#cs-bon-donne'), { timeout: 10_000 }).toMatch(/^25,000 DT 2\d{3} \d{4}$/);
    const code = (await lire('#cs-bon-donne')).slice(-9).replace(' ', '');
    // Le dernier chiffre vérifie les sept autres (EAN-8).
    expect(([...code].reduce((x, c, i) => x + Number(c) * (i % 2 ? 1 : 3), 0)) % 10).toBe(0);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'bon-1-donne.png') });
    await p.locator('#modal-root [data-close]').click();
    // Le tiroir garde les 25 DT de la vente.
    const z1 = await fermer('75');
    expect(z1).toContain('Rendu en bons d\'achat (1), rien n\'est sorti du tiroir 25,000 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'bon-2-z.png') });
    await a.cx.close();

    // Un autre jour, au comptoir de Sami, qui ne voit pas le ticket de Nadia : un foulard à 18. Il reste 7 sur le bon.
    const b = await ouvrir(sami.jeton, ent);
    p = b.p;
    const recus: { cle: string; contenu?: unknown }[] = [];
    // (H20) La page lit une réponse morceau par morceau : Chrome ne la rend alors plus toujours à l'outil d'essai (`response.json()`). Elle se lit au passage.
    await p.route(/\/dossier-v10\/ticket$/, async (r) => {
      const q = await r.fetch();
      recus.push(...((await q.json()) as { autres?: typeof recus }).autres ?? []);
      await r.fulfill({ response: q });
    });
    await p.locator('#cs-fond').fill('75'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Sami/);
    const prendre = async (c: string) => { await p.locator('#cs-bon').click(); await p.keyboard.type(c); await p.keyboard.press('Enter'); };
    await toucher('Foulard'); await p.locator('#cs-encaisser').click();
    await prendre('20000000');
    await expect.poll(() => lire('#toast'), { timeout: 10_000 }).toContain('Aucun bon d\'achat ne porte le numéro « 20000000 »');
    // (1.390.386, S28) Refusé, il rend la main au montant reçu ; et d'un autre bouton, un chiffre y va aussi : il se perdait.
    await expect.poll(() => p.evaluate(() => document.activeElement?.id), { timeout: 5_000 }).toBe('cs-recu');
    await p.locator('#cs-revenir').focus(); await p.keyboard.type('20');
    expect(await p.locator('#cs-recu').inputValue()).toBe('20');
    await expect.poll(() => lire('#cs-rendu')).toBe('2,000 DT');
    await p.locator('#cs-recu').fill('');
    // (1.390.386, S27) Sans réseau, un bon ne se vérifie pas : son bouton le dit et s'éteint, puis revient avec le réseau.
    await b.cx.setOffline(true);
    await expect.poll(async () => [await lire('#cs-bon'), await p.locator('#cs-bon').isDisabled()], { timeout: 5_000 }).toEqual(['Bon d\'achat (réseau)', true]);
    await b.cx.setOffline(false);
    await expect.poll(async () => [await lire('#cs-bon'), await p.locator('#cs-bon').isDisabled()], { timeout: 5_000 }).toEqual(['Bon d\'achat…', false]);
    await prendre(code);
    await expect.poll(() => lire('#cs-verses'), { timeout: 10_000 }).toContain(`Bon ${code.slice(0, 4)} ${code.slice(4)} 18,000 DT`);
    expect(await lire('#toast')).toContain('Il restera 7,000 DT dessus : rends-le au client.');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'bon-3-payer.png') });
    await p.locator('#cs-valider').click();
    await expect.poll(() => lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain('Payé par bon d\'achat : rien à rendre');
    await plusTard(p); await p.locator('#cs-nouvelle').click();
    // Une chemise à 25 : les 7 qui restent, puis 18 en espèces. Ensuite le bon ne vaut plus rien.
    await toucher('Chemise'); await p.locator('#cs-encaisser').click();
    await prendre(code);
    await expect.poll(() => lire('#cs-a-payer'), { timeout: 10_000 }).toBe('18,000 DT');
    await p.locator('#cs-valider').click();
    await expect.poll(() => lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain('7,000 DT par bon d\'achat et 18,000 DT en espèces');
    await plusTard(p); await p.locator('#cs-nouvelle').click();
    await toucher('Foulard'); await p.locator('#cs-encaisser').click();
    await prendre(code);
    await expect.poll(() => lire('#toast'), { timeout: 10_000 }).toContain('est déjà dépensé en entier');
    await p.locator('#cs-revenir').click(); await p.locator('#cs-vider').click();

    // Le Z de Sami : 75 + 18 dans le tiroir, 25 de bons à part. Le ticket de Nadia a changé deux fois sans que Sami le lise.
    const z2 = await fermer('93');
    expect(z2).toMatch(/Bons d'achat 25,000 DT/);
    await p.locator('#modal-root #cs-z-ok').click();
    expect(recus.map((x) => 'contenu' in x)).toEqual([false, false]);
    await b.cx.close();

    // Dans le dossier, le ticket de Nadia est soldé : l'argent du bon en est sorti, au compte de caisse, en deux fois.
    const docs = JSON.stringify((await api('GET', `/entreprises/${ent}/dossier-v10`, nadia)).corps);
    expect(docs.match(/Bon d'achat utilisé sur le ticket TIC-\d{4}-00[23]/g)).toHaveLength(2);
    expect((await api('GET', `/entreprises/${ent}/caisse/bons`, nadia)).corps).toMatchObject({ nombre: 0 });
    expect((await api('GET', `/entreprises/${ent}/caisse/bons`, sami.jeton)).statut).toBe(403);
    expect([...a.erreurs, ...b.erreurs]).toEqual([]);
  }, 180_000);
});
