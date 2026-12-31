// La déclaration du mois, à la souris (brique 41 ; docs/cabinet.md, C22 à C24). L'écran est celui du
// Cabinet v10 ; la déclaration se déduit du livre du serveur par le moteur de la v10, et tout ce qui
// s'enregistre va au serveur. Ce que le parcours vérifie, écran ET serveur :
//   - les cases du mois (deux chemins, un chiffre : la TVA collectée de l'écran est le mouvement du
//     4367 que le serveur tient) ; préparée, elle est au serveur, au millime ;
//   - l'écriture du mois au brouillard, liée à sa déclaration ;
//   - une vente saisie après : les chiffres ont changé, le dépôt s'éteint et le dit ; recalculée, le
//     complément pose ce qui manque, sans seconde écriture entière ;
//   - déposée, payée ; dé-pointer le dépôt dé-pointe le paiement, et le dit ;
//   - la forme d'un montant copié pour le portail, un réglage du cabinet.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la déclaration du mois, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-decl-'));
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

  type Declaration = { periode: string; cases: Record<string, string | null>; deposee: { le: string }; payee: { le: string }; ecriture: string | null };
  const declarations = async (ent: string, jeton: string) => (await api('GET', `/entreprises/${ent}/compta/declarations?annee=2026`, jeton)).corps.declarations as Declaration[];
  type Ecriture = { id: string; statut: string; piece: string | null; lignes: { compte: string; debit: string; credit: string }[] };
  const ecritures = async (ent: string, jeton: string) => (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, jeton)).corps.ecritures as Ecriture[];

  // (1.96.0, parcours du 21/10/2026) Un dossier commencé ce mois-ci : le mois en cours ne propose pas de déclarer le mois
  // d'avant (rien dans le livre), et le contrôle « TVA soldée » se tait tant que le mois n'est pas fini.
  it('un dossier commencé ce mois-ci : pas de « Déclarer le mois d\'avant », pas d\'alerte 4367 avant la fin du mois', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const dossier = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Librairie du Lac' })).corps.entreprise);
    // En janvier, le mois d'avant est celui d'un autre livre : la page vit le 15 décembre, et l'essai dit la même chose toute l'année.
    const reel = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    const aujourdhui = reel.slice(5, 7) === '01' ? `${Number(reel.slice(0, 4)) - 1}-12-15` : reel;
    const [annee, mois] = aujourdhui.split('-');
    const saisir = async (date: string, piece: string) =>
      String((await api('POST', `/entreprises/${dossier}/compta/ecritures`, associe, { date, journal: 'VT', piece, libelle: `Facture ${piece}`, lignes: [{ compte: '411', debit: '1191,785', credit: '' }, { compte: '7071', debit: '', credit: '1000,660' }, { compte: '4367', debit: '', credit: '190,125' }, { compte: '4368', debit: '', credit: '1,000' }] })).corps.id);
    const ce = await saisir(`${annee}-${mois}-01`, 'F-1');
    expect((await api('POST', `/entreprises/${dossier}/compta/ecritures/valider`, associe, { ids: [ce] })).statut).toBe(200);
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    if (aujourdhui !== reel) await p.clock.setFixedTime(new Date(`${aujourdhui}T11:00:00+01:00`));
    const ouvrir = async () => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${dossier}/comptabilite/declaration/${annee}`);
      await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      await p.locator('#dc-mois').waitFor({ timeout: 15_000 });
      if (await p.locator('#dc-mois').inputValue() !== `${annee}-${mois}`) await p.locator('#dc-mois').selectOption(`${annee}-${mois}`);
      await p.locator('#dc-en-cours').waitFor({ timeout: 15_000 });
    };
    await ouvrir();
    expect(await p.locator('[data-dc-mois]').count()).toBe(0);
    expect(await p.locator('#view').innerText()).not.toMatch(/porte encore/);
    expect(await p.locator('#dc-controles-attente').count()).toBe(1);
    expect(await p.locator('#dc-premier-mois').count()).toBe(1);
    // (1.135.0) Le mois d'avant se déclare quand même, à sa date (l'accueil du client l'annonce) : la phrase le dit.
    const libelle = (m: string) => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    const avantLivre = libelle(`${annee}-${String(Number(mois) - 1).padStart(2, '0')}`);
    const ceMois = libelle(`${annee}-${mois}`);
    expect((await p.locator('#dc-premier-mois').innerText()).replace(/\s+/g, ' ')).toMatch(new RegExp(`^${avantLivre.replace(/^./, (c) => c.toUpperCase())} n'est pas dans ce livre : sa déclaration, à déposer au plus tard le \\d\\d/${mois}/${annee}, se fait avec ce que le client tenait avant SkanFact\\. La première tirée de ce livre sera celle (d'|de )${ceMois}\\.$`));
    // Une écriture le mois d'avant : il se propose de nouveau.
    const avant = await saisir(`${annee}-${String(Number(mois) - 1).padStart(2, '0')}-10`, 'F-0');
    expect((await api('POST', `/entreprises/${dossier}/compta/ecritures/valider`, associe, { ids: [avant] })).statut).toBe(200);
    await ouvrir();
    expect(await p.locator('[data-dc-mois]').count()).toBe(1);
    expect(await p.locator('#dc-premier-mois').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('préparer, écrire, recalculer après une vente oubliée, compléter, déposer, payer, dé-pointer ; la forme copiée se retient', async () => {
    const associe = await personne('associe');
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' });
    const cabinet = String(cab.corps.id);
    const cafe = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Café des Arts' })).corps.entreprise);
    const saisir = async (date: string, journal: string, piece: string, libelle: string, lignes: [string, string, string][]) =>
      String((await api('POST', `/entreprises/${cafe}/compta/ecritures`, associe, { date, journal, piece, libelle, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) })).corps.id);
    // Mars : une vente (TVA 190,125, timbre 1,000) et un achat (TVA 50,255), validés. À décaisser : 140,870.
    const vente = await saisir('2026-03-05', 'VT', 'F-2026-031', 'Facture F-2026-031', [['411', '1191,785', ''], ['7071', '', '1000,660'], ['4367', '', '190,125'], ['4368', '', '1,000']]);
    const achat = await saisir('2026-03-08', 'AC', 'A-118', 'Achat A-118', [['6061', '264,500', ''], ['4366', '50,255', ''], ['401', '', '314,755']]);
    expect((await api('POST', `/entreprises/${cafe}/compta/ecritures/valider`, associe, { ids: [vente, achat] })).statut).toBe(200);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    const aller = async () => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${cafe}/comptabilite/declaration/2026`);
      await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(800);
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      await p.locator('#dc-preparer').waitFor({ timeout: 15_000 });
    };
    const toast = () => p.locator('#toast').innerText();

    // ── Le mois terminé qui a des écritures : mars. Deux chemins, un chiffre ─────────────────────────
    await aller();
    expect(await p.locator('#dc-mois').inputValue()).toBe('2026-03');
    const vue = () => p.locator('#view').innerText();
    await expect.poll(vue).toMatch(/190,125/);
    const balance = (await api('GET', `/entreprises/${cafe}/compta/balance?du=2026-03-01&au=2026-03-31`, associe)).corps.comptes as { compte: string; credit: string }[];
    expect(balance.find((c) => c.compte === '4367')?.credit).toBe('190.125');
    expect(await p.locator('[data-copier]').allInnerTexts()).toEqual(expect.arrayContaining([expect.stringMatching(/^190,125/), expect.stringMatching(/^50,255/), expect.stringMatching(/^140,870/)]));
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-1-cases.png') });

    // (1.378.8 ; issue 9, CABDECLARER-18) L'état du mois, avec les mots de la frise : fini et saisi, il est « à déposer ».
    expect(await p.locator('#dc-etat').innerText()).toBe('à déposer');
    // ── Préparer : au serveur, au millime ────────────────────────────────────────────────────────────
    await p.locator('#dc-preparer').click();
    await expect.poll(toast).toBe('Déclaration préparée.');
    // Préparé, l'état le dit (il restait « saisi »).
    await expect.poll(() => p.locator('#dc-etat').innerText()).toBe('prêt à déposer');
    let [d] = await declarations(cafe, associe);
    expect(d).toMatchObject({ periode: '2026-03', ecriture: null, deposee: { le: '' } });
    expect([d?.cases.tvaCollectee, d?.cases.tvaDeductible, d?.cases.timbre, d?.cases.aDecaisser]).toEqual(['190.125', '50.255', '1.000', '140.870']);

    // ── L'écriture du mois, au brouillard, liée ──────────────────────────────────────────────────────
    await expect.poll(() => p.locator('#dc-ecriture').getAttribute('class')).toMatch(/btn-primary/);
    await p.locator('#dc-ecriture').click();
    await expect.poll(toast).toBe('Écriture créée en brouillard : relis-la, puis « Valider l\'écriture du mois ».');
    const ecrite = (await ecritures(cafe, associe)).find((e) => e.piece === 'DECL-2026-03');
    expect(ecrite).toMatchObject({ statut: 'brouillard', lignes: expect.arrayContaining([
      { compte: '4367', debit: '190.125', credit: '0.000' }, { compte: '4366', debit: '0.000', credit: '50.255' },
      { compte: '4368', debit: '1.000', credit: '0.000' }, { compte: '4365', debit: '0.000', credit: '140.870' }].map((l) => expect.objectContaining(l))) });
    expect((await declarations(cafe, associe))[0]?.ecriture).toBe(ecrite?.id);
    // (1.221.0) L'écriture du mois se valide d'ici, au même bouton, sans aller la chercher au brouillard.
    await expect.poll(() => p.locator('#dc-ecriture').innerText()).toBe('Valider l\'écriture du mois');
    expect(await p.locator('#dc-ecriture').isEnabled()).toBe(true);
    // (1.350.0) Le vert suit le travail : l'écriture au brouillard se valide avant de marquer déposée.
    expect(await p.locator('#dc-ecriture').getAttribute('class')).toMatch(/btn-primary/);
    expect(await p.locator('#dc-deposee').getAttribute('class')).not.toMatch(/btn-primary/);
    await p.locator('#dc-ecriture').click();
    await expect.poll(toast).toBe('DECL-2026-03 validée : elle solde la TVA du mois. Il reste à la déposer sur le portail.');
    expect((await ecritures(cafe, associe)).find((e) => e.piece === 'DECL-2026-03')?.statut).toBe('validee');

    // ── Une vente oubliée, saisie après : les chiffres ont changé ─────────────────────────────────────
    const oubliee = await saisir('2026-03-20', 'VT', 'F-2026-032', 'Facture F-2026-032', [['411', '119,000', ''], ['7071', '', '100,000'], ['4367', '', '19,000']]);
    expect((await api('POST', `/entreprises/${cafe}/compta/ecritures/valider`, associe, { ids: [oubliee] })).statut).toBe(200);
    await aller();
    await expect.poll(vue).toMatch(/Les chiffres ont changé depuis la préparation \(TVA collectée\s:\s190,125\sDT\s→\s209,125\sDT/);
    expect(await p.locator('#dc-deposee').isDisabled()).toBe(true);
    // Le serveur ne recalcule pas la déclaration : c'est le point de contact qui refuse un dépôt sur
    // des chiffres qui ont changé, par la phrase de la v10 — même appelé sans le bouton.
    const pointe = await p.evaluate(async (o) => {
      try { await (window as unknown as { cabinet: { pointerDeclaration: (x: unknown) => Promise<unknown> } }).cabinet.pointerDeclaration(o); return 'pointé'; } catch (e) { return String((e as Error).message); }
    }, { dossierId: cafe, annee: '2026', periode: '2026-03', quoi: 'deposee', valeur: { le: '2026-04-20' } });
    expect(pointe).toMatch(/^Les chiffres du mois ont changé depuis la préparation \(TVA collectée\s:\s190,125\sDT\s→\s209,125\sDT/);
    expect((await declarations(cafe, associe))[0]?.deposee.le).toBe('');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-2-perimee.png') });
    await p.locator('#dc-preparer').click();
    await expect.poll(toast).toBe('Déclaration préparée.');
    expect((await declarations(cafe, associe))[0]?.cases.tvaCollectee).toBe('209.125');
    // Le complément : ce qui manque à l'écriture du mois, jamais une seconde écriture entière.
    await expect.poll(() => p.locator('#dc-ecriture').innerText()).toBe('Écrire le complément');
    await p.locator('#dc-ecriture').click();
    await expect.poll(toast).toBe('Complément créé en brouillard : relis-le, puis « Valider le complément ».');
    const toutes = await ecritures(cafe, associe);
    expect(toutes.filter((e) => String(e.piece).startsWith('DECL-2026-03')).map((e) => [e.piece, e.statut])).toEqual([['DECL-2026-03', 'validee'], ['DECL-2026-03-C1', 'brouillard']]);
    expect(toutes.find((e) => e.piece === 'DECL-2026-03-C1')?.lignes).toEqual(expect.arrayContaining([
      expect.objectContaining({ compte: '4367', debit: '19.000' }), expect.objectContaining({ compte: '4365', credit: '19.000' })]));
    expect((await declarations(cafe, associe))[0]?.ecriture).toBe(ecrite?.id);

    // ── Déposée, payée ; dé-pointer le dépôt dé-pointe le paiement ─────────────────────────────────────
    const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
    // (1.221.0) Un mois déposé ne bouge plus : tant que le complément est au brouillard, « déposée » ne pointe rien.
    // (1.390.246, essai B n°99) Il le dit AVANT le clic : éteint, et la ligne grise dit ce qu'il attend.
    await expect.poll(() => p.locator('#dc-deposee').isDisabled()).toBe(true);
    expect((await p.locator('.dc-motif').innerText()).replace(/\s+/g, ' ')).toContain('« Marquer déposée » attend que l\'écriture du mois soit validée : après le dépôt, elle n\'entrerait plus dans ce qui est déclaré.');
    expect((await declarations(cafe, associe))[0]?.deposee.le).toBe('');
    // Et le geste lui-même se garde (1.221.0) : rallumé de force, le bouton ne pointe toujours rien, il mène au brouillard.
    await p.locator('#dc-deposee').evaluate((x) => { (x as HTMLButtonElement).disabled = false; (x as HTMLButtonElement).click(); (x as HTMLButtonElement).disabled = true; });
    await expect.poll(async () => (await p.locator('#modal-root').innerText()).replace(/\s+/g, ' '), { timeout: 10_000 }).toContain('au brouillard');
    await p.locator('#modal-root #no').click();
    expect((await declarations(cafe, associe))[0]?.deposee.le).toBe('');
    await expect.poll(() => p.locator('#dc-ecriture').innerText()).toBe('Valider le complément');
    await p.locator('#dc-ecriture').click();
    await expect.poll(toast).toBe('DECL-2026-03-C1 validée : elle solde la TVA du mois. Il reste à la déposer sur le portail.');
    await expect.poll(() => p.locator('#dc-ecriture').innerText()).toMatch(/Écriture du mois passée/);
    await p.locator('#dc-deposee').click();
    // (1.378.2) La fenêtre demande la date du dépôt (aujourd'hui proposé) et le numéro de l'accusé.
    await expect.poll(() => p.locator('#modal-root .modal').innerText()).toMatch(/^La déclaration de mars 2026 est déposée \?/);
    await p.locator('#pd-ref').fill('ACC-2026-0331');
    await p.locator('#modal-root #ok').click();
    await expect.poll(toast).toBe('Notée déposée — c\'est un pense-bête, pas un accusé de réception.');
    await expect.poll(async () => (await declarations(cafe, associe))[0]?.deposee.le).toBe(aujourdhui);
    // (1.378.2, issue 9 CABDECLARER-37) Déposé, le mois ne se recalcule plus : le bouton est éteint et ne le propose pas.
    await expect.poll(() => p.locator('#dc-preparer').isDisabled()).toBe(true);
    expect(await p.locator('#dc-preparer').innerText()).not.toMatch(/recalculer/);
    expect(await p.locator('#dc-etat').innerText()).toBe('déposé');
    // (CABDECLARER-11) L'accusé se joint depuis la Déclaration ; la ligne dit ensuite qu'il est au classeur, et l'ouvre.
    await expect.poll(() => p.locator('#dc-accuse').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/Joins son accusé/);
    await p.locator('#dc-accuse-joindre').click();
    await expect.poll(() => p.locator('#modal-root .modal').last().locator('h2').innerText()).toBe('Joindre l\'accusé de dépôt');
    await p.locator('#dp-f').setInputFiles({ name: 'accuse-mars.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.4\n%%EOF') });
    await p.locator('#modal-root .modal').last().locator('#ok').click();
    await expect.poll(() => p.locator('#dc-accuse').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/l'accusé est dans le classeur/);
    const docsCl = (await api('GET', `/cabinets/${cabinet}/classeur/${cafe}/documents`, associe)).corps.documents as { rubrique: string; periode: string }[];
    expect(docsCl.filter((x) => x.rubrique === 'accuse' && x.periode === '2026-03')).toHaveLength(1);
    expect(await p.locator('#dc-accuse-voir').count()).toBe(1);
    await p.locator('#dc-payee').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(toast).toBe('Notée payée.');
    await expect.poll(async () => (await declarations(cafe, associe))[0]?.payee.le).toBe(aujourdhui);
    await expect.poll(() => p.locator('.dc-etapes').innerText()).toMatch(/Payée le/);
    expect(await p.locator('#dc-etat').innerText()).toBe('déposé et payé');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-3-payee.png') });
    await p.locator('#dc-deposee').click();
    // (1.378.2, issue 9 CABDECLARER-11) Annuler demande d'abord, et dit que le paiement part avec le dépôt ; « Garder » ne touche à rien.
    await expect.poll(() => p.locator('#modal-root .modal').innerText()).toMatch(/^Annuler le dépôt de mars 2026 \?[\s\S]*et le paiement noté le \d{2}\/\d{2}\/\d{4} avec lui/);
    await p.locator('#modal-root #no').click();
    expect((await declarations(cafe, associe))[0]?.deposee).toMatchObject({ le: aujourdhui, reference: 'ACC-2026-0331' });
    await p.locator('#dc-deposee').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(toast).toBe('Dépôt et paiement annulés : on ne paie pas ce qu\'on n\'a pas déposé.');
    d = (await declarations(cafe, associe))[0];
    expect([d?.deposee.le, d?.payee.le]).toEqual(['', '']);

    // ── La forme d'un montant copié : un réglage du cabinet ──────────────────────────────────────────
    // L'écran se relit après chaque geste : le choix se refait tant qu'il n'est pas enregistré.
    await expect.poll(async () => {
      const f = ((await api('GET', `/cabinets/${cabinet}/reglages`, associe)).corps.contenu as { formatCopie?: string }).formatCopie;
      if (f !== 'millimes') await p.locator('#dc-format').selectOption('millimes', { timeout: 2_000 }).catch(() => {});
      return f;
    }, { timeout: 30_000 }).toBe('millimes');
    await aller();
    expect(await p.locator('#dc-format').inputValue()).toBe('millimes');
    expect(await p.locator('[data-copier]').evaluateAll((bs) => bs.map((b) => b.getAttribute('data-valeur')))).toContain('209125');
    // Un réglage que le serveur ne garde pas se dit, et rien n'est fait, pas même le reste (brique 47).
    const nomme = await p.evaluate(async () => {
      try { await (window as unknown as { cabinet: { saveCabinet: (x: unknown) => Promise<unknown> } }).cabinet.saveCabinet({ name: 'Cabinet Ennour', settings: { formatCopie: 'point', inconnu: 1 } }); return 'enregistré'; } catch (e) { return String((e as Error).message); }
    });
    expect(nomme).toBe('Pas encore dans la version en ligne de SkanFact Cabinet : rien n\'a été fait.');
    expect(((await api('GET', `/cabinets/${cabinet}/reglages`, associe)).corps.contenu as { formatCopie?: string }).formatCopie).toBe('millimes');
    expect(erreurs).toEqual([]);
  }, 180_000);
  // (1.390.2, issue 6, CAB-1) Préparer quand même un mois dont une vente attend au brouillard : l'état ne dit pas « prêt à
  // déposer », et la page ne dit pas « Ce mois ne porte aucune TVA » — la TVA est dans la pièce qu'on n'a pas validée.
  it('une déclaration préparée quand même sur un mois au brouillard reste « à réviser »', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const dossier = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Épicerie Bel Air' })).corps.entreprise);
    const saisir = async (date: string, journal: string, piece: string, lignes: [string, string, string][]) =>
      String((await api('POST', `/entreprises/${dossier}/compta/ecritures`, associe, { date, journal, piece, libelle: `Pièce ${piece}`, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) })).corps.id);
    const apport = await saisir('2026-10-02', 'BQ', 'APP-1', [['532', '5000,000', ''], ['101', '', '5000,000']]);
    expect((await api('POST', `/entreprises/${dossier}/compta/ecritures/valider`, associe, { ids: [apport] })).statut).toBe(200);
    await saisir('2026-10-15', 'VT', 'F-2026-101', [['411', '1191,000', ''], ['7071', '', '1000,000'], ['4367', '', '190,000'], ['4368', '', '1,000']]);
    const erreurs: string[] = [];
    // Le 20 novembre : octobre est le mois d'avant, celui que la frise dirait « à déposer ».
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2026-11-20T10:00:00+01:00'));
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${dossier}/comptabilite/declaration/2026`);
    await p.locator('#dc-mois').waitFor({ timeout: 20_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    if (await p.locator('#dc-mois').inputValue() !== '2026-10') await p.locator('#dc-mois').selectOption('2026-10');
    await expect.poll(() => p.locator('#dc-etat').innerText(), { timeout: 15_000 }).toBe('à réviser');
    await p.locator('#dc-preparer').click();
    await p.locator('#dc-quand-meme').click();
    await expect.poll(() => p.locator('#toast').innerText()).toBe('Déclaration préparée.');
    await expect.poll(() => p.locator('#dc-preparer').innerText()).toMatch(/Préparée/);
    expect(await p.locator('#dc-etat').innerText()).toBe('à réviser');
    // La frise du haut dit le même mot que l'état du mois.
    expect(await p.locator('[data-cp-mois="2026-10"] small').innerText()).toBe('à réviser');
    const motif = (await p.locator('.dc-motif').innerText()).replace(/\s+/g, ' ');
    expect(motif).toContain('Aucune TVA dans les pièces validées : la pièce au brouillard n\'y entre pas encore.');
    // (1.390.246) Et « Marquer déposée » attend cette pièce : il le dit avant le clic, éteint.
    expect(motif).toContain('« Marquer déposée » attend l\'écriture d\'octobre 2026 au brouillard');
    expect(await p.locator('#dc-deposee').isDisabled()).toBe(true);
    expect(motif).not.toContain('Ce mois ne porte aucune TVA');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-brouillard.png') });
    expect(erreurs).toEqual([]);
  }, 180_000);
});
