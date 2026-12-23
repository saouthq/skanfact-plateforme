// Les prix, après relecture (1.390.390 ; docs/caisse.md, « Le prix tapé est le prix payé »). Hédi fabrique des poutrelles et tient un
// comptoir : cocher « Produit fabriqué » ne touche pas son prix hors taxe ; une promotion sur ce qu'il fabrique dit ce que la caisse
// vendra ; un prix TTC visé fait son devis au millime, et une ligne en euros ne prend pas un centime au téléphone.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

describe('les prix, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-prix-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // L'atelier de Hédi : il doit la FODEC (1 %), il a une caisse, et un article à 120 TTC qu'il revend.
  const atelier = async () => {
    const email = `hedi-prix-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hédi', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const ent = String((await api('POST', '/entreprises-essai', jeton)).corps.id);
    expect((await api('POST', `/entreprises/${ent}/regles`, jeton, { code: 'fodec.taux', valeur: 10000, debut: '2026-01-01', motif: 'Essai' })).statut).toBe(201);
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Obj[];
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    const devis = (id: string, rang: number, plus: Record<string, unknown>) => ({ collection: 'documents', cle: id, rang, revision: null, contenu: { id, type: 'devis', number: '', status: 'brouillon', date: jour, clientId: 'c1', createdAt: Date.now(), discountRate: 0, withholdingRate: 0, payments: [], ...plus } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Hédi', name: 'Atelier Métal Sfax', city: 'Sfax', fodec: true } },
      { collection: 'accounts', cle: 'k', rang: 0, revision: null, contenu: { id: 'k', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: jour, isDefault: true } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Société Alpha', city: 'Sfax' } },
      { collection: 'catalog', cle: 'grille', rang: 0, revision: null, contenu: { id: 'grille', label: 'Grille de fenêtre', unit: 'u', unitPrice: { '~n': '100.84' }, prixEtiquette: 120, vatRate: 19 } },
      { collection: 'catalog', cle: 'poutre', rang: 1, revision: null, contenu: { id: 'poutre', label: 'Poutrelle', unit: 'u', unitPrice: 50, vatRate: 19, fodec: true } },
      devis('dv1', 0, { subject: 'Salle de bains', lines: [
        { label: 'Robinet', description: '', qty: 2, unit: 'u', unitPrice: { '~n': '546.218487' }, vatRate: 19 },
        { label: 'Pose', description: '', qty: 1, unit: 'u', unitPrice: 100, vatRate: 19 }] }),
      devis('dv2', 1, { subject: 'En euros', currency: 'EUR', rate: { '~n': '3.4' }, lines: [{ label: 'Étude', description: '', qty: 1, unit: 'u', unitPrice: { '~n': '12.55' }, vatRate: 19 }] }),
    ] })).statut).toBe(200);
    const ouvrir = async (ancre: string, largeur = 1440, hauteur = 900) => {
      const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(largeur < 700 ? { isMobile: true, hasTouch: true } : {}) });
      await cx.addInitScript((j) => { if (!location.protocol.startsWith('http')) return; sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); }, jeton);
      const p = await cx.newPage();
      const erreurs: string[] = [];
      p.on('pageerror', (e) => erreurs.push(e.message));
      const aller = async (h: string) => { await p.goto('about:blank'); await p.goto(`${serveur.adresse}/v10/?e=${ent}${h}`); await p.locator('#view h1').first().waitFor({ timeout: 20_000 }); await plusTard(p); };
      await aller(ancre);
      return { cx, p, erreurs, aller };
    };
    return { objets, ouvrir };
  };
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };

  it('cocher « Produit fabriqué » garde le hors taxe ; une promotion sur ce qu\'on fabrique dit ce que la caisse vendra', async () => {
    const { objets, ouvrir } = await atelier();
    const { cx, p, erreurs, aller } = await ouvrir('#/catalogue');
    const champ = async (sel: string) => net(await p.locator(`#modal-root ${sel}`).inputValue());
    await p.locator('#view tr', { hasText: 'Grille de fenêtre' }).first().click();
    await p.locator('#modal-root #cat-ttc').waitFor({ timeout: 10_000 });
    expect([await champ('[name=unitPrice]'), await champ('#cat-ttc')]).toEqual(['100,840', '120,000']);
    // Personne n'a tapé de prix : cochée, la case ne change que le TTC de la facture (121,199, FODEC comprise) ; décochée, 120 revient.
    await p.locator('#modal-root [name=fodec]').check();
    await expect.poll(() => champ('#cat-ttc'), { timeout: 5_000 }).toBe('121,199');
    expect(Number((await champ('[name=unitPrice]')).replace(',', '.'))).toBe(100.84);
    expect(net(await p.locator('#modal-root #marge-hint').innerText())).toContain('Sur une facture : 121,199 DT, FODEC comprise. À la caisse : 120,000 DT, sans FODEC.');
    await p.locator('#modal-root [name=fodec]').uncheck();
    await expect.poll(() => champ('#cat-ttc'), { timeout: 5_000 }).toBe('120,000');
    await p.locator('#modal-root [name=fodec]').check();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'prix-390-1-fabrique.png') });
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await objets()).find((o) => o.cle === 'grille')?.contenu.fodec, { timeout: 10_000 }).toBe(true);
    const grille = (await objets()).find((o) => o.cle === 'grille')?.contenu;
    expect(grille?.unitPrice).toEqual({ '~n': '100.84' });
    expect(grille).not.toHaveProperty('prixEtiquette');

    // La promotion tapée 49 TTC : la poutrelle se vendra 48,999, et la ligne le dit.
    await aller('#/listeprix/new/promotion');
    await p.locator('#lp-lignes [data-lk=itemId]').first().selectOption('poutre');
    await p.locator('#lp-lignes [data-lk=prix]').first().fill('49');
    await p.keyboard.press('Tab');
    await expect.poll(async () => net(await p.locator('#lp-lignes .lp-caisse').first().innerText().catch(() => '')), { timeout: 5_000 }).toBe('à la caisse : 48,999 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'prix-390-2-promotion.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('un devis tapé TTC : le hors taxe gardé se lit en entier, et « Prix TTC visé » ne réécrit que ce qu\'on change', async () => {
    const { ouvrir } = await atelier();
    const { cx, p, erreurs } = await ouvrir('#/doc/dv1');
    const total = async () => net(await p.locator('#totals').innerText().catch(() => ''));
    await expect.poll(total, { timeout: 15_000 }).toContain('1 419,000');
    await p.locator('.ed-seg [data-prix=ttc]').first().click();
    await expect.poll(async () => net(await p.locator('#lines [data-htg="0"]').innerText().catch(() => '')), { timeout: 5_000 }).toBe('HT 546,218487');
    expect(net(await p.locator('#lines [data-htg="1"]').innerText())).toBe('HT 100,000');
    await p.locator('#calc-prix').first().click();
    await p.locator('#modal-root [data-mode=ttc]').click();
    // Rien n'a changé : rien à appliquer.
    expect(net(await p.locator('#modal-root [data-ttc="0"]').inputValue())).toBe('650');
    expect(await p.locator('#modal-root #ok').isDisabled()).toBe(true);
    // La pose à 49 TTC, en dix fois plus : le robinet garde son prix, la pose prend exactement 49.
    await p.locator('#modal-root [data-ttc="1"]').fill('49');
    await expect.poll(async () => net(await p.locator('#modal-root #ok').innerText()), { timeout: 5_000 }).toBe('Appliquer à la ligne');
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => net(await p.locator('#lines [data-htg="1"]').innerText().catch(() => '')), { timeout: 5_000 }).toBe('HT 41,176471');
    expect(net(await p.locator('#lines [data-htg="0"]').innerText())).toBe('HT 546,218487');
    await p.locator('#lines tr[data-i="1"] [data-k=qty]').fill('10');
    await p.locator('#lines tr[data-i="1"] [data-k=qty]').dispatchEvent('change');
    await expect.poll(total, { timeout: 5_000 }).toContain('1 790,000');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'prix-390-3-devis.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone, une ligne en euros dit le même prix TTC que le bas de sa feuille', async () => {
    const { ouvrir } = await atelier();
    const { cx, p, erreurs } = await ouvrir('#/doc/dv2', 390, 844);
    await p.locator('[data-tel-l="0"]').click({ timeout: 15_000 });
    await expect.poll(async () => net(await p.locator('#tf-ttc-tot').innerText().catch(() => '')), { timeout: 5_000 }).toBe('soit 14,93 TTC');
    expect(net(await p.locator('.t-feuille [data-tf-ttc]').inputValue())).toBe('14,93');
    expect(net(await p.locator('.t-feuille [data-tf=unitPrice]').inputValue())).toBe('12,55');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'prix-390-4-euros.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
