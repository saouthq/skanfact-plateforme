// Ce que les essais des ventes 1.390.388 partagent : le serveur, le navigateur, une entreprise d'essai remplie par l'API, et
// de quoi lire l'écran. Un exemplaire, au lieu des soixante lignes recopiées d'un fichier à l'autre.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type BrowserContextOptions, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, expect, inject } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

export type Obj = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const RACINE = path.join(import.meta.dirname, '../..');
export const PHOTOS = path.join(RACINE, 'dist/photos');
export const net = (t: string) => t.replace(/\s+/g, ' ').trim();
// Un nombre à virgule passe au dossier sous sa forme exacte ({ "~n": "7.5" }).
export const enc = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) } : Array.isArray(v) ? v.map(enc)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);
export const jourDe = (decalage: number) => new Date(Date.now() + decalage * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

// Une scannette : une touche toutes les quatre millisecondes, puis Entrée. L'heure est donnée au navigateur, une machine chargée ne la change pas.
// `accrocs` (1.390.452) : ce que chaque touche attend en plus, par son rang. Une scannette sans fil en a ; une main, à toutes les touches
// (« \t » : elle passe à la case suivante). `entree` : faux, la frappe s'arrête là.
export async function scannette(cx: BrowserContext, p: Page) {
  const cdp = await cx.newCDPSession(p);
  return async (code: string, accrocs: Record<number, number> = {}, entree = true) => {
    let heure = Date.now() / 1000;
    for (const [i, c] of [...code, ...(entree ? ['Enter'] : [])].entries()) {
      heure += (4 + (accrocs[i] ?? 0)) / 1000;
      const speciale = c === 'Enter' ? { code: 'Enter', windowsVirtualKeyCode: 13 } : c === '\t' ? { key: 'Tab', code: 'Tab', windowsVirtualKeyCode: 9 } : {};
      const touche = { key: c, timestamp: heure, ...speciale };
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...touche, ...(c === '\t' ? {} : { text: c === 'Enter' ? '\r' : c }) });
      await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...touche });
    }
  };
}

// `dependances` : ce que le serveur appelle au-dehors, joué par l'essai (l'IA). Sans elles, rien ne part, et ses boutons sont cachés.
export function atelier(nom: string, avant?: ((admin: pg.Client) => Promise<unknown>) | null, dependances: Parameters<typeof demarrer>[1] = {}) {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), `web-${nom}-`));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  beforeAll(async () => {
    await admin.connect();
    await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
      select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
    if (avant) await avant(admin);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 }, dependances);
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
    return { email, jeton };
  };
  // Une entreprise à elle : ses objets rangés d'un coup, ses règles fiscales à elle seule (jamais celles des autres essais).
  const entreprise = async (jeton: string, o: { societe?: Obj; objets?: [string, Obj][]; regles?: Record<string, string> } = {}) => {
    const ent = String((await api('POST', '/entreprises-essai', jeton)).corps.id);
    const proprio = String((await admin.query('select utilisateur from socle.membre where entreprise = $1 limit 1', [ent])).rows[0].utilisateur);
    for (const [code, valeur] of Object.entries(o.regles ?? {})) {
      await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par) values ($1, $2, $3, '2000-01-01', 'Règle de l''essai', $4)`, [ent, code, valeur, proprio]);
    }
    const lire = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Obj[];
    const objet = async (collection: string, cle: string) => (await lire()).find((x) => x.collection === collection && x.cle === cle) as Obj | undefined;
    const fiche = await objet('_racine', 'company');
    const societe = { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Youssef Kairos', name: 'Studio Kairos SUARL', city: 'Tunis', address: '12 rue du Lac, Tunis',
      matricule: '1234567A/A/M/000', rib: '08001000000001234538', bank: 'BIAT', paymentTermsDays: 30, ...(o.societe ?? {}) };
    const poser = async (changements: Obj[]) => {
      const r = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
      if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
    };
    await poser([{ collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: societe },
      ...(o.objets ?? []).map(([collection, contenu], i) => ({ collection, cle: String(contenu.id), rang: i, revision: null, contenu: enc(contenu) }))]);
    // Comme un autre poste : la page ouverte peut enregistrer au même instant (à sa première ouverture, elle complète la fiche de l'entreprise) ; on relit alors, et on recommence.
    const changer = async (collection: string, cle: string, plus: Obj) => {
      for (let reste = 5; ; reste--) {
        const x = await objet(collection, cle) as Obj;
        const r = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection, cle, rang: x.rang, revision: x.revision, contenu: { ...x.contenu, ...(enc(plus) as Obj) } }] });
        if (r.statut === 200) return;
        if (r.statut !== 409 || !reste) throw new Error(JSON.stringify(r.corps));
      }
    };
    const emettre = async (cle: string, netAPayer: string) => {
      const x = await objet('documents', cle) as Obj, client = await objet('clients', String(x.contenu.clientId)) as Obj;
      const r = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: x.contenu, client: client.contenu, revision: x.revision, rang: x.rang, netAPayer });
      if (r.statut !== 200) throw new Error(JSON.stringify(r.corps));
      return String((r.corps.contenu as Obj).number);
    };
    return { ent, lire, objet, changer, emettre };
  };
  // Une page ouverte sur l'écran voulu, sans visite guidée ; ses erreurs se lisent dans `erreurs`.
  // `chrome` : un autre navigateur que celui de l'essai (une machine réglée autrement).
  const ouvrir = async (jeton: string, ent: string, hash: string, o: BrowserContextOptions & { avant?: (p: Page) => Promise<unknown>; chrome?: Browser } = {}) => {
    const { avant: faire, chrome, ...options } = o;
    const cx: BrowserContext = await (chrome ?? navigateur).newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...options });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, jeton);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    if (faire) await faire(p);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}${hash}`);
    await p.locator('#view h1, #view .rg, #view .ed-tete').first().waitFor({ timeout: 30_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
    const vue = async () => net(await p.locator('#view').innerText());
    const aller = async (h: string) => { await p.evaluate((x) => { location.hash = x; }, h); await p.waitForTimeout(150); };
    const photo = (n: string) => p.screenshot({ path: path.join(PHOTOS, `${nom}-${n}.png`) });
    const toast = async () => net(await p.locator('#toast').innerText().catch(() => ''));
    return { cx, p, erreurs, vue, aller, photo, toast };
  };
  const visiteur = async (options: BrowserContextOptions = {}) => (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...options })).newPage();
  return { admin, api, personne, entreprise, ouvrir, visiteur, adresse: () => serveur.adresse, attendre: expect.poll };
}
