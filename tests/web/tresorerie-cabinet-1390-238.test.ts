// (1.390.238, essai A du 13/09/2028) Chez Électro Nour Sud, la trésorerie comptait à payer le 28/09 la déclaration d'août
// que le cabinet avait déposée ET payée (le calendrier de la même gérante disait « Déposée par ton cabinet ») ; et deux
// dépenses payées en espèces, sans caisse créée, sortaient de la banque sans que rien ne le dise.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la trésorerie de la gérante : la déclaration payée par le cabinet, les espèces sans caisse (1.390.238)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-dm-payee-1390235-'));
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
  // Ce que le point de contact envoie : un nombre non entier en texte exact (web/public/plateforme/pont.js).
  const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
    : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const page = async (jeton: string, erreurs: string[]) => {
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    return p;
  };

  const plusTard = async (p: import('playwright-core').Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const espace = (x: string) => x.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

  it('la prévision ne compte plus la déclaration que le cabinet a payée ; les espèces sans caisse se disent', async () => {
    const [aa, mm] = aujourdhui.slice(0, 7).split('-').map(Number) as [number, number];
    const y = mm === 1 ? aa - 1 : aa, m = mm === 1 ? 12 : mm - 1, ym = `${y}-${String(m).padStart(2, '0')}`;
    const tot = Number(aujourdhui.slice(8, 10)) >= 3;
    const deposeLe = tot ? `${aujourdhui.slice(0, 8)}01` : `${ym}-27`, payeLe = tot ? `${aujourdhui.slice(0, 8)}02` : `${ym}-28`;
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Ben Salah Expertise' })).corps;
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Électro Wafa SARL' })).corps.id);
    // La mission ne confie PAS la paie : Amira fait ses bulletins ; le cabinet dépose la déclaration du mois (TVA et salaires).
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: y, ouverture: [] })).statut).toBe(201);
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Amira Trabelsi', address: 'Avenue Habib Bourguiba\n3000 Sfax' } }] })).statut).toBe(200);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sami = { id: 's1', name: 'Sami Gharbi', grossSalary: 1234.5, hireDate: `${ym}-01`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };
    const saisie = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bul = { id: 'b-s1', employeeId: 's1', year: y, month: m, ...saisie, computed: ecran.computePayslip(sami, saisie, ecran.baremesPaie({})), paidDate: aujourdhui, remisLe: aujourdhui, accountId: '', method: 'especes', reference: '', issuedAt: aujourdhui };
    const client = async (changements: { collection: string; cle: string; contenu: unknown }[]) => (await api('POST', `/entreprises/${ent}/dossier-v10`, patron,
      { changements: changements.map((c) => ({ ...c, rang: null, revision: null, contenu: encoder(c.contenu) })) })).statut;
    expect(await client([{ collection: 'employees', cle: 's1', contenu: sami }])).toBe(200);
    // Un seul compte, la banque : pas de caisse.
    expect(await client([{ collection: 'accounts', cle: 'biat', contenu: { id: 'biat', name: 'BIAT Sfax', kind: 'banque', bank: 'BIAT', rib: '', opening: 9000, openingDate: `${ym}-01`, isDefault: true, statementBalance: '' } }])).toBe(200);
    expect(await client([{ collection: 'payslips', cle: 'b-s1', contenu: bul }])).toBe(200);
    expect((await api('PUT', `/entreprises/${ent}/compta/declarations/${ym}`, associe, { cases: { aDecaisser: '605,262' } })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${ym}/pointer`, associe, { quoi: 'deposee', le: deposeLe })).statut).toBeLessThan(300);

    const erreurs: string[] = [];
    const p = await page(patron, erreurs);
    // Une déclaration à payer se lit par deux chemins : celle qui vient (`tvaPayeeAilleurs`, ce que cet essai tient), et, son échéance passée, celle qui est en retard
    // (`tvaEchue`). Après le 28, on ouvre donc la page le 20 : sa preuve est restée muette un 29 décembre.
    if (Number(aujourdhui.slice(8, 10)) > 28) await p.context().clock.setFixedTime(new Date(`${aujourdhui.slice(0, 8)}20T09:00:00Z`));
    const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const prevision = async () => {
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/tresorerie`);
      await p.reload();
      await p.locator('#t-tabs').waitFor({ timeout: 20_000 });
      await plusTard(p);
      await p.locator('#t-tabs [data-tab="prevision"]').click();
    };
    // Le nom des Échéances (1.390.470) : « Déclaration de novembre », l'année quand ce n'est pas celle d'aujourd'hui.
    const nomDuMois = MOIS[m - 1] as string, declaration = `Déclaration ${/^[ao]/.test(nomDuMois) ? 'd\'' : 'de '}${nomDuMois}${y === aa ? '' : ` ${y}`}`;
    // 1. Déposée seulement : la gérante la paie encore, la prévision la compte.
    await prevision();
    await expect.poll(async () => espace(await p.locator('#t-body').innerText().catch(() => '')), { timeout: 20_000 }).toContain(declaration);
    // 2. Payée par le cabinet : elle ne sort plus de la prévision.
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${ym}/pointer`, associe, { quoi: 'payee', le: payeLe })).statut).toBeLessThan(300);
    await prevision();
    await expect.poll(async () => espace(await p.locator('#t-body').innerText().catch(() => '')).length, { timeout: 20_000 }).toBeGreaterThan(20);
    await expect.poll(async () => espace(await p.locator('#t-body').innerText().catch(() => '')), { timeout: 20_000 }).not.toContain(declaration);
    // 3. Le salaire payé en espèces, sans caisse : compté sur la banque, la page le dit et offre la caisse.
    await expect.poll(async () => espace(await p.locator('#tr-sans-caisse').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('1 mouvement en espèces est compté sur « BIAT Sfax »');
    await p.locator('#tr-creer-caisse').click();
    await p.locator('#modal-root .modal').last().waitFor({ timeout: 10_000 });
    expect(erreurs).toEqual([]);
  }, 240_000);
});
