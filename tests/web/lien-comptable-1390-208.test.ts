// (1.390.208) Le lien d'un client qui invite son comptable, ouvert par l'associé d'un AUTRE cabinet, déjà connecté : le
// refus se lit à l'écran (« envoyée à une autre adresse »), il n'arrive pas sur son tableau de bord sans un mot ; et le
// dossier reste hors de son cabinet.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type BrowserContext } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
describe('(1.390.208) le lien du comptable ouvert par un autre cabinet', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-lien-cabinet-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Obj };
  };
  const personne = async (qui: string) => {
    const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const contexte = async (jeton: string, largeur = 1440, hauteur = 900): Promise<BrowserContext> => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    return cx;
  };

  it('l\'associé d\'un autre cabinet lit le refus, et le dossier ne lui est pas confié', async () => {
    const client = await personne('client');
    const ent = String((await api('POST', '/entreprises-essai', client)).corps.id);
    const inv = await api('POST', `/entreprises/${ent}/mandat/invitation`, client, { email: `vrai-${Date.now()}@exemple.tn` });
    expect(inv.statut).toBe(201);
    const jeton = new URL(String(inv.corps.lien), serveur.adresse).searchParams.get('comptable');
    expect(jeton).toBeTruthy();
    const autre = await personne('autre');
    const cab = await api('POST', '/cabinets', autre, { nom: 'Cabinet Voisin' });
    expect(cab.statut).toBe(201);
    const cx: BrowserContext = await contexte(autre);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/?comptable=${encodeURIComponent(String(jeton))}`);
    await expect.poll(async () => net(await p.locator('[role=alert]').first().innerText().catch(() => '')), { timeout: 20_000 })
      .toMatch(/envoyée à une autre adresse/i);
    // Il est resté sur la page du refus, pas sur son tableau de bord.
    expect(new URL(p.url()).pathname).toBe('/');
    expect((await api('GET', `/entreprises/${ent}/mandat`, client)).corps.mandat).toBeNull();
    expect(erreurs).toEqual([]);
    await cx.close();
  });
});
