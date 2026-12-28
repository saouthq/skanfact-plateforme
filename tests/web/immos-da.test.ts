// Les Immobilisations dans la nouvelle DA (1.279.0), comme le Stock et le Catalogue : l'en-tête (chemin, titre, phrase),
// les onglets en barre segmentée qui disent lequel est ouvert, le contenu dans une carte, les quatre chiffres du tableau
// des amortissements au dessin des autres pages (les mêmes chiffres qu'avant). Au téléphone, rien ne déborde.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { AN } from './outils-annee.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'tests/web/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();

describe('les Immobilisations dans la nouvelle DA', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-immos-da-'));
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
    return (texte ? JSON.parse(texte) : {}) as Record<string, unknown>;
  };
  const plusTard = async (p: Page) => {
    await p.waitForTimeout(300);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };

  it('l\'en-tête, les quatre chiffres, la liste et le tableau complet ; au téléphone rien ne déborde', async () => {
    const email = `immos-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Leïla Ben Ammar', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Cabinet d\'architecture Ben Ammar' })).id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // Deux biens à l'actif : 3 617,250 + 12 480,500 = 16 097,750 de valeur d'acquisition.
    const bien = (id: string, label: string, category: string, amount: number, date: string, years: number) => ({ collection: 'assets', cle: id, rang: 0, revision: null,
      contenu: { id, label, category, amount: { '~n': String(amount) }, date, years } });
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      bien('pc', 'Station de travail CAO', 'informatique', 3617.25, '2025-07-01', 3), bien('mob', 'Mobilier de l\'agence', 'mobilier', 12480.5, '2024-03-15', 10)] });
    expect(ecrit.motif ?? 'écrit').toBe('écrit');
    expect((ecrit.revisions as unknown[] | undefined)?.length).toBe(2);

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => {
      if (!location.protocol.startsWith('http')) return;
      sessionStorage.setItem('skanfact.jeton', j);
      localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false }));
    }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/immos`);
    await p.locator('#im-body .mg-chiffre').first().waitFor({ timeout: 20_000 });
    await plusTard(p);

    expect(net(await p.locator('#view .lf-tete .chemin').innerText())).toBe('Accueil Comptabilité');
    expect(net(await p.locator('#view .lf-tete .sous').innerText())).toBe('Ce que tu gardes plusieurs années, ce qu\'il coûte chaque année, ce qu\'il vaut encore');
    const annee = new Date().getFullYear();
    const chiffres = (await p.locator('#im-body .mg-chiffre').allInnerTexts()).map(net);
    expect(chiffres).toHaveLength(4);
    // Chaque chiffre dans les mots de tous les jours, et celui du comptable en petit dessous.
    expect(chiffres[0]).toBe('Acheté i 16 097,750 DT valeur d\'acquisition de 2 biens');
    expect(chiffres.slice(1).map((c) => c.replace(/[\d\s,]+DT/, ' … DT'))).toEqual(['Déjà déduit … DT amortissements cumulés',
      `Vaut encore i … DT valeur nette comptable au 31/12/${annee}`, `Déduit en ${annee} i … DT dotation de l'année`]);
    // La monnaie s'écrit plus petite que le montant, sur les quatre : depuis que le montant suit la largeur de sa case (1.390.439), c'est
    // ce qui le garde lisible sur un petit écran.
    expect(await p.locator('#im-body .mg-chiffre b small.u').count()).toBe(4);
    // (1.390.467) Plus d'onglets : un bien par ligne, et le tableau du comptable à un clic, au même endroit.
    expect(await p.locator('#im-t tbody tr[data-aid]').count()).toBe(2);
    expect(await p.locator('#im-vues button').evaluateAll((bs) => bs.map((b) => `${b.textContent} ${b.getAttribute('aria-pressed')}`))).toEqual(['Liste true', 'Tableau complet false']);
    await p.screenshot({ path: path.join(PHOTOS, 'immos-da-1.png') });
    await p.locator('#im-vues [data-vue=tableau]').click();
    expect(net(await p.locator('#im-liste h2').innerText())).toBe(`Tableau des amortissements ${annee} i`);
    expect(await p.locator('#im-am tbody tr[data-aid]').count()).toBe(2);
    expect(await p.locator('#im-t').count()).toBe(0);
    await p.locator('#im-vues [data-vue=liste]').click();

    // Au téléphone : le nom, ce qu'il vaut encore et où il en est ; le tableau à neuf colonnes ne s'y propose pas, et rien ne sort de l'écran.
    await p.setViewportSize({ width: 390, height: 844 });
    await p.locator('#im-body .mg-chiffre').first().waitFor();
    expect(await p.locator('#im-vues').isVisible()).toBe(false);
    await p.evaluate(() => window.scrollTo(0, 0));
    await p.waitForTimeout(400);
    const debord = await p.evaluate(() => {
      const largeur = document.documentElement.clientWidth;
      const hors = [...document.querySelectorAll('#im-body .mg-chiffre, #im-body .mg-chiffre b, #im-t td')].filter((x) => x.getBoundingClientRect().right > largeur + 0.5 || x.scrollWidth > x.clientWidth + 1).length;
      return { page: document.documentElement.scrollWidth - largeur, hors };
    });
    expect(debord).toEqual({ page: 0, hors: 0 });
    await p.screenshot({ path: path.join(PHOTOS, 'immos-da-2-telephone.png'), fullPage: true });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.289.0) La fiche d'un bien au squelette des pièces : frise, résumé à droite, une colonne calme quand rien n'attend,
  // et, pour un bien vendu, « Facturer la cession » qui ouvre la facture avec le bien et son prix, retrouvée ensuite.
  it('la fiche d\'un bien : en service, amorti, vendu puis facturé', async () => {
    const email = `immo-fiche-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Leïla Ben Ammar', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Transports Ben Ammar' })).id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const bien = (id: string, label: string, category: string, amount: string, date: string, years: number, extra: Record<string, unknown> = {}) => ({ collection: 'assets', cle: id, rang: 0, revision: null,
      contenu: { id, label, category, amount: { '~n': amount }, date, years, ...extra } });
    // La camionnette, vendue 15 000 le 30/06/2026 : amortie 7 706,111 + 9 700 + 9 700 + 4 850 (180 jours) = 31 956,111,
    // elle valait encore 16 543,889 : moins-value de 1 543,889.
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      bien('mob', 'Mobilier de l\'agence', 'mobilier', '12480.5', '2024-03-15', 10),
      bien('vieux', 'Ancien copieur', 'informatique', '2400', '2019-01-01', 3),
      bien('cam', 'Camionnette Peugeot Partner', 'transport', '48500', '2023-03-15', 5, { disposal: { date: '2026-06-30', amount: { '~n': '15000' }, reason: 'Revendue à un artisan' } })] });
    expect(ecrit.motif ?? 'écrit').toBe('écrit');

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => {
      if (!location.protocol.startsWith('http')) return;
      sessionStorage.setItem('skanfact.jeton', j);
      localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false }));
    }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    const ouvrir = async (id: string) => {
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/immo/${id}`);
      await p.locator('#im-resume').waitFor({ timeout: 20_000 });
      await plusTard(p);
    };

    // En service : la frise le dit, la colonne de droite est calme, aucun bouton vert.
    await ouvrir('mob');
    expect(await p.locator('#im-etat').innerText()).toBe('en service');
    expect(await p.locator('#im-frise li.fait').count()).toBe(1);
    expect(await p.locator('#im-frise li.partiel').count()).toBe(1);
    expect(await p.locator('#ed-geste.ed-geste-calme').count()).toBe(1);
    expect(await p.locator('#view .btn-primary').count()).toBe(0);
    expect(net(await p.locator('#ed-geste .ed-phrase').innerText())).toMatch(/^En service : [\d\s,]+ DT déduits en \d{4}, et ainsi jusqu'au 14\/03\/2034\. Rien à faire : le plan court seul\.$/);
    expect(net(await p.locator('#im-resume').innerText())).toContain('Acheté valeur d\'acquisition 12 480,500 DT');
    await p.locator('.ed-retour-btn').click();
    await p.waitForURL(/#\/immos$/);

    // Entièrement amorti : les trois étapes faites, la VNC à zéro, toujours calme.
    await ouvrir('vieux');
    expect(await p.locator('#im-etat').innerText()).toBe('amorti');
    expect(await p.locator('#im-frise li.fait').count()).toBe(3);
    expect(net(await p.locator('#ed-geste .ed-phrase').innerText())).toContain('Entièrement amorti');
    expect(net(await p.locator('#im-resume tr.trait').innerText())).toBe('Vaut encore i valeur nette comptable 0,000 DT');
    expect(await p.locator('#view .btn-primary').count()).toBe(0);

    // Vendu : la moins-value juste, et l'étape suivante est de facturer l'acheteur.
    await ouvrir('cam');
    expect(await p.locator('#im-etat').innerText()).toBe('sorti');
    expect(net(await p.locator('#im-sortie').innerText())).toContain('Vendu 15 000,000 DT alors qu\'il valait encore 16 543,889 DT dans les comptes : moins-value de 1 543,889 DT.');
    expect(net(await p.locator('#im-resume').innerText())).toContain('Déjà déduit amorti à la sortie 31 956,111 DT');
    expect(await p.locator('#view .btn-primary').count()).toBe(1);
    await p.locator('#ed-geste .btn-primary').click();
    await p.waitForURL(/#\/doc\/new\/facture\/cession\/cam$/);
    await p.getByRole('button', { name: 'Garder le brouillon' }).waitFor({ timeout: 20_000 });
    expect(await p.locator('#view input, #view textarea').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value))).toContain('Cession : Camionnette Peugeot Partner');
    expect(net(await p.locator('#view .ed-totaux').innerText())).toContain('Total HT 15 000,000');
    await plusTard(p);
    await p.getByText('une facture sans fiche, pour un particulier qui paie sur place').click();
    await p.getByRole('button', { name: 'Garder le brouillon' }).click();
    await p.waitForURL(/#\/doc\/(?!new)/, { timeout: 20_000 });

    // La fiche retrouve la facture préparée : le bouton vert mène à elle, pas à une seconde facture.
    await ouvrir('cam');
    expect(await p.locator('#ed-geste .btn-primary').innerText()).toBe('Émettre la facture de la cession');
    expect(await p.locator('#im-facturer').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'immos-da-3-fiche-vendue.png') });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/immos`);
    await p.locator('#im-body #im-liste').waitFor({ timeout: 20_000 });
    // (1.390.421) Chaque année depuis le premier bien (2019), même sans achat : la camionnette est sortie en 2026, où rien n'a
    // été acheté. En janvier, c'est l'année à clôturer.
    const anneesDites = await p.locator('#im-year option').allInnerTexts();
    expect(anneesDites).toEqual(Array.from({ length: Number(AN) - 2019 + 1 }, (_, k) => String(Number(AN) - k)));
    await p.locator('#im-year').selectOption('2026');
    expect(net(await p.locator('#im-so tr[data-aid=cam]').innerText())).toBe('Camionnette Peugeot Partner Revendue à un artisan 30/06/2026 15 000,000 16 543,889 4 850,000 − 1 543,889 moins-value facture en brouillon');

    // Au téléphone : la fiche ne déborde pas.
    await p.setViewportSize({ width: 390, height: 844 });
    await ouvrir('cam');
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
