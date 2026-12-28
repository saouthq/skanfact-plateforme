// (1.390.396, essai 4, l'agence de Youssef : Y42, Y45, Y46) Trois phrases fausses : une déclaration de salaires passée, absente de
// « Ce que tu verses, et quand » ; « Aucune retenue sur un fournisseur » chez qui les achats sont cachés ; « 2 deviss ».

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

describe('les détails trouvés par l\'agence (1.390.396)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-agence-1390396-'));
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

  it('une déclaration passée se lit dans « Ce que tu verses », chez la gérante et chez qui n\'a que la paie ; l\'état annuel dit les achats cachés ; « 2 devis »', async () => {
    const plusOuMoins = (n: number) => { const [a, m] = aujourdhui.slice(0, 7).split('-').map(Number) as [number, number]; const t = a * 12 + m - 1 + n; return { a: Math.floor(t / 12), m: (t % 12) + 1, ym: `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}` }; };
    // Deux mois plus tôt : sa date limite (le 28 du mois suivant, au plus) est toujours passée.
    const { a: y, m, ym } = plusOuMoins(-2);
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Ben Salah Expertise' })).corps;
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Studio Wafa SARL' })).corps.id);
    // La mission confie les déclarations, pas la paie : le cabinet dépose, l'entreprise fait ses bulletins.
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Amira Trabelsi', address: 'Avenue Habib Bourguiba\n3000 Sfax' } }] })).statut).toBe(200);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sami = { id: 's1', name: 'Sami Gharbi', grossSalary: 1234.5, hireDate: `${ym}-01`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };
    const saisie = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bul = { id: 'b-s1', employeeId: 's1', year: y, month: m, ...saisie, computed: ecran.computePayslip(sami, saisie, ecran.baremesPaie({})), paidDate: aujourdhui, remisLe: aujourdhui, accountId: '', method: 'especes', reference: '', issuedAt: aujourdhui };
    const devis = (n: number) => ({ id: `d${n}`, type: 'devis', number: `DEV-${aujourdhui.slice(0, 4)}-00${n}`, status: 'envoyée', date: aujourdhui, clientId: 'c1', projectId: 'p1', currency: 'DT', exchangeRate: 1, lines: [{ label: `Lot ${n}`, qty: 1, unitPrice: 1236.75 * n, vatRate: 19, cost: 411.25 }] });
    const envoi = await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [
      { collection: 'employees', cle: 's1', contenu: sami }, { collection: 'payslips', cle: 'b-s1', contenu: bul },
      { collection: 'clients', cle: 'c1', contenu: { id: 'c1', name: 'Carthage Textile', address: 'Rue de Marseille, Tunis' } },
      { collection: 'projects', cle: 'p1', contenu: { id: 'p1', name: 'Campagne de printemps', clientId: 'c1', status: 'en-cours' } },
      { collection: 'documents', cle: 'd1', contenu: devis(1) }, { collection: 'documents', cle: 'd2', contenu: devis(2) },
    ].map((c, i) => ({ ...c, rang: i, revision: null, contenu: encoder(c.contenu) })) });
    expect(envoi.statut, JSON.stringify(envoi.corps).slice(0, 300)).toBe(200);
    // Dorra n'a que la paie : ni la messagerie du cabinet, ni les achats.
    const email = `dorra-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Dorra', motDePasse: 'Un-bon-mot-de-passe' });
    const dorra = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', dorra, { methode: 'application' });
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, patron, { email, roles: ['paie'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', dorra, { jeton: inv })).statut).toBe(200);

    const erreurs: string[] = [];
    const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
    const nomDuMois = `Déclaration ${/^[ao]/.test(MOIS[m - 1] as string) ? 'd\'' : 'de '}${MOIS[m - 1]}${y === Number(aujourdhui.slice(0, 4)) ? '' : ` ${y}`} : retenues et taxes sur les salaires`;
    for (const [qui, jeton] of [['gérante', patron], ['paie', dorra]] as const) {
      const p = await page(jeton, erreurs);
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/paie`);
      await p.locator('#p-tabs').waitFor({ timeout: 20_000 });
      await plusTard(p);
      await p.locator('#p-tabs [data-tab="bulletins"]').click();
      await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
      const ligne = p.locator('#dc-verses li').filter({ hasText: nomDuMois });
      await expect.poll(() => ligne.count(), { timeout: 20_000, message: qui }).toBe(1);
      expect(espace(await ligne.innerText()), qui).toContain('pas encore déposée par ton cabinet');
      expect(espace(await p.locator('#dc-qui').innerText()), qui).toContain('Ton cabinet dépose la déclaration du mois');
      if (y === Number(aujourdhui.slice(0, 4))) expect(espace(await p.locator(`#p-mois [data-p-mois="${m}"] small`).innerText()), qui).toBe('non déclarée');
      await p.locator('#dc-vues [data-dc="annee"]').click(); // (1.390.465) une déclaration à la fois
      await expect.poll(() => p.locator('#an-panneau:visible').count(), { timeout: 10_000 }).toBe(1);
      const annuel = espace(await p.locator('#an-panneau').innerText());
      if (qui === 'paie') {
        expect(await p.locator('#an-achats-caches').count()).toBe(1);
        expect(annuel).toContain('Ton rôle ne montre pas les achats'); expect(annuel).not.toContain('Aucune retenue à la source opérée');
        await p.locator('#an-panneau').scrollIntoViewIfNeeded();
        await p.screenshot({ path: path.join(PHOTOS, 'agence-1-paie-seule.png') });
      } else {
        expect(annuel).toContain('Aucune retenue à la source opérée');
        await p.locator('#dc-verses').scrollIntoViewIfNeeded();
        await p.screenshot({ path: path.join(PHOTOS, 'agence-2-verses.png') });
        // L'affaire : deux devis, « 2 devis » (l'écran ajoutait un « s »).
        await p.goto(`${serveur.adresse}/v10/?e=${ent}#/affaire/p1`);
        await expect.poll(async () => espace(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain('2 devis');
        expect(espace(await p.locator('#view').innerText())).not.toMatch(/deviss/);
      }
      await p.context().close();
    }
    expect(erreurs).toEqual([]);
  }, 240_000);
});
