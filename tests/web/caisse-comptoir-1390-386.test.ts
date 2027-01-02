// Le comptoir de Salma, à l'écran (1.390.386 ; docs/caisse.md). Sa caisse naît avec un catalogue vide, sans banque ; elle la
// nomme, en ajoute une à l'étage, la carte suit ; elle s'ouvre sur « Tout » tant que les favoris sont trop peu ; et une sandale
// achetée en bas se rend à l'étage, par son numéro.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { intercepter } from './outils-interception.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le comptoir, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-comptoir-'));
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
  const an = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4);
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
  const photo = (p: Page, nom: string) => p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, `comptoir-${nom}.png`) });
  const erreurs: string[] = [];
  const ouvrir = async (jeton: string, ent: string) => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    return { cx, p, lire: async (sel: string) => net(await p.locator(sel).innerText().catch(() => '')) };
  };
  const inscrire = async (nom: string, appareil: string) => {
    const email = `comptoir-${Math.random().toString(36).slice(2, 8)}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
  };
  const patron = async (nom: string) => {
    const n = await inscrire(nom, 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', n.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: n.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Boutique El Ons' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const ecrire = async (changements: unknown[]) => expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements })).statut).toBe(200);
    const caissier = async (prenom: string, poste: string) => {
      const p = await inscrire(prenom, poste);
      const inv = String((await api('POST', `/entreprises/${ent}/invitations`, jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
      expect((await api('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
      return p.jeton;
    };
    const lireDossier = async (collection: string) => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[]).filter((o) => o.collection === collection).map((o) => o.contenu);
    return { jeton, ent, ecrire, caissier, lireDossier };
  };
  const articles = (n: number) => Array.from({ length: n }, (_, i) => ({ collection: 'catalog', cle: `a${i}`, rang: i, revision: null, contenu: { id: `a${i}`, label: `Sandale ${String.fromCharCode(65 + i)}`, unit: 'u', unitPrice: 35, vatRate: 0 } }));
  const compte = (id: string, name: string, kind: string, isDefault: boolean) => ({ collection: 'accounts', cle: id, rang: isDefault ? 1 : 0, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault, statementBalance: null, statementDate: '' } });

  it('la caisse naît : le catalogue s\'importe d\'ici, la banque se dit, le nom suit partout, et rien de tapé ne se perd', async () => {
    const salma = await patron('Salma');
    // (S10) Le catalogue est vide : un article à la main, ou la liste entière d'un tableur ; une caissière apprend qui le remplit.
    const rania = await ouvrir(await salma.caissier('Rania', 'Étage'), salma.ent);
    await expect.poll(() => rania.lire('#cs-body'), { timeout: 15_000 }).toContain('Le Catalogue est encore vide, et ton rôle ne le remplit pas');
    expect(await rania.p.locator('#cs-new-art, #cs-imp-art').count()).toBe(0);
    await rania.cx.close();
    const { p, lire, cx } = await ouvrir(salma.jeton, salma.ent);
    await expect.poll(() => lire('#cs-imp-art'), { timeout: 15_000 }).toBe('Importer depuis un tableur');
    expect(await lire('#cs-new-art')).toBe('Nouvel article');
    await photo(p, '0-vide');
    await p.locator('#cs-imp-art').click();
    await expect.poll(() => lire('#modal-root h2'), { timeout: 10_000 }).toMatch(/catalogue|articles/i);
    await p.keyboard.press('Escape');

    // (S21) La caisse naît sans banque : la carte le dit avant la première cliente, et le compte se crée d'ici.
    await salma.ecrire(articles(12));
    await p.reload();
    await expect.poll(() => p.locator('#cs-creer').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    await p.locator('#cs-creer').click();
    await p.locator('#modal-root [name=name]').fill('Rez-de-chaussée');
    expect(await p.locator('#modal-root [name=banque]').count()).toBe(1);
    await photo(p, '1-creer');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => lire('#cs-sans-banque'), { timeout: 10_000 }).toBe('Aucun compte bancaire : cette caisse n\'encaissera qu\'en espèces, la carte et le chèque vont à la banque. Créer mon compte bancaire');
    await p.locator('#cs-fond').fill('50');
    await photo(p, '2-sans-banque');
    await p.locator('#cs-banque-avant').click();
    await p.locator('#modal-root [name=name]').fill('BIAT');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#cs-sans-banque').count(), { timeout: 5_000 }).toBe(0);
    expect(await p.locator('#cs-fond').inputValue()).toBe('50');
    // (1.390.394) La banque ne prend pas la place « par défaut » de la caisse : un virement n'arrive pas dans le tiroir pour autant.
    await expect.poll(async () => (await salma.lireDossier('accounts')).map((a) => [a.name, a.kind, a.isDefault]), { timeout: 10_000 }).toEqual([['Rez-de-chaussée', 'caisse', true], ['BIAT', 'banque', false]]);

    // (S7) Renommée depuis « Les caisses… », avant d'avoir ouvert ; puis une autre s'ajoute : la carte suit tout de suite, et le
    // fond tapé y est toujours.
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-caisses-menu').click();
    await expect.poll(() => lire('#modal-root #cs-les-caisses'), { timeout: 10_000 }).toContain('Rez-de-chaussée Fermée · tickets TIC-…');
    await p.locator('#modal-root [data-renommer="0"]').click();
    await p.locator('#modal-root #cs-nouveau-nom').fill('Comptoir du bas'); await p.locator('#modal-root #cs-nom-ok').click();
    await expect.poll(() => lire('#modal-root #cs-les-caisses'), { timeout: 10_000 }).toContain('Comptoir du bas');
    await p.locator('#modal-root [name=nom]').fill('Étage'); await p.locator('#modal-root #cs-ajouter').click();
    await expect.poll(() => lire('#modal-root #cs-les-caisses'), { timeout: 10_000 }).toContain('Étage');
    await p.locator('#modal-root [data-close]').click();
    await expect.poll(async () => (await p.locator('[data-caisse] b').allInnerTexts()).map(net), { timeout: 10_000 }).toEqual(['Comptoir du bas', 'Étage']);
    expect((await salma.lireDossier('accounts')).map((a) => a.name)).toEqual(['Comptoir du bas', 'BIAT', 'Étage']);
    await p.locator('[data-caisse]').first().click();
    await p.locator('#cs-fond').fill('50');
    // Le tiroir de l'étage se nomme autrement, d'un autre poste : la carte se redessine sous le doigt, sans effacer le fond.
    const caisses = (await api('GET', `/entreprises/${salma.ent}/caisse`, salma.jeton)).corps.caisses as { id: string; nom: string }[];
    expect((await api('PUT', `/entreprises/${salma.ent}/caisse/caisses/${caisses[1]?.id}`, salma.jeton, { nom: 'Premier étage' })).statut).toBe(200);
    await p.evaluate(() => { window.dispatchEvent(new Event('skanfact-tickets-remis')); });
    await expect.poll(async () => net(await p.locator('[data-caisse] b').nth(1).innerText()), { timeout: 10_000 }).toBe('Premier étage');
    expect(await p.locator('#cs-fond').inputValue()).toBe('50');
    await photo(p, '3-deux-caisses');
    await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Comptoir du bas, ouverte par Salma .* · fond 50,000 DT$/);

    // (S9) Une seule vente : la caisse rouverte montre encore « Tout ». Dix articles vendus : les favoris suffisent.
    const vendre = async (noms: string[], numero: string) => {
      for (const n of noms) await p.locator('#cs-articles .cs-art', { hasText: n }).click();
      await p.locator('#cs-encaisser').click(); await p.locator('#cs-valider').click();
      await expect.poll(() => lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain(numero);
      await plusTard(p); await p.locator('#cs-nouvelle').click();
    };
    const rouvrir = async () => { await p.reload(); await expect.poll(() => p.locator('#cs-familles [aria-selected=true]').count(), { timeout: 20_000 }).toBe(1); await plusTard(p); };
    await vendre(['Sandale A'], `TIC-${an}-001`);
    await rouvrir();
    expect(await lire('#cs-familles [aria-selected=true]')).toBe('Tout');
    expect(await p.locator('#cs-articles .cs-art').count()).toBe(12);
    expect(await p.locator('#cs-familles [data-famille=fav]').count()).toBe(1);
    await vendre('BCDEFGHIJ'.split('').map((l) => `Sandale ${l}`), `TIC-${an}-002`);
    await rouvrir();
    expect(await lire('#cs-familles [aria-selected=true]')).toBe('Favoris');
    expect(await p.locator('#cs-articles .cs-art').count()).toBe(10);

    // (S29) Une broche sans fiche est une marchandise dans une boutique : la fenêtre le propose et le montre, sa vente le porte.
    await p.locator('#cs-libre').click();
    await p.locator('#modal-root [name=label]').fill('Broche ancienne'); await p.locator('#modal-root [name=ttc]').fill('12,5');
    expect(await p.locator('#modal-root [name=nature]').inputValue()).toBe('marchandises');
    await photo(p, '3-libre');
    await p.locator('#modal-root #al-ok').click();
    await vendre([], `TIC-${an}-003`);
    expect((await salma.lireDossier('documents')).find((d) => d.number === `TIC-${an}-003`)?.lines).toMatchObject([{ label: 'Broche ancienne', nature: 'marchandises' }]);

    // (S7) Renommée pendant la journée : le Z du soir passe, il ne dit pas « changé ailleurs ».
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-caisses-menu').click();
    await p.locator('#modal-root [data-renommer="0"]').click();
    await p.locator('#modal-root #cs-nouveau-nom').fill('Rez-de-chaussée'); await p.locator('#modal-root #cs-nom-ok').click();
    await expect.poll(() => lire('#modal-root #cs-les-caisses'), { timeout: 10_000 }).toContain('Rez-de-chaussée');
    await p.locator('#modal-root [data-close]').click();
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click(); await p.locator('#cs-compte').fill('412,5'); await p.locator('#cs-z').click();
    await expect.poll(() => lire('#modal-root h2'), { timeout: 10_000 }).toBe('Z de caisse · Rez-de-chaussée');
    expect(await lire('#modal-root #cs-z-table')).toContain('Écart 0,000 DT');
    await p.locator('#modal-root #cs-z-ok').click();
    await expect.poll(async () => (await salma.lireDossier('accounts')).find((a) => a.kind === 'caisse' && a.statementBalance)?.name, { timeout: 10_000 }).toBe('Rez-de-chaussée');
    expect(await p.locator('#modal-root .modal').count()).toBe(0);
    await cx.close();
  }, 180_000);

  it('une sandale achetée en bas se rend à l\'étage, par son numéro ; la pastille garde le nom et le fond', async () => {
    const salma = await patron('Mohamed Ali Ben Abdelkader Trabelsi');
    await salma.ecrire([compte('k-caisse', 'Rez-de-chaussée', 'caisse', false), compte('k-banque', 'BIAT', 'banque', true), ...articles(3)]);
    expect((await api('PUT', `/entreprises/${salma.ent}/caisse/code-responsable`, salma.jeton, { code: '1357' })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${salma.ent}/caisse/caisses`, salma.jeton, { nom: 'Étage des enfants' })).statut).toBe(200);
    // En bas, la direction vend deux sandales.
    const bas = await ouvrir(salma.jeton, salma.ent);
    await bas.p.locator('[data-caisse]').first().click();
    expect(await bas.p.locator('#guide-appel').count()).toBe(0);
    await bas.p.locator('#cs-fond').fill('150'); await bas.p.locator('#cs-ouvrir').click();
    await expect.poll(() => bas.lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Rez-de-chaussée, ouverte par Mohamed Ali/);
    // (S16) La visite se propose maintenant, le ticket vide, à gauche : ni sur le client, ni sur « Encaisser », ni sur la douchette.
    // La première frappe la ferme : un article scanné n'est jamais dessous.
    const bulle = bas.p.locator('#guide-appel');
    await bulle.waitFor({ timeout: 10_000 });
    await photo(bas.p, '4-visite');
    const [b, ticket, scan] = [await bulle.boundingBox(), await bas.p.locator('#cs-ticket').boundingBox(), await bas.p.locator('#cs-scan').boundingBox()];
    expect([(b?.x ?? 9999) + (b?.width ?? 0) <= (ticket?.x ?? 0), (b?.y ?? 0) >= (scan?.y ?? 9999) + (scan?.height ?? 0)]).toEqual([true, true]);
    await bas.p.locator('#cs-scan').focus(); await bas.p.keyboard.type('s');
    expect(await bulle.count()).toBe(0);
    await bas.p.locator('#cs-scan').fill('');
    // (S8) Le nom de qui l'a ouverte est long : le fond et la caisse se lisent en entier, à chaque largeur.
    for (const l of [1440, 1366, 1200]) {
      await bas.p.setViewportSize({ width: l, height: 900 });
      const vu = await bas.p.locator('#cs-ouverte').evaluate((x) => {
        const t = x.querySelector('.ct-puce-texte') as HTMLElement, f = x.querySelector('.ct-puce-fond') as HTMLElement, nom = x.querySelector('.ct-puce-nom') as HTMLElement;
        return { fond: (f.textContent || '').replace(/\s+/g, ' '), entier: f.getBoundingClientRect().right <= t.getBoundingClientRect().right + 1 && f.scrollWidth <= f.clientWidth + 1, nom: large(nom) <= nom.getBoundingClientRect().width + 0.05 };
        function large(e: HTMLElement) { const z = document.createRange(); z.selectNodeContents(e); return z.getBoundingClientRect().width; }
      });
      expect(vu, `à ${l} points`).toEqual({ fond: ' · fond 150,000 DT', entier: true, nom: l > 1340 ? true : vu.nom });
    }
    await bas.p.setViewportSize({ width: 1440, height: 900 });
    await bas.p.addStyleTag({ content: '#toast { visibility: hidden !important; }' });
    await photo(bas.p, '4-pastille');
    await bas.p.locator('#cs-articles .cs-art', { hasText: 'Sandale A' }).click(); await bas.p.locator('#cs-articles .cs-art', { hasText: 'Sandale A' }).click();
    await bas.p.locator('#cs-encaisser').click(); await bas.p.locator('#cs-valider').click();
    await expect.poll(() => bas.lire('#cs-rendu-ecran'), { timeout: 10_000 }).toContain(`TIC-${an}-001`);

    // À l'étage, la cliente rapporte la sienne, son ticket en main.
    const haut = await ouvrir(await salma.caissier('Rania', 'Tablette de l\'étage'), salma.ent), p = haut.p, lire = haut.lire;
    await p.locator('#cs-fond').fill('100'); await p.locator('#cs-ouvrir').click();
    await expect.poll(() => lire('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Étage des enfants, ouverte par Rania/);
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    // Un mot de l'article ne cherche que dans ses tickets : la phrase dit comment trouver celui d'un collègue.
    await p.locator('#cs-cherche').fill('sandale');
    await expect.poll(() => lire('#cs-trouves')).toContain('Celui d\'une autre caisse ou d\'un collègue se retrouve par son numéro entier, imprimé en haut du ticket.');
    await p.locator('#cs-cherche').fill(`tic-${an}-001`);
    await expect.poll(() => lire('#cs-ticket-ailleurs'), { timeout: 10_000 }).toBe('Encaissé par Mohamed Ali Ben Abdelkader Trabelsi, à la caisse « Rez-de-chaussée ». Touche-le pour le revoir, le réimprimer ou rendre un article ici.');
    await photo(p, '5-ticket-ailleurs');
    await p.locator('#cs-trouves [data-trouve]').click();
    // Le ticket revu dit qui l'a vendu, et où (S26).
    await expect.poll(async () => net(await p.frameLocator('#modal-root iframe').locator('body').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Servi par Mohamed, Rez-de-chaussée');
    await photo(p, '6-ticket');
    await p.locator('#modal-root #tk-rendre').click();
    await p.locator('#modal-root [data-rd]').first().fill('1');
    await expect.poll(() => p.locator('#modal-root #rd-code').count(), { timeout: 10_000 }).toBe(1);
    await p.locator('#modal-root #rd-code').fill('1357');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => lire('#toast'), { timeout: 10_000 }).toBe(`Avoir AVO-${an}-001 : 35,000 DT rendus.`);
    // Il n'est pas devenu une vente de Rania ; recherché, il ne propose plus que la sandale qui reste.
    expect(await lire('#cs-ventes .val')).toBe('0');
    await p.locator('#cs-cherche').fill(''); await p.locator('#cs-cherche').fill(`TIC-${an}-001`);
    await p.locator('#cs-trouves [data-trouve]').click(); await p.locator('#modal-root #tk-rendre').click();
    await expect.poll(() => lire('#modal-root #rd-t tbody'), { timeout: 10_000 }).toBe('Sandale A 2 1');
    expect(await p.locator('#modal-root [data-rd]').first().getAttribute('max')).toBe('1');
    await photo(p, '7-reste');
    // Rien n'est tapé : « Annuler » ferme, sans demander ce qu'il faut perdre.
    await p.locator('#modal-root [data-close]').first().click();
    await expect.poll(() => p.locator('#modal-root .modal').count(), { timeout: 5_000 }).toBe(0);
    // Le tiroir de l'étage a rendu 35 DT : son Z le dit, celui du bas garde sa vente entière.
    await p.locator('#cs-tabs [data-tab=vendre]').click();
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-fermer').click();
    await p.locator('#cs-tape summary').click(); await p.locator('#cs-compte').fill('65'); await p.locator('#cs-z').click();
    await expect.poll(() => lire('#modal-root #cs-z-table'), { timeout: 10_000 }).toContain('Écart 0,000 DT');
    // Sans TVA à rendre, le Z n'en parle pas (« − 0,000 DT » ne disait rien).
    expect(await lire('#modal-root #cs-z-table')).not.toContain('TVA des retours');
    await photo(p, '8-z-etage');
    // (S37) En bas, le serveur ne répond plus puis revient, sans que le navigateur le sache : la caisse le voit seule, sans un clic.
    await intercepter(bas.p, '**/v1/**', (x) => x.abort());
    await bas.p.evaluate(() => { window.dispatchEvent(new Event('skanfact-tickets-remis')); });
    await expect.poll(() => bas.lire('#cs-session'), { timeout: 15_000 }).toMatch(/ne répond pas/);
    await bas.p.unroute('**/v1/**');
    await expect.poll(() => bas.lire('#cs-session'), { timeout: 40_000 }).not.toMatch(/ne répond pas/);
    await haut.cx.close(); await bas.cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
