// « Offres et prix », « Règles fiscales » et « Formats officiels » (docs/console.md § 1.390.520 ; web/console/src/ecrans/{OffresEtPrix,ReglesEtFormats}.tsx), à la souris et au doigt :
//  - le nombre d'abonnés d'une offre, et celui des essais, ouvrent exactement la liste qu'ils comptent ;
//  - tout ce qui est préparé (un prix, un contenu, une remise, une règle des cabinets) se lit au même endroit, rangé par date, avec ce qu'il remplace ;
//  - « Copier pour le comptable » copie les règles à relire, et rien d'un client ;
//  - du grand écran au petit téléphone, rien ne déborde, ne se coupe ni ne se recouvre.
// (Les fenêtres, le client et le journal se jouent dans console-reglages.test.ts.)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Locator, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { reposerLesReglesDeDepart } from '../regles-de-depart.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const CODE = `rg.essai${Date.now()}`;

describe('les réglages de la console, refaits (1.390.520)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-520-')), veille = path.join(dossier, 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jS = '';
  const auj = aujourdhuiATunis(), dans = (n: number) => plusJours(auj, n), enFrancais = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const personne = async (qui: string) => {
    const email = `r520-${qui}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: `Reglages ${qui}`, motDePasse: MDP });
    return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Chrome', type: 'navigateur' } })).corps.jeton) };
  };
  const membre = async (role: 'direction' | 'support') => {
    const { email, jeton } = await personne(role);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des réglages refaits');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Chrome', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  const ouvrir = async (jeton: string, hash: string, o: { largeur?: number; hauteur?: number; doigt?: boolean } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: o.hauteur ?? 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${hash}`);
    await expect.poll(() => p.locator('.c-au, .c-page h1').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();

  beforeAll(async () => {
    await admin.connect();
    await reposerLesReglesDeDepart(admin, auj);
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    // Une source longue comme les vraies : c'est elle qui se coupait.
    await admin.query('insert into socle.regle_fiscale (code, valeur, debut, source) values ($1, \'250\', \'2024-01-01\', $2)', [CODE, `Droit d'essai : 0,250 dinar par pièce, code des droits d'enregistrement et de timbre, article 117 ; note commune n° 15 de l'année 2022. À VÉRIFIER avec un comptable : le texte, l'article et la date d'effet.`]);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 }, {});
    navigateur = await chromium.launch();
    jD = await membre('direction');
    jS = await membre('support');
    // Une règle déjà relue, juste telle quelle : elle ne repart pas au comptable.
    const relue = String((await admin.query('insert into socle.regle_fiscale (code, valeur, debut, source) values ($1, \'10\', \'2024-01-01\', \'Une règle d\'\'essai déjà relue\') returning id', [`${CODE}.relue`])).rows[0].id);
    const r = await api('POST', `/console/reglages/regles/${relue}/relire`, jD, { reluePar: 'Mehdi Gharbi, cabinet Gharbi', avis: 'juste', dit: '', motif: 'relue pour l\'essai' });
    expect([r.statut, r.corps.motif]).toEqual([201, undefined]);
    // Trois abonnées, à l'année et au mois, et une à l'essai : chaque nombre a de quoi se tromper.
    const { jeton } = await personne('cliente');
    for (const [nom, offre, periodicite] of [['Un', 'essentiel', 'annuel'], ['Deux', 'complet', 'mensuel'], ['Trois', 'complet', 'annuel'], ['Quatre', null, null]] as const) {
      const id = String((await api('POST', '/entreprises', jeton, { raisonSociale: `Réglages ${nom} ${Date.now()}` })).corps.id);
      await admin.query(offre ? 'update plateforme.abonnement set essai_jusqu_au = $2::date - 300, paye_jusqu_au = $2, offre = $3, periodicite = $4 where entreprise = $1'
        : 'update plateforme.abonnement set essai_jusqu_au = $2 where entreprise = $1', offre ? [id, dans(200), offre, periodicite] : [id, dans(20)]);
    }
  }, 180_000);
  afterAll(async () => {
    for (const t of ['prix', 'prix_option', 'contenu_offre', 'regle_remise', 'regle_cabinet']) await admin.query(`delete from plateforme.${t} where a_partir_du > $1::date`, [auj]);
    await reposerLesReglesDeDepart(admin, auj);
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('le nombre d\'abonnés d\'une offre, et celui des essais, ouvrent la liste qu\'ils comptent', async () => {
    const nombre = async (l: Locator) => Number(net(await l.innerText()).split(' ')[0]?.replace(/^une?$/i, '1') ?? 0);
    for (const [sel, vue, offre, min] of [['tr[data-ligne="abonnes"] td[data-offre="essentiel"] a', 'actif', 'essentiel', 1], ['tr[data-ligne="abonnes"] td[data-offre="complet"] a', 'actif', 'complet', 2],
      ['.c-of-essai a', 'essai', null, 1]] as const) {
      const p = await ouvrir(jD, '#/reglages'), lien = p.locator(sel);
      await lien.waitFor({ timeout: 15_000 });
      const n = await nombre(lien);
      expect(n, sel).toBeGreaterThanOrEqual(min);
      await cliquer(lien);
      const onglet = p.locator(`.c-lc-onglet[data-onglet="${vue}"]`);
      await expect.poll(async () => [await onglet.getAttribute('aria-pressed'), net(await onglet.locator('b').innerText())], { timeout: 15_000 }).toEqual(['true', String(n)]);
      expect(await p.evaluate(() => location.hash)).toBe(`#/abonnements?vue=${vue}${offre ? `&offre=${offre}` : ''}`);
      expect(await p.locator('.c-ec-ligne').count(), sel).toBe(Math.min(n, 50));
      if (offre) {
        const nom = offre === 'complet' ? 'Complet' : 'Essentiel';
        expect(net(await p.locator('.c-ec-resume').innerText())).toBe(`L'offre ${nom} seulement. Voir toutes les offres`);
        for (const l of await p.locator('.c-ec-ligne .c-ec-qui > .c-ec-sous').allInnerTexts()) expect(net(l)).toMatch(new RegExp(`^${nom},`));
        // Toutes les offres reviennent d'un geste, et l'adresse suit.
        await cliquer(p.getByRole('button', { name: 'Voir toutes les offres' }));
        await expect.poll(async () => Number(net(await onglet.locator('b').innerText()).replace('·', '0')), { timeout: 15_000 }).toBeGreaterThanOrEqual(3);
        expect(await p.evaluate(() => location.hash)).toBe('#/abonnements?vue=actif');
        expect(net(await p.locator('.c-ec-resume').innerText())).not.toContain('seulement');
      }
      await fermer(p);
    }
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('un prix, un contenu, une remise et une règle des cabinets préparés : une seule liste, par date, avec ce que chacun remplace', async () => {
    const poser = async (chemin: string, corps: Record<string, unknown>) => { const r = await api('POST', `/console/reglages/${chemin}`, jD, corps); expect([chemin, r.statut, r.corps.motif]).toEqual([chemin, 201, undefined]); };
    await poser('cabinet', { code: 'gratuits', valeur: '5', aPartirDu: dans(33), motif: 'Cinq dossiers' });
    await poser('prix', { quoi: 'complet', periodicite: 'mensuel', montant: '72', aPartirDu: dans(31), motif: 'Rentrée' });
    await poser('remise', { code: 'groupe', taux: 25, mois: null, aPartirDu: dans(32), motif: 'Un quart' });
    await poser('contenu', { offre: 'essentiel', quoi: 'caisses', nombre: 2, aPartirDu: dans(34), motif: 'Deux caisses' });
    const p = await ouvrir(jD, '#/reglages'), venir = p.locator('section:has(#rg-venir)');
    await expect.poll(() => venir.locator('li').count(), { timeout: 15_000 }).toBe(4);
    expect(net(await venir.locator('h2').innerText())).toBe('Ce qui va changer 4');
    expect((await venir.locator('li > :nth-child(-n + 2)').allInnerTexts()).map(net)).toEqual([
      `Le ${enFrancais(dans(31))}, dans 31 jours`, 'Complet, au mois 72,000 DT au lieu de 69,000 DT',
      `Le ${enFrancais(dans(32))}, dans 32 jours`, 'Remise de groupe 25 % au lieu de 20 %',
      `Le ${enFrancais(dans(33))}, dans 33 jours`, 'Cabinets, dossiers tenus gratuits 5 dossiers au lieu de 3 dossiers',
      `Le ${enFrancais(dans(34))}, dans 34 jours`, 'Essentiel 2 caisses comprises au lieu d\'une caisse comprise']);
    // Et chacun à côté de ce qu'il change.
    expect((await p.locator('.c-au-fil .c-of-bientot').allInnerTexts()).map(net)).toEqual([
      `→ 72,000 DT le ${enFrancais(dans(31))}`, `→ 2 le ${enFrancais(dans(34))}`, `→ 25 % le ${enFrancais(dans(32))}`, `→ 5 dossiers le ${enFrancais(dans(33))}`]);
    // « Retirer… » ouvre la fenêtre de ce changement-là.
    await cliquer(venir.getByRole('button', { name: 'Retirer avant sa date : Cabinets, dossiers tenus gratuits' }));
    const f = p.locator('[role="dialog"]');
    expect(net(await f.locator('.c-dialogue-sous').innerText())).toBe(`À venir : dossiers tenus gratuits, 5 dossiers à partir du ${enFrancais(dans(33))}`);
    await p.keyboard.press('Escape');
    await expect.poll(() => f.count()).toBe(0);
    await fermer(p);
    // Le support lit la même liste, et ne retire rien.
    const s = await ouvrir(jS, '#/reglages');
    await expect.poll(() => s.locator('section:has(#rg-venir) li').count(), { timeout: 15_000 }).toBe(4);
    expect(await s.locator('section:has(#rg-venir) button').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(s);
  }, 90_000);

  it('« Copier pour le comptable » copie les règles à relire, avec leur source ; un refus du navigateur se dit', async () => {
    const p = await ouvrir(jD, '#/reglages?onglet=regles');
    await p.locator(`.c-rf-regle[data-code="${CODE}"]`).waitFor({ timeout: 15_000 });
    await p.evaluate(() => { (window as unknown as { copie: string[] }).copie = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t: string) => { (window as unknown as { copie: string[] }).copie.push(t); return Promise.resolve(); } } }); });
    const copier = p.getByRole('button', { name: 'Copier pour le comptable' });
    await cliquer(copier);
    await expect.poll(() => p.locator('#c-toast.c-montre').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Les règles à relire sont copiées : colle-les dans un message au comptable.');
    const texte = net((await p.evaluate(() => (window as unknown as { copie: string[] }).copie)).join('\n'));
    expect(texte).toMatch(/^Règles fiscales appliquées par SkanFact, à relire 1\. /);
    expect(texte).toContain(`${CODE} : 250, depuis le 01/01/2024 Source : Droit d'essai : 0,250 dinar par pièce`);
    expect(texte).toMatch(/Pour chacune : est-ce juste \? .* depuis quand \?$/);
    // Elles y sont toutes, et elles seules : celle qu'un comptable a déjà relue n'y revient pas.
    expect(texte).not.toContain(`${CODE}.relue`);
    expect(await p.locator(`.c-rf-regle[data-code="${CODE}.relue"] .c-rf-etat .c-au-ou-bon`).count()).toBe(1);
    const n = await p.locator('.c-rf-etat .c-au-ou-attend, .c-rf-etat .c-au-ou-mal').count();
    expect((texte.match(/ Source : /g) ?? []).length).toBe(n);
    await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(new Error('non')) } }); });
    await cliquer(copier);
    await expect.poll(() => p.locator('#c-toast.c-montre').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Ce navigateur refuse la copie.');
    await fermer(p);
    const s = await ouvrir(jS, '#/reglages?onglet=regles');
    await s.locator(`.c-rf-regle[data-code="${CODE}"]`).waitFor({ timeout: 15_000 });
    expect(await s.getByRole('button', { name: 'Copier pour le comptable' }).count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(s);
  }, 90_000);

  // (02/01/2027) Une vérification qui avait dix-sept entreprises l'a montré : avec les trois d'un essai, « 17 entreprises » ne se coupait pas.
  it('une offre qui a dix, cent ou mille abonnées : son nombre et le détail restent dans leur colonne', async () => {
    const mal: string[] = [];
    for (const [annuel, mensuel] of [[5, 12], [48, 125], [1240, 3815]] as const) {
      for (const largeur of [1440, 861, 701, 600, 390, 360, 320]) {
        const p = await ouvrir(jD, '', { largeur, doigt: largeur <= 1024 });
        await p.route(/\/v1\/console\/reglages$/, async (r) => {
          const q = await r.fetch(), d = await q.json() as { grille: { offre: string; abonnes: { annuel: number; mensuel: number } }[] };
          d.grille.forEach((l) => { l.abonnes = { annuel, mensuel }; });
          await r.fulfill({ response: q, json: d });
        });
        await p.goto(`${serveur.adresse}/console/#/reglages`);
        await p.locator('tr[data-ligne="abonnes"] a').first().waitFor({ timeout: 15_000 });
        const x = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('tr[data-ligne="abonnes"] td[data-offre]')].flatMap((td) => {
          const c = td.getBoundingClientRect(), fautes: string[] = [], w = document.createTreeWalker(td, NodeFilter.SHOW_TEXT);
          for (let n = w.nextNode(); n; n = w.nextNode()) {
            const r = document.createRange(); r.selectNodeContents(n);
            for (const z of r.getClientRects()) if (z.width > 0 && z.right > c.right + 1) fautes.push(`« ${n.textContent} » dépasse de ${Math.round(z.right - c.right)}`);
            // La virgule ne quitte pas ce qu'elle suit : jamais seule au début d'une ligne.
            if (n.textContent?.startsWith(',')) { r.setStart(n, 0); r.setEnd(n, 1); if (r.getBoundingClientRect().left < c.left + 3) fautes.push('une ligne commence par une virgule'); }
          }
          return fautes;
        }));
        const dit = net(await p.locator('tr[data-ligne="abonnes"] td[data-offre]').first().innerText());
        expect(dit.replace(/ (?=\d{3}\b)/g, '').replace(/,(?=\d)/, ', ')).toBe(`${annuel + mensuel} entreprises ${annuel} à l'année, ${mensuel} au mois`);
        x.forEach((f) => mal.push(`${annuel + mensuel} à ${largeur} : ${f}`));
        await p.unrouteAll({ behavior: 'ignoreErrors' });
        await fermer(p);
      }
    }
    expect(mal).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('du grand écran au petit téléphone, les trois pages ne débordent pas, rien ne se coupe ni ne se recouvre', async () => {
    const mal: string[] = [];
    for (const largeur of [1440, 1366, 1280, 1270, 1181, 1024, 861, 768, 701, 600, 390, 360, 320]) {
      for (const [onglet, attendu] of [['', '.c-of-grille'], ['regles', '.c-rf-regle'], ['formats', '.c-ff-format']] as const) {
        const p = await ouvrir(jD, `#/reglages${onglet ? `?onglet=${onglet}` : ''}`, { largeur, doigt: largeur <= 1024 });
        await p.locator(attendu).first().waitFor({ timeout: 15_000 });
        // Tout se déplie : ce qui est replié se mesure aussi.
        await p.evaluate(() => { document.querySelectorAll('.c-au details').forEach((d) => { (d as HTMLDetailsElement).open = true; }); });
        const x = await p.evaluate(() => {
          const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), fautes: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
          const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 40);
          for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
            if (e.closest('svg') || e.closest('.c-cache') || !e.offsetParent) continue;
            const c = getComputedStyle(e);
            // La rangée des onglets défile au doigt : elle seule a le droit d'être plus large qu'elle-même.
            if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 0) fautes.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
          }
          // Hors du téléphone, le nom d'une ligne garde sa place : ce qui s'achète en plus passe sur deux lignes avant de le serrer (à 1 280, il n'avait que 164 points).
          const nom = document.querySelector('.c-of-grille tr[data-quoi="salaries"] > th')?.getBoundingClientRect().width ?? 999;
          if (document.documentElement.clientWidth > 700 && nom < 170) fautes.push(`le nom d'une ligne n'a que ${Math.round(nom)} points`);
          // Les cases d'une même ligne : aucun texte ne mord sur celui d'à côté (le texte seul : un lien à toucher est plus grand que ses mots).
          const mots = (e: Element) => {
            const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
            for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
            return l;
          };
          for (const l of document.querySelectorAll('.c-of-grille tr, .c-of-regle, .c-rf-regle, .c-ff-format, .c-of-frise, .c-of-pli li')) {
            const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
            b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
              const mord = u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3));
              if (mord) fautes.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
            }));
          }
          return fautes;
        });
        x.forEach((f) => mal.push(`${onglet || 'prix'} à ${largeur} : ${f}`));
        await fermer(p);
      }
    }
    expect(mal).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
