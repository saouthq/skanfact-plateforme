// (1.390.385, essai du cabinet « Nejla ») La Déclaration d'un dossier repris d'un autre logiciel, à la souris :
//   - N39 : le crédit de TVA repris au 4364 se reporte de mois en mois, et l'écriture du mois l'impute ;
//   - N33 : l'écriture se passe aux comptes du dossier (436600), et la page les nomme ;
//   - N24 : un compte de l'État que la déclaration ne lit pas se dit, et le cabinet choisit le compte de chaque case ;
//   - N27 : pendant qu'un mois se lit, aucun bouton d'un autre mois n'est à l'écran ;
//   - N26 : une ligne du relevé sans écriture se dit avant de préparer, et mène à la banque ;
//   - N28 : un mois sans aucune écriture se dit vide, et le déposer « néant » se confirme ;
//   - N37 : des pièces au brouillard, la case dit ce qu'elle vaudra « une fois validé ».

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('la déclaration d\'un dossier repris (1.390.385)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-decl-385-'));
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
  type Ligne = [compte: string, debit: string, credit: string];
  type Ecriture = { id: string; piece: string; statut: string; date: string; lignes: { compte: string; debit: string; credit: string }[] };

  // Un cabinet, un dossier tenu, sa page « Déclaration » le 15 avril 2026.
  const monter = async (nom: string) => {
    const email = `nejla-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nejla', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const cabinet = String((await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' })).corps.id);
    const ent = String((await api('POST', `/cabinets/${cabinet}/dossiers`, jeton, { raisonSociale: nom })).corps.entreprise);
    const saisir = async (date: string, journal: string, piece: string, lignes: Ligne[]) => {
      const r = await api('POST', `/entreprises/${ent}/compta/ecritures`, jeton, { date, journal, piece, libelle: `Pièce ${piece}`, lignes: lignes.map(([compte, debit, credit]) => ({ compte, debit, credit })) });
      expect(r.statut, JSON.stringify(r.corps)).toBe(201);
      return String(r.corps.id);
    };
    const valider = async (ids: string[]) => expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, jeton, { ids })).statut).toBe(200);
    const ecritures = async () => (await api('GET', `/entreprises/${ent}/compta/ecritures?limite=500`, jeton)).corps.ecritures as Ecriture[];
    const erreurs: string[] = [];
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2026-04-15T10:00:00+01:00'));
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const ouvrir = async (mois: string) => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/declaration/2026`);
      await p.locator('#dc-mois').waitFor({ timeout: 20_000 });
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      await choisir(mois);
    };
    const choisir = async (mois: string) => {
      if (await p.locator('#dc-mois').inputValue() !== mois) await p.locator('#dc-mois').selectOption(mois);
      await expect.poll(async () => (await p.locator('#dc-lecture').count()) === 0 && await p.locator('#dc-mois').inputValue().catch(() => ''), { timeout: 15_000 }).toBe(mois);
    };
    const toast = () => p.locator('#toast').innerText();
    const formulaire = async () => net(await p.locator('#view').innerText());
    return { jeton, cabinet, ent, saisir, valider, ecritures, p, ouvrir, choisir, toast, formulaire, erreurs };
  };

  it('le crédit repris au 4364 s\'impute et se reporte, l\'écriture du mois se passe aux comptes du dossier', async () => {
    const { p, saisir, valider, ecritures, ouvrir, choisir, toast, formulaire, erreurs } = await monter('Quincaillerie El Amal');
    // L'ouverture reprise de Sage : 320,450 DT de crédit de TVA au 4364. Janvier : 190,125 collectés, 50,255 à déduire au 436600.
    await valider([
      await saisir('2026-01-01', 'AN', 'AN-2026', [['4364', '320,450', ''], ['101', '', '320,450']]),
      await saisir('2026-01-12', 'VT', 'FV-1', [['411', '1191,785', ''], ['7071', '', '1000,660'], ['4367', '', '190,125'], ['4368', '', '1,000']]),
      await saisir('2026-01-20', 'AC', 'FA-1', [['6061', '264,500', ''], ['436600', '50,255', ''], ['401', '', '314,755']]),
      await saisir('2026-02-10', 'VT', 'FV-2', [['411', '597,874', ''], ['7071', '', '501,574'], ['4367', '', '95,300'], ['4368', '', '1,000']]),
    ]);
    await ouvrir('2026-01');
    // 320,450 + 50,255 − 190,125 : le crédit à reporter. Il se disait « 0,000 » à l'ouverture, et 139,870 à payer.
    await expect.poll(formulaire).toMatch(/180,580/);
    expect(await formulaire()).toMatch(/320,450/);
    expect(await formulaire()).not.toMatch(/139,870/);
    // La page nomme les comptes où l'écriture se passera : ceux du dossier.
    expect(await formulaire()).toMatch(/\(4367 \/ 436600(, 4364)? → 4365\)|4367 \/ [0-9, ]*436600/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-385-credit.png'), fullPage: true });
    await p.locator('#dc-preparer').click();
    await expect.poll(toast).toBe('Déclaration préparée.');
    await p.locator('#dc-ecriture').click();
    await expect.poll(toast).toMatch(/^Écriture créée en brouillard/);
    const janvier = (await ecritures()).find((e) => e.piece === 'DECL-2026-01');
    expect(janvier?.lignes.map((l) => [l.compte, Number(l.debit), Number(l.credit)]).sort()).toEqual([
      ['4364', 0, 139.87], ['4365', 0, 1], ['436600', 0, 50.255], ['4367', 190.125, 0], ['4368', 1, 0]]);
    await expect.poll(() => p.locator('#dc-ecriture').innerText()).toBe('Valider l\'écriture du mois');
    await p.locator('#dc-ecriture').click();
    await expect.poll(toast).toMatch(/^DECL-2026-01 validée/);
    // Février part du crédit de janvier : 180,580 − 95,300.
    await choisir('2026-02');
    await expect.poll(formulaire).toMatch(/85,280/);
    expect(await formulaire()).toMatch(/180,580/);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('un compte de l\'État que la déclaration ne lit pas se dit, et le cabinet choisit le compte du timbre', async () => {
    const { p, jeton, cabinet, ent, saisir, valider, ouvrir, formulaire, erreurs } = await monter('Pneus du Lac');
    // Le timbre de l'ancien logiciel, au 437500 : aucune case ne le lisait, et rien ne le disait.
    await valider([await saisir('2026-03-05', 'VT', 'FV-31', [['411', '1191,785', ''], ['7071', '', '1000,660'], ['4367', '', '190,125'], ['437500', '', '1,000']])]);
    await ouvrir('2026-03');
    await expect.poll(async () => net(await p.locator('#dc-non-lus').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^1 compte de l'État ne va dans aucune case de cette déclaration\. 437500.* : créditeur de 1,000 DT|^1 compte de l'État ne va dans aucune case/);
    expect(net(await p.locator('#dc-non-lus').innerText())).toContain('437500');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-385-non-lus.png') });
    await p.locator('[data-dc-comptes]').click();
    const timbre = p.locator('#dcc-t [data-role="timbre"]');
    // Un numéro qui n'en est pas un se refuse sur son champ, la fenêtre reste.
    await timbre.fill('43A');
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toBe('« 43A » n\'est pas un numéro de compte.');
    expect(await timbre.evaluate((e) => document.activeElement === e)).toBe(true);
    await timbre.fill('437500');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-385-comptes.png') });
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toBe('Les comptes de la déclaration sont enregistrés.');
    await expect.poll(() => p.locator('#dc-non-lus').count(), { timeout: 15_000 }).toBe(0);
    // 190,125 de TVA et 1,000 de timbre : la case du timbre le lit maintenant.
    await expect.poll(formulaire).toMatch(/191,125/);
    // Gardé sur la fiche du dossier : relu après un rechargement.
    const fiches = (await api('GET', `/cabinets/${cabinet}/fiches`, jeton)).corps.fiches as { entreprise: string; contenu: { rolesCabinet?: Record<string, string> } }[];
    expect(fiches.find((f) => f.entreprise === ent)?.contenu.rolesCabinet).toEqual({ timbre: '437500' });
    await ouvrir('2026-03');
    expect(await p.locator('#dc-non-lus').count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la page ne porte que le mois demandé ; la banque et le brouillard se disent avant de préparer ; un mois vide se confirme', async () => {
    const { p, jeton, ent, saisir, valider, ouvrir, choisir, formulaire, toast, erreurs } = await monter('Studio Kairos');
    await valider([await saisir('2026-01-12', 'VT', 'FV-1', [['411', '1191,785', ''], ['7071', '', '1000,660'], ['4367', '', '190,125'], ['4368', '', '1,000']])]);
    // Mars, au brouillard : 2 100,840 de TVA collectée qu'aucune case ne portait encore.
    await saisir('2026-03-10', 'VT', 'FV-3', [['411', '13158,840', ''], ['7071', '', '11057,000'], ['4367', '', '2100,840'], ['4368', '', '1,000']]);
    const releve = await api('POST', `/entreprises/${ent}/compta/releves`, jeton, { annee: 2026, compte: '532', banque: 'BIAT', fichier: 'janvier.csv', empreinte: 'a'.repeat(64),
      soldeDebut: '0', soldeFin: '1161,785', lignes: [
        { date: '2026-01-25', libelle: 'VIR RECU CLIENT', reference: '', montant: '1191,785' },
        { date: '2026-01-31', libelle: 'FRAIS DE TENUE DE COMPTE', reference: '', montant: '-30,000' }] });
    expect(releve.statut, JSON.stringify(releve.corps)).toBe(201);

    // N26 : deux lignes du relevé de janvier sans écriture. Le vert est d'aller les écrire, pas de préparer.
    await ouvrir('2026-01');
    await expect.poll(async () => net(await p.locator('#dc-banque-avant').innerText().catch(() => ''))).toMatch(/^2 lignes du relevé de janvier 2026 n'ont pas encore leur écriture\. Elles n'entrent dans aucun chiffre/);
    expect(await p.locator('[data-vers-banque]').getAttribute('class')).toMatch(/btn-primary/);
    expect(await p.locator('#dc-preparer').getAttribute('class')).not.toMatch(/btn-primary/);

    // N27 : mars demandé, sa lecture lente : aucun bouton de janvier ne reste à l'écran.
    await p.evaluate(() => {
      const c = (window as unknown as { cabinet: { declaration: (o: unknown) => Promise<unknown> } }).cabinet, vraie = c.declaration;
      c.declaration = async (o) => { await new Promise((ok) => setTimeout(ok, 2_500)); return vraie(o); };
    });
    await p.locator('[data-cp-mois="2026-03"]').click();
    await expect.poll(async () => net(await p.locator('#dc-lecture').innerText().catch(() => '')), { timeout: 2_000 }).toBe('Lecture de la déclaration de mars 2026…');
    expect(await p.locator('#dc-preparer, #dc-deposee').count()).toBe(0);
    await expect.poll(() => p.locator('#dc-mois').inputValue().catch(() => ''), { timeout: 15_000 }).toBe('2026-03');

    // N37 : la case de mars dit ce qu'elle vaudra, et la ligne « rien » ne ment pas.
    await expect.poll(async () => (await p.locator('.dc-apres').allInnerTexts()).map(net), { timeout: 15_000 }).toContain('2 100,840 DT une fois validé');
    expect(await formulaire()).toContain('pièce de mars 2026 attend encore au brouillard');
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-385-brouillard.png'), fullPage: true });

    // N28 : février, sans une écriture. Rien ne « passe », et le déposer se confirme.
    await choisir('2026-02');
    await expect.poll(async () => net(await p.locator('#dc-vide').innerText().catch(() => ''))).toMatch(/^Aucune écriture sur février 2026 : il n'y a rien à contrôler\. Le client n'a rien vendu ni acheté ce mois-là \? La déclaration se dépose « néant »\.$/);
    expect(await formulaire()).not.toContain('Les contrôles passent');
    await p.locator('#dc-preparer').click();
    await expect.poll(toast).toBe('Déclaration préparée.');
    await expect.poll(() => p.locator('#dc-deposee').isEnabled(), { timeout: 15_000 }).toBe(true);
    await p.locator('#dc-deposee').click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').innerText().catch(() => ''))).toMatch(/^Déposer février 2026 « néant » \?/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-declaration-385-neant.png') });
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Garder', exact: true }).click();
    const declarations = async () => (await api('GET', `/entreprises/${ent}/compta/declarations?annee=2026`, jeton)).corps.declarations as { periode: string; deposee: { le: string } }[];
    expect((await declarations()).find((d) => d.periode === '2026-02')?.deposee.le).toBe('');
    await p.locator('#dc-deposee').click();
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Déposer néant', exact: true }).click();
    await expect.poll(async () => net(await p.locator('#modal-root .modal').innerText().catch(() => ''))).toMatch(/^La déclaration de février 2026 est déposée \?/);
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => (await declarations()).find((d) => d.periode === '2026-02')?.deposee.le ?? '', { timeout: 15_000 }).toMatch(/^\d{4}-/);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
