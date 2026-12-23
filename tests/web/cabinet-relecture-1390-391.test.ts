// (1.390.391, la relecture du chantier « cabinet ») Ce que la relecture a trouvé, rejoué dans de vrais écrans :
//   - un crédit de TVA repris au 436700 se range au 4364 depuis la déclaration, et la fenêtre des comptes ne l'accepte plus là ;
//   - un mois sans activité qui porte un crédit ne se dépose pas « néant » ;
//   - contre-passer ne propose plus un mois déclaré par le comptable d'avant, ni une déclaration à qui n'en dépose pas ;
//   - la fiche : un compte d'attente soldé n'attend rien, un mois déposé garde ses brouillards en vue ;
//   - la recherche dans tous les dossiers nomme le client de la LIGNE trouvée, sans accents, mots dans n'importe quel ordre,
//     et ne laisse rien sur le poste ;
//   - « A » deux fois à la Banque n'écrit qu'une fois ; une facture n° 12 saisie deux fois se reconnaît ;
//   - la Saisie n'exporte la comptabilité d'aucun client ; un associé au rôle étroit lit ce qui lui ouvre la paie.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
type Ligne = [compte: string, debit: string, credit: string, tiers?: string];
type Ecriture = { id: string; piece: string | null; statut: string; date: string; libelle: string; origine: { type: string; id: string }; lignes: { compte: string; debit: string; credit: string; tiers: string | null }[] };

describe('la relecture du cabinet (1.390.391)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-rel-391-'));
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
  const personne = async (nom: string) => {
    const email = `${nom.toLowerCase()}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return { email, jeton };
  };
  const cabinetDe = async (jeton: string) => String((await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' })).corps.id);
  const tenir = async (cabinet: string, jeton: string, nom: string) => {
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, jeton, { raisonSociale: nom })).corps.entreprise);
    const saisir = async (date: string, journal: string, piece: string, libelle: string, lignes: Ligne[]) => {
      const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, jeton, { date, journal, piece, libelle,
        lignes: lignes.map(([compte, debit, credit, tiers]) => ({ compte, debit, credit, ...(tiers ? { tiers } : {}) })) });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
      return String(r.corps.id);
    };
    const valider = async (...ids: string[]) => expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, jeton, { ids })).statut).toBe(200);
    const ecritures = async () => (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, jeton)).corps.ecritures as Ecriture[];
    return { ent, saisir, valider, ecritures };
  };
  // La page d'une personne, le 15 avril 2026 (`jour` : une autre date ; null, le vrai jour).
  const ouvrirPage = async (jeton: string, erreurs: string[], jour: string | null = '2026-04-15T10:00:00+01:00') => {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    if (jour) await cx.clock.setFixedTime(new Date(jour));
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('cab.visites', JSON.stringify({ proposer: false })); } }, jeton);
    return p;
  };
  const aller = async (p: Page, cabinet: string, hash: string) => {
    await p.goto('about:blank');
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
  };
  const fenetre = (p: Page) => p.locator('#modal-root .modal').last();
  const menuDe = async (p: Page, cle: string) => { await p.locator(`[data-rowmenu="${cle}"]`).first().click(); return p.getByRole('menuitem'); };
  const toast = (p: Page) => p.locator('#toast').innerText().then(net);

  const ficher = async (cabinet: string, ent: string, jeton: string, contenu: Record<string, unknown>) => {
    const f = ((await api('GET', `/cabinets/${cabinet}/fiches`, jeton)).corps.fiches as { entreprise: string; contenu: Record<string, unknown>; revision: number }[]).find((x) => x.entreprise === ent);
    const r = await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, jeton, { contenu: { ...f?.contenu, ...contenu }, revision: f?.revision ?? null });
    expect(r.statut, JSON.stringify(r.corps)).toBeLessThan(300);
  };
  const deposer = async (ent: string, mois: string, jeton: string) => {
    expect((await api('PUT', `/entreprises/${ent}/compta/declarations/${mois}`, jeton, { cases: {} })).statut, mois).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${mois}/pointer`, jeton, { quoi: 'deposee', le: '2026-04-10' })).statut, mois).toBeLessThan(300);
  };

  it('le crédit de TVA repris au 436700 se range au 4364 depuis la déclaration, et un mois sans activité le garde', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Épicerie du Golfe');
    // Le plan de Sage, à six chiffres : 846,215 DT de crédit au compte de la TVA collectée. Janvier : 532,368 et 370,400.
    await d.valider(
      await d.saisir('2026-01-01', 'AN', 'AN-2026', 'À-nouveaux', [['436700', '846,215', ''], ['101000', '', '846,215']]),
      await d.saisir('2026-01-15', 'VT', 'FV-1', 'Ventes', [['411000', '3334,305', ''], ['707000', '', '2801,937'], ['436700', '', '532,368']]),
      await d.saisir('2026-01-20', 'AC', 'FA-1', 'Achats', [['607000', '1949,474', ''], ['436600', '370,400', ''], ['401000', '', '2319,874']]));
    const p = await ouvrirPage(nejla.jeton, erreurs);
    const vue = () => p.locator('#view').innerText().then(net);
    const choisir = async (mois: string) => {
      await p.locator('#dc-mois').waitFor({ timeout: 20_000 });
      if (await p.locator('#dc-mois').inputValue() !== mois) await p.locator('#dc-mois').selectOption(mois);
      await expect.poll(async () => (await p.locator('#dc-lecture').count()) === 0 && await p.locator('#dc-mois').inputValue().catch(() => ''), { timeout: 15_000 }).toBe(mois);
    };
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/declaration/2026`);
    await choisir('2026-01');
    const bandeau = p.locator('[data-credit-repris="436700"]');
    await expect.poll(() => bandeau.innerText().then(net), { timeout: 15_000 }).toMatch(/^Un crédit de TVA à reporter \? Le 436700.* porte 846,215 DT au débit depuis l'ouverture\. Resté là, il ne se déduit d'aucun mois\. Le ranger au 436400…$/);
    expect(await vue()).toContain('161,968');
    // La fenêtre des comptes : le 436700 choisi comme crédit à reporter se refuse sur sa case, avec le geste qui range.
    await p.getByRole('button', { name: 'Choisir ces comptes…', exact: true }).click();
    const credit = p.locator('#dcc-t [data-role="creditTva"]');
    await credit.fill('436700');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => toast(p)).toBe('Le 436700 est un compte de la TVA collectée : un crédit repris là ne se reporte pas. Range-le au 436400, « crédit de TVA à reporter ».');
    expect(await credit.evaluate((x) => document.activeElement === x)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-1-comptes.png') });
    await p.locator('#dcc-range').click();
    expect(net(await fenetre(p).innerText())).toMatch(/^Ranger 846,215 DT au 436400 \? Une écriture au brouillard, le 01\/01\/2026 : 436400 au débit, 436700 au crédit\./);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-2-ranger.png') });
    await fenetre(p).getByRole('button', { name: 'Écrire au brouillard', exact: true }).click();
    await expect.poll(async () => (await d.ecritures()).filter((e) => e.piece === 'CREDIT-TVA').map((e) => [e.date, e.statut, ...e.lignes.map((l) => `${l.compte}|${Number(l.debit)}|${Number(l.credit)}`)]), { timeout: 15_000 })
      .toEqual([['2026-01-01', 'brouillard', '436400|846.215|0', '436700|0|846.215']]);
    // Tant qu'il attend, il se dit, et ne se propose pas une seconde fois.
    await expect.poll(() => bandeau.innerText().then(net), { timeout: 15_000 }).toMatch(/Son rangement au 436400 attend au brouillard : il comptera une fois validé\. Voir le brouillard$/);
    expect(await p.locator('[data-dc-ranger]').count()).toBe(0);
    await d.valider(...(await d.ecritures()).filter((e) => e.piece === 'CREDIT-TVA').map((e) => e.id));
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/declaration/2026`);
    await choisir('2026-01');
    // 846,215 + 370,400 − 532,368 : 684,247 à reporter, rien à payer, et le bandeau s'est tu.
    await expect.poll(vue, { timeout: 15_000 }).toMatch(/684,247/);
    expect(await vue()).not.toContain('161,968');
    expect(await bandeau.count()).toBe(0);

    // Février, sans une écriture : ce crédit se reporte quand même. Ni « néant », ni « à zéro ».
    await choisir('2026-02');
    await expect.poll(() => p.locator('#dc-vide').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/n'a rien vendu ni acheté ce mois-là \? La déclaration n'est pas à zéro : le crédit de TVA de 684,247 DT se reporte, et se recopie sur le portail\.$/);
    await p.locator('#dc-preparer').click();
    await expect.poll(() => p.locator('#dc-deposee').isEnabled(), { timeout: 15_000 }).toBe(true);
    await p.locator('#dc-deposee').click();
    await expect.poll(() => fenetre(p).innerText().then(net).catch(() => '')).toMatch(/^Déposer février 2026 sans activité \?.*La déclaration n'est pas à zéro : le crédit de TVA de 684,247 DT se reporte.*Garder Déposer sans activité$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-3-sans-activite.png') });
    await fenetre(p).getByRole('button', { name: 'Garder', exact: true }).click();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('contre-passer : jamais un mois déclaré par le comptable d\'avant ; un dossier sans TVA garde le jour du geste', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const repris = await tenir(cabinet, nejla.jeton, 'Pneus Express'), sansTva = await tenir(cabinet, nejla.jeton, 'Cabinet du Dr Ben Amor');
    await ficher(cabinet, repris.ent, nejla.jeton, { from: '2026-01', declareAvant: '2026-02' });
    await ficher(cabinet, sansTva.ent, nejla.jeton, { from: '2026-01', tvaPeriod: 'non-assujetti' });
    const p = await ouvrirPage(nejla.jeton, erreurs);
    const ouvrir = async (d: typeof repris) => {
      const id = await d.saisir('2026-01-17', 'AC', 'PE-552', 'Pneus', [['6061', '2340,000', ''], ['4366', '444,600', ''], ['401', '', '2784,600', 'Pneus Express']]);
      await d.valider(id);
      await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/journal/2026`);
      await (await menuDe(p, `E:${id}`)).filter({ hasText: 'Contre-passer cette écriture' }).click();
      return [await fenetre(p).locator('#cp-date').evaluate((x) => (x as HTMLInputElement).value), net(await fenetre(p).locator('#cp-dit').innerText())];
    };
    // Janvier et février sont déclarés par un autre : le premier mois de CE cabinet est mars.
    expect(await ouvrir(repris)).toEqual(['2026-03-31', 'La correction entre dans la déclaration de mars, pas encore déposée. L\'écriture d\'origine garde sa date, et les deux restent dans le journal.']);
    await fenetre(p).locator('#cp-date').fill('15/02/2026');
    await expect.poll(() => fenetre(p).locator('#cp-dit').innerText().then(net)).toMatch(/^Février est déjà déclaré, avant toi\./);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-4-contrepasser.png') });
    // Rien à déposer pour ce dossier : aucune phrase sur une déclaration, et le jour du geste.
    expect(await ouvrir(sansTva)).toEqual(['2026-04-15', 'L\'écriture d\'origine garde sa date, et les deux restent dans le journal.']);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la fiche : un compte d\'attente soldé n\'attend rien, trois lignes dont une imputée en font deux, un mois déposé montre ses brouillards', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const solde = await tenir(cabinet, nejla.jeton, 'Café des Arts'), reste = await tenir(cabinet, nejla.jeton, 'Studio Kairos');
    const virer = (d: typeof solde, piece: string, v: string) => d.saisir('2026-03-10', 'BQ', piece, `VIR ${piece}`, [['532', v, ''], ['471', '', v]]);
    const imputer = (d: typeof solde, piece: string, v: string) => d.saisir('2026-03-31', 'OD', piece, `Règlement ${piece}`, [['471', v, ''], ['411', '', v]]);
    // 250,300 + 420,100 : l'addition des nombres à virgule laissait 5,684e-14 au compte.
    await solde.valider(await virer(solde, 'V-1', '250,300'), await virer(solde, 'V-2', '420,100'), await imputer(solde, 'V-1', '250,300'), await imputer(solde, 'V-2', '420,100'));
    await reste.valider(await virer(reste, 'A-1', '17,850'), await virer(reste, 'A-2', '1080,000'), await virer(reste, 'A-3', '350,500'), await imputer(reste, 'A-2', '1080,000'));
    for (const d of [solde, reste]) { await ficher(cabinet, d.ent, nejla.jeton, { from: '2026-03' }); await deposer(d.ent, '2026-03', nejla.jeton); }
    // Deux compléments écrits après le dépôt, au brouillard.
    for (const x of ['C-1', 'C-2']) await reste.saisir('2026-03-31', 'OD', x, 'Complément', [['6061', '19,000', ''], ['401', '', '19,000']]);
    const p = await ouvrirPage(nejla.jeton, erreurs);
    const lignes = async (d: typeof solde) => {
      await aller(p, cabinet, `#/dossier/${d.ent}`);
      await expect.poll(() => p.locator('.fd-ch-t').count(), { timeout: 20_000 }).toBeGreaterThan(3);
      return (await p.locator('.fd-afs > li').allInnerTexts()).map(net);
    };
    const s = await lignes(solde);
    expect(s.filter((t) => /compte d'attente/.test(t))).toEqual([]);
    expect(net(await p.locator('.fd-ch-t', { hasText: 'Compte d\'attente' }).innerText())).toMatch(/vide rien en attente$/);
    const r = await lignes(reste);
    expect(r.find((t) => /compte d'attente/.test(t))).toMatch(/^2 lignes à expliquer au compte d'attente 368,350 DT créditeur : leur compte reste à trouver/);
    expect(r.find((t) => /^Mars/.test(t))).toMatch(/^Mars · 2 écritures au brouillard À réviser, puis à valider\. Mars est déjà déposé : ce qui s'y valide n'entre plus dans ce qui a été déclaré\./);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-5-fiche.png'), fullPage: true });
    expect(erreurs).toEqual([]);
  }, 120_000);
});
