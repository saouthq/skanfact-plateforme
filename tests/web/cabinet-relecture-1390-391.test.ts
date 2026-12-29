// (1.390.391, la relecture du chantier « cabinet ») Ce que la relecture a trouvé, rejoué dans de vrais écrans :
//   - un crédit de TVA repris au 436700 se range au 4364 depuis la déclaration, et la fenêtre des comptes ne l'accepte plus là ;
//   - un mois sans activité qui porte un crédit ne se dépose pas « néant » ;
//   - contre-passer ne propose plus un mois déclaré par le comptable d'avant, ni une déclaration à qui n'en dépose pas ;
//   - la fiche : un compte d'attente soldé n'attend rien, un mois déposé garde ses brouillards en vue ;
//   - la recherche dans tous les dossiers nomme le client de la LIGNE trouvée, sans accents, mots dans n'importe quel ordre,
//     et ne laisse rien sur le poste ;
//   - « A » deux fois à la Banque n'écrit qu'une fois ;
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

  // (1.390.392) Le même crédit, rangé quand janvier est déjà déposé.
  it('le crédit rangé après le dépôt de janvier se date de février, et la page de janvier ne le propose pas deux fois', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Épicerie du Port');
    await d.valider(
      await d.saisir('2026-01-01', 'AN', 'AN-2026', 'À-nouveaux', [['436700', '846,215', ''], ['101000', '', '846,215']]),
      await d.saisir('2026-01-15', 'VT', 'FV-1', 'Ventes', [['411000', '3334,305', ''], ['707000', '', '2801,937'], ['436700', '', '532,368']]),
      await d.saisir('2026-01-20', 'AC', 'FA-1', 'Achats', [['607000', '1949,474', ''], ['436600', '370,400', ''], ['401000', '', '2319,874']]),
      await d.saisir('2026-01-31', 'OD', 'DECL-2026-01', 'Déclaration de janvier', [['436700', '532,368', ''], ['436600', '', '370,400'], ['436500', '', '161,968']]),
      await d.saisir('2026-02-15', 'VT', 'FV-2', 'Ventes', [['411000', '3088,875', ''], ['707000', '', '2595,693'], ['436700', '', '493,182']]),
      await d.saisir('2026-02-20', 'AC', 'FA-2', 'Achats', [['607000', '2030,553', ''], ['436600', '385,805', ''], ['401000', '', '2416,358']]));
    await ficher(cabinet, d.ent, nejla.jeton, { from: '2026-01' });
    await deposer(d.ent, '2026-01', nejla.jeton);
    const p = await ouvrirPage(nejla.jeton, erreurs), autre = await ouvrirPage(nejla.jeton, erreurs);
    const choisir = async (q: Page, mois: string) => {
      await aller(q, cabinet, `#/dossier/${d.ent}/comptabilite/declaration/2026`);
      await q.locator('#dc-mois').waitFor({ timeout: 20_000 });
      if (await q.locator('#dc-mois').inputValue() !== mois) await q.locator('#dc-mois').selectOption(mois);
      await expect.poll(async () => (await q.locator('#dc-lecture').count()) === 0 && await q.locator('#dc-mois').inputValue().catch(() => ''), { timeout: 15_000 }).toBe(mois);
    };
    const bandeau = (q: Page) => q.locator('[data-credit-repris="436700"]').innerText().then(net).catch(() => '');
    await choisir(p, '2026-01');
    await choisir(autre, '2026-01');
    await p.locator('[data-dc-ranger]').click();
    await expect.poll(() => fenetre(p).innerText().then(net)).toMatch(/^Ranger 846,215 DT au 436400 \? Une écriture au brouillard, le 01\/02\/2026 : 436400 au débit, 436700 au crédit\. Une fois validée, ce crédit se déduit de la TVA à partir de février\./);
    await fenetre(p).getByRole('button', { name: 'Écrire au brouillard', exact: true }).click();
    const rangements = async () => (await d.ecritures()).filter((e) => e.piece === 'CREDIT-TVA');
    await expect.poll(async () => (await rangements()).map((e) => e.date), { timeout: 15_000 }).toEqual(['2026-02-01']);
    await d.valider(...(await rangements()).map((e) => e.id));
    // Une page restée ouverte propose encore de le ranger : relu juste avant d'écrire, il ne s'écrit pas deux fois.
    await autre.locator('[data-dc-ranger]').click();
    await fenetre(autre).getByRole('button', { name: 'Écrire au brouillard', exact: true }).click();
    await expect.poll(() => toast(autre), { timeout: 15_000 }).toBe('Rien n\'a été écrit : ce crédit a changé depuis l\'ouverture de la page, il est rangé au 436400 le 01/02/2026.');
    expect(await rangements()).toHaveLength(1);
    const range = 'Crédit de TVA rangé au 436400 le 01/02/2026. Les 846,215 DT repris au 436700 se déduisent à partir de février, pas de ce mois-ci.';
    await expect.poll(() => bandeau(autre), { timeout: 15_000 }).toBe(range);
    await choisir(p, '2026-01');
    await expect.poll(() => bandeau(p), { timeout: 15_000 }).toBe(range);
    expect(await p.locator('[data-dc-ranger]').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-12-range.png') });
    // Février le déduit : rien à payer, 738,838 à reporter.
    await choisir(p, '2026-02');
    await expect.poll(() => p.locator('#view').innerText().then(net), { timeout: 15_000 }).toMatch(/738,838/);
    expect(await p.locator('#view').innerText().then(net)).not.toContain('107,377');
    expect(await bandeau(p)).toBe('');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-13-fevrier.png') });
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

  // Une personne qui rejoint le cabinet : son rôle, et le dossier qu'on lui confie (avec un autre rôle, plus étroit).
  const rejoindre = async (nom: string, cabinet: string, chef: string, role: string, ent: string, surLeDossier: string) => {
    const qui = await personne(nom);
    const inv = await api('POST', `/cabinets/${cabinet}/invitations`, chef, { email: qui.email, role });
    expect((await api('POST', '/invitations/accepter', qui.jeton, { jeton: inv.corps.jeton })).statut).toBe(200);
    const membre = ((await api('GET', `/cabinets/${cabinet}/equipe`, chef)).corps.membres as { membre: string; nom: string }[]).find((m) => m.nom === nom)?.membre;
    const mandat = ((await api('GET', `/cabinets/${cabinet}/portefeuille`, chef)).corps.dossiers as { entreprise: string; mandat: string }[]).find((x) => x.entreprise === ent)?.mandat;
    expect((await api('PUT', `/cabinets/${cabinet}/mandats/${mandat}/affectations/${membre}`, chef, { role: surLeDossier })).statut).toBe(200);
    return qui.jeton;
  };

  it('la recherche dans tous les dossiers nomme le client de la ligne trouvée, sans accents, et ne laisse rien sur le poste', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const triki = await tenir(cabinet, nejla.jeton, 'Menuiserie Triki'), youssef = await tenir(cabinet, nejla.jeton, 'Studio Youssef');
    // Une balance d'ouverture : trois clients au même compte. « 8 000 », c'est Meubles Dridi, pas le premier de l'alphabet.
    await triki.saisir('2026-01-01', 'AN', 'OUVERTURE', 'Balance d\'ouverture', [['411', '31240,120', '', 'Cimenterie du Nord'], ['411', '19500,000', '', 'Agro Sahel Export'],
      ['411', '8000,000', '', 'Meubles Dridi'], ['101', '', '58740,120']]);
    await youssef.saisir('2026-02-14', 'VT', 'FV-31', 'Reportage', [['411', '1190,000', '', 'Hôtelière du Golfe'], ['707', '', '1000,000'], ['4367', '', '190,000']]);
    const chercher = async (q: string) => ((await api('GET', `/cabinets/${cabinet}/recherche?${q}`, nejla.jeton)).corps.ecritures as { piece: string; tiers: string | null; total: string }[]).map((x) => [x.piece, x.tiers, Number(x.total) / 1000]);
    expect(await chercher('q=8000&montant=8000000&entier=1')).toEqual([['OUVERTURE', 'Meubles Dridi', 8000]]);
    expect(await chercher('q=agro%20sahel')).toEqual([['OUVERTURE', 'Agro Sahel Export', 19500]]);
    // Sans accents, dans n'importe quel ordre ; tous les mots, sinon rien.
    for (const q of ['hoteliere', 'golfe hoteliere', 'H%C3%94TELI%C3%88RE']) expect(await chercher(`q=${q}`), q).toEqual([['FV-31', 'Hôtelière du Golfe', 1190]]);
    expect(await chercher('q=hoteliere%20tunis')).toEqual([]);
    // Un numéro de pièce porte sur l'écriture entière : son total, et aucun client quand elle en a plusieurs.
    expect(await chercher('q=ouverture')).toEqual([['OUVERTURE', null, 58740.12]]);

    // « Mon ordinateur » : ce que le Cabinet lit se garde, sauf une recherche, qui mêle des clients.
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript(() => { if (navigator.storage) Object.assign(navigator.storage, { persist: async () => true, persisted: async () => true }); });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) { localStorage.setItem('skanfact.jeton', j); localStorage.setItem('cab.visites', JSON.stringify({ proposer: false })); } }, nejla.jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await aller(p, cabinet, '#/dossiers');
    const gardes = () => p.evaluate(async (c) => {
      const db = await new Promise<IDBDatabase>((ok, ko) => { const r = indexedDB.open('skanfact-poste'); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
      const cles = await new Promise<IDBValidKey[]>((ok) => { const r = db.transaction('copies').objectStore('copies').getAllKeys(); r.onsuccess = () => ok(r.result); });
      db.close();
      return cles.map(String).filter((k) => k.startsWith(`c:${c}:`)).map((k) => k.slice(c.length + 3).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, '…'));
    }, cabinet);
    await expect.poll(async () => (await gardes()).some((c) => c.includes('/portefeuille')), { timeout: 20_000 }).toBe(true);
    await p.keyboard.press('Control+k');
    const trouvee = p.locator('#pal-res .res').filter({ has: p.locator('.kind', { hasText: /^écriture$/ }) });
    await expect.poll(async () => { if (await p.locator('#pal-q').inputValue() !== '8000') await p.locator('#pal-q').fill('8000'); return trouvee.allInnerTexts().then((x) => x.map(net)); }, { timeout: 15_000 })
      .toEqual([expect.stringMatching(/^écriture OUVERTURE · Meubles Dridi · 8 000,000 DT Menuiserie Triki · 01\/01\/2026/i)]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-6-recherche.png') });
    await p.waitForTimeout(500);
    expect((await gardes()).filter((c) => c.includes('/recherche'))).toEqual([]);
    // Un dossier qui part emporte sa part, et les salaires de tous, lus d'un coup ; ce qui reste au portefeuille demeure.
    type Poste = { garderLecture: (c: string, ch: string, x: unknown) => Promise<void>; oublierAutresDossiers: (c: string, d: string[]) => Promise<void> };
    await p.evaluate(async ([c, t, y]) => {
      const poste = (window as unknown as { SkanPoste: Poste }).SkanPoste;
      for (const ch of [`/cabinets/${c}/paie?mois=2026-03`, `/entreprises/${t}/essai`, `/entreprises/${y}/essai`]) await poste.garderLecture(c as string, ch, { essai: 1 });
      await poste.oublierAutresDossiers(c as string, [t, y] as string[]);
    }, [cabinet, triki.ent, youssef.ent]);
    expect((await gardes()).filter((c) => /\/paie\?|\/essai$/.test(c)).sort()).toEqual(['/cabinets/…/paie?mois=2026-03', '/entreprises/…/essai', '/entreprises/…/essai']);
    await p.evaluate(([c, y]) => (window as unknown as { SkanPoste: Poste }).SkanPoste.oublierAutresDossiers(c as string, [y as string]), [cabinet, youssef.ent]);
    expect((await gardes()).filter((c) => /\/paie\?|\/essai$/.test(c))).toEqual(['/entreprises/…/essai']);
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('la Banque : « A » deux fois, puis le menu, pendant que l\'écriture part ; la ligne ne s\'écrit qu\'une fois', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Café des Arts');
    await d.valider(await d.saisir('2026-03-01', 'OD', 'OD-1', 'Apport', [['532', '1000,000', ''], ['101', '', '1000,000']]));
    expect((await api('POST', `/entreprises/${d.ent}/compta/releves`, nejla.jeton, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'mars.csv', empreinte: 'd'.repeat(64), soldeDebut: '1000,000', soldeFin: '1190,000',
      lignes: [{ date: '2026-03-12', libelle: 'VIR RECU 0042', reference: '', montant: '222,250' }, { date: '2026-03-20', libelle: 'PRLV 7731', reference: '', montant: '-32,250' }] })).statut).toBe(201);
    const p = await ouvrirPage(nejla.jeton, erreurs);
    let partis = 0; const attendre: (() => void)[] = [];
    await p.route('**/compta/ecritures', async (r) => {
      if (r.request().method() !== 'POST') return r.continue();
      partis += 1;
      await new Promise<void>((ok) => { attendre.push(ok); });
      return r.continue();
    });
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/banque/2026`);
    const ligne = p.locator('table.bq-t [data-bq-ligne]').filter({ hasText: 'VIR RECU 0042' });
    await ligne.locator('td').nth(1).click();
    await expect.poll(() => p.locator('.bq-lh').innerText().catch(() => '')).toContain('VIR RECU 0042');
    const confirmer = async () => { const b = fenetre(p).getByRole('button', { name: 'Mettre au 471', exact: true }); await b.click({ timeout: 1_500 }).catch(() => undefined); };
    await p.keyboard.press('a');
    await confirmer();
    await expect.poll(() => partis).toBe(1);
    // L'écriture est en route : la lettre, puis le menu ⋯ de la même ligne.
    await p.keyboard.press('a');
    await confirmer();
    await (await menuDe(p, await ligne.locator('[data-rowmenu]').first().getAttribute('data-rowmenu') ?? '')).filter({ hasText: 'Mettre au compte d\'attente' }).click();
    await confirmer();
    await p.waitForTimeout(400);
    expect(partis).toBe(1);
    attendre.forEach((ok) => ok());
    await expect.poll(() => p.locator('#bq-annonce').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/Au compte d'attente \(471\), au brouillard, et rapprochée/);
    expect((await d.ecritures()).filter((e) => e.lignes.some((l) => l.compte.startsWith('471')))).toHaveLength(1);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-7-banque.png') });
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la Saisie n\'exporte la comptabilité d\'aucun client, au serveur comme à l\'écran ; un associé au rôle étroit lit ce qui lui ouvre la paie', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Menuiserie Triki');
    await d.valider(await d.saisir('2026-02-10', 'OD', 'OD-1', 'Honoraires', [['6226', '100,250', ''], ['401', '', '100,250', 'Me Zouari']]));
    const anis = await rejoindre('Anis', cabinet, nejla.jeton, 'saisie', d.ent, 'saisie');
    const amine = await rejoindre('Amine', cabinet, nejla.jeton, 'revision', d.ent, 'revision');
    const rim = await rejoindre('Rim', cabinet, nejla.jeton, 'supervision', d.ent, 'saisie');
    // Le serveur décide : qui saisit lit, qui révise exporte ; une associée au rôle étroit sur ce dossier, non.
    const permis = async (jeton: string) => (await api('GET', `/entreprises/${d.ent}/compta/export`, jeton)).statut;
    expect([await permis(nejla.jeton), await permis(amine), await permis(anis), await permis(rim)]).toEqual([200, 200, 403, 403]);

    const a = await ouvrirPage(anis, erreurs);
    const eteints = async (onglet: string) => {
      await aller(a, cabinet, `#/dossier/${d.ent}/comptabilite/${onglet}/2026`);
      const t = (await (await menuDe(a, 'EXP')).allInnerTexts()).map(net).filter((x) => /l'exporte : ton rôle saisit/.test(x)).map((x) => x.split(' Nejla')[0]?.split(' Amine')[0]);
      await a.screenshot({ path: path.join(PHOTOS, `cabinet-relecture-8-export-${onglet}.png`) });
      await a.keyboard.press('Escape');
      return t;
    };
    expect(await eteints('journal')).toEqual(['Fichier FEC…', 'Exporter les écritures de tous les clients…']);
    expect((await eteints('balance')).length).toBeGreaterThan(3);
    expect(await eteints('lettrage')).toEqual(['Exporter le lettrage', 'Exporter en Excel (.xlsx)', 'Exporter en PDF', 'Exporter les écritures de tous les clients…']);
    // La page des écritures de tous les clients : fermée, avec ce qui lui reste ouvert.
    await aller(a, cabinet, '#/ecritures');
    await expect.poll(() => a.locator('#e-ferme').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Ce fichier s'exporte par qui valide les dossiers .*tu peux exporter son livre-journal pour le corriger ; pour le reste, demande à (?:Amine|Nejla)\. Voir mes dossiers$/);
    await a.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-9-ecritures.png') });
    // Une page ouverte d'avant : Amine ne révise plus ce dossier, le serveur refuse son FEC.
    const b = await ouvrirPage(amine, erreurs);
    await aller(b, cabinet, `#/dossier/${d.ent}/comptabilite/journal/2026`);
    const membre = ((await api('GET', `/cabinets/${cabinet}/equipe`, nejla.jeton)).corps.membres as { membre: string; nom: string }[]).find((m) => m.nom === 'Amine')?.membre;
    expect((await api('PUT', `/cabinets/${cabinet}/membres/${membre}`, nejla.jeton, { role: 'saisie' })).statut).toBe(200);
    const mandat = ((await api('GET', `/cabinets/${cabinet}/portefeuille`, nejla.jeton)).corps.dossiers as { entreprise: string; mandat: string }[])[0]?.mandat;
    expect((await api('PUT', `/cabinets/${cabinet}/mandats/${mandat}/affectations/${membre}`, nejla.jeton, { role: 'saisie' })).statut).toBe(200);
    await (await menuDe(b, 'EXP')).filter({ hasText: 'Fichier FEC' }).click();
    await expect.poll(() => fenetre(b).innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Export refusé/);
    await b.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-10-refus.png') });

    // Rim est associée, mais ce dossier lui est confié en saisie : la case « Fait aussi la paie », déjà cochée, n'y peut rien.
    const r = await ouvrirPage(rim, erreurs);
    await aller(r, cabinet, `#/dossier/${d.ent}/comptabilite/paie/2026`);
    await expect.poll(() => r.locator('#pa-refus-role').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/Sur ce dossier, un rôle plus étroit que la supervision t'est posé : une autre personne à la supervision te la rend dans sa fiche, « Qui travaille sur ce dossier », colonne « Sur ce dossier »\. Recharge/);
    await r.screenshot({ path: path.join(PHOTOS, 'cabinet-relecture-11-paie.png') });
    expect(erreurs).toEqual([]);
  }, 180_000);
});
