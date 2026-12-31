// « Abonnements », à la souris (1.390.519 ; docs/console.md ; web/console/src/ecrans/Abonnements.tsx, echeancier.ts ; serveur/console/echeances.ts ; base 0340).
// Ce que le parcours vérifie :
//   - chaque onglet ouvre la liste qu'il compte, rangée par semaine, et l'adresse le garde ;
//   - une ligne dit l'échéance, ce que SkanFact a déjà écrit au client et où en est sa facture ; toucher la ligne ouvre sa fiche ;
//   - le menu de la ligne fait le geste sur place, et la ligne le dit ;
//   - « Lire » montre le message que le client a reçu ; à côté, celui de chaque règle, pour un essai ou pour un abonnement ;
//   - le support lit la même page sans ce que la direction seule fait ; un serveur qui n'envoie pas d'e-mails le dit ;
//   - rien ne déborde ni ne se coupe, du grand écran au téléphone ; et l'instrument de la console ne trouve rien.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const k = String(Date.now() % 1_000_000), AUJ = aujourdhuiATunis();
const VUES = ['avenir', 'essai', 'actif', 'en_retard', 'lecture_seule', 'hors'] as const;
// Le jour tel que l'écran l'écrit : « 1er janv. ».
const court = (jour: string) => net(new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', day: 'numeric', month: 'short' }).format(new Date(`${jour}T00:00:00Z`)).replace(/^1 /, '1er '));

describe('« Abonnements », à la souris (1.390.519)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-abonnements-'));
  const erreurs: string[] = [];
  let jD = '', jS = '', qui = '';
  const clients: Record<string, { id: string; nom: string; le: string }> = {};
  const c = (cle: string) => { const x = clients[cle]; if (!x) throw new Error(`pas de client « ${cle} »`); return x; };

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  let n = 0;
  const personne = async (nom: string) => {
    const email = `abonnements519-${++n}-${k}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton) };
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const { email, jeton } = await personne(nom);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des abonnements à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return { id: String((await api('GET', '/moi', jeton)).corps.id), jeton, console: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  // Un client : la fin de son essai ou de sa période payée dans `jours`, et les relances déjà parties pour elle. Son nom se lit en tête de sa liste.
  const client = async (cle: string, nom: string, jours: number, o: { paye?: 'essentiel' | 'complet'; resilie?: boolean; relances?: string[] } = {}) => {
    const p = await personne(`Yasmine ${nom}`), id = String((await api('POST', '/entreprises', p.jeton, { raisonSociale: `0 ${nom} ${k}` })).corps.id), le = plusJours(AUJ, jours);
    await admin.query(o.paye ? `update plateforme.abonnement set essai_jusqu_au = $2::date - 60, paye_jusqu_au = $2, offre = $3, periodicite = 'mensuel', resilie_le = $4 where entreprise = $1`
      : 'update plateforme.abonnement set essai_jusqu_au = $2 where entreprise = $1', o.paye ? [id, le, o.paye, o.resilie ? AUJ : null] : [id, le]);
    for (const [i, rang] of (o.relances ?? []).entries()) {
      await admin.query(`insert into plateforme.relance_abonnement (entreprise, echeance, rang, partie_le) values ($1, $2, $3, now() - $4 * interval '1 day')`, [id, le, rang, (o.relances ?? []).length - 1 - i]);
    }
    clients[cle] = { id, nom: `0 ${nom} ${k}`, le };
    return { ...p, id };
  };
  const ouvrir = async (jeton: string, hash: string, o: { largeur?: number; theme?: 'clair' | 'sombre'; factice?: boolean; doigt?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${hash}`);
    await p.locator('.c-ec-ligne, .c-vide').first().waitFor({ timeout: 20_000 });
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const adresse = (p: Page) => p.evaluate(() => location.hash);
  const onglet = (p: Page, v: string) => p.locator(`.c-lc-onglet[data-onglet="${v}"]`);
  // La ligne d'un client. La base est partagée : la liste a peut-être une deuxième page.
  const ligne = async (p: Page, cle: string) => {
    const l = p.locator(`.c-ec-ligne[data-client="${c(cle).id}"]`);
    for (let i = 0; i < 20 && !(await l.count()); i++) {
      const suivantes = p.locator('.c-liste-pied button').last(), lue = p.waitForResponse((r) => r.url().includes('/console/abonnements?'));
      await cliquer(suivantes); await lue; await p.locator('.c-ec-ligne').first().waitFor();
    }
    return l;
  };
  const texte = (p: Page, cle: string, colonne: string) => ligne(p, cle).then((l) => l.locator(colonne).innerText()).then(net);

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const d = await membre('Amira Échéances', 'direction'); jD = d.console; qui = d.id;
    jS = (await membre('Karim Échéances', 'support')).console;
    await admin.query('delete from plateforme.facture_abonnement'); await admin.query('delete from plateforme.facture_cabinet'); await admin.query('delete from plateforme.editeur');
    const editeur = String((await api('POST', '/entreprises', d.jeton, { raisonSociale: `SkanFact Abonnements ${k}` })).corps.id);
    expect((await api('POST', '/console/reglages/factures/editeur', jD, { entreprise: editeur, motif: 'nos factures naissent ici' })).statut).toBe(200);
    await client('demain', 'Atelier Demain', 1, { relances: ['j15', 'j7', 'j1'] });
    const choisi = await client('choisi', 'Boutique Choisie', 3, { relances: ['j15'] });
    await admin.query(`insert into plateforme.offre_choisie (entreprise, offre, periodicite, par) select $1, 'complet', 'annuel', id from socle.utilisateur where email = $2`, [choisi.id, choisi.email]);
    await client('abonne', 'Café Abonné', 5, { paye: 'essentiel', relances: ['j15', 'j7'] });
    await client('resilie', 'Droguerie Résiliée', 20, { paye: 'essentiel', resilie: true });
    const part = await client('part', 'Épicerie Partante', 6, { paye: 'complet', relances: ['j15'] });
    expect((await api('POST', `/console/entreprises/${part.id}/sorties`, jD, { cause: 'fermeture', dit: 'elle ferme son magasin' })).statut).toBe(201);
    await client('grace', 'Fromagerie En Grâce', -3, { paye: 'essentiel' });
    await client('fermee', 'Garage Fermé', -12, { paye: 'essentiel' });
    const offerte = await client('offerte', 'Herboristerie Offerte', 10);
    await admin.query('update plateforme.abonnement set offert = true where entreprise = $1', [offerte.id]);
    await admin.query(`insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres) values ($1, 'offert', 'exploitation', 'elle essaie pour nous', null, '{}')`, [offerte.id]);
  }, 180_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  it('chaque onglet ouvre la liste qu\'il compte, rangée sous ses titres, et l\'adresse le garde', async () => {
    const p = await ouvrir(jD, '#/abonnements');
    expect(await onglet(p, 'avenir').getAttribute('aria-pressed')).toBe('true');
    for (const v of [...VUES.slice(1), 'avenir'] as const) {
      const lue = p.waitForResponse((r) => r.url().includes(`/console/abonnements?vue=${v}&`));
      await cliquer(onglet(p, v)); await lue;
      await expect.poll(() => p.locator('.c-ec-liste').getAttribute('data-vue'), { timeout: 15_000 }).toBe(v);
      const compte = Number(net(await onglet(p, v).locator('b').innerText())), lignes = await p.locator('.c-ec-ligne').count();
      expect(compte, v).toBeGreaterThan(0);
      expect(lignes, v).toBe(Math.min(compte, 50));
      // Une page courte montre tous ses titres : leurs nombres refont celui de l'onglet, et le compte ne se redit pas en bas.
      if (compte <= 50) {
        expect((await p.locator('.c-ec-groupe h2 .c-au-n').allInnerTexts()).reduce((s, x) => s + Number(net(x)), 0), v).toBe(compte);
        expect(await p.locator('.c-liste-pied').count(), v).toBe(0);
      }
      for (const g of await p.locator('.c-ec-groupe').all()) expect(Number(net(await g.locator('h2 .c-au-n').innerText())), v).toBeGreaterThanOrEqual(await g.locator('.c-ec-ligne').count());
      expect(net(await p.locator('.c-ec-resume').innerText()), v).toMatch(/^[A-ZÀ-Ý].+\.$/);
      expect(await adresse(p)).toBe(v === 'avenir' ? '#/abonnements' : `#/abonnements?vue=${v}`);
    }
    await fermer(p);
    const direct = await ouvrir(jD, '#/abonnements?vue=lecture_seule');
    expect(await onglet(direct, 'lecture_seule').getAttribute('aria-pressed')).toBe('true');
    expect(erreurs).toEqual([]);
    await fermer(direct);
  }, 90_000);

  it('une ligne dit l\'échéance, ce que SkanFact lui a écrit, et où en est sa facture', async () => {
    const p = await ouvrir(jD, '#/abonnements');
    expect(await texte(p, 'demain', '.c-ec-quand')).toBe(`${court(c('demain').le)} Demain`);
    expect(await texte(p, 'demain', '.c-ec-ecrit')).toMatch(/^Relancé \d{2}:\d{2} C'était la dernière Lire$/);
    expect(await texte(p, 'demain', '.c-ec-facture')).toBe('— Aucune offre choisie');
    // Il vient de choisir : ce qu'il a choisi, le prix de sa première facture, et ce qu'il nous reste à faire.
    expect(await texte(p, 'choisi', '.c-ec-qui')).toBe(`${c('choisi').nom} Essai, aucune pièce, a choisi Complet, à l'année, n'a encore rien fait`);
    expect(await texte(p, 'choisi', '.c-ec-facture')).toMatch(/^\d{3},\d{3} HT À préparer$/);
    expect(await texte(p, 'abonne', '.c-ec-facture')).toMatch(/^\d{2},\d{3} HT À préparer$/);
    expect(await texte(p, 'abonne', '.c-ec-ecrit')).toMatch(/^Relancé \d{2}:\d{2} Encore une \S.* Lire$/);
    expect(await texte(p, 'resilie', '.c-ec-ecrit')).toBe('Sans relance Il a résilié');
    expect(await texte(p, 'resilie', '.c-ec-facture')).toBe('— Ne se renouvelle pas');
    // Qui s'en va : ce qu'on lui a écrit reste, rien d'autre ne partira.
    expect(await texte(p, 'part', '.c-ec-ecrit')).toMatch(/^Relancé \d{2}:\d{2} Il s'en va, plus aucune Lire$/);
    expect(await texte(p, 'part', '.c-ec-facture')).toBe('— S\'en va');
    await cliquer(onglet(p, 'en_retard'));
    await expect.poll(() => p.locator('.c-ec-liste').getAttribute('data-vue')).toBe('en_retard');
    expect(net(await p.locator('.c-ec-tetes').innerText())).toMatch(/^Lecture seule Client/);
    expect(await texte(p, 'grace', '.c-ec-quand')).toBe(`${court(plusJours(c('grace').le, 8))} Dans 5 j`);
    expect(await texte(p, 'grace', '.c-ec-qui')).toBe(`${c('grace').nom} Essentiel, au mois, échue le ${court(c('grace').le)}`);
    // Ce qui revient chaque année se lit à côté, une seule fois.
    const annee = net(await p.locator('.c-ec-annee-valeur b').innerText());
    expect(annee).toMatch(/^[\d ]+,\d{3} DT$/);
    expect(net(await p.locator('.c-ec').innerText()).split(annee)).toHaveLength(2);
    await cliquer(onglet(p, 'hors'));
    await expect.poll(() => p.locator('.c-ec-liste').getAttribute('data-vue')).toBe('hors');
    expect(await texte(p, 'offerte', '.c-ec-pourquoi')).toBe(`Offert par SkanFact « elle essaie pour nous » par l'outil de l'exploitation, le ${AUJ.split('-').reverse().join('/')}`);
    // Toucher la ligne ouvre sa fiche, comme dans la liste des clients.
    await cliquer((await ligne(p, 'offerte')).locator('.c-ec-pourquoi'));
    await expect.poll(() => adresse(p), { timeout: 10_000 }).toBe(`#/clients/${c('offerte').id}`);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('le menu de la ligne fait le geste sur place, et la ligne le dit aussitôt', async () => {
    const autre = await client('prolonge', 'Imprimerie À Prolonger', 2);
    const p = await ouvrir(jD, '#/abonnements?vue=essai');
    await cliquer((await ligne(p, 'prolonge')).locator('.c-ec-menu button').first());
    const menu = p.locator('.c-menu-liste');
    await expect.poll(() => menu.count(), { timeout: 10_000 }).toBe(1);
    expect((await menu.locator('button b').allInnerTexts()).map(net)).toEqual(expect.arrayContaining(['Prolonger l\'essai…', 'Noter un appel…', 'Écrire au contact…']));
    await cliquer(menu.getByRole('button', { name: /Prolonger l'essai/ }));
    const fenetre = p.getByRole('dialog');
    await fenetre.locator('input[type="number"]').fill('7');
    await fenetre.locator('textarea').fill('Elle finit la saisie de son stock');
    await cliquer(fenetre.getByRole('button', { name: 'Prolonger l\'essai' }));
    await expect.poll(() => fenetre.count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => texte(p, 'prolonge', '.c-ec-qui'), { timeout: 15_000 }).toMatch(/prolongé de 7 jours/);
    expect(await texte(p, 'prolonge', '.c-ec-quand')).toMatch(new RegExp(`^${court(plusJours(autre ? c('prolonge').le : AUJ, 7)).replaceAll('.', '\\.')} `));
    // On n'a pas quitté la page, ni l'onglet.
    expect(await adresse(p)).toBe('#/abonnements?vue=essai');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('« Lire » montre le message que le client a reçu ; à côté, celui de chaque règle, pour un essai ou pour un abonnement', async () => {
    const p = await ouvrir(jD, '#/abonnements'), fenetre = p.getByRole('dialog'), objet = () => fenetre.locator('.c-ec-lettre h3').innerText().then(net).catch(() => '');
    const bouton = (await ligne(p, 'demain')).locator('.c-ec-ecrit button');
    expect(net(await bouton.getAttribute('aria-label') ?? '')).toBe(`Lire le message pour ${c('demain').nom}`);
    await cliquer(bouton);
    await expect.poll(objet, { timeout: 15_000 }).toBe('Ton essai de SkanFact se termine demain');
    const lu = net(await fenetre.innerText());
    expect(lu).toContain(c('demain').nom);
    expect(lu).toMatch(/Parti aujourd'hui, \d{2}:\d{2}, par e-mail, au propriétaire et aux administrateurs\./);
    expect(lu).toContain(`se termine le ${c('demain').le.split('-').reverse().join('/')}`);
    // Le message ne porte jamais le nom de l'entreprise : la fenêtre le dit, et le montre.
    expect(net(await fenetre.locator('.c-ec-lettre').innerText())).not.toContain(c('demain').nom);
    expect(lu).toContain('Ni le nom de l\'entreprise ni un montant n\'y sont écrits.');
    await cliquer(fenetre.getByRole('button', { name: 'Fermer' }).last());
    await expect.poll(() => fenetre.count()).toBe(0);
    // La règle : un essai et un abonnement n'écrivent pas la même chose.
    const pas = p.locator('.c-ec-pas li');
    expect((await pas.locator('b').allInnerTexts()).map(net)).toEqual(['15 jours avant', '7 jours avant', 'La veille', 'L\'échéance', '8 jours après']);
    await cliquer(pas.first().getByRole('button'));
    await expect.poll(objet, { timeout: 15_000 }).toBe('Ton essai de SkanFact se termine dans 15 jours');
    await cliquer(fenetre.locator('.c-ec-natures button').last());
    await expect.poll(objet, { timeout: 15_000 }).toBe('Ton abonnement à SkanFact se termine dans 15 jours');
    expect(await fenetre.locator('.c-ec-natures button[aria-pressed="true"]').count()).toBe(1);
    await p.keyboard.press('Escape');
    // La fermeture a un seul message : rien à choisir. L'échéance, elle, n'écrit à personne.
    await cliquer(pas.last().getByRole('button'));
    await expect.poll(objet, { timeout: 15_000 }).toMatch(/lecture seule/);
    expect(await fenetre.locator('.c-ec-natures').count()).toBe(0);
    await p.keyboard.press('Escape');
    expect(await pas.nth(3).getByRole('button').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('le support lit la même page, sans ce que la direction seule fait ; sans relais d\'e-mails, elle le dit', async () => {
    const p = await ouvrir(jS, '#/abonnements');
    // Il sait qu'elle a choisi, et le prix ; il n'est pas invité à préparer une facture qu'il ne lit pas.
    expect(await texte(p, 'choisi', '.c-ec-qui')).toMatch(/a choisi Complet, à l'année/);
    expect(await texte(p, 'choisi', '.c-ec-facture')).toMatch(/^\d{3},\d{3} HT$/);
    const alerte = p.locator('.c-ec .c-alerte');
    expect(net(await alerte.innerText())).toBe('Aucun e-mail ne part de ce serveur : son relais d\'e-mails n\'est pas réglé, et les relances attendent.');
    expect(await p.locator('.c-ec > .c-au-cote a').count()).toBe(0);
    await fermer(p);
    // La direction, elle, va régler ce qu'il faut.
    const d = await ouvrir(jD, '#/abonnements');
    expect(await d.locator('.c-ec .c-alerte a').getAttribute('href')).toBe('#/service/travaux');
    expect(await d.locator('.c-ec > .c-au-cote a').count()).toBe(1);
    expect(erreurs).toEqual([]);
    await fermer(d);
  }, 90_000);

  it('changer la règle des relances, depuis « Abonnements » ou « À encaisser », ouvre la carte où elle se change', async () => {
    for (const [hash, lien] of [['#/abonnements', '.c-ec > .c-au-cote a'], ['#/paiements', '.c-au-cote a[href*="reglages"]']] as const) {
      const d = await ouvrir(jD, hash);
      await cliquer(d.locator(lien).first());
      // Le bouton qui la change est sous les yeux, sans descendre : la page est longue, et ce n'est pas celle des règles fiscales.
      const regler = d.getByRole('button', { name: 'Changer les relances…' });
      await expect.poll(() => regler.evaluate((b) => { const r = b.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }, undefined, { timeout: 500 }).catch(() => false), { timeout: 15_000, message: hash }).toBe(true);
      expect(await adresse(d), hash).toBe('#/reglages?onglet=echeance');
      await fermer(d);
    }
    expect(erreurs).toEqual([]);
  }, 60_000);

  it('du grand écran au téléphone, la page ne déborde pas, aucun texte ne se coupe, et rien ne se superpose', async () => {
    for (const largeur of [1440, 1366, 1280, 1270, 1190, 1180, 1024, 900, 768, 600, 390, 360]) {
      // Une tablette et un téléphone se touchent du doigt : les boutons y grandissent.
      const p = await ouvrir(jD, '#/abonnements', { largeur, doigt: largeur <= 1024 });
      const m = await p.evaluate(() => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
        const coupes = [...document.querySelectorAll<HTMLElement>('.c-ec-ligne *, .c-ec-groupe header *, .c-ec > .c-au-cote *')]
          .filter((e) => getComputedStyle(e).display !== 'inline' && e.scrollWidth > e.clientWidth + 1 && !e.closest('.c-menu')).slice(0, 4).map((e) => `${e.className} ${e.innerText.slice(0, 40)}`);
        // Les cases d'une ligne se suivent sans se recouvrir.
        const croisees = [...document.querySelectorAll<HTMLElement>('.c-ec-ligne')].slice(0, 12).filter((l) => {
          const b = [...l.children].map((x) => x.getBoundingClientRect()).filter((x) => x.width && x.height);
          return b.some((x, i) => b.slice(i + 1).some((y) => x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1));
        }).length;
        const fil = document.querySelector('.c-ec > .c-au-fil')?.getBoundingClientRect(), cote = document.querySelector('.c-ec > .c-au-cote')?.getBoundingClientRect();
        return { page, coupes, croisees, dessous: !!fil && !!cote && cote.top >= fil.bottom - 1, titres: document.querySelector<HTMLElement>('.c-ec-tetes')?.offsetParent !== null };
      });
      expect([m.page, m.coupes, m.croisees], `à ${largeur}`).toEqual([0, [], 0]);
      // Ce qui revient et les règles passent sous la liste dès que les deux se gêneraient ; au téléphone, les noms des colonnes s'effacent.
      expect(m.dessous, `à ${largeur}`).toBe(largeur < 1280);
      expect(m.titres, `à ${largeur}`).toBe(largeur > 700);
      await fermer(p);
    }
    // Sans échéance, au téléphone : la raison se lit juste sous le nom, à côté du menu.
    const t = await ouvrir(jD, '#/abonnements?vue=hors', { largeur: 390, doigt: true });
    const vide = await (await ligne(t, 'offerte')).evaluate((l) => (l.querySelector('.c-ec-pourquoi')?.getBoundingClientRect().top ?? 999) - (l.querySelector('.c-ec-qui b')?.getBoundingClientRect().bottom ?? 0));
    expect(vide).toBeLessThan(8);
    await fermer(t);
    expect(erreurs).toEqual([]);
  }, 150_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument de la console ne trouve rien', async () => {
    const liste = (nom: string, v: string): EcranConsole => ({ nom: `abonnements-${nom}`, hash: `#/abonnements?vue=${v}` });
    const ECRANS: EcranConsole[] = [
      { nom: 'abonnements-a-venir', hash: '#/abonnements' }, liste('en-grace', 'en_retard'), liste('lecture-seule', 'lecture_seule'), liste('sans-echeance', 'hors'),
      { nom: 'abonnements-message', hash: '#/abonnements', geste: async (p) => { await cliquer((await ligne(p, 'demain')).locator('.c-ec-ecrit button')); await p.locator('.c-ec-lettre').waitFor(); } },
      { nom: 'abonnements-regle', hash: '#/abonnements', geste: async (p) => { await cliquer(p.locator('.c-ec-pas button').first()); await p.locator('.c-ec-lettre').waitFor(); } },
      { nom: 'abonnements-menu', hash: '#/abonnements', geste: async (p) => { await cliquer((await ligne(p, 'demain')).locator('.c-ec-menu button').first()); await p.locator('.c-menu-liste').waitFor(); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(jD, e.hash, o), photos: path.join(RACINE, 'dist/photos') });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
    expect(qui).not.toBe('');
  }, 240_000);
});
