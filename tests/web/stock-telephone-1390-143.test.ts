// 1.390.143 — La revue indépendante du 30/11/2026 (ENTACHATS-15) : l'inventaire au téléphone. Les onglets du Stock
// s'arrêtaient à « Numéros de série » sans dire qu'il y en avait d'autres ; « Enregistrer n écarts » n'était pas à l'écran
// pendant qu'on compte ; « Annuler cet inventaire » débordait sur la colonne voisine.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'tests/web/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('l\'inventaire au téléphone (1.390.143)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-stock-tel-'));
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
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const plusTard = async (p: Page) => {
    await p.waitForTimeout(300);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  const n = (x: string) => ({ '~n': x });

  it('les onglets se signalent et suivent le doigt, « Enregistrer » reste à l\'écran, rien ne déborde', async () => {
    const email = `stock-tel-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hédi Mabrouk', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Mabrouk' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const surLeServeur = async (collection: string) => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .filter((o) => o.collection === collection).map((o) => o.contenu);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => {
      if (!location.protocol.startsWith('http')) return;
      sessionStorage.setItem('skanfact.jeton', j);
      localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false }));
    }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(1500);
    await p.goto('about:blank');
    const o = (collection: string, cle: string, rang: number, contenu: Record<string, unknown>) => ({ collection, cle, rang, revision: null, contenu: { id: cle, ...contenu } });
    // Douze articles suivis : la liste à compter dépasse l'écran du téléphone.
    const articles = Array.from({ length: 12 }, (_, i) => o('catalog', `a${i}`, i, { label: `Article ${String(i + 1).padStart(2, '0')}`, unit: 'pièce', unitPrice: n('10'), unitCost: n('8.4'), vatRate: 19, tracked: true, minStock: 0, initialQty: 31, initialCost: n('8.4') }));
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: articles });
    expect(ecrit.statut, JSON.stringify(ecrit.corps)).toBe(200);
    await p.setViewportSize({ width: 390, height: 844 });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/stock`);
    await p.locator('#st-tabs button[data-tab="inventaire"]').waitFor({ state: 'attached', timeout: 20_000 });
    await plusTard(p);
    // La rangée d'onglets déborde : elle le DIT (un fondu au bord), et l'onglet touché vient au milieu.
    const rangee = await p.locator('#st-tabs').evaluate((el) => ({ deborde: el.scrollWidth > el.clientWidth + 1, classe: el.classList.contains('deborde-fin') }));
    expect(rangee).toEqual({ deborde: true, classe: true });
    const series = p.locator('#st-tabs button[data-tab="series"]');
    await series.click();
    await p.waitForTimeout(500);
    const visible = await p.locator('#st-tabs button[data-tab="inventaire"]').evaluate((b) => {
      const r = b.getBoundingClientRect(), t = (b.parentElement as HTMLElement).getBoundingClientRect();
      return r.left >= t.left - 1 && r.right <= t.right + 1;
    });
    expect(visible).toBe(true);
    await p.locator('#st-tabs button[data-tab="inventaire"]').click();
    await p.locator('#st-body .inv-in').first().waitFor();
    // On compte le premier article (30 pour 31) : « Enregistrer 1 écart » est à l'écran, sans défiler.
    await p.locator('#st-body .inv-in').first().fill('30');
    await expect.poll(() => p.locator('#inv-apply').innerText()).toBe('Enregistrer 1 écart');
    // À l'écran, et pas sous la barre d'onglets du bas (elle couvrait le bouton collé au bord) : c'est bien LUI qu'un doigt
    // touche en son milieu.
    const bouton = await p.locator('#inv-apply').evaluate((b) => {
      const r = b.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      return { ecran: r.top >= 0 && r.bottom <= window.innerHeight + 0.5, touche: document.elementFromPoint(x, y) === b };
    });
    expect(bouton).toEqual({ ecran: true, touche: true });
    expect(await p.locator('#inv-apply').isEnabled()).toBe(true);
    await p.waitForTimeout(300);
    await p.screenshot({ path: path.join(PHOTOS, 'stock-tel-1390-143-inventaire.png') });
    await p.locator('#inv-apply').click();
    await p.getByRole('button', { name: 'Enregistrer', exact: true }).last().click();
    await p.locator('#inv-passes [data-inv-annuler]').first().waitFor({ timeout: 15_000 });
    // « Annuler cet inventaire » tient dans sa colonne : il ne passe pas par-dessus la date.
    const passe = await p.locator('#inv-passes [data-inv-annuler]').first().evaluate((b) => {
      const tr = b.closest('tr') as HTMLTableRowElement, d = tr.cells[0].getBoundingClientRect(), r = b.getBoundingClientRect();
      return { chevauche: r.left < d.right - 0.5 && r.top < d.bottom && r.bottom > d.top, page: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    });
    expect(passe).toEqual({ chevauche: false, page: 0 });
    await p.screenshot({ path: path.join(PHOTOS, 'stock-tel-1390-143-passes.png'), fullPage: true });
    expect(erreurs).toEqual([]);
  }, 180_000);
});
