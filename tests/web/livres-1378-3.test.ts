// Les livres d'un dossier s'ouvrent d'une ligne (1.378.3 ; issue 9, CABDECLARER-6, -9, -10, -16, -31, -33). Un
// comptable qui contrôle part d'un solde et remonte à la pièce : la balance, le grand livre du compte, l'écriture
// entière. Aucun de ces clics ne faisait rien. Ce que le parcours vérifie, à la souris :
//   - une ligne du journal, du grand livre ou de la recherche ouvre l'écriture ENTIÈRE (ses lignes, ses comptes nommés,
//     son total, son état) ;
//   - une ligne de la balance ouvre le grand livre de ce compte ;
//   - le grand livre montre le journal et la lettre, et son export porte le compte choisi, l'ouverture et le solde ;
//   - le FEC porte le tiers d'un collectif nu dans « CompAuxNum » et « CompAuxLib » ;
//   - une recherche sans résultat dans le journal le dit, et se défait d'un geste ;
//   - un export dit le nom de son fichier.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les livres s\'ouvrent d\'une ligne, et leurs exports disent ce que l\'écran montre (1.378.3)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-livres-1378-'));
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
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };


  it('(1.378.3) une ligne ouvre son écriture, un compte de la balance son grand livre ; le grand livre et le FEC exportés portent le compte choisi, le solde et les tiers', async () => {
    const client = await personne('client');
    const associe = await personne('associe');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Boulangerie El Amal' })).corps.id);
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Jlassi' });
    const cabinet = String(cab.corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code) })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const saisir = async (date: string, journal: string, piece: string, libelle: string, lignes: [string, string, string, string?][]) => {
      const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal, piece, libelle, lignes: lignes.map(([compte, debit, credit, tiers]) => ({ compte, debit, credit, ...(tiers ? { tiers } : {}) })) });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
      return String(r.corps.id);
    };
    const ids = [
      await saisir('2026-01-01', 'AN', 'AN-1', 'Solde de la banque repris', [['532', '10000,500', ''], ['101', '', '10000,500']]),
      await saisir('2026-03-01', 'AC', 'FA-0901', 'Farine de mars', [['606', '406,980', ''], ['401', '', '406,980', 'Minoterie du Cap Bon']]),
      await saisir('2026-03-02', 'AC', 'LV-77', 'Levures', [['6066', '120', ''], ['401', '', '120', 'Levures du Sahel']]),
      await saisir('2026-03-31', 'OD', 'SAL-3', 'Salaires de mars', [['640', '1250', ''], ['425', '', '1250']]),
      await saisir('2026-03-15', 'BQ', 'AV-3', 'Avance sur salaire', [['421', '200', ''], ['532', '', '200']]),
      await saisir('2026-03-20', 'VT', 'FAC-012', 'Pains pour le café', [['411', '595', '', 'Café Jasmin'], ['706', '', '500'], ['4371', '', '95']]),
    ];
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids })).statut).toBe(200);

    const erreurs: string[] = [];
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const ouvrir = async (onglet: string) => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/${onglet}/2026`);
      await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(600);
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    };

    const fenetre = () => p.locator('#modal-root');
    const fermer = async () => { await fenetre().locator('#ok').click(); await expect.poll(() => fenetre().locator('#ve-lignes').count()).toBe(0); };

    // ── Le journal : une ligne ouvre l'écriture entière ───────────────────────────────────────────
    await ouvrir('journal');
    await p.locator('tr[data-ecr]').filter({ hasText: 'FAC-012' }).first().locator('td').nth(6).click();
    await fenetre().locator('#ve-lignes').waitFor({ timeout: 10_000 });
    expect(net(await fenetre().locator('h2').innerText())).toBe('FAC-012 · 20/03/2026');
    expect(net(await fenetre().locator('#ve-tete').innerText())).toMatch(/^Journal VT \(.+\) — écriture validée, n° \d+ par [^.]+\. Pains pour le café$/);
    const lues = (await fenetre().locator('#ve-lignes tbody tr').allInnerTexts()).map(net);
    expect(lues).toHaveLength(3);
    expect(lues[0]).toMatch(/^411 Clients.* Café Jasmin Pains pour le café 595,000$/);
    expect(net(await fenetre().locator('#ve-lignes tfoot').innerText())).toBe('3 lignes 595,000 595,000');
    await p.screenshot({ path: path.join(PHOTOS, 'livres-1378-a-ecriture.png') });
    await fermer();
    // Le bouton « Actions » de la ligne garde son menu : il n'ouvre pas la fenêtre.
    await p.locator('tr[data-ecr]').filter({ hasText: 'FAC-012' }).first().locator('.row-actions button').click();
    await p.waitForTimeout(300);
    expect(await fenetre().locator('#ve-lignes').count()).toBe(0);
    await p.keyboard.press('Escape');

    // Une recherche sans résultat le dit, et se défait d'un geste.
    await p.locator('#lv-q').fill('zzzz');
    await expect.poll(async () => net(await p.locator('#lv-rien').innerText().catch(() => '')), { timeout: 10_000 }).toBe('Rien ne correspond à « zzzz » sur cette période. Tout montrer');
    await p.locator('#lv-q-vider').click();
    await expect.poll(() => p.locator('tr[data-ecr]').count(), { timeout: 10_000 }).toBeGreaterThan(5);
    expect(await p.locator('#lv-q').inputValue()).toBe('');

    // ── La balance : un compte ouvre son grand livre ──────────────────────────────────────────────
    await ouvrir('balance');
    await p.locator('tr[data-gl-compte="401"] td').nth(1).click();
    await expect.poll(() => p.locator('summary.gl-tete').count(), { timeout: 10_000 }).toBe(1);
    expect(net(await p.locator('summary.gl-tete').innerText())).toContain('401 — Fournisseurs d\'exploitation');
    expect(await p.locator('#lv-compte').inputValue()).toBe('401');
    // Le grand livre dit le journal de chaque ligne, et le tiers.
    const gl = (await p.locator('details.gl-compte tbody tr').allInnerTexts()).map(net);
    expect(gl[0]).toMatch(/^01\/03\/2026 AC FA-0901 Minoterie du Cap Bon · Farine de mars 406,980 DT 406,980 C$/);
    // Une ligne du grand livre ouvre la même fenêtre.
    await p.locator('details.gl-compte tbody tr').first().locator('td').nth(3).click();
    await fenetre().locator('#ve-lignes').waitFor({ timeout: 10_000 });
    expect(net(await fenetre().locator('h2').innerText())).toBe('FA-0901 · 01/03/2026');
    await fermer();
    await p.screenshot({ path: path.join(PHOTOS, 'livres-1378-b-grand-livre-401.png'), fullPage: true });

    // L'export du grand livre : le compte choisi seulement, l'ouverture, le solde et son sens ; la bulle dit le fichier.
    const telecharge = async (libelle: string) => {
      // Un seul export sur l'écran : le bouton l'exécute tout de suite. Plusieurs : un menu, et l'entrée se choisit.
      const attente = p.waitForEvent('download', { timeout: 15_000 });
      await p.locator('.filters [data-rowmenu="EXP"]').click();
      await p.getByRole('menuitem', { name: new RegExp(libelle) }).click({ timeout: 2_000 }).catch(() => undefined);
      const d = await attente;
      return { nom: d.suggestedFilename(), texte: fs.readFileSync(await d.path(), 'utf8') };
    };
    const csv = await telecharge('Exporter le grand livre');
    expect(csv.nom).toMatch(/^grand-livre-401-/);
    const rangs = csv.texte.replace(/^\ufeff/, '').trim().split('\r\n');
    expect(rangs[0]).toBe('Compte;Intitulé;Date;Journal;N°;Pièce;Tiers;Libellé;Débit;Crédit;Solde;Sens;Lettrage');
    expect(rangs).toHaveLength(4);
    expect(rangs[1]).toMatch(/^401;Fournisseurs d'exploitation;;;;;;Ouverture;;;0,000;;$/);
    expect(rangs[2]).toMatch(/^401;Fournisseurs d'exploitation;01\/03\/2026;AC;\d+;FA-0901;Minoterie du Cap Bon;Farine de mars;0,000;406,980;406,980;C;$/);
    expect(rangs[3]).toMatch(/;LV-77;Levures du Sahel;Levures;0,000;120,000;526,980;C;$/);
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 5_000 }).toMatch(/^Grand livre exporté · [^·]+ · seulement : compte 401 \(\d+ lignes?\)\. Fichier enregistré dans tes téléchargements : /);
    expect(net(await p.locator('#toast').innerText())).toContain(`: ${csv.nom}`);
    // ── (CABDECLARER-9) Le même écran en PDF : le compte choisi et ses soldes, rien d'autre ─────────────
    let pdfHtml = '';
    await p.route('**/v1/pdf', async (r) => { pdfHtml = String((r.request().postDataJSON() as { html: string }).html); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ pdf: 'JVBERg==', nom: 'grand-livre-401.pdf' }) }); });
    await p.locator('.filters [data-rowmenu="EXP"]').click();
    await p.getByRole('menuitem', { name: 'Exporter en PDF' }).click({ timeout: 5_000 });
    await expect.poll(() => pdfHtml.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(pdfHtml).toContain('FA-0901');
    expect(pdfHtml).toContain('526,980');
    expect(pdfHtml).not.toMatch(/<td[^>]*>606<\/td>/);
    expect(pdfHtml).toContain('seulement : compte 401');
    await expect.poll(() => p.locator('#toast').innerText().catch(() => ''), { timeout: 5_000 }).toMatch(/^Grand livre exporté · .* PDF enregistré : /);
    // ── (1.390.12, CABDECLARER-9) Le bilan et l'état de résultat de l'Exercice, puis la Déclaration du mois, en PDF ─────
    pdfHtml = '';
    await ouvrir('exercice');
    const etatsSec = p.locator('#cl-sec-etats');
    await etatsSec.waitFor({ timeout: 15_000 });
    if (!(await etatsSec.evaluate((d) => (d as HTMLDetailsElement).open))) await etatsSec.locator('summary').click();
    await p.locator('#cl-etats-pdf').click();
    await expect.poll(() => pdfHtml.length, { timeout: 10_000 }).toBeGreaterThan(0);
    for (const t of ['<h1>États financiers 2026</h1>', '<h2>Bilan — actif</h2>', '<h2>Bilan — passif</h2>', '<h2>État de résultat</h2>', 'Total actif', 'Total passif']) expect(pdfHtml).toContain(t);
    await expect.poll(() => p.locator('#toast').innerText().catch(() => ''), { timeout: 5_000 }).toMatch(/^PDF enregistré : /);
    pdfHtml = '';
    await ouvrir('declaration');
    await p.locator('#dc-pdf').click({ timeout: 15_000 });
    await expect.poll(() => pdfHtml.length, { timeout: 10_000 }).toBeGreaterThan(0);
    expect(pdfHtml).toMatch(/<h1>Déclaration (de |d')[a-zéû]+ 2026<\/h1>/);
    expect(pdfHtml).toContain('Montant');
    expect(pdfHtml).not.toMatch(/Déclaration de (avril|août|octobre)/);
    await p.unroute('**/v1/pdf');

    // ── Le FEC : le tiers d'un collectif nu a ses deux colonnes ───────────────────────────────────
    await ouvrir('journal');
    // (CABDECLARER-9) Le livre-journal exporte ce que l'écran garde : un journal choisi, ses seules pièces.
    await p.locator('#lv-journal').selectOption('AC');
    const lj = await telecharge('Exporter le livre-journal');
    const rangsLj = lj.texte.replace(/^\ufeff/, '').trim().split('\r\n').slice(1).map((x) => x.split(';'));
    expect(rangsLj.length).toBeGreaterThan(0);
    expect([...new Set(rangsLj.map((x) => x[2]))]).toEqual(['AC']);
    await p.locator('#lv-journal').selectOption('');
    const fec = await telecharge('Fichier FEC');
    const lignesFec = fec.texte.trim().split('\r\n').map((x) => x.split('\t'));
    const col = (n: string) => (lignesFec[0] ?? []).indexOf(n);
    const tiersFec = lignesFec.slice(1).filter((x) => /^4[01]1?$/.test(x[col('CompteNum')] ?? '')).map((x) => `${x[col('CompteNum')]}|${x[col('CompAuxNum')]}|${x[col('CompAuxLib')]}`).sort();
    expect(tiersFec).toEqual(['401|401LEVURESDUSAH|Levures du Sahel', '401|401MINOTERIEDUC|Minoterie du Cap Bon', '411|411CAFEJASMIN|Café Jasmin']);

    // (1.390.276, essai B n° 6) La balance en classeur Excel : la tête dit le dossier et la période, les montants sont des
    // nombres au format du dinar, la ligne « Total » ferme la feuille. Le ZIP d'un .xlsx est rangé sans compression : sa
    // feuille se lit dans le fichier tel quel.
    await ouvrir('balance');
    const attenteX = p.waitForEvent('download', { timeout: 15_000 });
    await p.locator('.filters [data-rowmenu="EXP"]').click();
    await p.getByRole('menuitem', { name: /Exporter en Excel/ }).click();
    const dx = await attenteX;
    expect(dx.suggestedFilename()).toMatch(/^balance-.*\.xlsx$/);
    const octets = fs.readFileSync(await dx.path());
    fs.copyFileSync(await dx.path(), path.join(PHOTOS, 'livres-1378-balance.xlsx'));
    expect(octets.subarray(0, 2).toString('latin1')).toBe('PK');
    const feuilleX = /<worksheet[\s\S]*<\/worksheet>/.exec(octets.toString('utf8'))?.[0] ?? '';
    expect(feuilleX).toMatch(/<t xml:space="preserve">Balance — [^<]+<\/t>/);
    expect(feuilleX).toMatch(/<t xml:space="preserve">Total<\/t><\/is><\/c>(<c r="[A-Z]+\d+" s="3"><v>[0-9.]+<\/v><\/c>)+<\/row><\/sheetData>/);
    expect(feuilleX).toContain('<c r="A5" t="inlineStr"><is><t xml:space="preserve">');

    // ── (CABDECLARER-13) En descendant le livre-journal, son en-tête colle sous la barre des écrans ─────────────
    await ouvrir('journal');
    await p.setViewportSize({ width: 1440, height: 420 });
    await p.locator('#c-livres table.list thead th').first().waitFor({ timeout: 10_000 });
    // Tout en bas de la page (sans animation : le défilement doux serait encore en route à la mesure), l'en-tête du tableau,
    // qui le dépasse encore, doit être juste sous la barre : c'est lui qu'on lit sous la barre, pas une ligne.
    const colle = () => p.evaluate(async () => {
      const v = document.getElementById('view') as HTMLElement, nav = document.querySelector('.c-nav') as HTMLElement, th = document.querySelector('#c-livres table.list thead th') as HTMLElement;
      v.scrollTo({ top: v.scrollHeight, behavior: 'instant' });
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
      const b = nav.getBoundingClientRect().bottom, r = th.getBoundingClientRect();
      const sous = document.elementFromPoint(r.left + 8, b + 4);
      return { th: !!sous?.closest('thead'), colle: Math.abs(r.top - b) <= 2 };
    });
    await expect.poll(colle, { timeout: 10_000 }).toEqual({ th: true, colle: true });
    await p.setViewportSize({ width: 1440, height: 900 });

    // ── (1.390.16, CABDECLARER-36) « Du… au… » : deux mois nommés, l'exercice par défaut, une période à l'envers remise ─────
    await ouvrir('journal');
    await p.locator('#lv-mode').selectOption('intervalle');
    await expect.poll(() => p.locator('.lv-intervalle').isVisible()).toBe(true);
    expect((await p.locator('.lv-intervalle').innerText()).replace(/\s+/g, ' ').trim().toLowerCase()).toBe('du au');
    expect([await p.locator('#lv-du').inputValue(), await p.locator('#lv-au').inputValue()]).toEqual(['2026-01', '2026-12']);
    await p.locator('#lv-du').fill('2026-03');
    await p.locator('#lv-au').fill('2026-01');
    await p.locator('#lv-au').dispatchEvent('change');
    await expect.poll(() => p.locator('#toast').innerText().catch(() => '')).toBe('La période était à l\'envers : elle va de janvier 2026 à mars 2026.');
    expect([await p.locator('#lv-du').inputValue(), await p.locator('#lv-au').inputValue()]).toEqual(['2026-01', '2026-03']);

    // ── La recherche : un résultat ouvre l'écriture ───────────────────────────────────────────────
    await ouvrir('recherche');
    await p.locator('#re-q').fill('406,980');
    await p.locator('tr[data-ecr]').filter({ hasText: 'FA-0901' }).first().locator('td').nth(4).click({ timeout: 10_000 });
    await fenetre().locator('#ve-lignes').waitFor({ timeout: 10_000 });
    expect((await fenetre().locator('#ve-lignes tbody tr').allInnerTexts()).map(net)).toHaveLength(2);
    await fermer();

    expect(erreurs).toEqual([]);
    await ctx.close();
  }, 180_000);

  // (1.390.17, issue 9 CABDECLARER-34) Une écriture qui n'a qu'un geste — le miroir d'une contre-passation, dans un dossier
  // tenu au cabinet (pas de question au client) — n'avait que « Joindre un justificatif… », et la ligne portait le bouton
  // « Justificatif… » au milieu d'une colonne d'« Actions ». L'écriture entière ouvre désormais chaque menu.
  it('(1.390.17) chaque ligne du journal porte « Actions », et son menu ouvre l\'écriture entière', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Menuiserie Ben Ali' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: '2026-03-31', journal: 'OD', piece: 'SAL-3', libelle: 'Salaires de mars',
      lignes: [{ compte: '640', debit: '1250', credit: '' }, { compte: '425', debit: '', credit: '1250' }] });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const id = String(r.corps.id);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [id] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/${id}/contrepasser`, associe, { date: '2026-04-02' })).statut).toBe(201);

    const erreurs: string[] = [];
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/journal/2026`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(600);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await expect.poll(() => p.locator('tr[data-ecr]').count(), { timeout: 15_000 }).toBeGreaterThanOrEqual(4);
    const boutons = (await p.locator('tr[data-ecr] .row-actions button').allInnerTexts()).map(net);
    expect(boutons.length).toBeGreaterThanOrEqual(2);
    expect(new Set(boutons)).toEqual(new Set(['Actions']));
    // (1.390.18, issue 9 CABDECLARER-29) Échap ferme la bulle « i » ; le curseur revient sur le « i » qui l'a ouverte.
    const i = p.locator('#view .i[data-info]:visible').first();
    await i.click();
    await p.locator('#info-pop').waitFor({ timeout: 5_000 });
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#info-pop').count()).toBe(0);
    expect(await i.evaluate((b) => b === document.activeElement)).toBe(true);
    // (1.390.20, issue 9 CABDECLARER-35) L'export de tout le portefeuille vit dans le menu « Exporter », en dernier : plus
    // dans la barre d'un seul dossier.
    expect(await p.locator('#lv-tous').count()).toBe(0);
    expect(await p.locator('.filters button', { hasText: 'tous les clients' }).count()).toBe(0);
    await p.locator('.filters [data-rowmenu="EXP"]').click();
    const exports = (await p.getByRole('menuitem').allInnerTexts()).map((x) => net(x.split('\n')[0] ?? ''));
    expect(exports.at(-1)).toBe('Exporter les écritures de tous les clients…');
    await p.keyboard.press('Escape');
    // Le menu du miroir (avril) : l'écriture entière d'abord, et elle s'ouvre.
    await p.locator('tr[data-ecr]').filter({ hasText: '02/04/2026' }).first().locator('.row-actions button').click();
    const items = (await p.getByRole('menuitem').allInnerTexts()).map((x) => net(x.split('\n')[0] ?? ''));
    expect(items[0]).toBe('Voir l\'écriture entière');
    expect(items).toContain('Joindre un justificatif…');
    await p.getByRole('menuitem').filter({ hasText: 'Voir l\'écriture entière' }).click();
    await p.locator('#modal-root #ve-lignes').waitFor({ timeout: 10_000 });
    expect(net(await p.locator('#modal-root #ve-tete').innerText())).toContain('écriture validée');
    expect(erreurs).toEqual([]);
    await ctx.close();
  }, 120_000);

  it('(1.390.22) sans livre, « Une écriture » mène au geste qui le commence', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Menuiserie Sans Livre' })).corps.entreprise);
    const erreurs: string[] = [];
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/journal/2026`);
    await p.locator('#lv-reprendre').waitFor({ timeout: 15_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('#cp-ecrire').click();
    await expect.poll(() => p.locator('#toast').innerText().catch(() => '')).toBe('2026 n\'a pas encore de livre : commence-le, la saisie s\'ouvre ensuite.');
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('lv-reprendre');
    expect(erreurs).toEqual([]);
    await ctx.close();
  }, 120_000);
});
