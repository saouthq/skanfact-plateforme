// La Révision d'un dossier au Cabinet, jouée comme un comptable (1.348.0 ; docs/revue-modules.md). Ce que le parcours
// vérifie, écran ET moteur :
//   - chaque compte tombe dans son cycle : la retenue à la source (4352) au fiscal, la CNSS (4531) et l'impôt sur salaires
//     (4321) au personnel, les associés (442) et les charges financières (651) aux capitaux — rien « hors cycle » ;
//   - une table de cycles enregistrée telle que SkanFact l'avait proposée suit la proposition du jour ;
//   - les cartes et la feuille disent leur solde dans le sens du compte (« créditeur », « D ») ;
//   - « Signer » est un bouton de la ligne, d'un clic ;
//   - arrêter la révision d'un exercice qui court le dit avant ; « Ces points ne bloquent pas » ;
//   - « Ajouter une question » met le curseur dans la question neuve.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Route } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { AN, auPlusTard, jourA } from './outils-annee.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la révision d\'un dossier, jouée comme un comptable (1.348.0)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-revision-1348-'));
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


  it('(1.348.0) chaque compte dans son cycle, la table d\'avant suivie, le sens du compte, « Signer » d\'un clic, l\'exercice qui court dit avant d\'arrêter, le curseur dans la question neuve', async () => {
    const client = await personne('client');
    const associe = await personne('associe');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Boulangerie El Amal' })).corps.id);
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Jlassi' });
    const cabinet = String(cab.corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code) })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    // Les écritures vont jusqu'à la fin d'avril, une écriture à venir ne se valide pas, et la fiche juge avril une fois sa date limite passée : avant juin, on
    // révise l'année passée, la page à sa mi-décembre (l'exercice court encore) ; le 31 décembre aussi, où il finit. L'essai dit la même chose tous les jours.
    const deCetteAnnee = jourA() > `${AN}-05-31`, enDecembre = !deCetteAnnee || jourA() === `${AN}-12-31`;
    const an = deCetteAnnee ? AN : String(Number(AN) - 1);
    const saisir = async (date: string, journal: string, piece: string, libelle: string, lignes: [string, string, string, string?][]) => {
      const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal, piece, libelle, lignes: lignes.map(([compte, debit, credit, tiers]) => ({ compte, debit, credit, ...(tiers ? { tiers } : {}) })) });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
      return String(r.corps.id);
    };
    // La table de cycles que SkanFact proposait jusqu'à la 1.347.0, enregistrée avec un questionnaire (ce que fait le
    // bouton « Enregistrer ma méthode ») : elle doit suivre la proposition du jour.
    const ANCIENNE = [
      { id: 'tresorerie', label: 'Trésorerie', prefixes: ['5'] }, { id: 'ventes', label: 'Ventes et clients', prefixes: ['41', '70', '73'] },
      { id: 'achats', label: 'Achats et fournisseurs', prefixes: ['40', '60', '61', '62', '65'] }, { id: 'immobilisations', label: 'Immobilisations', prefixes: ['2', '68', '78'] },
      { id: 'personnel', label: 'Personnel', prefixes: ['42', '43', '64'] }, { id: 'fiscal', label: 'Fiscal', prefixes: ['436', '43', '44', '66', '67', '69'] },
      { id: 'capitaux', label: 'Capitaux et emprunts', prefixes: ['1'] },
    ];
    expect((await api('PUT', `/cabinets/${cabinet}/reglages`, associe, { contenu: { cycles: ANCIENNE, questionnaire: [{ question: 'Des litiges en cours ?' }] }, revision: null })).statut).toBe(200);
    const ids = [
      await saisir(`${an}-01-01`, 'AN', 'AN-1', 'Ouverture', [['532', '10000,500', ''], ['101', '', '10000,500']]),
      await saisir(`${an}-03-01`, 'AC', 'FA-0901', 'Farine de mars', [['606', '406,980', ''], ['401', '', '400', 'Minoterie du Cap Bon'], ['4352', '', '6,980']]),
      await saisir(`${an}-03-31`, 'OD', 'SAL-3', 'Salaires de mars', [['640', '1250', ''], ['425', '', '1050'], ['4321', '', '80'], ['4531', '', '120']]),
      await saisir(`${an}-04-02`, 'BQ', 'CC-1', 'Apport en compte courant', [['532', '3000', ''], ['442', '', '3000', 'Hédi Ben Amor']]),
      await saisir(`${an}-04-30`, 'BQ', 'AGIOS-4', 'Agios d\'avril', [['651', '45', ''], ['532', '', '45']]),
    ];
    expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids })).statut).toBe(200);

    const erreurs: string[] = [];
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    if (enDecembre) await ctx.clock.setFixedTime(new Date(`${an}-12-15T10:00:00+01:00`));
    const p = await ctx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/revision/${an}`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(600);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await p.locator('.cy-carte').first().waitFor({ timeout: 20_000 });

    // ── Chaque compte dans son cycle, rien hors cycle ; les cartes disent leur solde en mots ─────────
    const carte = async (nom: string) => net(await p.locator('.cy-carte').filter({ hasText: nom }).first().innerText());
    const comptesDu = async (nom: string) => {
      await p.locator('.cy-carte').filter({ hasText: nom }).first().click();
      await expect.poll(() => p.locator('.cy-carte.cy-on').filter({ hasText: nom }).count()).toBe(1);
      return (await p.locator('#view table.list tbody tr').filter({ has: p.locator('[data-rowmenu^="RV:"]') }).allInnerTexts()).map((t) => net(t).split(' ')[0]);
    };
    expect(await p.locator('#rv-hors').count()).toBe(0);
    expect((await comptesDu('Fiscal')).sort()).toEqual(['4352']);
    expect((await comptesDu('Personnel')).sort()).toEqual(['425', '4321', '4531', '640']);
    expect((await comptesDu('Capitaux et emprunts')).sort()).toEqual(['101', '442', '651']);
    expect(await carte('Achats et fournisseurs')).toContain('6,980 DT débiteur');
    expect(await carte('Personnel')).toContain('0,000 DT');
    expect(await carte('Trésorerie')).toContain('12 955,500 DT débiteur');
    expect(await carte('Capitaux et emprunts')).toContain('12 955,500 DT créditeur');
    expect(net(await p.locator('#view').innerText())).not.toMatch(/−\d[\d\s]*,\d{3} DT/);

    // ── Une question sur un compte dit son solde en mots (la retenue à la source, créditeur) ─────────
    await comptesDu('Fiscal');
    await p.locator('[data-rowmenu="RV:4352"]').click();
    await p.getByRole('menuitem').filter({ hasText: 'Poser une question au client' }).click();
    const fq = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fq.innerText().catch(() => ''))).toContain('solde 6,980 DT créditeur');
    await fq.getByRole('button', { name: 'Annuler', exact: true }).click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);

    // ── « Signer » d'un clic, sur la ligne ─────────────────────────────────────────────────────────
    await comptesDu('Trésorerie');
    const ligne = p.locator('#view table.list tbody tr').filter({ has: p.locator('[data-rowmenu="RV:532"]') });
    expect(net(await ligne.innerText())).toContain('12 955,500 D');
    // (1.378.1, issue 9 CABDECLARER-5) Sur l'exercice, l'ouverture est l'à-nouveau (10 000,500), pas un mouvement : la
    // variation dit ce que l'année a fait (+ 3 000 − 45), elle ne répète plus le solde.
    expect(net(await ligne.innerText())).toMatch(/^532 Banques 10 000,500 D 3 000,000 45,000 12 955,500 D 2 955,000 /);
    // Sur un mois, l'ouverture et le solde sont ceux de la Balance du mois : avril s'ouvre à 10 000,500 (rien en banque
    // avant), mai s'ouvre et se solde à 12 955,500 — jamais « 0,000 » ni le seul mouvement du mois.
    // Le cycle ouvert le reste d'une période à l'autre : on lit sa ligne, sans recliquer la carte (elle se refermerait).
    const banque = () => p.locator('#view table.list tbody tr').filter({ has: p.locator('[data-rowmenu="RV:532"]') }).innerText().then(net, () => '');
    await p.locator('#rv-periode').selectOption(`${an}-04`);
    await expect.poll(() => p.locator('.cy-carte.cy-on').filter({ hasText: 'Trésorerie' }).count(), { timeout: 15_000 }).toBe(1);
    await expect.poll(banque, { timeout: 15_000 }).toMatch(/^532 Banques 10 000,500 D 3 000,000 45,000 12 955,500 D 2 955,000 /);
    await p.locator('#rv-periode').selectOption(`${an}-05`);
    await expect.poll(() => p.locator('.cy-carte.cy-on').filter({ hasText: 'Trésorerie' }).count(), { timeout: 15_000 }).toBe(1);
    await expect.poll(banque, { timeout: 15_000 }).toMatch(/^532 Banques 12 955,500 D (0,000|—)? ?(0,000|—)? ?12 955,500 D /);
    // (1.387.6, rouge de GitHub) Signer AUSSITÔT la période changée, pendant que sa lecture traîne : le compte se signe
    // sur la période choisie (l'exercice), pas sur celle encore à l'écran (mai) — il restait « à revoir » dans l'exercice.
    let lent = true;
    await p.route('**/v1/**', async (r) => { if (lent && r.request().method() === 'GET') await new Promise((ok) => setTimeout(ok, 900)); await r.continue().catch(() => {}); });
    await p.locator('#rv-periode').selectOption(String(an));
    await ligne.getByRole('button', { name: 'Signer', exact: true }).click();
    lent = false;
    await expect.poll(() => p.locator('#toast').innerText().catch(() => ''), { timeout: 15_000 }).toContain('Compte 532 signé : revu et juste pour la période.');
    await expect.poll(async () => net(await p.locator('#view table.list tbody tr').filter({ has: p.locator('[data-rowmenu="RV:532"]') }).innerText().catch(() => '')), { timeout: 15_000 }).toContain('revu');
    expect(await p.locator('#view table.list tbody tr').filter({ has: p.locator('[data-rowmenu="RV:532"]') }).getByRole('button', { name: 'Signer', exact: true }).count()).toBe(0);
    // (1.390.286, essai A) « Signer » ne demandait rien : la signature se répare, le bandeau offre « Annuler ».
    const signer532 = () => p.locator('#view table.list tbody tr').filter({ has: p.locator('[data-rowmenu="RV:532"]') }).getByRole('button', { name: 'Signer', exact: true });
    await p.locator('#toast .toast-undo').click();
    await expect.poll(() => signer532().count(), { timeout: 15_000 }).toBe(1);
    await signer532().click();
    await expect.poll(() => signer532().count(), { timeout: 15_000 }).toBe(0);
    // Un seul modèle de question : « Poser la question de ton cabinet », jamais « Poser les 1 question ».
    expect(net(await p.locator('#rv-poser').innerText())).toBe('Poser la question de ton cabinet');
    await p.screenshot({ path: path.join(PHOTOS, 'revision-1348-a-feuille.png'), fullPage: true });

    // ── (CABDECLARER-6) De la feuille maîtresse au grand livre du compte, sur la période révisée, puis retour ────────
    await p.locator('#rv-periode').selectOption(`${an}-04`);
    await expect.poll(banque, { timeout: 15_000 }).toMatch(/^532 Banques 10 000,500 D/);
    await p.locator('[data-rowmenu="RV:532"]').click();
    await p.getByRole('menuitem').filter({ hasText: 'Voir son grand livre' }).click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toContain('/comptabilite/grand-livre');
    await expect.poll(() => p.locator('#lv-compte').inputValue().catch(() => ''), { timeout: 15_000 }).toBe('532');
    expect(await p.locator('details.gl-compte[open]').evaluateAll((d) => d.map((x) => (x as HTMLElement).dataset.gl))).toEqual(['532']);
    expect(await p.locator('.cp-an .cp-mo.on').getAttribute('data-cp-mois')).toBe(`${an}-04`);
    expect(net(await p.locator('details.gl-compte[open]').innerText())).toContain('AGIOS-4');
    expect(await p.locator('#lv-mode').inputValue()).toBe('mois');
    // (1.390.363, rouge de GitHub) Au retour, la feuille gardée s'affiche pendant qu'elle se relit : la période choisie à ce
    // moment-là était perdue (le choix n'était branché qu'après la lecture). Les lectures traînent, on choisit tout de suite.
    await p.goBack();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toContain('/comptabilite/revision');
    await expect.poll(banque, { timeout: 15_000 }).toMatch(/^532 Banques 10 000,500 D/);
    // (1.390.363, rouge de GitHub) Le livre a bougé (ici une signature de février, posée puis retirée) et la fenêtre reprend
    // la main : la feuille se redessine et se relit. La période choisie PENDANT cette relecture était perdue, sans un mot.
    await p.evaluate(async ({ d, a }) => {
      const c = (window as unknown as { cabinet: { signerCompte: (o: unknown) => Promise<unknown> } }).cabinet;
      for (const revu of [true, false]) await c.signerCompte({ dossierId: d, annee: a, periode: `${a}-02`, compte: '532', revu });
    }, { d: ent, a: String(an) });
    const avant = await p.locator('#rv-periode').elementHandle();
    lent = true;
    await p.evaluate(() => { window.dispatchEvent(new Event('focus')); });
    await expect.poll(() => avant ? avant.evaluate((x) => !x.isConnected) : true, { timeout: 15_000, interval: 20 }).toBe(true);
    await p.locator('#rv-periode').selectOption(String(an));
    lent = false;
    await expect.poll(banque, { timeout: 15_000 }).toContain('revu');

    // ── (CABDECLARER-12) La frise EST la période révisée ; la bande « Période » ne la contredit plus ──────────
    await p.locator(`[data-cp-mois="${an}-03"]`).click();
    await expect.poll(() => p.locator('#rv-periode').inputValue(), { timeout: 15_000 }).toBe(`${an}-03`);
    expect(await p.locator('.cp-mo.on').evaluateAll((l) => l.map((b) => (b as HTMLElement).dataset.cpMois))).toEqual([`${an}-03`]);
    expect(await p.locator('#lv-mode').isVisible()).toBe(false);
    await p.locator('#rv-periode').selectOption(String(an));
    await expect.poll(() => p.locator('.cp-ex.on').count(), { timeout: 15_000 }).toBe(1);

    // ── (CABDECLARER-14) Le mois en quatre points, ceux de la fiche ; « révisé » n'est dit qu'une fois la révision arrêtée ────
    await p.locator('#rv-periode').selectOption(`${an}-04`);
    await p.locator('#rv-mois').waitFor({ timeout: 15_000 });
    const points = (await p.locator('#rv-mois li').allInnerTexts()).map(net);
    expect(points).toEqual(['Écritures 2 écritures, toutes validées', 'Banque 2 mouvements sur la banque', 'Compte d\'attente vide', 'TVA la déclaration reste à préparer']);
    expect(net(await p.locator('#rv-mois h2').innerText())).toMatch(/^Avril en quatre points · 3 sur 4/);
    const avril = () => p.locator(`[data-fd-mois="${an}-04"]`).getAttribute('aria-label');
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}`);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    await expect.poll(avril, { timeout: 15_000 }).toMatch(/avril : validé/i);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/revision/${an}`);
    await p.locator('#rv-periode').selectOption(`${an}-04`);
    await p.locator('#rv-arreter').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Arrêter la révision', exact: true }).click();
    await expect.poll(() => p.locator('#toast').innerText()).toBe('Révision arrêtée.');
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}`);
    await expect.poll(avril, { timeout: 15_000 }).toMatch(/avril : révisé/i);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/revision/${an}`);
    await p.locator('.cy-carte').first().waitFor({ timeout: 20_000 });
    // La suite arrête la révision de l'EXERCICE : on y revient (la page garde la période choisie, avril).
    // (1.390.215) Le choix de la période relit la révision AU SERVEUR, puis redessine : jusque-là, la page d'avril reste
    // à l'écran et son bouton ouvre la question d'avril (vu sur la CI). On attend que le bouton d'avril soit remplacé.
    if (await p.locator('#rv-periode').inputValue() !== an) {
      const boutonAvril = await p.locator('#rv-arreter').elementHandle();
      await p.locator('#rv-periode').selectOption(an);
      await expect.poll(() => boutonAvril ? boutonAvril.evaluate(b => !b.isConnected) : true, { timeout: 15_000 }).toBe(true);
    }
    await expect.poll(() => p.locator('#rv-arreter').innerText()).toBe('Arrêter la révision…');

    // ── Arrêter la révision d'un exercice qui court : la question le dit avant ─────────────────────
    // (1.389.3) Le choix de la période redessine la page : un clic posé pendant le redessin tombe sur l'ancien bouton (vu
    // sur la CI). On reclique tant que la question n'est pas ouverte — jamais une seconde fois quand elle l'est.
    const f = p.locator('#modal-root .modal').last();
    await expect.poll(async () => {
      if (!await f.isVisible()) await p.locator('#rv-arreter').click({ timeout: 2_000 }).catch(() => undefined);
      return f.isVisible();
    }, { timeout: 15_000 }).toBe(true);
    expect(await p.locator('#modal-root .modal').count()).toBe(1);
    const courtEncore = `L'exercice ${an} n'est pas terminé : il court jusqu'au 31/12/${an}`;
    expect(net(await f.innerText())).toContain(courtEncore);
    await f.getByRole('button', { name: 'Annuler', exact: true }).click();

    // ── Le questionnaire : la question neuve reçoit le curseur, on y tape sans la viser ─────────────
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/reglages`);
    await p.locator('[role=tab][data-tab="compta"]').click();
    await p.locator('#sr-quest-add').waitFor({ timeout: 20_000 });
    // La table enregistrée telle que SkanFact la proposait se montre comme la proposition du jour.
    await expect.poll(() => p.locator('#sr-cycles .sa-vide').count(), { timeout: 15_000 }).toBe(1);
    expect(await p.locator('#sr-cycles tr[data-cy]').filter({ hasText: '' }).evaluateAll((trs) => trs.map((tr) => [...tr.querySelectorAll('input')].map((i) => (i as HTMLInputElement).value).join('|'))))
      .toContain('fiscal|Fiscal|43 66 67 69');
    await p.locator('#sr-quest-add').click();
    await p.keyboard.type('Les stocks ont-ils été comptés ?');
    expect(await p.locator('#sr-quest input[data-q]').last().inputValue()).toBe('Les stocks ont-ils été comptés ?');
    expect(p.url()).toContain('#/reglages');

    expect(erreurs).toEqual([]);
    await ctx.close();
  }, 180_000);

  // (1.390.363) Deux clients qui portent autant d'écritures : la révision du second gardait à l'écran la feuille du
  // premier (rien ne la périmait), avec la période choisie chez l'autre.
  it('(1.390.363) passer d\'un client à l\'autre ne montre jamais la révision du précédent', async () => {
    const client = await personne('deux'), associe = await personne('associe-deux');
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Trabelsi' }), cabinet = String(cab.corps.id);
    const an = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4);
    const dossierDe = async (raisonSociale: string, solde: string) => {
      const ent = String((await api('POST', '/entreprises', client, { raisonSociale })).corps.id);
      const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code) })).corps.mandat);
      expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
      const e = await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: auPlusTard(`${an}-01-15`), journal: 'BQ', piece: 'CAP-1', libelle: 'Capital', lignes: [{ compte: '532', debit: solde, credit: '' }, { compte: '101', debit: '', credit: solde }] });
      expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [String(e.corps.id)] })).statut).toBe(200);
      return ent;
    };
    const un = await dossierDe('Pâtisserie Un', '1111,100'), deux = await dossierDe('Garage Deux', '2222,200');
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    const p = await ctx.newPage();
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const page = (ent: string, ecran = 'revision') => `${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/${ecran}/${an}`;
    const vue = async () => (await p.locator('#view').innerText().catch(() => '')).replace(/\s+/g, ' ');
    await p.goto(page(un));
    await expect.poll(vue, { timeout: 20_000 }).toContain('1 111,100');
    await p.locator('#rv-periode').selectOption(`${an}-01`);
    await p.locator('#rv-mois').waitFor({ timeout: 15_000 });
    // Le même onglet, un autre client : l'adresse change, la page ne se recharge pas.
    await p.goto(page(deux));
    await expect.poll(vue, { timeout: 15_000 }).toContain('2 222,200');
    expect(await vue()).not.toContain('1 111,100');
    expect(await p.locator('#rv-periode').inputValue()).toBe(an);
    // La liasse non plus : la fermer sur un client ne la laisse pas ouverte sur l'autre.
    // (1.390.430) Sa liasse est là, pas seulement son montant : la révision d'avant le montrait déjà, et quitter la page avant
    // que la liasse n'arrive ne prouvait plus rien (vu sur GitHub, une fois, machine chargée).
    await p.goto(page(deux, 'liasse'));
    await p.locator('#li-csv').waitFor({ timeout: 15_000 });
    await expect.poll(vue, { timeout: 15_000 }).toContain('2 222,200');
    // Même un instant : chaque dessin de la page est relu, le nom de l'un ne s'y trouve jamais avec les chiffres de l'autre.
    await p.evaluate(() => {
      const w = window as unknown as { melanges: number }; w.melanges = 0;
      const lire = () => { const t = ((document.querySelector('#view') as HTMLElement | null)?.innerText ?? '').replace(/\s+/g, ' '); if (t.includes('Pâtisserie Un') && t.includes('2 222,200')) w.melanges++; };
      new MutationObserver(lire).observe(document.body, { childList: true, subtree: true });
    });
    // La liasse de l'autre met une seconde à arriver : sans cela, le mélange ne durait qu'un instant, vu une fois sur quatre de moins.
    const traine = (r: Route) => new Promise((ok) => setTimeout(ok, 1_000)).then(() => r.continue()).catch(() => undefined);
    await p.route((u) => u.pathname.includes(un) && u.pathname.includes('annuel'), traine);
    await p.goto(page(un, 'liasse'));
    await expect.poll(vue, { timeout: 15_000 }).toContain('1 111,100');
    expect(await vue()).not.toContain('2 222,200');
    expect(await p.evaluate(() => (window as unknown as { melanges: number }).melanges)).toBe(0);
    // Et une lecture qui traîne, arrivée après le changement de client, ne s'installe pas chez le suivant.
    let demandee = false;
    await p.goto(page(deux));
    await expect.poll(vue, { timeout: 15_000 }).toContain('2 222,200');
    await p.route(`**/v1/**${un}**`, async (r) => { if (r.request().url().includes('/revisions/')) { demandee = true; await new Promise((ok) => setTimeout(ok, 2_500)); } await r.continue().catch(() => {}); });
    await p.goto(page(un));
    await expect.poll(() => demandee, { timeout: 15_000 }).toBe(true);
    await p.goto(page(deux));
    await expect.poll(vue, { timeout: 15_000 }).toContain('2 222,200');
    await p.waitForTimeout(3_000);
    expect(await vue()).not.toContain('1 111,100');
    await ctx.close();
  }, 90_000);
});
