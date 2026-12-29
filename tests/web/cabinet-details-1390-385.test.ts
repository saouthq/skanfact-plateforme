// (1.390.385, essai du cabinet « Nejla ») Les gênants de tous les jours, à la souris et au clavier :
//   - N30 : 401000 dans la grille demande quel fournisseur, et l'écriture le porte ;
//   - N29 : une contre-passation se date (le premier mois pas encore déposé), et le mois déposé se dit ;
//   - N31 : une écriture validée au compte d'attente s'impute, depuis son menu et sous l'alerte de la déclaration ;
//   - N23 : « + Une écriture » ouvre la grille sur un mois « tout est saisi » ;
//   - N20 : l'aperçu d'un relevé défile dans son cadre, le texte d'après ne s'écrit pas dessus ;
//   - N19 : la grille ouverte pour une pièce l'oublie quand la pièce est traitée ailleurs ;
//   - N18 : la fenêtre de lecture d'un dossier tenu ne parle pas des réglages d'un client qui n'a pas de compte ;
//   - N40 : la recherche générale trouve un montant, une pièce, un tiers dans tous les dossiers de la personne ;
//   - « Confier à… » prend le rôle de la base, pas celui de la page ; Échap ferme le menu ; la Saisie n'exporte pas le FEC.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
type Ligne = [compte: string, debit: string, credit: string, tiers?: string];
type Ecriture = { id: string; piece: string | null; statut: string; date: string; libelle: string; origine: { type: string; id: string }; lignes: { compte: string; debit: string; credit: string; tiers: string | null }[] };

describe('les gênants de tous les jours au cabinet (1.390.385)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-det-385-'));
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

  it('401000 dans la grille demande quel fournisseur : le nom du livre se reprend, l\'écriture le porte', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Garage du Lac');
    await d.valider(await d.saisir('2026-02-10', 'AC', 'FA-1', 'Électricité', [['6061', '186,420', ''], ['401000', '', '186,420', 'STEG']]));
    const p = await ouvrirPage(nejla.jeton, erreurs);
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/saisie/2026`);
    await p.locator('#cp-ecrire').click();
    const cas = (i: number, k: string) => p.locator(`#sa-lignes tr[data-i="${i}"] input[data-k="${k}"]`);
    await p.locator('#sa-journal').selectOption('AC');
    await p.locator('#sa-date').fill('12/03/2026');
    await p.locator('#sa-piece').fill('FA-2');
    await p.locator('#sa-libelle').fill('Électricité de février');
    await cas(0, 'compte').fill('6061');
    // Une charge n'a pas de tiers : la case ne paraît que sur un compte de fournisseurs ou de clients.
    expect(await cas(0, 'tiers').count()).toBe(0);
    await cas(0, 'debit').fill('201,775');
    await cas(1, 'compte').fill('401000');
    expect(await cas(1, 'tiers').getAttribute('placeholder')).toBe('Fournisseur : lequel ?');
    expect(await p.locator('#sa-tiers-40 option').evaluateAll((o) => o.map((x) => (x as HTMLOptionElement).value))).toEqual(['STEG']);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-details-1-tiers.png') });
    // « steg » : le nom que le livre porte déjà, pas un second fournisseur.
    await cas(1, 'tiers').fill('steg');
    await cas(1, 'credit').fill('201,775');
    expect(await cas(1, 'tiers').inputValue()).toBe('STEG');
    await p.getByRole('button', { name: 'Enregistrer en brouillard' }).click();
    await expect.poll(async () => (await d.ecritures()).find((e) => e.piece === 'FA-2')?.lignes.map((l) => [l.compte, l.tiers]), { timeout: 15_000 }).toEqual([['6061', null], ['401000', 'STEG']]);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une contre-passation se date : le premier mois pas encore déposé proposé, un mois déposé dit, jamais avant l\'écriture', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Quincaillerie El Amal');
    const double = await d.saisir('2026-01-20', 'AC', 'PE-552', 'Pneus Express', [['6061', '2340,000', ''], ['4366', '444,600', ''], ['401', '', '2784,600', 'Pneus Express']]);
    await d.valider(double);
    // Janvier et février sont déposés ; mars ne l'est pas ; on est le 15 avril.
    for (const m of ['2026-01', '2026-02']) {
      expect((await api('PUT', `/entreprises/${d.ent}/compta/declarations/${m}`, nejla.jeton, { cases: {} })).statut, m).toBe(200);
      expect((await api('POST', `/entreprises/${d.ent}/compta/declarations/${m}/pointer`, nejla.jeton, { quoi: 'deposee', le: '2026-03-20' })).statut, m).toBeLessThan(300);
    }
    const p = await ouvrirPage(nejla.jeton, erreurs);
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/journal/2026`);
    const geste = (await menuDe(p, `E:${double}`)).filter({ hasText: 'Contre-passer cette écriture' });
    expect(net(await geste.innerText())).toContain('Une écriture miroir, au 31/03/2026');
    await geste.click();
    const date = fenetre(p).locator('#cp-date');
    expect([await date.evaluate((x) => (x as HTMLInputElement).value), await date.getAttribute('min'), await date.getAttribute('max')]).toEqual(['2026-03-31', '2026-01-20', '2026-04-15']);
    expect(net(await fenetre(p).locator('#cp-dit').innerText())).toMatch(/^La correction entre dans la déclaration de mars, pas encore déposée\./);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-details-2-contrepasser.png') });
    await date.fill('15/02/2026');
    await expect.poll(() => fenetre(p).locator('#cp-dit').innerText().then(net)).toMatch(/^Février est déjà déposé\./);
    await date.fill('05/01/2026');
    await fenetre(p).locator('#ok').click();
    await expect.poll(() => toast(p)).toBe('La date va du 20/01/2026 au 15/04/2026 : jamais avant l\'écriture, ni dans une période validée, ni dans l\'avenir.');
    await date.fill('31/03/2026');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => (await d.ecritures()).filter((e) => e.origine.type === 'contre_passation').map((e) => [e.date, e.origine.id]), { timeout: 15_000 }).toEqual([['2026-03-31', double]]);
    await expect.poll(() => toast(p)).toMatch(/^Écriture contre-passée au 31\/03\/2026, sous le n° \d+\.$/);
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('une écriture validée au compte d\'attente s\'impute : son menu, l\'alerte de la déclaration, la clôture', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Café des Arts');
    const vir = await d.saisir('2026-03-10', 'BQ', 'BQ-0131', 'VIR RECU 4471 · en attente', [['532', '1250,500', ''], ['471', '', '1250,500']]);
    const chq = await d.saisir('2026-03-18', 'BQ', 'BQ-0140', 'CHQ 118 · en attente', [['471', '310,275', ''], ['532', '', '310,275']]);
    await d.valider(vir, chq);
    const p = await ouvrirPage(nejla.jeton, erreurs);
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/journal/2026`);
    // Du menu de l'écriture : le compte proposé (de l'argent reçu : un client), la date dans son mois, et l'écriture au brouillard.
    await (await menuDe(p, `E:${vir}`)).filter({ hasText: 'Imputer le compte d\'attente' }).click();
    expect(net(await fenetre(p).locator('h2').innerText())).toBe('Imputer le virement · 1 250,500 DT');
    expect(await fenetre(p).locator('[name=compte]').inputValue()).toBe('411');
    expect(await fenetre(p).locator('[name=date]').inputValue()).toBe('31/03/2026');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-details-3-imputer.png') });
    await fenetre(p).locator('[name=compte]').fill('4421');
    await fenetre(p).locator('#ok').click();
    await expect.poll(async () => (await d.ecritures()).filter((e) => /^Imputation/.test(e.libelle)).map((e) => [e.piece, e.statut, e.date, ...e.lignes.map((l) => `${l.compte}|${Number(l.debit)}|${Number(l.credit)}`)]), { timeout: 15_000 })
      .toEqual([['BQ-0131', 'brouillard', '2026-03-31', '471|1250.5|0', '4421|0|1250.5']]);
    // L'écriture d'origine n'a pas bougé, et ne propose plus de s'imputer.
    expect((await d.ecritures()).find((e) => e.id === vir)?.statut).toBe('validee');
    await expect.poll(async () => { const m = await menuDe(p, `E:${vir}`); const t = (await m.allInnerTexts()).join(' '); await p.keyboard.press('Escape'); return /Imputer/.test(t); }).toBe(false);
    // La déclaration de mars : le chèque attend encore, « Imputer… » s'ouvre sur lui (le seul qui reste).
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/declaration/2026`);
    if (await p.locator('#dc-mois').inputValue() !== '2026-03') await p.locator('#dc-mois').selectOption('2026-03');
    await p.locator('[data-imputer-ici]').click();
    await expect.poll(() => fenetre(p).locator('h2').innerText().then(net)).toBe('Imputer le virement · 310,275 DT');
    expect(await fenetre(p).locator('[name=compte]').inputValue()).toBe('401');
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('« Une écriture » ouvre la grille sur un mois fini ; la grille ouverte pour une pièce l\'oublie quand la pièce est traitée au classeur', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Transport Mejri');
    expect((await api('POST', `/entreprises/${d.ent}/compta/exercices`, nejla.jeton, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const deposer = async (titre: string, nom: string) => {
      const r = await api('POST', `/cabinets/${cabinet}/classeur/${d.ent}/documents`, nejla.jeton, { rubrique: 'piece', periode: '2026-03', titre, nom, contenu: PNG });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    };
    await deposer('Facture gasoil', 'fact-gasoil-1187.png');
    const p = await ouvrirPage(nejla.jeton, erreurs);
    // La lecture par l'IA, comme si le serveur l'avait : la fenêtre seule est regardée, rien ne part.
    await p.route('**/classeur/*/lectures', async (r) => { const x = await r.fetch(); await r.fulfill({ response: x, json: { ...await x.json() as object, ia: true } }); });
    const classeur = async () => { await aller(p, cabinet, `#/dossier/${d.ent}/classeur`); await p.locator('#page-cl .cl-res').first().waitFor({ timeout: 25_000 }); };
    const piece = p.locator('li[data-cl-k^="d:"]').first();
    await classeur();
    await piece.click();
    // N18 : Transport Mejri n'est pas sur SkanFact, il n'a rien « laissé ouvert dans ses réglages ».
    await p.locator('[data-cl-ap="lire"]').click();
    expect(net(await fenetre(p).locator('#lu-accord').innerText())).toBe('Ce client n\'est pas sur SkanFact : c\'est ton cabinet qui décide d\'envoyer cette pièce, et qui recueille son accord (la lettre de mission, par exemple ; à vérifier).');
    expect(await fenetre(p).innerText()).not.toMatch(/réglages/);
    await p.keyboard.press('Escape');
    // N19 : ouverte par « La saisir », la grille dit de quelle pièce elle vient.
    await p.locator('[data-cl-ap="saisir"]').click();
    await expect.poll(() => p.locator('.sa-depuis').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toContain('Saisie de « fact-gasoil-1187.png »');
    expect(await p.locator('#sa-libelle').inputValue()).toBe('Facture gasoil');
    // Marquée en double au classeur, la Saisie rouverte n'en parle plus : une grille vide.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${d.ent}/classeur`);
    await piece.click();
    await p.locator('[data-cl-trois]').click();
    await p.locator('[data-cl-menu="double"]').click();
    await fenetre(p).locator('#db-sans').click();
    await expect.poll(() => toast(p)).toMatch(/marquée en double, hors du compte/);
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${d.ent}/comptabilite/saisie/2026`);
    await expect.poll(async () => [await p.locator('#sa-libelle').count(), await p.locator('.sa-depuis').count()], { timeout: 20_000 }).toEqual([1, 0]);
    expect(await p.locator('#sa-libelle').inputValue()).toBe('');
    // N23 : un mois fini, une écriture oubliée : le bouton de l'en-tête ouvre la grille, le curseur sur la date.
    const pneus = await d.saisir('2026-03-12', 'AC', 'PE-12', 'Pneus Express', [['6061', '100,250', ''], ['401', '', '100,250', 'Pneus Express']]);
    await d.valider(pneus);
    await deposer('Facture pneus', 'pneus.png');
    const doc = ((await api('GET', `/cabinets/${cabinet}/classeur/${d.ent}/documents`, nejla.jeton)).corps.documents as { id: string; titre: string }[]).find((x) => x.titre === 'Facture pneus');
    expect((await api('POST', `/cabinets/${cabinet}/classeur/${d.ent}/documents/${doc?.id}/classement`, nejla.jeton, { classee: true, raison: 'jointe', ecriture: pneus })).statut).toBe(200);
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/saisie/2026`);
    await p.locator('.cp-an .cp-mo').filter({ hasText: /mars/i }).first().click();
    const fini = p.locator('#sx-mois-fini');
    await expect.poll(() => fini.innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Mars : tout est saisi 1 pièce traitée · 1 écriture validée · rien n'attend au brouillard\./);
    expect(await p.locator('#sa-date').isVisible().catch(() => false)).toBe(false);
    // Sa mise en page : la coche reste une pastille à gauche, le bouton garde sa taille (ils s'étiraient sur un tiers chacun).
    expect(await fini.evaluate((x) => [(x.querySelector('.sx-vide-ic') as HTMLElement).offsetWidth <= 40, (x.querySelector('.cp-gestes') as HTMLElement).offsetWidth <= (x.querySelector('#sx-vers-declaration') as HTMLElement).offsetWidth + 8])).toEqual([true, true]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-details-4-mois-fini.png') });
    await p.locator('#cp-ecrire').click();
    await expect.poll(() => p.locator('#sa-date').isVisible().catch(() => false), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sa-date');
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('l\'aperçu d\'un relevé défile dans son cadre : le texte d\'après ne s\'écrit pas sur sa dernière ligne', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Lotissia');
    expect((await api('POST', `/entreprises/${d.ent}/compta/exercices`, nejla.jeton, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const p = await ouvrirPage(nejla.jeton, erreurs);
    await aller(p, cabinet, `#/dossier/${d.ent}/comptabilite/banque/2026`);
    await p.getByRole('button', { name: /Importer (le|un) relevé/ }).first().click();
    const lignes = Array.from({ length: 17 }, (_, i) => `${String(i + 2).padStart(2, '0')}/03/2026;PRLV ASSURANCES ${i + 1};${(12.345 + i).toFixed(3).replace('.', ',')};`);
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('.bqi-page #rv-fichier').click()]);
    await choix.setFiles({ name: 'mars.csv', mimeType: 'text/csv', buffer: Buffer.from(['Date;Libellé;Débit;Crédit', ...lignes].join('\n'), 'utf8') });
    const cadre = p.locator('#rv-apercu .scroll-x').first();
    await cadre.waitFor({ timeout: 15_000 });
    const mesure = () => cadre.evaluate((c) => {
      const t = (c.querySelector('table') as HTMLElement).getBoundingClientRect(), b = c.getBoundingClientRect(), h = (c.querySelector('thead th') as HTMLElement).getBoundingClientRect(), l = (c.querySelector('tbody tr') as HTMLElement).getBoundingClientRect();
      const suite = (document.querySelector('.bqi-n') as HTMLElement).getBoundingClientRect();
      const auDessus = document.elementFromPoint(suite.left + 20, suite.top + suite.height / 2);
      return { plusLong: t.height > b.height + 1, defile: getComputedStyle(c).overflowY !== 'visible', texteLibre: !auDessus?.closest('table'), enTeteEnHaut: Math.abs(h.top - b.top) <= 2, premiereLigneVue: l.top >= h.bottom - 1 };
    });
    expect(await mesure()).toEqual({ plusLong: true, defile: true, texteLibre: true, enTeteEnHaut: true, premiereLigneVue: true });
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-details-5-releve.png') });
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la recherche générale trouve un montant, une pièce et un tiers dans tous les dossiers de la personne, et seulement les siens', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const youssef = await tenir(cabinet, nejla.jeton, 'Studio Youssef'), hlel = await tenir(cabinet, nejla.jeton, 'Épicerie Hlel');
    await youssef.valider(await youssef.saisir('2026-02-06', 'BQ', 'RG-9', 'Chèque reçu', [['532', '10408,264', ''], ['411', '', '10408,264', 'Agro Sahel']]));
    await youssef.saisir('2026-03-02', 'AC', 'G-1187', 'Maquettes', [['6226', '640,125', ''], ['401', '', '640,125', 'Pixelforge']]);
    await hlel.saisir('2026-03-03', 'OD', 'OD-3', 'Honoraires', [['6226', '55,500', ''], ['401', '', '55,500']]);
    const chercher = async (jeton: string, q: string) => api('GET', `/cabinets/${cabinet}/recherche?${q}`, jeton);
    const p = await ouvrirPage(nejla.jeton, erreurs);
    // Sur un AUTRE dossier que le bon : c'est la question du téléphone.
    await aller(p, cabinet, `#/dossier/${hlel.ent}/fiche`);
    const trouve = async (q: string) => {
      await p.keyboard.press('Control+k');
      const l = p.locator('#pal-res .res').filter({ has: p.locator('.kind', { hasText: /^écriture$/ }) });
      // La page qui finit de s'ouvrir peut reprendre le curseur pendant la frappe : on retape tant que la case n'a pas le mot.
      await expect.poll(async () => { if (await p.locator('#pal-q').inputValue() !== q) await p.locator('#pal-q').fill(q); return l.count(); }, { timeout: 15_000 }).toBe(1);
      return l;
    };
    expect(net(await (await trouve('10 408,264')).innerText())).toMatch(/^écriture RG-9 · Agro Sahel · 10 408,264 DT Studio Youssef · 06\/02\/2026$/i);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-details-6-recherche.png') });
    await p.keyboard.press('Escape');
    // Sans décimales : sa partie entière, comme dans la recherche d'un livre.
    await trouve('10408');
    await p.keyboard.press('Escape');
    expect(net(await (await trouve('G-1187')).innerText())).toMatch(/G-1187 · Pixelforge · 640,125 DT Studio Youssef · 02\/03\/2026 · au brouillard$/);
    await p.keyboard.press('Escape');
    // Le tiers, puis Entrée mène à l'écriture, dans SON dossier.
    await (await trouve('pixelforge')).click();
    await expect.poll(() => p.url()).toContain(`#/dossier/${youssef.ent}/comptabilite/recherche/2026`);
    await expect.poll(() => p.locator('#c-livres').innerText().then(net), { timeout: 15_000 }).toContain('G-1187');
    await p.keyboard.press('Control+k');
    await p.locator('#pal-q').fill('99 999,001');
    await expect.poll(() => p.locator('#pal-res').innerText().then(net), { timeout: 10_000 }).not.toMatch(/écriture /);

    // Anis ne tient que l'épicerie : l'autre dossier n'existe pas pour sa recherche ; une adresse mal faite est refusée.
    const anis = await personne('Anis');
    const inv = await api('POST', `/cabinets/${cabinet}/invitations`, nejla.jeton, { email: anis.email, role: 'saisie' });
    expect((await api('POST', '/invitations/accepter', anis.jeton, { jeton: inv.corps.jeton })).statut).toBe(200);
    const membre = ((await api('GET', `/cabinets/${cabinet}/equipe`, nejla.jeton)).corps.membres as { membre: string; nom: string }[]).find((m) => m.nom === 'Anis')?.membre;
    const mandat = ((await api('GET', `/cabinets/${cabinet}/portefeuille`, nejla.jeton)).corps.dossiers as { entreprise: string; mandat: string }[]).find((x) => x.entreprise === hlel.ent)?.mandat;
    expect((await api('PUT', `/cabinets/${cabinet}/mandats/${mandat}/affectations/${membre}`, nejla.jeton, { role: 'saisie' })).statut).toBe(200);
    expect((await chercher(nejla.jeton, 'q=640&montant=640000&entier=1')).corps.ecritures).toHaveLength(1);
    expect((await chercher(anis.jeton, 'q=640&montant=640000&entier=1')).corps.ecritures).toEqual([]);
    expect((await chercher(anis.jeton, 'q=OD-3')).corps.ecritures).toHaveLength(1);
    expect((await chercher(nejla.jeton, 'q=ab')).statut).toBe(400);
    expect((await chercher(nejla.jeton, 'q=abc&montant=12,5')).statut).toBe(400);
    const passant = await personne('Passant');
    expect((await chercher(passant.jeton, 'q=OD-3')).corps.ecritures ?? []).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('« Confier à… » prend le rôle de la base, pas celui de la page ; Échap ferme le menu ; la Saisie n\'exporte ni le FEC ni la balance', async () => {
    const nejla = await personne('Nejla'), cabinet = await cabinetDe(nejla.jeton), erreurs: string[] = [];
    const d = await tenir(cabinet, nejla.jeton, 'Menuiserie Triki');
    await d.valider(await d.saisir('2026-02-10', 'OD', 'OD-1', 'Honoraires', [['6226', '100,250', ''], ['401', '', '100,250']]));
    const anis = await personne('Anis');
    const inv = await api('POST', `/cabinets/${cabinet}/invitations`, nejla.jeton, { email: anis.email, role: 'revision' });
    expect((await api('POST', '/invitations/accepter', anis.jeton, { jeton: inv.corps.jeton })).statut).toBe(200);
    const equipe = async () => (await api('GET', `/cabinets/${cabinet}/equipe`, nejla.jeton)).corps as { membres: { membre: string; nom: string; utilisateur: string }[]; affectations: { membre: string; role: string }[] };
    const lui = (await equipe()).membres.find((m) => m.nom === 'Anis');
    const p = await ouvrirPage(nejla.jeton, erreurs);
    await aller(p, cabinet, `#/dossier/${d.ent}/fiche`);
    const ouvrirConfier = async () => {
      if (await p.locator('#cd-confier, [data-fd-confier]').count()) await p.locator('#cd-confier, [data-fd-confier]').first().click();
      else { await p.locator('.fd-mw > button').first().click(); await p.locator('[data-fd-m="confier"]').click(); }
      await p.locator(`[data-cd-a="${lui?.utilisateur}"]`).waitFor({ timeout: 10_000 });
    };
    await ouvrirConfier();
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('[data-cd-a]').count()).toBe(0);
    // Pendant que la page est ouverte, son rôle passe à « Saisie » : le dossier lui est confié avec ce rôle-là.
    expect((await api('PUT', `/cabinets/${cabinet}/membres/${lui?.membre}`, nejla.jeton, { role: 'saisie' })).statut).toBe(200);
    await ouvrirConfier();
    await p.locator(`[data-cd-a="${lui?.utilisateur}"]`).click();
    await expect.poll(async () => (await equipe()).affectations.filter((a) => a.membre === lui?.membre).map((a) => a.role), { timeout: 15_000 }).toEqual(['saisie']);

    // Anis lit le livre-journal et l'exporte ; le FEC et la balance, non : le menu dit qui le fait.
    const a = await ouvrirPage(anis.jeton, erreurs);
    const exports = async (onglet: string) => {
      await aller(a, cabinet, `#/dossier/${d.ent}/comptabilite/${onglet}/2026`);
      const m = await menuDe(a, 'EXP');
      const t = (await m.allInnerTexts()).map(net).filter((x) => /l'exporte : ton rôle saisit/.test(x)).map((x) => x.split(' Nejla')[0]);
      await a.screenshot({ path: path.join(PHOTOS, `cabinet-details-7-export-${onglet}.png`) });
      await a.keyboard.press('Escape');
      return t;
    };
    expect(await exports('journal')).toEqual(['Fichier FEC…', 'Exporter les écritures de tous les clients…']);
    expect((await exports('balance')).length).toBe(4);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
