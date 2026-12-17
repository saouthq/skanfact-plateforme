// (1.390.329) Skander, le 17/12/2026 : « on doit pouvoir lire tous les formats, et dans ce cas on convertit nous-mêmes le
// fichier, surtout pour la taille ». L'IA est jouée par un essai, qui garde chaque fichier reçu. Ce que le parcours vérifie :
//   - un dossier avec une photo d'iPhone (HEIC), un scan TIFF, un BMP, un PDF de plus de 10 Mo et une archive ZIP : tout
//     va aux factures d'achat ; l'archive s'ouvre (ses photos rejoignent le dossier, son texte reste de côté) ; une archive
//     protégée et un RAR restent de côté, avec leur raison ;
//   - ce qui part n'est QUE du JPEG ou du PDF, de 10 Mo au plus : le HEIC est devenu un JPEG de sa taille (600 × 800,
//     vraiment lu, pas une image vide), le PDF de 12 Mo un PDF allégé ;
//   - un fichier seul (glissé sur l'achat) et une pièce jointe passent par la même conversion.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { libererMatricule } from '../matricule-libre.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PHOTO = path.join(RACINE, 'tests/donnees/lecture/quincaillerie-photo.jpg');
const FORMATS = path.join(RACINE, 'tests/donnees/formats');
const NOUS = '7654321B/A/M/000';
const DIX_MO = 10 * 1048576;
const FACTURE: ReponseIA = {
  estUneFacture: true, fournisseur: 'Bureau Plus Sfax',
  matricules: [{ valeur: '1390022T/A/M/000', de: 'emetteur' }, { valeur: NOUS, de: 'client' }],
  numero: 'BP-7001', date: '2026-10-05', echeance: null, objet: null, devise: 'TND',
  lignes: [{ designation: 'Ramettes A4', quantite: '11', prixUnitaire: '12.350', remise: null, tauxTva: '19', totalHT: '135.850' }],
  totalHT: '135.850', totalTVA: '25.812', timbre: '1.000', fodec: null, retenue: null, totalTTC: '162.662', netAPayer: '162.662', ou: [], doutes: [],
};

// Une archive ZIP écrite à la main : `deflate` compresse l'entrée, `chiffre` la dit protégée par un mot de passe.
function zip(entrees: { nom: string; donnees: Buffer; deflate?: boolean; chiffre?: boolean }[]): Buffer {
  const locaux: Buffer[] = [], centraux: Buffer[] = [];
  let pos = 0;
  for (const e of entrees) {
    const nom = Buffer.from(e.nom, 'utf8'), corps = e.deflate ? zlib.deflateRawSync(e.donnees) : e.donnees;
    const crc = zlib.crc32(e.donnees), drapeaux = 0x800 | (e.chiffre ? 1 : 0), methode = e.deflate ? 8 : 0;
    const l = Buffer.alloc(30);
    l.writeUInt32LE(0x04034b50, 0); l.writeUInt16LE(20, 4); l.writeUInt16LE(drapeaux, 6); l.writeUInt16LE(methode, 8);
    l.writeUInt32LE(crc, 14); l.writeUInt32LE(corps.length, 18); l.writeUInt32LE(e.donnees.length, 22); l.writeUInt16LE(nom.length, 26);
    const c = Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(drapeaux, 8); c.writeUInt16LE(methode, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(corps.length, 20); c.writeUInt32LE(e.donnees.length, 24); c.writeUInt16LE(nom.length, 28); c.writeUInt32LE(pos, 42);
    locaux.push(l, nom, corps); centraux.push(c, nom);
    pos += 30 + nom.length + corps.length;
  }
  const annuaire = Buffer.concat(centraux), fin = Buffer.alloc(22);
  fin.writeUInt32LE(0x06054b50, 0); fin.writeUInt16LE(entrees.length, 8); fin.writeUInt16LE(entrees.length, 10);
  fin.writeUInt32LE(annuaire.length, 12); fin.writeUInt32LE(pos, 16);
  return Buffer.concat([...locaux, annuaire, fin]);
}

// Un PDF d'une page portant une image NON compressée de 2 100 × 2 000 points : plus de 12 Mo, comme un scan mal réglé.
function grosPdf(): Buffer {
  const l = 2100, h = 2000, px = Buffer.alloc(l * h * 3);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < l; x++) {
      const o = (y * l + x) * 3, encre = y > 200 && y % 60 < 14 && x > 150 && x < 1900 && (x * 7 + y) % 11 < 8;
      const v = encre ? 20 : 250;
      px[o] = v; px[o + 1] = v; px[o + 2] = encre ? 20 : 245;
    }
  }
  const morceaux: Buffer[] = [];
  const positions: number[] = [];
  let taille = 0;
  const ecrire = (b: Buffer | string) => { const x = typeof b === 'string' ? Buffer.from(b, 'latin1') : b; morceaux.push(x); taille += x.length; };
  const objet = (n: number, corps: string) => { positions[n] = taille; ecrire(`${n} 0 obj\n${corps}\nendobj\n`); };
  ecrire('%PDF-1.4\n');
  objet(1, '<< /Type /Catalog /Pages 2 0 R >>');
  objet(2, '<< /Type /Pages /Kids [3 0 R] /Count 1 >>');
  objet(3, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 567] /Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>');
  positions[4] = taille;
  ecrire(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${l} /Height ${h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Length ${px.length} >>\nstream\n`);
  ecrire(px); ecrire('\nendstream\nendobj\n');
  const dessin = 'q 595 0 0 567 0 0 cm /Im0 Do Q';
  objet(5, `<< /Length ${dessin.length} >>\nstream\n${dessin}\nendstream`);
  const xref = taille;
  ecrire(`xref\n0 6\n0000000000 65535 f \n${positions.slice(1, 6).map((o) => `${String(o).padStart(10, '0')} 00000 n \n`).join('')}`);
  ecrire(`trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return Buffer.concat(morceaux);
}

// La taille d'un JPEG, lue dans son en-tête (SOF).
function tailleJpeg(b: Buffer): [number, number] | null {
  for (let i = 2; i < b.length - 9;) {
    if (b[i] !== 0xff) return null;
    const m = b[i + 1] ?? 0;
    if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + b.readUInt16BE(i + 2);
  }
  return null;
}
const estJpeg = (b: Buffer) => b[0] === 0xff && b[1] === 0xd8;
const estPdf = (b: Buffer) => b.subarray(0, 5).toString('latin1') === '%PDF-';

describe('tous les formats, convertis par SkanFact', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-formats-'));
  const envois: Buffer[] = [];
  const ia: AppelIA = async ({ fichier }) => {
    envois.push(fichier);
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(FACTURE) }] };
  };
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_LECTURE_FOND_MS: '200' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia });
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
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();

  async function nadia() {
    const email = `nadia-formats-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Atelier Nadia' })).corps.id);
    type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    await libererMatricule(inject('pgAdmin'), NOUS);
    const ok = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Atelier Nadia', matricule: NOUS } },
      { collection: 'suppliers', cle: 'bureau', rang: 0, revision: null, contenu: { id: 'bureau', name: 'Bureau Plus Sfax', matricule: '1390022T/A/M/000' } },
    ] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);
    return { jeton, ent };
  }
  async function ouvrir(jeton: string, ent: string) {
    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achats`);
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    await plusTard(p);
    return { p, erreurs, fermer: () => cn.close() };
  }

  it('un dossier de photos d\'iPhone, de scans TIFF, d\'un gros PDF et d\'archives : tout part en JPEG ou en PDF de 10 Mo au plus', async () => {
    const { jeton, ent } = await nadia();
    const racine = fs.mkdtempSync(path.join(os.tmpdir(), 'formats-'));
    const base = path.join(racine, 'factures-2026');
    const ecrire = (rel: string, contenu: Buffer | string) => { const f = path.join(base, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, contenu); };
    const photo = fs.readFileSync(PHOTO);
    ecrire('iphone/facture-iphone.heic', fs.readFileSync(path.join(FORMATS, 'facture-iphone.heic')));
    ecrire('scans/scan-facture.tif', fs.readFileSync(path.join(FORMATS, 'scan-facture.tif')));
    ecrire('facture.bmp', fs.readFileSync(path.join(FORMATS, 'facture.bmp')));
    const gros = grosPdf();
    expect(gros.length).toBeGreaterThan(12 * 1048576);
    ecrire('gros scan.pdf', gros);
    ecrire('envoi WhatsApp.zip', zip([
      { nom: 'WhatsApp/IMG-0001.jpg', donnees: photo },
      { nom: 'WhatsApp/IMG-0002.jpg', donnees: Buffer.concat([photo, Buffer.from('DEUXIEME', 'latin1')]), deflate: true },
      { nom: 'WhatsApp/mot.txt', donnees: Buffer.from('Bonjour, voici les factures.'), deflate: true },
    ]));
    ecrire('protegee.zip', zip([{ nom: 'secret.jpg', donnees: photo, chiffre: true }]));
    ecrire('vieux.rar', Buffer.from('Rar!\x1a\x07\x00', 'latin1'));

    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    await p.locator('#import-dossier').click();
    const choisir = p.locator('#modal-root .modal').filter({ hasText: 'Importer un dossier entier' });
    await expect.poll(() => choisir.isVisible(), { timeout: 10_000 }).toBe(true);
    const choix = p.waitForEvent('filechooser');
    await choisir.locator('#dos-choisir').click();
    await (await choix).setFiles(base);

    const plan = p.locator('#modal-root .modal').filter({ hasText: 'Voici ce que j\'ai trouvé dans « factures-2026 »' });
    await expect.poll(() => plan.isVisible(), { timeout: 20_000 }).toBe(true);
    expect(envois).toHaveLength(0);
    const texte = net(await plan.innerText());
    // Le HEIC, le TIFF, le BMP, le gros PDF et les deux photos de l'archive.
    expect(texte).toContain('Factures d\'achat 6');
    expect(texte).toContain('5 photos et 1 PDF');
    expect(texte).toContain('Laissés de côté 3');
    await plan.locator('li.dos-cote details summary').click();
    const cotes = net(await plan.locator('li.dos-cote').innerText());
    expect(cotes).toContain('factures-2026/envoi WhatsApp.zip/WhatsApp/mot.txt — texte');
    expect(cotes).toContain('factures-2026/protegee.zip — archive qui ne s\'ouvre pas : l\'archive est protégée par un mot de passe');
    expect(cotes).toContain('factures-2026/vieux.rar — archive RAR, 7z ou TAR');
    await p.screenshot({ path: path.join(PHOTOS, 'formats-1-plan.png') });
    expect(await plan.locator('#dos-go').innerText()).toBe('Importer 6 factures');
    await plan.locator('#dos-go').click();

    const suivi = p.locator('#modal-root .modal').filter({ hasText: 'Import du dossier « factures-2026 »' });
    await expect.poll(() => suivi.isVisible(), { timeout: 10_000 }).toBe(true);
    await expect.poll(() => envois.length, { timeout: 120_000 }).toBe(6);
    // Rien que du JPEG et du PDF, de 10 Mo au plus.
    expect(envois.map((b) => (estJpeg(b) ? 'jpeg' : estPdf(b) ? 'pdf' : 'autre')).sort()).toEqual(['jpeg', 'jpeg', 'jpeg', 'jpeg', 'jpeg', 'pdf']);
    for (const b of envois) expect(b.length).toBeLessThanOrEqual(DIX_MO);
    // Le PDF refait : allégé, et toujours un PDF d'une page.
    const pdf = envois.find(estPdf) as Buffer;
    expect(pdf.length).toBeLessThan(gros.length / 4);
    expect(pdf.toString('latin1')).toContain('/Count 1');
    // Le HEIC et le TIFF (600 × 800) sont devenus des JPEG de leur taille, et le BMP (160 × 200) aussi.
    const tailles = envois.filter(estJpeg).map((b) => (tailleJpeg(b) ?? []).join('×'));
    expect(tailles.filter((t) => t === '600×800')).toHaveLength(2);
    expect(tailles).toContain('160×200');
    await expect.poll(async () => net(await suivi.innerText()), { timeout: 60_000 }).toContain('Toutes lues.');
    await p.screenshot({ path: path.join(PHOTOS, 'formats-2-suivi.png') });
    expect(erreurs).toEqual([]);
    await fermer();
    fs.rmSync(racine, { recursive: true, force: true });
  }, 300_000);

  it('un HEIC glissé sur un achat, un TIFF en pièce jointe : convertis avant de partir', async () => {
    const { jeton, ent } = await nadia();
    const { p, erreurs, fermer } = await ouvrir(jeton, ent);
    const heic = fs.readFileSync(path.join(FORMATS, 'facture-iphone.heic')).toString('base64');
    const tif = fs.readFileSync(path.join(FORMATS, 'scan-facture.tif')).toString('base64');
    const avant = envois.length;
    const r = await p.evaluate(async ({ heic, tif }) => {
      type Pont = { ocrGlisse: (f: File) => { path: string }; ocrRead: (c: string, o: object) => Promise<unknown>; fichierALire: (c: string) => File;
        attachPath: (id: null, c: string) => Promise<{ name: string }>; addAttachments: (id: null, f: File[]) => Promise<{ name: string }[]> };
      const S = (window as unknown as { skanfact: Pont }).skanfact;
      const fichier = (b64: string, nom: string) => new File([Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))], nom, { type: '' });
      const g = S.ocrGlisse(fichier(heic, 'facture-iphone.heic'));
      await S.ocrRead(g.path, { ia: true });
      const lu = S.fichierALire(g.path);
      const jointe = await S.attachPath(null, g.path);
      const pj = await S.addAttachments(null, [fichier(tif, 'scan-facture.tif')]);
      return { lu: [lu.name, lu.type], jointe: jointe.name, pj: pj.map((x) => x.name) };
    }, { heic, tif });
    expect(r.lu).toEqual(['facture-iphone.jpg', 'image/jpeg']);
    expect(r.jointe).toBe('facture-iphone.jpg');
    expect(r.pj).toEqual(['scan-facture.jpg']);
    expect(envois.length).toBe(avant + 1);
    const lu = envois[envois.length - 1] as Buffer;
    expect(estJpeg(lu)).toBe(true);
    expect(tailleJpeg(lu)).toEqual([600, 800]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);
});
