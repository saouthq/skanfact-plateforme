// La console, à la souris (1.390.422, le lot 0 de sa refonte ; docs/console.md C29, C38, C69) :
//   - une demande du support marquée urgente entre dans « À décider » tout de suite, sur l'accueil et sur la fiche du
//     client, sans attendre ses deux heures ;
//   - « Travaux » lit la dernière nuit : la plus ancienne des trente jours faisait dire « ne passe plus » à une
//     sauvegarde faite cette nuit ;
//   - un rappel de fin d'essai parti à un autre jour que 15, 7 ou 1 (ils se règlent) se lit à l'accueil, qui tombait
//     entier : « Cet écran n'a pas pu s'afficher ».

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('une demande urgente se voit tout de suite, et la nuit montrée est la dernière', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-urgente-'));
  const erreurs: string[] = [];
  let jD = '', jS = '';
  const suffixe = Date.now().toString(36);
  const cliente = { email: `urgente-cliente-${suffixe}@exemple.tn`, nom: `Zoubeida Essai-${suffixe}` };

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const membre = async (nom: string, role: 'direction' | 'support') => {
    const email = `urgente-${role}-${suffixe}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la demande urgente à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    const c = await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) });
    return String(c.corps.jeton);
  };
  const ouvrir = async (jeton: string, o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR' });
    await cx.addInitScript(([j, t]) => {
      sessionStorage.setItem('skanfact.console.jeton', j);
      if (t) localStorage.setItem('skanfact.console.theme', t);
    }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? '#/'}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await membre('Amira Essai', 'direction');
    jS = await membre('Sami Support', 'support');
    await api('POST', '/inscription', undefined, { email: cliente.email, nom: cliente.nom, motDePasse: MDP });
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('urgente, elle entre dans « À décider » dès qu\'on le dit ; la fiche du client le dit aussi', async () => {
    const c = await api('POST', '/connexion', undefined, { email: cliente.email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
    const jC = String(c.corps.jeton);
    const moi = String((await api('GET', '/moi', jC)).corps.id);
    const ent = String((await api('POST', '/entreprises', jC, { raisonSociale: `Superette Essai ${suffixe}`, matriculeFiscal: `${String(Date.now()).slice(-7)}C/A/M/000` })).corps.id);
    const le = new Date(Date.now() - 20 * 60_000);
    const id = String((await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le) values ($1, $2, 'application', 'La caisse ne démarre plus', $3) returning id`, [ent, moi, le])).rows[0].id);
    await admin.query(`insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, 'client', $2, 'Bonjour, ma caisse est arrêtée.', $3)`, [id, moi, le]);
    const p = await ouvrir(jS);
    await p.locator('h1').waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('.c-nav a').count()).toBeGreaterThan(1);
    // Vingt minutes, sans priorité : elle attend au Support, pas à l'accueil.
    const ligne = p.locator('.c-ligne-decision').filter({ hasText: `Superette Essai ${suffixe}` });
    await p.locator('.c-decider').waitFor({ timeout: 20_000 });
    expect(await ligne.count()).toBe(0);
    expect((await api('POST', `/console/support/demandes/${id}/priorite`, jS, { priorite: 'urgente', motif: 'caisse arrêtée en plein service' })).statut).toBe(200);
    await p.reload();
    await expect.poll(() => ligne.count(), { timeout: 20_000 }).toBe(1);
    const dit = net(await ligne.innerText());
    expect(dit).toContain(`Superette Essai ${suffixe}`);
    expect(net(await ligne.locator('.c-au-ou-mal').innerText())).toBe('Urgente');
    expect(dit).toMatch(/La caisse ne démarre plus/);
    expect(dit).not.toMatch(/0 h/);
    await p.screenshot({ path: path.join(PHOTOS, 'console-urgente-1-accueil.png') });
    await p.goto(`${serveur.adresse}/console/#/clients/${ent}`);
    await expect.poll(async () => net(await p.locator('main').innerText()), { timeout: 20_000 }).toMatch(/A une demande urgente, sans réponse pour l.instant/);
    expect(net(await p.locator('main').innerText())).not.toMatch(/une réponse dans la journée/);
    await p.screenshot({ path: path.join(PHOTOS, 'console-urgente-2-fiche.png') });
    // « Répondre » ouvre la demande.
    await cliquer(p.getByRole('link', { name: /Répondre/ }).first());
    await expect.poll(() => p.evaluate(() => location.hash)).toContain(id);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('un rappel réglé à trois jours se lit à l\'accueil, et la page tient', async () => {
    const c = await api('POST', '/connexion', undefined, { email: cliente.email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
    const ent = (await admin.query('select m.entreprise from socle.membre m join socle.utilisateur u on u.id = m.utilisateur where u.email = $1', [cliente.email])).rows[0].entreprise;
    expect(c.statut).toBe(200);
    const echeance = String((await admin.query('select essai_jusqu_au::text j from plateforme.abonnement where entreprise = $1', [ent])).rows[0].j);
    await admin.query('insert into plateforme.relance_abonnement (entreprise, echeance, rang, partie_le) values ($1, $2::date, $3, now()), ($1, $2::date, $4, now()) on conflict do nothing', [ent, echeance, 'j3', 'j1']);
    const p = await ouvrir(jS);
    const relances = p.locator('.c-au-seul li a').filter({ hasText: `Superette Essai ${suffixe}` });
    await expect.poll(() => relances.count(), { timeout: 20_000 }).toBe(2);
    const dit = net((await relances.evaluateAll((l) => l.map((x) => x.getAttribute('title')))).join(' '));
    expect(dit).toContain('La relance à 3 jours');
    expect(dit).toContain('La relance de la veille');
    expect(await p.locator('.c-decider').count()).toBe(1);
    expect(erreurs).toEqual([]);
    await admin.query('delete from plateforme.relance_abonnement where entreprise = $1', [ent]);
    await fermer(p);
  }, 60_000);

  it('« Sauvegardes » dit la sauvegarde de cette nuit, pas celle d\'il y a trois semaines', async () => {
    const jour = (n: number) => new Date(Date.now() - n * 86_400_000);
    const nuit = (n: number) => ({ jour: jour(n).toISOString().slice(0, 10), sauvegarde: { le: new Date(jour(n).getTime()).toISOString(), ok: true, lignes: 1200, migrations: 87, horsMachine: null } });
    await admin.query('truncate plateforme.service_nuit');
    await admin.query("insert into plateforme.service_nuit (jour, sauvegarde) select (x->>'jour')::date, x->'sauvegarde' from jsonb_array_elements($1::jsonb) x", [JSON.stringify([nuit(21), nuit(0)])]);
    const p = await ouvrir(jD, { hash: '#/service/sauvegardes' });
    const copie = p.locator('.c-vs-brique[data-brique="sauvegarde"]');
    await copie.waitFor({ timeout: 20_000 });
    expect(net(await copie.innerText())).toMatch(/Faite et relue (?:aujourd'hui|hier), \d\d:\d\d/);
    await copie.scrollIntoViewIfNeeded();
    await p.screenshot({ path: path.join(PHOTOS, 'console-urgente-3-sauvegardes.png') });
    await admin.query('truncate plateforme.service_nuit');
    await fermer(p);
  }, 60_000);
});
