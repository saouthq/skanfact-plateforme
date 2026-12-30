// (1.390.295) « Importer avec l'IA », à la souris (Skander, 15/12/2026 : « il veut donner un Excel, et c'est lui qui
// s'occupe de tout »). L'IA est jouée par un essai : aucun appel réel ne part. Ce que le parcours vérifie, écran ET données :
//   - la question se pose avant l'envoi, et dit ce qui part (le fichier entier, hors de Tunisie) ;
//   - la relecture montre chaque ligne et ce qu'elle deviendra : nouvelle (cochée), déjà saisie (grisée, jamais importée),
//     à vérifier (non cochée, avec sa raison) ; le total se compare à celui que le fichier porte lui-même ;
//   - « Importer » écrit seulement les lignes cochées, crée les fournisseurs neufs une fois, règle les achats payés depuis
//     le compte choisi ; « Annuler » retire tout ce qui vient d'entrer.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelImport, PlanIA } from '../../serveur/achats/import-ia.ts';
import type { AppelIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { zip } from '../classeur.ts';
import { libererMatricule } from '../matricule-libre.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const NOUS = '7654321B/A/M/000';
const PHOTOS = path.join(RACINE, 'dist/photos');
const t = (ref: string, v: string) => `<c r="${ref}" t="inlineStr"><is><t>${v}</t></is></c>`;
const n = (ref: string, v: string, s = 0) => `<c r="${ref}"${s ? ` s="${s}"` : ''}><v>${v}</v></c>`;
// Le registre d'Amira : un achat de Ste Global (sa TVA calculée diffère de deux millimes), l'avoir du Glaçon déjà saisi,
// SKA (son TTC ne se recompte pas), Fontana (juste) ; une ligne « Total » en formule.
const REGISTRE = zip({
  'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Achats 2026" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/styles.xml': '<styleSheet><cellXfs count="2"><xf numFmtId="0"/><xf numFmtId="14"/></cellXfs></styleSheet>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData>
    <row r="1">${t('A1', 'Date')}${t('B1', 'Fournisseur')}${t('C1', 'N°')}${t('D1', 'HT')}${t('E1', 'TVA')}${t('F1', 'TTC')}${t('G1', 'Payé')}</row>
    <row r="2">${n('A2', '46296', 1)}${t('B2', 'STE GLOBAL QUINCAILLERIE')}${t('C2', 'FA-881')}${n('D2', '225.02')}${n('E2', '42.756')}${n('F2', '267.776')}${t('G2', 'oui')}</row>
    <row r="3">${n('A3', '46299', 1)}${t('B3', 'LE GLACON')}${t('C3', 'AV-12')}${n('D3', '-100')}${n('E3', '-19')}${n('F3', '-119')}${t('G3', 'non')}</row>
    <row r="4">${n('A4', '46300', 1)}${t('B4', 'SKA DISTRIBUTION')}${t('C4', '559')}${n('D4', '55.67')}${n('E4', '3.897')}${n('F4', '60.567')}${t('G4', '12/10/2026')}</row>
    <row r="5">${t('A5', '05/10/2026')}${t('B5', 'FONTANA EVENTS')}${t('C5', 'F 2026/77')}${t('D5', '9 379,890')}${t('E5', '1 782,179')}${t('F5', '11 162,069')}</row>
    <row r="7">${t('B7', 'Total')}<c r="F7"><f>SUM(F2:F5)</f><v>11371.412</v></c></row>
  </sheetData></worksheet>`,
});
const LISTE = zip({
  'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Achats 2026" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${t('A1', 'Mes fournisseurs')}</row>
    <row r="3">${t('A3', 'Raison sociale')}${t('B3', 'Matricule fiscal')}</row>
    <row r="4">${t('A4', 'Kamel Matériaux')}${t('B4', '1234567A/M/000')}</row><row r="5">${t('A5', 'Sfax Peinture')}</row></sheetData></worksheet>`,
});
// (1.390.298) Ses factures de vente d'avant SkanFact.
const VENTES = zip({
  'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="Ventes 2025" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${t('A1', 'Client')}${t('B1', 'Facture')}${t('C1', 'Date')}${t('D1', 'TTC')}</row>
    <row r="2">${t('A2', 'Café du Port')}${t('B2', 'F-2025-120')}${t('C2', '20/12/2025')}${t('D2', '1 191,000')}</row>
    <row r="3">${t('A3', 'Café du Port')}${t('B3', 'F-2025-121')}${t('C3', '28/12/2025')}${t('D3', '500,000')}</row></sheetData></worksheet>`,
});
// (1.390.317) Un registre du trimestre passé, sans colonne « payé » (l'essai réel du 16/12/2026 sur dev).
const PASSE = zip({
  'xl/workbook.xml': '<workbook xmlns:r="r"><sheets><sheet name="T1" sheetId="1" r:id="rId1"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/worksheets/sheet1.xml': `<worksheet><sheetData><row r="1">${t('A1', 'Registre sans payé')}</row>
    <row r="2">${t('A2', 'Date')}${t('B2', 'Fournisseur')}${t('C2', 'N°')}${t('D2', 'TTC')}${t('E2', 'HT')}${t('F2', 'TVA')}</row>
    <row r="3">${t('A3', '16/01/2026')}${t('B3', 'STEG')}${t('C3', '884512')}${t('D3', '371,756')}${t('E3', '312,400')}${t('F3', '59,356')}</row>
    <row r="4">${t('A4', '09/03/2026')}${t('B4', 'SONEDE')}${t('C4', 'E-77120')}${t('D4', '52,122')}${t('E4', '48,712')}${t('F4', '3,410')}</row></sheetData></worksheet>`,
});
const PLAN_PASSE: PlanIA = { nature: 'achats', vu: 'un registre de 2 achats du 1er trimestre 2026', caseDuTotal: '', remarques: [],
  onglets: [{ nom: 'T1', premiereLigne: 3, derniereLigne: 4, lignesExclues: [], colonnes: { date: 'A', fournisseur: 'B', matricule: '', numero: 'C', objet: '', ht: 'E', tva: 'F', timbre: '', ttc: 'D', paye: '', echeance: '' } }] };
const PLAN: PlanIA = { nature: 'achats', vu: 'un registre de 4 achats d\'octobre 2026', caseDuTotal: 'Achats 2026!F7', remarques: [],
  onglets: [{ nom: 'Achats 2026', premiereLigne: 2, derniereLigne: 5, lignesExclues: [], colonnes: { date: 'A', fournisseur: 'B', matricule: '', numero: 'C', objet: '', ht: 'D', tva: 'E', timbre: '', ttc: 'F', paye: 'G', echeance: '' } }] };

describe('importer des achats avec l\'IA, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-import-ia-'));
  const fichier = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'registre-')), 'registre-octobre.xlsx');
  const envois: string[] = [];
  // (1.390.297) Une liste de fournisseurs (sa ligne de titres sous un titre de page) : l'IA la reconnaît comme telle.
  const PLAN_FOURNISSEURS: PlanIA = { nature: 'fournisseurs', vu: 'une liste de 2 fournisseurs', caseDuTotal: '', remarques: [],
    onglets: [{ nom: 'Achats 2026', premiereLigne: 4, derniereLigne: 5, lignesExclues: [], colonnes: { date: '', fournisseur: 'A', matricule: 'B', numero: '', objet: '', ht: '', tva: '', timbre: '', ttc: '', paye: '', echeance: '' } }] };
  const PLAN_VENTES: PlanIA = { nature: 'ventes', vu: 'les ventes de décembre 2025', caseDuTotal: '', remarques: [],
    onglets: [{ nom: 'Ventes 2025', premiereLigne: 2, derniereLigne: 3, lignesExclues: [], colonnes: { date: 'C', fournisseur: 'A', matricule: '', numero: 'B', objet: '', ht: '', tva: '', timbre: '', ttc: 'D', paye: '', echeance: '' } }] };
  const importIA: AppelImport = async (r) => {
    const vu = JSON.stringify(r.contenu);
    envois.push(vu);
    const plan = vu.includes('Registre sans payé') ? PLAN_PASSE : vu.includes('Raison sociale') ? PLAN_FOURNISSEURS : vu.includes('Ventes 2025') ? PLAN_VENTES : PLAN;
    return { stop_reason: 'end_turn', modele: 'claude-opus-5-5', content: [{ type: 'text', text: JSON.stringify(plan) }] };
  };
  const ia: AppelIA = async () => ({ stop_reason: 'end_turn', content: [] });
  beforeAll(async () => {
    await admin.connect();
    fs.writeFileSync(fichier, REGISTRE);
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia, importIA });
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
  const net = (x: string) => x.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };

  it('Amira importe son registre Excel : elle relit, coche, importe ; le fournisseur neuf naît une fois ; « Annuler » retire tout', async () => {
    const email = `amira-import-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Amira', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const c = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: c.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Quincaillerie Amira' })).corps.id);
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    await libererMatricule(inject('pgAdmin'), NOUS);
    const ok = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Quincaillerie Amira', matricule: NOUS } },
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: { '~n': '5000' }, openingDate: '2026-01-01', isDefault: true } },
      { collection: 'suppliers', cle: 'glacon', rang: 0, revision: null, contenu: { id: 'glacon', name: 'Le Glacon', matricule: '' } },
      { collection: 'purchases', cle: 'av12', rang: 0, revision: null, contenu: { id: 'av12', kind: 'avoir', supplierId: 'glacon', number: 'AV-12', date: '2026-10-04', lines: [{ label: 'Retour', qty: 1, unitPrice: { '~n': '100' }, vatRate: 19, destination: 'charge', deductible: true }], payments: [], fees: 0, currency: 'TND' } },
    ] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achats`);
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    await plusTard(p);

    // La question, avant l'envoi : ce qui part, et où.
    const choix = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choix).setFiles(fichier);
    const question = p.locator('#modal-root .modal').filter({ hasText: 'Importer « registre-octobre.xlsx » avec l\'IA ?' });
    await expect.poll(() => question.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await question.innerText())).toContain('Le fichier part en entier chez l\'IA de Claude (Anthropic), hors de Tunisie, avec ce qu\'il contient : les noms de tes fournisseurs ou de tes clients, les montants.');
    expect(envois).toHaveLength(0);
    await question.getByRole('button', { name: 'Importer avec l\'IA' }).click();

    // La relecture : quatre lignes, chacune avec ce qu'elle deviendra ; le total du fichier retrouvé.
    const relecture = p.locator('#modal-root .modal').filter({ has: p.locator('#imp-ia-lignes') });
    await expect.poll(() => relecture.isVisible(), { timeout: 20_000 }).toBe(true);
    expect(envois).toHaveLength(1);
    expect(net(await relecture.locator('h2').innerText())).toBe('Importer 4 achats de « registre-octobre.xlsx »');
    expect(net(await relecture.locator('#imp-ia-controle').innerText())).toMatch(/^4 lignes, 11 371,412 (DT|TND) TTC : c'est le total que ton fichier porte lui-même \(Achats 2026!F7\)\.$/);
    expect(net(await relecture.locator('#imp-ia-neufs').innerText())).toBe('3 fournisseurs seront créés : STE GLOBAL QUINCAILLERIE, SKA DISTRIBUTION, FONTANA EVENTS.');
    const etat = async (i: number) => net(await relecture.locator(`tr[data-i="${i}"] td`).last().innerText());
    expect(await etat(0)).toBe('À vérifier à 19 %, la TVA fait 42,754 ; le fichier dit 42,756');
    expect(await etat(1)).toBe('Déjà saisi');
    expect(await etat(2)).toMatch(/^À vérifier le TTC \(60,567\) n'est pas hors taxes \+ TVA \(59,567\)/);
    expect(await etat(3)).toBe('Nouveau');
    expect(await relecture.locator('[data-imp="1"]').isDisabled()).toBe(true);
    expect(await relecture.locator('[data-imp]:checked').count()).toBe(1);
    await p.screenshot({ path: path.join(PHOTOS, 'import-achats-ia-relecture.png') });
    // Amira vérifie la TVA de Ste Global sur sa facture et coche la ligne ; les achats payés se règlent depuis la BIAT.
    await relecture.locator('[data-imp="0"]').check();
    await expect.poll(() => relecture.locator('#imp-ia-go').innerText()).toBe('Importer 2 achats');
    await relecture.locator('#imp-ia-compte').selectOption('biat');
    await relecture.locator('#imp-ia-go').click();
    await expect.poll(async () => net((await p.locator('#toast').textContent()) ?? '')).toContain('2 achats importés, 2 fournisseurs créés.');

    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'purchases').length, { timeout: 15_000 }).toBe(3);
    const achats = (await objets()).filter((o) => o.collection === 'purchases' && o.cle !== 'av12').map((o) => o.contenu);
    const fournisseurs = (await objets()).filter((o) => o.collection === 'suppliers').map((o) => o.contenu);
    expect(fournisseurs.map((s) => s.name).sort()).toEqual(['FONTANA EVENTS', 'Le Glacon', 'STE GLOBAL QUINCAILLERIE']);
    const global = achats.find((a) => a.number === 'FA-881') as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(global.supplierId).toBe(fournisseurs.find((s) => s.name === 'STE GLOBAL QUINCAILLERIE')?.id);
    expect(global.payments.map((r: Record<string, unknown>) => [r.date, r.accountId, r.method])).toEqual([['2026-10-01', 'biat', 'virement']]);
    expect((achats.find((a) => a.number === 'F 2026/77') as Record<string, any>).payments).toEqual([]); // eslint-disable-line @typescript-eslint/no-explicit-any
    await p.screenshot({ path: path.join(PHOTOS, 'import-achats-ia-importes.png') });

    // « Annuler » : les deux achats et les deux fournisseurs qui venaient de naître s'en vont.
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'purchases').map((o) => o.cle), { timeout: 15_000 }).toEqual(['av12']);
    expect((await objets()).filter((o) => o.collection === 'suppliers').map((o) => o.contenu.name)).toEqual(['Le Glacon']);

    // (1.390.297) Ses fournisseurs : un fichier au titre de page au-dessus des colonnes. Depuis l'import de la page, « L'IA le
    // lit » ; la fenêtre de l'import se rouvre remplie des seules lignes de la liste, et elle importe comme un collage.
    const liste = path.join(path.dirname(fichier), 'fournisseurs.xlsx');
    fs.writeFileSync(liste, LISTE);
    await p.evaluate(() => { location.hash = '#/fournisseurs'; });
    await p.locator('#imp-fournisseurs').click();
    const choixListe = p.waitForEvent('filechooser');
    await p.locator('#imp-ia').click();
    await (await choixListe).setFiles(liste);
    await p.locator('#modal-root .modal').filter({ hasText: 'Importer « fournisseurs.xlsx » avec l\'IA ?' }).getByRole('button', { name: 'Importer avec l\'IA' }).click();
    const champ = p.locator('#imp-texte');
    await expect.poll(() => champ.inputValue().catch(() => ''), { timeout: 20_000 }).toBe('Raison sociale;Matricule fiscal\nKamel Matériaux;1234567A/M/000\nSfax Peinture;');
    await expect.poll(async () => net(await p.locator('#imp-ok').innerText())).toMatch(/2/);
    await p.screenshot({ path: path.join(PHOTOS, 'import-achats-ia-fournisseurs.png') });
    await p.locator('#imp-ok').click();
    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'suppliers').map((o) => o.contenu.name).sort(), { timeout: 15_000 })
      .toEqual(['Kamel Matériaux', 'Le Glacon', 'Sfax Peinture']);

    // (1.390.298) Ses ventes de décembre 2025, d'avant SkanFact : à part, ni TVA ni journal ; dans la fiche du client.
    const ventesF = path.join(path.dirname(fichier), 'ventes-2025.xlsx');
    fs.writeFileSync(ventesF, VENTES);
    await p.evaluate(() => { location.hash = '#/achats'; });
    const choixV = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choixV).setFiles(ventesF);
    await p.locator('#modal-root .modal').filter({ hasText: 'Importer « ventes-2025.xlsx » avec l\'IA ?' }).getByRole('button', { name: 'Importer avec l\'IA' }).click();
    const relV = p.locator('#modal-root .modal').filter({ has: p.locator('#iva-lignes') });
    await expect.poll(() => relV.isVisible(), { timeout: 20_000 }).toBe(true);
    expect(net(await relV.locator('h2').innerText())).toBe('Importer 2 factures d\'avant SkanFact de « ventes-2025.xlsx »');
    expect(net(await relV.locator('#iva-regle').innerText())).toContain('Elles gardent leur numéro, et ne comptent ni dans ta TVA ni dans ton journal des ventes');
    // Le fichier ne dit pas lesquelles sont payées : Amira dit que la seconde… toutes restent à encaisser.
    await relV.locator('#iva-payees').selectOption('non');
    await expect.poll(async () => net(await relV.locator('#iva-lignes tbody tr').first().innerText())).toContain('reste 1 191,000');
    await p.screenshot({ path: path.join(PHOTOS, 'import-ventes-avant-relecture.png') });
    await relV.locator('#iva-go').click();
    await expect.poll(async () => net((await p.locator('#toast').textContent()) ?? '')).toContain('2 factures d\'avant SkanFact importées, 1 client créé.');
    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'ventesAvant').length, { timeout: 15_000 }).toBe(2);
    expect((await objets()).filter((o) => o.collection === 'documents')).toEqual([]);
    const port = (await objets()).find((o) => o.collection === 'clients' && o.contenu.name === 'Café du Port');
    await p.evaluate((id) => { location.hash = `#/client/${id}`; }, String(port?.cle));
    await p.locator('.cf-onglets [data-onglet="avant"]').click();
    await expect.poll(async () => net(await p.locator('#cf-avant-t').innerText().catch(() => ''))).toMatch(/^2 factures d'avant SkanFact · 1 691,000 (DT|TND) · 1 691,000 (DT|TND) restent à encaisser$/);
    await p.screenshot({ path: path.join(PHOTOS, 'import-ventes-avant-fiche.png') });

    // (1.390.317) Le registre du trimestre passé ne dit pas ce qui est payé : sans un mot, tout irait « à payer ».
    // Amira dit « ils sont tous payés, depuis BIAT » : chacun se règle à la date de sa pièce.
    const passe = path.join(path.dirname(fichier), 'registre-T1.xlsx');
    fs.writeFileSync(passe, PASSE);
    await p.evaluate(() => { location.hash = '#/achats'; });
    const choixP = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choixP).setFiles(passe);
    await p.locator('#modal-root .modal').filter({ hasText: 'Importer « registre-T1.xlsx » avec l\'IA ?' }).getByRole('button', { name: 'Importer avec l\'IA' }).click();
    const relP = p.locator('#modal-root .modal').filter({ has: p.locator('#imp-ia-lignes') });
    await expect.poll(() => relP.isVisible(), { timeout: 20_000 }).toBe(true);
    expect(await relP.locator('#imp-ia-compte').count()).toBe(0);
    expect(net(await relP.locator('#imp-ia-payes-l').innerText())).toMatch(/^Ton fichier ne dit pas lesquels sont payés/);
    expect(await relP.locator('#imp-ia-payes').inputValue()).toBe('');
    await relP.locator('#imp-ia-payes').selectOption('biat');
    await p.screenshot({ path: path.join(PHOTOS, 'import-achats-ia-tous-payes.png') });
    await relP.locator('#imp-ia-go').click();
    await expect.poll(async () => net((await p.locator('#toast').textContent()) ?? '')).toContain('2 achats importés, 2 fournisseurs créés.');
    await expect.poll(async () => (await objets()).filter((o) => o.collection === 'purchases' && ['884512', 'E-77120'].includes(String(o.contenu.number))).length, { timeout: 15_000 }).toBe(2);
    const reglements = (await objets()).filter((o) => ['884512', 'E-77120'].includes(String(o.contenu.number)))
      .map((o) => (o.contenu.payments as Record<string, unknown>[]).map((r) => [r.date, r.accountId])).sort();
    expect(reglements).toEqual([[['2026-01-16', 'biat']], [['2026-03-09', 'biat']]]);
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 180_000);
});
