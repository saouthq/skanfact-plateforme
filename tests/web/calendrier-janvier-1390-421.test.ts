// (1.390.421) Janvier, dans la Comptabilité de l'entreprise suivie par un cabinet : le calendrier ne lisait que les déclarations de
// l'année qui commence, et disait « Aucun mois terminé à déclarer en 2027 » quand décembre était à déposer et octobre en retard.
// Il montre décembre, dont la date limite tombe en janvier, et les mois de l'an passé où il reste quelque chose à faire. Au 15 janvier 2027.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ouvrirOnglet } from './livres.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('(1.390.421) le calendrier en janvier montre les déclarations du cabinet de l\'année finie', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cal-janvier-'));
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
    if (!r.ok) throw new Error(`${methode} ${chemin} : ${r.status} ${texte.slice(0, 200)}`);
    return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
  };

  it('décembre, un mois en retard, un mois qui a changé, un mois à verser ; un mois réglé ne revient pas', async () => {
    const personne = async (nom: string) => {
      const email = `p-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      const j = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
      await api('POST', '/moi/code', j, { methode: 'application' });
      return j;
    };
    const leila = await personne('Leila Ennour');
    const cab = (await api('POST', '/cabinets', leila, { nom: 'Cabinet Ennour' })) as { id: string; code: string };
    const mourad = await personne('Mourad Triki');
    const ent = String((await api('POST', '/entreprises-essai', mourad)).id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, mourad);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, mourad, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations'] })).mandat);
    await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, leila);
    // Il tient le dossier depuis septembre : le retard d'octobre est le sien, quel que soit le jour où cet essai se joue.
    const admin = new pg.Client({ connectionString: inject('pgAdmin') });
    await admin.connect();
    await admin.query('update socle.mandat set debut = $2 where id = $1', [mandat, '2026-09-01']);
    await admin.end();
    // Un achat de 100 dinars à 19 % chaque mois, d'août à décembre : 19 dinars de TVA déductible.
    const mois = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12'];
    await api('POST', `/entreprises/${ent}/dossier-v10`, mourad, { changements: [
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Emballages du Centre' } },
      ...mois.map((m, i) => ({ collection: 'purchases', cle: `a${m}`, rang: i, revision: null, contenu: { id: `a${m}`, kind: 'facture', number: `EC-${m}`, date: `${m}-10`, dueDate: `${m}-10`, supplierId: 's1', currency: 'DT',
        fees: 0, withholdingRate: 0, category: 'Emballages', createdAt: 5, attachments: [], payments: [], lines: [{ label: 'Cartons', qty: { '~n': '1' }, unitPrice: { '~n': '100.000' }, vatRate: 19, destination: 'charge' }] } })),
    ] });
    const deposer = async (periode: string, le: string, cases: Record<string, string>) => {
      await api('PUT', `/entreprises/${ent}/compta/declarations/${periode}`, leila, { cases });
      await api('POST', `/entreprises/${ent}/compta/declarations/${periode}/pointer`, leila, { quoi: 'deposee', le });
    };
    await deposer('2026-08', '2026-09-25', { tvaCollectee: '0', tvaDeductible: '19' });
    await deposer('2026-09', '2026-10-27', { tvaCollectee: '0', tvaDeductible: '10' });
    await deposer('2026-11', '2026-12-20', { tvaCollectee: '169', tvaDeductible: '19', aDecaisser: '150' });

    const entrer = async (c: BrowserContext, jeton: string) => {
      await c.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
      await c.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    };
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    const quinze = new Date('2027-01-15T10:00:00+01:00');
    await cx.clock.setFixedTime(quinze);
    await entrer(cx, mourad);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/compta`);
    await p.locator('#c-tabs').waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#c-tabs [data-tab="calendrier"]').click();
    // (1.390.462) La page des échéances : ce qui est en retard chez lui, ce qui arrive (décembre, en janvier), ce qu'il a déposé l'an passé.
    const dit = async (ou: string) => net(await p.locator(ou).innerText().catch(() => ''));
    await expect.poll(() => dit('#ec-faites'), { timeout: 20_000 }).toMatch(/novembre 2026/);
    expect(await dit('#ec-avenir [data-ec="tva-2026-12"]')).toMatch(/^28 janv\. Déclaration de décembre 2026 ton cabinet la dépose/);
    expect(await dit('[data-ec-faite="tva-2026-11"]')).toBe('Déclaration de novembre 2026 déposée par ton cabinet le 20 décembre 150,000 DT à verser tes pièces ont changé depuis');
    expect(await dit('#ec-cabinet [data-ec="tva-2026-10"]')).toMatch(/^28 nov\. Déclaration d'octobre 2026 pas encore préparée/);
    expect(await dit('[data-ec-faite="tva-2026-09"]')).toBe('Déclaration de septembre 2026 déposée par ton cabinet le 27 octobre tes pièces ont changé depuis');
    await p.screenshot({ path: path.join(PHOTOS, 'calendrier-janvier-1.png'), fullPage: true });
    // « Tes pièces ont changé depuis » mène à la TVA du mois, dans SON année : 2026, pas celle qui commence.
    await p.locator('[data-ec-tva="2026-09"]').click();
    await expect.poll(async () => net(await p.locator('#vat-ecart p').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Tes pièces de septembre 2026 disent/);
    expect(await p.locator('#c-year').inputValue()).toBe('2026');
    expect(await p.locator('#c-month').inputValue()).toBe('09');

    // Une entreprise qui n'a encore que ses salaires garde l'année finie dans sa Comptabilité.
    const hatem = await personne('Hatem Triki');
    const salaires = String((await api('POST', '/entreprises-essai', hatem)).id);
    const cx2 = await navigateur.newContext({ locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx2.clock.setFixedTime(quinze);
    await entrer(cx2, hatem);
    const q = await cx2.newPage();
    await q.goto(`${serveur.adresse}/v10/?e=${salaires}#/compta`);
    await q.locator('#c-tabs').waitFor({ timeout: 30_000 });
    await ouvrirOnglet(q, 'ventes');
    await q.locator('#c-year').waitFor({ timeout: 30_000 });
    await q.evaluate(() => {
      (window as unknown as { __data: { payslips: unknown[] } }).__data.payslips = [{ id: 'b1', employeeId: 'e1', year: 2026, month: 12 }];
      location.hash = '#/devis';
    });
    await q.locator('#c-year').waitFor({ state: 'detached', timeout: 15_000 });
    await q.evaluate(() => { location.hash = '#/compta'; });
    await q.locator('#c-year').waitFor({ timeout: 15_000 });
    expect(await q.locator('#c-year option').evaluateAll((l) => l.map((o) => (o as HTMLOptionElement).value))).toEqual(['2027', '2026']);
    expect(erreurs).toEqual([]);
    await cx2.close();
    await cx.close();
  }, 180_000);
});
