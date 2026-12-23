// 1.390.394 (N49, essai du Cabinet) — Une pièce arrivée après le dépôt de son mois, à la souris.
//   - avril reporte le crédit DÉPOSÉ en mars, et déduit la TVA des relevés de janvier à mars sur sa ligne ;
//   - janvier garde les chiffres déposés, dit ce qui lui est arrivé et où cela se déclare ;
//   - préparée, la déclaration d'avril garde au serveur la part des mois d'avant ; déposée, plus rien ne se redemande, et mai
//     part du crédit déposé.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('1.390.394 — une pièce arrivée après le dépôt', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-tard-'));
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
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();

  it('avril reporte le crédit déposé en mars, nomme la TVA arrivée depuis, et janvier garde ses chiffres', async () => {
    const email = `associe-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Associe', motDePasse: 'Un-bon-mot-de-passe' });
    const associe = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', associe, { methode: 'application' });
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const epicerie = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Épicerie du Port' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${epicerie}/compta/exercices`, associe, { annee: 2025, ouverture: [
      { compte: '4364', libelle: 'Crédit de TVA à reporter', debit: '846,215' }, { compte: '101', libelle: 'Capital', credit: '846,215' }] })).statut).toBe(201);
    const url = `/entreprises/${epicerie}/compta`, dt = (v: number) => v.toFixed(3).replace('.', ',');
    const saisir = async (date: string, journal: string, piece: string, lignes: [string, number, number][]) => {
      const r = await api('POST', `${url}/ecritures`, associe, { date, journal, piece, libelle: piece, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit: debit ? dt(debit) : '', credit: credit ? dt(credit) : '' })) });
      expect([r.statut, r.corps.motif]).toEqual([201, undefined]);
      return String(r.corps.id);
    };
    const valider = async (ids: string[]) => { expect((await api('POST', `${url}/ecritures/valider`, associe, { ids })).statut).toBe(200); };
    const mois = (n: number) => `2025-0${n}`;
    for (const [n, collectee, deductible] of [[1, 532.368, 370.4], [2, 493.182, 385.805], [3, 563.45, 397.043], [4, 546.238, 408.368]] as const) {
      await valider([await saisir(`${mois(n)}-10`, 'VT', `F-${n}`, [['411', collectee * 2, 0], ['7071', 0, collectee], ['4367', 0, collectee]]),
        await saisir(`${mois(n)}-12`, 'AC', `A-${n}`, [['607', deductible, 0], ['4366', deductible, 0], ['401', 0, deductible * 2]])]);
    }

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 1500 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const aller = async (n: number) => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${epicerie}/comptabilite/declaration/2025`);
      await p.locator('#dc-mois').waitFor({ timeout: 20_000 });
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      if (await p.locator('#dc-mois').inputValue() !== mois(n)) await p.locator('#dc-mois').selectOption(mois(n));
      await expect.poll(() => p.locator('#dc-formulaire').count(), { timeout: 15_000 }).toBe(1);
      await expect.poll(() => p.locator('#dc-mois').inputValue()).toBe(mois(n));
    };
    const tva = async () => (await p.locator('#dc-formulaire tr').allInnerTexts()).map(net).filter((x) => /^(I |II |Dont|Crédit du mois|Solde)/.test(x)).map((x) => x.replace(/(Répartie|Ce mois-ci|Aucun compte|Un mois déposé|Celui de).*?(?=-?\d+,\d{3})/, '· ').replace(/ (calculé|\d+ écritures? ▾|rien au .*)$/, ''));
    // Les trois premiers mois : l'écriture, puis le dépôt, par les gestes de la page (`window.cabinet`, ce que font ses boutons).
    const deposer = async (periode: string) => {
      const fait = await p.evaluate(async (o) => {
        type C = Record<'poserDeclaration' | 'ecrireDeclaration' | 'pointerDeclaration', (x: unknown) => Promise<{ id?: string }>>;
        const c = (window as unknown as { cabinet: C }).cabinet;
        await c.poserDeclaration(o);
        const e = await c.ecrireDeclaration(o);
        return e.id;
      }, { dossierId: epicerie, annee: '2025', periode });
      await valider([String(fait)]);
      await p.evaluate(async (o) => { await (window as unknown as { cabinet: { poserDeclaration: (x: unknown) => Promise<unknown> } }).cabinet.poserDeclaration(o); }, { dossierId: epicerie, annee: '2025', periode });
      await p.evaluate(async (o) => { await (window as unknown as { cabinet: { pointerDeclaration: (x: unknown) => Promise<unknown> } }).cabinet.pointerDeclaration(o); }, { dossierId: epicerie, annee: '2025', periode, quoi: 'deposee', valeur: { le: '2025-05-02' } });
    };
    await aller(1);
    for (const n of [1, 2, 3]) await deposer(mois(n));
    // Les relevés de janvier à avril arrivent après : 2,850 DT de TVA sur les frais de chaque mois.
    for (const n of [1, 2, 3, 4]) await valider([await saisir(`${mois(n)}-28`, 'BQ', `REL-${n}`, [['627', 15, 0], ['4366', 2.85, 0], ['532', 0, 17.85]])]);

    // ── Avril : le crédit déposé en mars, et la TVA des mois déposés sur sa ligne ──────────────────────
    await aller(4);
    await expect.poll(tva, { timeout: 15_000 }).toEqual([expect.stringMatching(/^I TVA due.* 546,238/), expect.stringMatching(/^II TVA déductible.* 419,768/),
      expect.stringMatching(/^Dont la TVA de janvier à mars, saisie après le dépôt.* 8,550/), expect.stringMatching(/^Crédit du mois précédent.* 410,463/), expect.stringMatching(/^Solde : crédit à reporter.* 283,993/)]);
    expect(net(await p.locator('#dc-formulaire').innerText())).toMatch(/Un mois déposé ne se réécrit pas : ce qui s'y ajoute se déclare dans le premier mois pas encore déposé\. Le délai et la case : À VÉRIFIER/);
    await p.locator('#dc-formulaire').scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-depot-tardif-1-avril.png') });

    // ── Janvier : les chiffres déposés, ce qui lui est arrivé, et où cela se déclare ───────────────────
    await aller(1);
    await expect.poll(tva, { timeout: 15_000 }).toEqual([expect.stringMatching(/ 532,368/), expect.stringMatching(/ 370,400/), expect.stringMatching(/ 846,215/), expect.stringMatching(/ 684,247/)]);
    expect(net(await p.locator('#dc-controles').innerText())).toMatch(/^Déposée le 02\/05\/2025 avec d'autres chiffres \(TVA déductible : 370,400 DT → 373,250 DT ; .*la différence se déclare en avril 2025, le premier mois pas encore déposé, sur une ligne à part\. À VÉRIFIER avec le client : une déclaration rectificative à la place\.$/);
    expect(net(await p.locator('#dc-ecriture').innerText())).toMatch(/Écriture du mois passée$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-depot-tardif-2-janvier.png') });

    // ── Avril déposé : le serveur garde ce qu'il a repris, et rien ne se redemande ─────────────────────
    await deposer(mois(4));
    const declarations = (await api('GET', `${url}/declarations?annee=2025`, associe)).corps.declarations as { periode: string; cases: Record<string, string> }[];
    expect(declarations.find((d) => d.periode === mois(4))?.cases).toMatchObject({ tvaDeductible: '419.768', tvaDeductibleRetard: '8.550', creditReporte: '410.463', creditAReporter: '283.993' });
    expect(declarations.find((d) => d.periode === mois(3))?.cases.tvaDeductibleRetard).toBeUndefined();
    await aller(1);
    await expect.poll(() => p.locator('#dc-depuis').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Depuis le dépôt, ce mois a changé dans le livre \(TVA déductible : 370,400 DT → 373,250 DT ; .*\) : la différence a été déclarée en avril 2025\. Le formulaire garde les chiffres déposés\.$/);
    expect(await p.locator('#dc-controles').count()).toBe(0);
    await aller(5);
    await expect.poll(tva, { timeout: 15_000 }).toEqual([expect.stringMatching(/ 0,000/), expect.stringMatching(/ 0,000/), expect.stringMatching(/^Crédit du mois précédent.* 283,993/), expect.stringMatching(/ 283,993/)]);

    // ── Le classeur dit la même chose : la différence de janvier est déjà déclarée ─────────────────────
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${epicerie}/comptabilite/exercice/2025`);
    await expect.poll(() => p.locator('#cl-sec-controles').innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/déclaration/i);
    expect(net(await p.locator('#cl-sec-controles').innerText())).not.toMatch(/ne correspond(ent)? plus au livre/);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
