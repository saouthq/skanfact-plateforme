// (1.390.237, essai B du 14/07/2028) La paie au cabinet : en janvier 2027, les quatre salariés de Samia, payés en décembre
// 2026, se disaient « nouveau ce mois » (« 4 embauches ce mois ») ; et des bulletins validés dans un exercice clos
// laissaient l'étape « Écriture de paie » orange, sans phrase ni geste.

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

describe('la paie au cabinet : janvier comparé à décembre, l\'écriture d\'un exercice clos (1.390.237)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-paie-cab-1390237-'));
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
  const espace = (x: string) => x.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

  it('janvier ne dit pas « nouveau » des salariés payés en décembre ; un exercice clos dit pourquoi l\'écriture n\'est pas là', async () => {
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Cabinet Hatem Ben Youssef' })).corps;
    const cabinet = String(cab.id);
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Dar Jerba SARL' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    for (const an of [2025, 2026]) expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: an, ouverture: [] })).statut).toBe(201);
    const cloture = await api('POST', `/entreprises/${ent}/compta/exercices/2025/cloturer`, associe, {});
    expect(cloture.statut, JSON.stringify(cloture.corps)).toBe(200);
    // La fiche de Dar Jerba porte son matricule CNSS ; celle du dossier au Cabinet en porte un autre.
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Nadia Ben Salah', cnss: '654321-11' } }] })).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, associe, { contenu: { cnssEmployeur: '123456-72' }, revision: null })).statut).toBe(200);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sal = (id: string, name: string, brut: number) => ({ id, name, grossSalary: brut, hireDate: '2022-03-01', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] });
    const S = [sal('s1', 'Sami Gharbi', 1234.5), sal('s2', 'Mouna Jaziri', 987.25)];
    const bul = (x: ReturnType<typeof sal>, y: number, m: number) => {
      const saisie = { gross: x.grossSalary, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
      return { id: `b-${x.id}-${y}-${m}`, employeeId: x.id, year: y, month: m, ...saisie, computed: ecran.computePayslip(x, saisie, ecran.baremesPaie({})), accountId: '', method: 'especes', reference: '', issuedAt: `${y}-${String(m).padStart(2, '0')}-28`, valideLe: `${y}-${String(m).padStart(2, '0')}-28` };
    };
    const ecrire = async (changements: { collection: string; cle: string; contenu: unknown }[]) => api('POST', `/entreprises/${ent}/paie/dossier`, associe,
      { changements: changements.map((c) => ({ ...c, rang: null, revision: null, contenu: encoder(c.contenu) })) });
    expect((await ecrire(S.map((x) => ({ collection: 'employees', cle: x.id, contenu: x })))).statut).toBe(200);
    const poses = await ecrire(S.flatMap((x) => [{ ...bul(x, 2025, 11), valideLe: null }, bul(x, 2025, 12), bul(x, 2026, 1)]).map((b) => ({ collection: 'payslips', cle: b.id, contenu: b })));
    expect(poses.statut, JSON.stringify(poses.corps)).toBe(200);

    const erreurs: string[] = [];
    const p = await page(associe, erreurs);
    const paieDe = async (an: number, mois: number) => {
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/paie/${an}`);
      await p.reload();
      await p.locator('#pa-mois').waitFor({ timeout: 20_000 });
      await plusTard(p);
      await p.locator('#pa-mois').selectOption(String(mois));
    };
    // 1. Janvier 2026 se compare à décembre 2025 : ni « nouveau », ni « 2 embauches ce mois ».
    await paieDe(2026, 1);
    await expect.poll(async () => espace(await p.locator('#pa-bulletins').innerText().catch(() => '')), { timeout: 20_000 }).toContain('Sami Gharbi');
    const tableau = espace(await p.locator('#pa-bulletins').innerText());
    expect(tableau).not.toContain('nouveau');
    expect(espace(await p.locator('#view').innerText())).not.toContain('embauches ce mois');
    // 2. Décembre 2025, exercice clos : l'étape dit pourquoi l'écriture n'est pas là, et le bandeau mène à « Rouvrir ».
    await paieDe(2025, 12);
    await expect.poll(async () => espace(await p.locator('#pa-clos').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('L\'exercice 2025 est clos : l\'écriture de paie de décembre ne peut pas s\'y écrire.');
    expect(espace(await p.locator('#pa-frise').innerText())).toContain('l\'exercice 2025 est clos : à rouvrir pour l\'écrire');
    // (1.390.238, essai B du 14/09/2028) Valider des bulletins dans l'exercice clos : le toast ne dit plus l'écriture « au brouillard ».
    await paieDe(2025, 11);
    await p.locator('#pa-valider-bul').click({ timeout: 20_000 });
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(async () => espace(await p.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('L\'exercice 2025 est clos : l\'écriture de paie de novembre ne s\'y écrit pas tant qu\'il n\'est pas rouvert.');
    expect(espace(await p.locator('#toast').innerText())).not.toContain('au brouillard');
    await paieDe(2025, 12);
    await p.locator('#pa-vers-exercice').click();
    await expect.poll(() => p.url(), { timeout: 10_000 }).toContain(`/dossier/${ent}/comptabilite/exercice/2025`);
    // 3. Le fichier CNSS : les deux matricules sont dits avant le fichier ; vidé au dossier, c'est celui du client qui sert.
    await paieDe(2026, 1);
    await p.locator('.pa-so [data-pa-vue="cnss"]').click();
    await expect.poll(async () => espace(await p.locator('#pa-cnss-deux').innerText().catch(() => '')), { timeout: 20_000 })
      .toContain('Deux matricules CNSS employeur — la fiche du dossier porte 123456-72, celle de Dar Jerba SARL porte 654321-11.');
    await p.locator('#pa-cnss-deux [data-pa-emp="employeur"]').click();
    await p.locator('#f-cnss').waitFor();
    await p.locator('#f-cnss').fill('');
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(() => p.locator('#pa-cnss-deux').count(), { timeout: 20_000 }).toBe(0);
    await expect.poll(async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { cnssEmployeur?: string } }[])
      .find((f) => f.entreprise === ent)?.contenu.cnssEmployeur ?? '', { timeout: 20_000 }).toBe('');
    await expect.poll(async () => espace(await p.locator('#pa-fichier-bloc').innerText().catch(() => '')), { timeout: 20_000 }).toContain('Sami Gharbi');
    expect(espace(await p.locator('#pa-fichier-bloc').innerText())).not.toContain('Le matricule CNSS de l\'employeur');
    expect(erreurs).toEqual([]);
  }, 240_000);
});
