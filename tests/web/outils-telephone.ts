// Ce que partagent les essais au téléphone du quatrième essai (1.390.389) : un artisan, son entreprise d'essai ouverte telle
// quelle, et un iPhone de 390 × 664 points qu'on touche AU DOIGT. Les gestes sont les vrais : `tap` pose le doigt et le lève,
// le clavier tape touche par touche. Jamais `fill` ni `dispatchEvent` : ils effacent la case ou envoient eux-mêmes le
// « change », et cachaient ainsi les deux premiers défauts vus par le plombier (500 devenu 5 000, « Valider » à toucher deux fois).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type BrowserContext, type Locator, type Page } from 'playwright-core';
import { build } from 'vite';
import { expect, inject } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

export const RACINE = path.join(import.meta.dirname, '../..');
export const PHOTOS = path.join(RACINE, 'dist/photos');
export type Ecran = { largeur: number; hauteur: number; doigt: boolean };
export const IPHONE: Ecran = { largeur: 390, hauteur: 664, doigt: true };
export const COUCHE: Ecran = { largeur: 750, hauteur: 342, doigt: true };
export const ORDINATEUR: Ecran = { largeur: 1440, hauteur: 900, doigt: false };
export const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
export const jour = (ecart = 0) => new Date(Date.now() + ecart * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

// Un nombre à virgule part en texte exact (`~n`), comme l'envoie la page : le serveur n'en garde jamais un autre.
const exact = (v: unknown): unknown => typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) } : Array.isArray(v) ? v.map(exact)
  : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, exact(x)])) : v;

export type Artisan = { jeton: string; ent: string };
type Changement = { collection: string; cle: string; rang: number; revision: string | null; contenu: Record<string, unknown> };
type Options = NonNullable<Parameters<typeof demarrer>[1]>;

export async function monterTelephone(nom: string, dependances?: Options, reglages: Record<string, string> = {}) {
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), `web-${nom}-`));
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
  const serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', ...reglages }), port: 0, web: dossier, livreurMs: 60_000 }, dependances);
  const navigateur: Browser = await chromium.launch();
  fs.mkdirSync(PHOTOS, { recursive: true });
  let n = 0;

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => (await (await fetch(`${serveur.adresse}/v1${chemin}`, {
    method: methode, headers: { ...(corps === undefined ? {} : { 'content-type': 'application/json' }), ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(30_000),
  })).json()) as Record<string, unknown>;

  // Un artisan et son entreprise d'essai, avec ce que l'essai lui donne : `[collection, contenu]`, dans l'ordre.
  const artisan = async (pieces: Array<[string, Record<string, unknown>]> = []): Promise<Artisan> => {
    const email = `${nom}-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Mongi Trabelsi', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'iPhone', type: 'navigateur' } })).jeton);
    const ent = String((await api('POST', '/entreprises-essai', jeton)).id);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    if (pieces.length) await ecrire({ jeton, ent }, pieces);
    return { jeton, ent };
  };
  const ecrire = async (a: Artisan, pieces: Array<[string, Record<string, unknown>]>) => {
    const changements: Changement[] = pieces.map(([collection, contenu], i) => ({ collection, cle: String(contenu.id), rang: 20 + i, revision: null, contenu: exact(contenu) as Record<string, unknown> }));
    const r = await api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements });
    if (r.motif) throw new Error(String(r.motif));
  };
  // La fiche de l'entreprise, complétée (son matricule, la facture électronique…).
  const societe = async (a: Artisan, plus: Record<string, unknown>) => {
    const o = ((await api('GET', `/entreprises/${a.ent}/dossier-v10`, a.jeton)).objets as Array<{ collection: string; cle: string; revision: number; contenu: Record<string, unknown> }>).find((x) => x.collection === '_racine' && x.cle === 'company');
    const r = await api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: o?.revision ?? null, contenu: { ...o?.contenu, ...plus } }] });
    if (r.motif) throw new Error(String(r.motif));
  };
  // Une facture (ou un avoir) émise par le serveur : elle prend son vrai numéro.
  const emettre = async (a: Artisan, document: Record<string, unknown>, client: Record<string, unknown> | null, netAPayer: string) => {
    const e = await api('POST', `/entreprises/${a.ent}/dossier-v10/${document.type === 'avoir' ? 'emettre-avoir' : 'emettre'}`, a.jeton, { document: exact({ number: '', status: 'brouillon', createdAt: 100 + ++n, discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [], ...document }), client, revision: null, rang: 50 + n, netAPayer });
    const contenu = e.contenu as Record<string, unknown> | undefined;
    if (!contenu?.number) throw new Error(String(e.motif ?? 'non émise'));
    emises.set(a.ent + String(document.id), { contenu, revision: Number(e.revision), rang: 50 + n });
    return String(contenu.number);
  };
  // Un règlement noté sur une pièce que cet essai vient d'émettre.
  const emises = new Map<string, { contenu: Record<string, unknown>; revision: number; rang: number }>();
  const regler = async (a: Artisan, id: string, amount: number, plus: Record<string, unknown> = {}) => {
    const p = emises.get(a.ent + id);
    if (!p) throw new Error(`${id} n'est pas émise ici`);
    const r = await api('POST', `/entreprises/${a.ent}/dossier-v10`, a.jeton, { changements: [{ collection: 'documents', cle: id, rang: p.rang, revision: p.revision, contenu: { ...p.contenu, payments: [exact({ id: `p-${id}`, date: jour(), amount, method: 'especes', reference: '', ...plus })] } }] });
    if (r.motif) throw new Error(String(r.motif));
  };

  // Un cabinet neuf ; `relie` : le dossier de l'artisan lui est confié, et il l'a accepté (sans la paie, sauf `perimetre`).
  const comptable = async (a: Artisan, relie = true, perimetre?: string[]) => {
    const email = `cabinet-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Sonia Ennour', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const cab = await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' });
    if (relie) {
      const { mandat, motif } = await api('POST', `/entreprises/${a.ent}/mandat`, a.jeton, { codeCabinet: String(cab.code), ...(perimetre ? { perimetre } : {}) });
      if (!mandat) throw new Error(`le mandat est refusé : ${String(motif)}`);
      await api('POST', `/cabinets/${String(cab.id)}/mandats/${String(mandat)}/accepter`, jeton);
    }
    return { jeton, cabinet: String(cab.id), code: String(cab.code) };
  };

  const plusTard = async (p: Page) => {
    await p.waitForTimeout(300);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
  };
  // `garde` : la session gardée sur l'appareil (« mon ordinateur »), qui garde donc aussi une saisie commencée.
  const ouvrir = async (a: Artisan, hash: string, e: Ecran = IPHONE, { sombre = false, garde = false } = {}): Promise<{ cx: BrowserContext; p: Page; erreurs: string[] }> => {
    const cx = await navigateur.newContext({ viewport: { width: e.largeur, height: e.hauteur }, deviceScaleFactor: 1, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: e.doigt, hasTouch: e.doigt, colorScheme: sombre ? 'dark' : 'light' });
    await cx.addInitScript(([j, g]) => { const ou = location.protocol.startsWith('http') ? (g ? localStorage : sessionStorage) : null; if (ou && !ou.getItem('skanfact.jeton')) ou.setItem('skanfact.jeton', String(j)); }, [a.jeton, garde] as const);
    await cx.addInitScript(() => { const x = new URLSearchParams(location.search).get('e'); if (x) sessionStorage.setItem('skanfact.essai_tel_quel', x); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${a.ent}${hash}`);
    await p.locator('#view h1').first().waitFor({ timeout: 30_000 });
    await plusTard(p);
    return { cx, p, erreurs };
  };
  const aller = async (p: Page, hash: string, titre: RegExp) => {
    await p.evaluate((h) => { location.hash = h; }, hash);
    await p.locator('#view h1').filter({ hasText: titre }).first().waitFor({ timeout: 15_000 });
  };
  const fermer = async () => {
    await navigateur.close(); await serveur.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true });
  };
  return { serveur, navigateur, admin, api, artisan, ecrire, societe, emettre, regler, comptable, ouvrir, aller, plusTard, fermer };
}

export const photo = (p: Page, nom: string) => p.screenshot({ path: path.join(PHOTOS, `essai4-${nom}.png`), animations: 'disabled' });
export const boite = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return { haut: r.top, bas: r.bottom, gauche: r.left, droite: r.right, large: r.width, grand: r.height }; });
// Le point que le doigt toucherait au milieu de l'élément est-il à lui (et pas à ce qui le couvre) ?
export const touchable = (l: Locator) => l.evaluate((e) => { const r = e.getBoundingClientRect(); const t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!t && (t === e || e.contains(t)); });
export const immobile = async (l: Locator) => {
  for (let i = 0; i < 40; i++) if (await l.evaluate((el) => new Promise<boolean>((r) => { const y = el.getBoundingClientRect().top; setTimeout(() => r(el.getBoundingClientRect().top === y), 120); }))) return;
};
// Effacer ce qu'une case contient, comme au clavier : tout sélectionner, puis une touche. Pour les cases qui ne se remplissent pas d'avance.
export const taper = async (l: Locator, texte: string) => { await immobile(l); await l.tap(); await l.page().keyboard.type(texte, { delay: 15 }); };
export const choisirClient = async (p: Page, nomClient: string) => {
  await taper(p.locator('#ed-pq-q'), nomClient);
  await immobile(p.locator('#ed-pq-q'));
  await p.locator('#ed-pq-liste [role=option][data-cl]').first().tap();
  await expect.poll(() => p.locator('#ed-pourqui').isHidden(), { timeout: 5_000 }).toBe(true);
};
// « Ajouter une ligne », une ligne libre qui porte ce nom : sa feuille reste ouverte.
export const ligneLibre = async (p: Page, designation: string) => {
  const champ = p.locator('.t-feuille input[type=search]');
  for (let i = 0; i < 5 && !(await champ.count()); i++) { await p.locator('#ed-tel-ajout').tap(); await champ.waitFor({ timeout: 2_000 }).catch(() => undefined); }
  await champ.waitFor({ timeout: 5_000 });
  if (designation) await p.keyboard.type(designation, { delay: 10 });
  await p.locator('.t-feuille [data-tf-libre]').tap();
  await p.locator('.t-feuille [data-tf-ok]').waitFor();
};
