// 1.390.251 — Vu en production le 13/12/2026, sur l'exemple : le serveur émet la facture, mais sa réponse se perd en route
// (une coupure de quelques secondes). La page tenait encore son brouillon : le nouvel essai était refusé (« conflit »), et
// le brouillon, en repartant avec le dossier, se heurtait à la pièce émise — la page annonçait « Modifications des deux
// côtés », « les modifications de l'autre poste », à quelqu'un qui était seul.
//   - un nouvel essai d'émission rend la pièce DÉJÀ émise, sous son numéro (jamais deux numéros) ;
//   - si le brouillon repart avant, la page dit que la pièce était bien émise, sans fenêtre « autre poste ».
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
describe('1.390.251 — la réponse d\'une émission perdue en route', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-bout-en-bout-1353-'));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
    fs.writeFileSync(path.join(PHOTOS, 'bout-en-bout-1353.txt'), '');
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

  it('le nouvel essai rend la pièce déjà émise ; le brouillon qui repart avant ne parle d\'aucun autre poste', async () => {
    const sonia = await personne('sonia');
    const ent = String((await api('POST', '/entreprises-essai', sonia)).corps.id);
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, sonia)).corps.objets as Obj[];
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    const societe = { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Sonia Ben Youssef', name: 'Épicerie fine du Lac', city: 'Tunis' };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, sonia, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: societe }] })).statut).toBe(200);
    const clients = [
      { id: 'c1', name: 'Restaurant Dar Zitouna', matricule: '0987654C/A/M/000', city: 'Tunis' },
      { id: 'c2', name: 'Café des Nattes', email: 'cafe.nattes@exemple.tn', city: 'Sidi Bou Saïd' },
    ];
    const facture = (id: string, clientId: string) => ({ id, type: 'facture', number: '', date: jourDe(0), dueDate: jourDe(30), clientId, subject: 'Huile d\'olive', status: 'brouillon',
      lines: [{ label: 'Huile d\'olive extra vierge 75 cl', description: '', qty: 12, unit: '', unitPrice: 25, vatRate: 19, discount: 0 }],
      discountRate: 0, applyStamp: true, stampFee: 1, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [], notes: '' });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, sonia, { changements: [
      ...clients.map((c, i) => ({ collection: 'clients', cle: c.id, rang: i, revision: null, contenu: enc(c) })),
      ...['f1', 'f2'].map((f, i) => ({ collection: 'documents', cle: f, rang: i, revision: null, contenu: enc(facture(f, i ? 'c2' : 'c1')) })),
    ] })).statut).toBe(200);

    const cx = await contexte(sonia);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(String(e)));
    const titreFenetre = async () => net(await p.locator('#modal-root .modal h2').last().innerText().catch(() => ''));
    // La réponse de la PREMIÈRE émission de chaque pièce se perd : le serveur l'a faite, la page ne le sait pas.
    const perdues = new Set<string>();
    await p.route('**/dossier-v10/emettre', async (r) => {
      const id = String((r.request().postDataJSON() as { document: { id: string } }).document.id);
      if (perdues.has(id)) { await r.continue(); return; }
      perdues.add(id);
      await r.fetch().catch(() => null);
      await r.abort('connectionreset');
    });
    const emises = async (cle: string) => (await admin.query(`select numero_texte from ventes.piece p join socle.dossier_v10 d on d.entreprise = p.entreprise and d.collection = 'documents' and d.cle = $2 and d.contenu ->> 'number' = p.numero_texte where p.entreprise = $1 and p.statut = 'emise'`, [ent, cle])).rows.map((x) => String(x.numero_texte));

    // 1. Le nouvel essai (la fenêtre de la coupure le lance seule) : la facture est émise, une fois, et la page le sait.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await p.locator('#issue').waitFor();
    await plusTard(p);
    await p.locator('#issue').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(titreFenetre, { timeout: 15_000 }).toBe('La connexion s\'est coupée pendant l\'émission');
    await expect.poll(() => emises('f1'), { timeout: 15_000 }).toHaveLength(1);
    await p.locator('#cp-go').click();
    await expect.poll(async () => net(await p.locator('#view').innerText()), { timeout: 20_000 }).toContain((await emises('f1'))[0]);
    expect(await emises('f1')).toHaveLength(1);
    expect(net(await p.locator('body').innerText())).not.toMatch(/des deux côtés|autre poste|refus/i);

    // 2. « Garder le brouillon », puis une retouche : le brouillon repart, trouve la pièce émise. Aucun autre poste.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f2`);
    await p.locator('#issue').waitFor();
    await p.locator('#issue').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(titreFenetre, { timeout: 15_000 }).toBe('La connexion s\'est coupée pendant l\'émission');
    await p.locator('#modal-root [data-close]').first().click();
    await expect.poll(() => emises('f2'), { timeout: 15_000 }).toHaveLength(1);
    await p.locator('[name=subject]').first().fill('Huile d\'olive, retouchée');
    await p.locator('[name=subject]').first().blur();
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 20_000 }).toBe(`${(await emises('f2'))[0]} était bien émise : la connexion avait coupé pendant la réponse. La page est à jour.`);
    expect(net(await p.locator('#modal-root').innerText())).not.toMatch(/des deux côtés|autre poste/i);
    expect(Number((await admin.query(`select count(*) n from socle.dossier_v10 where entreprise = $1 and collection = 'conflictArchive'`, [ent])).rows[0].n)).toBe(0);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
