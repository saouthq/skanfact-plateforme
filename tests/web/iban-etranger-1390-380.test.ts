// Facturer à l'étranger (1.390.380 ; demande de Skander, 22/12/2026) : on vire sur un IBAN et un code SWIFT, pas sur un RIB.
// À la souris : le RIB tapé, l'IBAN se calcule sous les yeux ; le code SWIFT mal formé se dit ; enregistré, l'aperçu d'une
// facture en anglais imprime l'IBAN et le SWIFT, celui d'une facture tunisienne garde le RIB.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

describe('IBAN et SWIFT sur une facture vers un autre pays (1.390.380)', () => {
  let nav: Browser; let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-iban-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    // Rien « à venir » : la caisse et la facture électronique ont leur page (elles restent cachées tant qu'elles sont à
    // venir : tests/web/a-venir-1379.test.ts).
    process.env.SKANFACT_A_VENIR = '';
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    await admin.connect();
    nav = await chromium.launch({ ignoreDefaultArgs: ['--hide-scrollbars'], env: { ...process.env, LANG: 'C.UTF-8' } });
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await admin.end(); await nav?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (m: string, c: string, j?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${c}`, { method: m, headers: { ...(j ? { authorization: `Bearer ${j}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const t = await r.text(); return { statut: r.status, corps: (t ? JSON.parse(t) : {}) as Record<string, unknown> };
  };
  const personne = async (nom: string) => {
    const email = `${nom.toLowerCase()}.${Date.now()}${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const c = await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
    return { email, j: String(c.corps.jeton) };
  };
  // Leila, son atelier de couture en nom propre, la fiche faite par l'API.
  const monter = async (plus: Record<string, unknown> = {}) => {
    const leila = await personne('Leila');
    const ent = String((await api('POST', '/entreprises', leila.j, { raisonSociale: 'Atelier Leila Gharbi' })).corps.id);
    const o = (await api('GET', `/entreprises/${ent}/dossier-v10`, leila.j)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const f = o.find((x) => x.collection === '_racine' && x.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, leila.j, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: f ? f.revision : null,
      contenu: { ...(f ? f.contenu : {}), setupDone: true, activity: 'commerce', formeJuridique: 'physique', address: 'Rue de Marseille 7\n1000 Tunis', phone: '+216 71 333 444', ...plus } }] })).statut).toBe(200);
    return { j: leila.j, ent, email: leila.email };
  };
  const ouvrir = async (x: { j: string; ent: string }, adresse: string, telephone = false) => {
    const cx = await nav.newContext({ viewport: telephone ? { width: 390, height: 844 } : { width: 1440, height: 810 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(telephone ? { hasTouch: true } : {}) });
    await cx.addInitScript((jj) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', jj); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, x.j);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${x.ent}${adresse}`);
    await p.locator(adresse ? '#rg' : '#view h1').first().waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3000 }).catch(() => undefined);
    return { p, erreurs };
  };

  it('le RIB tapé donne l\'IBAN ; la facture tunisienne garde le RIB, celle pour l\'étranger porte l\'IBAN et le SWIFT', async () => {
    const x = await monter({ matricule: '7654323B/A/M/000', activity: 'informatique', formeJuridique: 'morale' });
    const { p, erreurs } = await ouvrir(x, '#/parametres/entreprise');
    const iban = p.locator('#rg-iban');
    expect(await iban.innerText()).toBe('il se calcule sur ton RIB');
    expect(await p.locator('#rg-iban-copier').isDisabled()).toBe(true);
    await p.locator('#pf [name="rib"]').fill('07040005810111129653');
    await expect.poll(async () => net(await iban.innerText())).toBe('TN59 0704 0005 8101 1112 9653');
    const bic = p.locator('#pf [name="bic"]'), note = p.locator('.field:has([name="bic"]) .rib-note');
    await bic.fill('BIATTN'); await expect.poll(() => note.innerText()).toBe('8 ou 11 caractères');
    await bic.fill('biattntt'); await expect.poll(() => note.innerText()).toBe('');
    await p.locator('#p-banque').scrollIntoViewIfNeeded();
    await p.locator('#rg-iban').evaluate((e) => e.scrollIntoView({ block: 'center' }));
    await p.screenshot({ path: path.join(PHOTOS, 'iban-1-banque.png') });
    await p.locator('#save').click();
    await expect.poll(async () => {
      const o = (await api('GET', `/entreprises/${x.ent}/dossier-v10`, x.j)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[];
      const c = o.find((y) => y.collection === '_racine' && y.cle === 'company')?.contenu; return [c?.rib, c?.bic];
    }, { timeout: 10_000 }).toEqual(['07040005810111129653', 'BIATTNTT']);
    // La même entreprise, la même facture : le client tunisien, puis celui de Lyon en euros.
    await p.evaluate(() => { location.hash = '#/parametres/modele'; });
    const papier = async () => net(await p.frameLocator('#rg-apercu').locator('body').innerText());
    await expect.poll(papier, { timeout: 10_000 }).toMatch(/RIB 07040005810111129653/);
    expect(await papier()).not.toMatch(/IBAN|SWIFT/);
    const lyon = await p.evaluate(() => { const C = (window as unknown as { SkanCore: { documentHtml: (d: unknown, c: unknown, s: unknown, o: unknown) => string } }).SkanCore;
      return C.documentHtml({ type: 'facture', number: 'FAC-2026-009', date: '2026-12-22', dueDate: '2027-01-22', currency: 'EUR', exchangeRate: 3.4, export: true, lang: 'fr', lines: [{ label: 'Maintenance', qty: 1, unitPrice: 900, vatRate: 0 }], applyStamp: false },
        { name: 'Boulangerie Lyon', address: '4 rue Mercière, 69002 Lyon', matricule: 'FR40303265045' }, { name: 'Atelier Leila Gharbi', currency: 'DT', matricule: '7654323B/A/M/000', bank: 'BIAT', rib: '07040005810111129653', bic: 'BIATTNTT' }, {}); });
    const q = await p.context().newPage(); await q.setViewportSize({ width: 794, height: 1123 }); await q.setContent(lyon);
    expect(net(await q.locator('body').innerText())).toMatch(/IBAN TN59 0704 0005 8101 1112 9653 SWIFT\/BIC BIATTNTT/);
    // L'IBAN tient sur une ligne, dans son bloc.
    expect(await q.evaluate(() => { const v = [...document.querySelectorAll('.info .row')].find((r) => /IBAN/.test(r.textContent || '')) as HTMLElement, i = v.closest('.info') as HTMLElement, m = v.querySelector('.num') as HTMLElement; return { lignes: m.getClientRects().length, memeColonne: new Set([...i.querySelectorAll('.row > span:last-child')].map((e) => Math.round(e.getBoundingClientRect().left))).size === 1, dedans: m.getBoundingClientRect().right <= i.getBoundingClientRect().right + 1 }; })).toEqual({ lignes: 1, memeColonne: true, dedans: true });
    await q.screenshot({ path: path.join(PHOTOS, 'iban-2-lyon.png') });
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);
});
