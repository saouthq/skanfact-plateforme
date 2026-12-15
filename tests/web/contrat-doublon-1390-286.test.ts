// 1.390.286 (essai A, « toujours là » d'octobre à décembre) — La facture mensuelle d'un contrat portait « Un doublon ?
// FAC-… du mois d'avant : même client, même montant » à chaque échéance : un contrat revient au même montant chaque mois.
// Une facture d'un AUTRE mois du même contrat n'est plus un doublon ; deux du même mois, ou une facture retapée à la main
// (sans contrat), le restent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/\s+/g, ' ').trim();
describe('1.390.286 : la facture d\'un contrat n\'est pas le doublon de celle du mois d\'avant (essai A)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-contrat-doublon-286-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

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
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  const enc = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) } : Array.isArray(v) ? v.map(enc) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);
  const jourDe = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

  it('le brouillon du contrat de ce mois ne se dit pas doublon de la facture du mois d\'avant ; les vrais doublons restent', async () => {
    const nour = await personne('nour');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[];
    await objets();
    const auj = jourDe(0);
    const mois = (n: number, jour: string) => { const [a, m] = auj.split('-').map(Number) as [number, number]; const t = a * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-${jour}`; };
    const avant = mois(-1, '01'), ici = mois(0, '01');
    const FAC = `FAC-${avant.slice(0, 4)}-001`;
    const ligne = { id: 'l1', label: 'Forfait viennoiseries, livraison quotidienne', description: '', qty: 1, unit: 'mois', unitPrice: 1200.5, vatRate: 19, discount: 0 };
    const doc = (id: string, c: Obj) => ({ collection: 'documents', cle: id, rang: 0, revision: null, contenu: enc({ id, type: 'facture', clientId: 'c-hot', subject: 'Viennoiseries du petit-déjeuner',
      lines: [ligne], payments: [], discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', createdAt: 1, ...c }) });
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Nour Jaziri', name: 'Pâtisserie Les Délices', city: 'Tunis' } },
      { collection: 'clients', cle: 'c-hot', rang: 0, revision: null, contenu: { id: 'c-hot', name: 'Hôtel Mouradi Gammarth', city: 'Tunis', email: '', phone: '' } },
      // Le brouillon que le contrat a préparé ce mois-ci.
      doc('b1', { number: '', status: 'brouillon', date: ici, dueDate: ici, recurringId: 'k-hot' }),
      // La même facture retapée à la main : un doublon de bonne foi.
      doc('b2', { number: '', status: 'brouillon', date: ici, dueDate: ici }),
      // Une seconde facture du contrat dans le MÊME mois que la première : un doublon aussi.
      doc('b3', { number: '', status: 'brouillon', date: mois(-1, '05'), dueDate: mois(-1, '05'), recurringId: 'k-hot' }),
    ] })).statut).toBe(200);

    // La facture du contrat du mois d'avant, émise par le serveur (le numéro naît là).
    const client = { id: 'c-hot', name: 'Hôtel Mouradi Gammarth', city: 'Tunis', email: '', phone: '' };
    const e1 = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, nour, { document: doc('f1', { number: '', status: 'brouillon', date: avant, dueDate: avant, recurringId: 'k-hot' }).contenu,
      client, revision: null, rang: 0, netAPayer: '1428.595' });
    expect(e1.statut).toBe(200);
    expect((await objets()).find((o) => o.collection === 'documents' && o.cle === 'f1')?.contenu.number).toBe(FAC);
    const cx = await contexte(nour);
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    const lire = async (id: string) => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/${id}`);
      await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
      await plusTard(p);
      await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 15_000 }).toContain('Hôtel Mouradi Gammarth');
      await p.waitForTimeout(400);
      return net(await p.locator('#view').innerText());
    };
    expect(await lire('b1')).not.toContain('Un doublon ?');
    await p.screenshot({ path: path.join(PHOTOS, 'contrat-doublon-1.png') });
    expect(await lire('b2')).toContain(`Un doublon ? ${FAC}`);
    expect(await lire('b3')).toContain(`Un doublon ? ${FAC}`);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
