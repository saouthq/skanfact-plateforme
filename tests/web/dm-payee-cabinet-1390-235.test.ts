// (1.390.235, essai A du 12/07/2028) Chez Électro Nour Sud, qui fait sa paie elle-même, la déclaration de juin que le cabinet
// avait déposée ET payée le 03/07 se proposait encore « Marquer déposée et payée… » : la Paie ne lisait le dépôt du cabinet
// que si la paie lui était confiée, et ne lisait jamais son paiement.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la déclaration du mois déposée et payée par le cabinet, chez une gérante qui fait sa paie (1.390.235)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-dm-payee-1390235-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  // Ce que le point de contact envoie : un nombre non entier en texte exact (web/public/plateforme/pont.js).
  const encoder = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
    : Array.isArray(v) ? v.map(encoder) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, encoder(x)])) : v);
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  const page = async (jeton: string, erreurs: string[]) => {
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    return p;
  };

  const plusTard = async (p: import('playwright-core').Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const espace = (x: string) => x.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();
  const MOIS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];

  it('la ligne, le panneau, la pastille et l\'étape disent « payée par ton cabinet », sans geste « Marquer déposée et payée »', async () => {
    const [aa, mm] = aujourdhui.slice(0, 7).split('-').map(Number) as [number, number];
    const y = mm === 1 ? aa - 1 : aa, m = mm === 1 ? 12 : mm - 1, ym = `${y}-${String(m).padStart(2, '0')}`;
    const fr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
    const tot = Number(aujourdhui.slice(8, 10)) >= 3;
    const deposeLe = tot ? `${aujourdhui.slice(0, 8)}01` : `${ym}-27`, payeLe = tot ? `${aujourdhui.slice(0, 8)}02` : `${ym}-28`;
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Ben Salah Expertise' })).corps;
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Électro Wafa SARL' })).corps.id);
    // La mission ne confie PAS la paie : Amira fait ses bulletins ; le cabinet dépose la déclaration du mois (TVA et salaires).
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: y, ouverture: [] })).statut).toBe(201);
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Amira Trabelsi', address: 'Avenue Habib Bourguiba\n3000 Sfax' } }] })).statut).toBe(200);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sami = { id: 's1', name: 'Sami Gharbi', grossSalary: 1234.5, hireDate: `${ym}-01`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };
    const saisie = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bul = { id: 'b-s1', employeeId: 's1', year: y, month: m, ...saisie, computed: ecran.computePayslip(sami, saisie, ecran.baremesPaie({})), paidDate: aujourdhui, remisLe: aujourdhui, accountId: '', method: 'especes', reference: '', issuedAt: aujourdhui };
    const client = async (changements: { collection: string; cle: string; contenu: unknown }[]) => (await api('POST', `/entreprises/${ent}/dossier-v10`, patron,
      { changements: changements.map((c) => ({ ...c, rang: null, revision: null, contenu: encoder(c.contenu) })) })).statut;
    expect(await client([{ collection: 'employees', cle: 's1', contenu: sami }])).toBe(200);
    expect(await client([{ collection: 'payslips', cle: 'b-s1', contenu: bul }])).toBe(200);
    expect((await api('PUT', `/entreprises/${ent}/compta/declarations/${ym}`, associe, { cases: { aDecaisser: '605,262' } })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${ym}/pointer`, associe, { quoi: 'deposee', le: deposeLe })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${ym}/pointer`, associe, { quoi: 'payee', le: payeLe })).statut).toBeLessThan(300);

    const erreurs: string[] = [];
    const p = await page(patron, erreurs);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/paie`);
    await p.locator('#p-tabs').waitFor({ timeout: 20_000 });
    await plusTard(p);
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    if (y !== aa) await p.locator('#p-an-prec').click(); // (1.390.480) en janvier, décembre est dans la bande de l'année d'avant
    await p.locator(`#p-mois [data-p-mois="${m}"]`).click();
    await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
    await p.locator('#dc-verses').waitFor({ timeout: 15_000 });
    // (1.390.480) Sa ligne se reconnaît à son mois, jamais à son rang : en janvier, la CNSS du trimestre fini, avant le 15, passe devant.
    const ligne = p.locator('#dc-verses li').filter({ hasText: new RegExp(`Déclaration d(e |')${MOIS[m - 1]}`) }).first();
    await expect.poll(async () => espace(await ligne.innerText()), { timeout: 15_000 }).toContain(`déposée le ${fr(deposeLe)} et payée par ton cabinet`);
    expect(espace(await ligne.innerText())).toContain(`payée le ${fr(payeLe)}`);
    expect(await ligne.getByRole('button', { name: /^Marquer/ }).count()).toBe(0); // (1.390.465) « Voir » ouvre la déclaration ; rien n'est à noter
    expect(espace(await p.locator('#dm-depot').innerText())).toBe(`déposée le ${fr(deposeLe)} et payée le ${fr(payeLe)} par ton cabinet`);
    expect(await p.locator('#dm-file').count()).toBe(0);
    // (1.390.480) Le panneau de la déclaration du mois, pas toute la page : en janvier, la CNSS du trimestre fini porte ce geste, et c'est le sien.
    expect(espace(await p.locator('#dm-panneau').innerText())).not.toContain('Marquer déposée et payée');
    expect(espace(await p.locator(`#p-mois [data-p-mois="${m}"] small`).innerText())).toBe('déclarée');
    expect(espace(await p.locator('#p-sous .pa-etape[data-sous="declarations"]').innerText())).toContain(`la retenue déposée et payée le ${fr(payeLe)} par ton cabinet`);
    // (1.390.284, essai A de nov. 2028 à janv. 2029) L'accueil ne réannonce pas l'échéance de cette déclaration (le 28 de ce mois).
    // L'accueil annonce ce qui vient, le plus proche d'abord : passé le 28, l'échéance de ce mois n'y est plus ; en janvier, en avril, en juillet et en octobre, la CNSS du
    // 15 passe avant elle. L'essai ne verrait rien (sa preuve est restée muette un 29 décembre) : on le lit toujours le 20 (1.390.480).
    const le20 = new Date(`${aujourdhui.slice(0, 8)}20T09:00:00Z`);
    await p.context().clock.setFixedTime(le20);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    await p.locator('#a-bonjour').waitFor({ timeout: 20_000 });
    // Elle y porte son mois depuis la 1.390.470 : « Déclaration de novembre le 28/12/2026 ».
    const echeance = new RegExp(`Déclaration d(e |')\\S+( \\d{4})? le 28/${aujourdhui.slice(5, 7)}/${aujourdhui.slice(0, 4)}`);
    expect(`Déclaration d'octobre le 28/${aujourdhui.slice(5, 7)}/${aujourdhui.slice(0, 4)}`).toMatch(echeance);
    await expect.poll(async () => espace(await p.locator('#view').innerText()), { timeout: 15_000 }).not.toMatch(echeance);
    await p.waitForTimeout(1500);
    expect(espace(await p.locator('#view').innerText())).not.toMatch(echeance);
    // (1.390.393, relecture avant la mise en ligne) Et quand l'accueil est la PREMIÈRE page ouverte, avec un compte en banque :
    // la prévision lit alors les livres du cabinet avant les échéances, et sa réponse ne redessinait que la Trésorerie. La
    // déclaration déposée et payée restait annoncée tant qu'on ne changeait pas de page. Les livres attendent ici que l'accueil
    // se soit dessiné sans eux, et qu'il l'ait annoncée : c'est cette ligne que leur réponse doit retirer.
    expect(await client([{ collection: 'accounts', cle: 'biat', contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: 8000.5, openingDate: `${ym}-01`, isDefault: true, statementBalance: '' } }])).toBe(200);
    const q = await page(patron, erreurs);
    await q.context().clock.setFixedTime(le20);
    let livresLus = 0, laisser = () => {};
    const dessine = new Promise<void>((ok) => { laisser = ok; });
    await q.route(/\/compta\/declarations\?annee=/, async (r) => { await dessine; await r.continue(); livresLus += 1; });
    await q.goto(`${serveur.adresse}/v10/?e=${ent}#/`);
    await q.locator('#a-bonjour').waitFor({ timeout: 20_000 });
    await expect.poll(async () => espace(await q.locator('#view').innerText()), { timeout: 10_000 }).toMatch(echeance);
    laisser();
    await expect.poll(() => livresLus, { timeout: 15_000 }).toBeGreaterThan(0);
    await expect.poll(async () => espace(await q.locator('#view').innerText()), { timeout: 10_000 }).not.toMatch(echeance);
    expect(erreurs).toEqual([]);
  }, 240_000);

  // (1.390.253, essai A de janvier 2029) En JANVIER : la déclaration de décembre vit dans le livre de l'an passé, celle de
  // janvier dans celui de l'année. Une seule lecture était gardée ; chaque demande effaçait celle de l'autre année, et
  // décembre, déposée et payée par le cabinet, restait « Marquer déposée et payée… » chez la gérante.
  it('en janvier, la déclaration de décembre déposée et payée par le cabinet se lit (le livre de l\'an passé)', async () => {
    const aujourdhui = '2026-01-10';
    const y = 2025, m = 12, ym = '2025-12';
    const fr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;
    const deposeLe = '2026-01-05', payeLe = '2026-01-06';
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Ben Salah Expertise' })).corps;
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Électro Wafa SARL' })).corps.id);
    // La mission ne confie PAS la paie : Amira fait ses bulletins ; le cabinet dépose la déclaration du mois (TVA et salaires).
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: y, ouverture: [] })).statut).toBe(201);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, patron)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const fiche = objets.find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, patron, { changements: [{ collection: '_racine', cle: 'company', rang: null,
      revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, managerName: 'Amira Trabelsi', address: 'Avenue Habib Bourguiba\n3000 Sfax' } }] })).statut).toBe(200);
    const ecran = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, unknown>; baremesPaie: (r: unknown) => unknown };
    const sami = { id: 's1', name: 'Sami Gharbi', grossSalary: 1234.5, hireDate: `${ym}-01`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };
    const saisie = { gross: 1234.5, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bul = { id: 'b-s1', employeeId: 's1', year: y, month: m, ...saisie, computed: ecran.computePayslip(sami, saisie, ecran.baremesPaie({})), paidDate: aujourdhui, remisLe: aujourdhui, accountId: '', method: 'especes', reference: '', issuedAt: aujourdhui };
    const client = async (changements: { collection: string; cle: string; contenu: unknown }[]) => (await api('POST', `/entreprises/${ent}/dossier-v10`, patron,
      { changements: changements.map((c) => ({ ...c, rang: null, revision: null, contenu: encoder(c.contenu) })) })).statut;
    expect(await client([{ collection: 'employees', cle: 's1', contenu: sami }])).toBe(200);
    expect(await client([{ collection: 'payslips', cle: 'b-s1', contenu: bul }])).toBe(200);
    expect((await api('PUT', `/entreprises/${ent}/compta/declarations/${ym}`, associe, { cases: { aDecaisser: '605,262' } })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${ym}/pointer`, associe, { quoi: 'deposee', le: deposeLe })).statut).toBeLessThan(300);
    expect((await api('POST', `/entreprises/${ent}/compta/declarations/${ym}/pointer`, associe, { quoi: 'payee', le: payeLe })).statut).toBeLessThan(300);

    const erreurs: string[] = [];
    const p = await page(patron, erreurs);
    await p.clock.setFixedTime(new Date('2026-01-10T09:00:00Z'));
    // (1.390.326) La lecture de l'année en cours (2026) répond APRÈS celle de l'an passé : c'est l'ordre où une lecture qui
    // effacerait les autres années perdrait décembre. Sur GitHub, les réponses arrivaient dans l'autre ordre, et la preuve
    // V10FP restait verte.
    let annee2026Lue = false;
    await p.route(/\/compta\/declarations\?annee=2026$/, async (r) => { await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); annee2026Lue = true; });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/paie`);
    await p.locator('#p-tabs').waitFor({ timeout: 20_000 });
    await plusTard(p);
    await p.locator('#p-tabs [data-tab="bulletins"]').click();
    await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
    await p.locator('#dc-verses').waitFor({ timeout: 15_000 });
    const ligne = p.locator('#dc-verses li').filter({ hasText: 'Déclaration de décembre' }).first();
    await expect.poll(async () => espace(await ligne.innerText().catch(() => '')), { timeout: 20_000 }).toContain(`déposée le ${fr(deposeLe)} et payée par ton cabinet`);
    expect(await ligne.getByRole('button', { name: /^Marquer/ }).count()).toBe(0); // (1.390.465) « Voir » ouvre la déclaration ; rien n'est à noter
    // (1.390.480) « Ce que tu verses, et quand » se lit dans l'ordre des dates : la déclaration annuelle de l'année finie, avant le 30 avril, passait avant la CNSS du 15 janvier.
    const dates = (await p.locator('#dc-verses li').allInnerTexts()).map((x) => /avant le (\d\d)\/(\d\d)\/(\d{4})/.exec(espace(x))).filter((x) => x !== null).map((x) => `${x[3]}-${x[2]}-${x[1]}`);
    expect(dates.length).toBeGreaterThan(3);
    expect(dates[0]).toBe('2026-01-15');
    expect(dates).toEqual([...dates].sort());
    // (constat 160) Les trois déclarations s'ouvrent sur ce qui se dépose, de l'an passé, l'année écrite : elles montraient janvier et le 4e trimestre de l'année qui
    // commence, sans un bulletin, et on croyait n'avoir rien à verser avant le 15.
    const onglets = async () => (await p.locator('#dc-vues button').allInnerTexts()).map(espace);
    expect(await onglets()).toEqual(['Le mois décembre 2025', 'La CNSS 4e trimestre 2025', 'L\'année 2025']);
    expect(espace(await p.locator('#dm-panneau .pa-carte-t').innerText())).toMatch(/^La déclaration de décembre 2025, sa part paie .*janvier n'a pas encore de bulletin : voici celle à faire maintenant/);
    await p.locator('#dc-vues [data-dc="cnss"]').click();
    expect(espace(await p.locator('#cn-panneau .pa-carte-t').innerText())).toMatch(/^La CNSS du 4e trimestre 2025 .*Échéance usuelle : 15\/01\/2026/);
    expect(await p.locator('#cn-table tbody tr').count()).toBe(1);
    await p.locator('#dc-vues [data-dc="annee"]').click();
    expect(espace(await p.locator('#an-panneau .pa-carte-t').innerText())).toMatch(/^Déclaration annuelle d'employeur 2025 .*Échéance usuelle : 30\/04\/2026/);
    // Choisir un mois choisit son trimestre et son année ; et la flèche vers l'année en cours s'arrête au mois du jour, elle ouvrait décembre prochain.
    await p.locator('#p-an-prec').click();
    await p.locator('#p-mois [data-p-mois="12"]').click();
    expect(await onglets()).toEqual(['Le mois décembre 2025', 'La CNSS 4e trimestre 2025', 'L\'année 2025']);
    await p.locator('#p-an-suiv').click();
    expect(await p.locator('#p-mois [aria-pressed="true"]').getAttribute('data-p-mois')).toBe('1');
    expect(await onglets()).toEqual(['Le mois décembre 2025', 'La CNSS 1er trimestre', 'L\'année 2026']);
    // Et un mois à venir ne se dit pas « en cours » : il dit quand il commence.
    await p.locator('#p-mois [data-p-mois="3"]').click();
    await expect.poll(async () => espace(await p.locator('#p-sous .pa-etape[data-sous="pointage"]').innerText()), { timeout: 10_000 }).toContain('à partir du 01/03/2026');
    await p.locator('#p-sous .pa-etape[data-sous="bulletins"]').click();
    await expect.poll(async () => espace(await p.locator('#mp-pointage .pa-carte-t').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Le pointage de mars à partir du 01/03/2026 : ce que les bulletins reprendront');
    await p.locator('#p-mois [data-p-mois="1"]').click();
    await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
    // Et elle le reste : la lecture de l'année en cours (janvier), arrivée après, ne l'efface pas. L'écran redessiné tout de
    // suite (sans attendre de relecture) la dit encore déposée et payée.
    // Une relecture de l'an passé, s'il en fallait une, est retenue : l'écran ne dit que ce qu'il a GARDÉ.
    await expect.poll(() => annee2026Lue, { timeout: 15_000 }).toBe(true);
    await p.route(/\/compta\/declarations\?annee=2025$/, async (r) => { await new Promise((ok) => setTimeout(ok, 8000)); await r.continue().catch(() => undefined); });
    await p.waitForTimeout(300);
    await p.locator('#p-sous .pa-etape[data-sous="declarations"]').click();
    await p.locator('#dc-verses').waitFor({ timeout: 5_000 });
    await p.waitForTimeout(1000);
    expect(espace(await ligne.innerText())).toContain(`déposée le ${fr(deposeLe)} et payée par ton cabinet`);
    expect(erreurs).toEqual([]);
  }, 240_000);

  // (1.390.284, essai A du 31/08/2028, n° 5) La déclaration comptait dans un crédit de TVA la TVA d'achats sans justificatif,
  // que la saisie disait non récupérable : elle le dit, avec le montant, au-dessus des étapes.
  it('la TVA d\'un achat sans justificatif se dit dans la déclaration du cabinet', async () => {
    const [aa, mm] = aujourdhui.slice(0, 7).split('-').map(Number) as [number, number];
    const y = mm === 1 ? aa - 1 : aa, m = mm === 1 ? 12 : mm - 1, ym = `${y}-${String(m).padStart(2, '0')}`;
    const associe = await personne('associe');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Ben Salah Expertise' })).corps;
    const patron = await personne('client');
    const ent = String((await api('POST', '/entreprises', patron, { raisonSociale: 'Électro Wafa SARL' })).corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, patron, { codeCabinet: cab.code, perimetre: ['comptabilite', 'declarations'] })).corps.mandat);
    expect((await api('POST', `/cabinets/${String(cab.id)}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/compta/exercices`, associe, { annee: y, ouverture: [] })).statut).toBe(201);
    const client = async (changements: { collection: string; cle: string; contenu: unknown }[]) => (await api('POST', `/entreprises/${ent}/dossier-v10`, patron,
      { changements: changements.map((c, i) => ({ ...c, rang: i, revision: null, contenu: encoder(c.contenu) })) })).statut;
    expect(await client([{ collection: 'suppliers', cle: 's1', contenu: { id: 's1', name: 'Papeterie du Lac' } }])).toBe(200);
    // Un achat de 1 236,750 HT à 19 %, sans sa facture : 234,9825 de TVA, 234,983 au millime.
    expect(await client([{ collection: 'purchases', cle: 'b1', contenu: { id: 'b1', kind: 'facture', number: 'FF-77', date: `${ym}-10`, supplierId: 's1', currency: 'DT', exchangeRate: 1, fees: 0,
      withholdingRate: 0, tvaRecuperable: true, payments: [], lines: [{ label: 'Papier', qty: 1, unitPrice: 1236.75, vatRate: 19, destination: 'charge', deductible: true }] } }])).toBe(200);
    const erreurs: string[] = [];
    const p = await page(associe, erreurs);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${String(cab.id)}#/dossier/${ent}/comptabilite/declaration/${y}`);
    await p.locator('#dc-mois').waitFor({ timeout: 30_000 });
    await plusTard(p);
    if (await p.locator('#dc-mois').inputValue() !== ym) await p.locator('#dc-mois').selectOption(ym);
    await expect.poll(async () => espace(await p.locator('#dc-sans-justif').innerText().catch(() => '')), { timeout: 20_000 })
      .toMatch(/^234,983 DT de TVA déductible viennent de 1 achat sans justificatif\. La saisie les dit non récupérables tant que la pièce manque : demande-la avant de déposer, ou retire cette TVA du mois\. À vérifier\. FF-77 · Papeterie du Lac · 10\/\d\d\/\d{4} · 1 47\d,\d{3} DT, dont 234,983 de TVA La demander à Électro Wafa SARL…$/);
    // (1.390.396, N53) L'achat se nomme et s'ouvre ; la demande part d'un clic, avec son numéro.
    await p.locator('#dc-sj-l [data-sj]').click();
    await expect.poll(async () => espace(await p.locator('#modal-root .modal').last().innerText().catch(() => '')), { timeout: 10_000 }).toMatch(/FF-77/);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    // (1.390.480) Au téléphone, un client au nom long n'élargit pas la page : son bouton passe à la ligne (422 points pour 390).
    const taille = p.viewportSize() ?? { width: 1440, height: 900 }, dit = await p.locator('#dc-sj-demander').innerText();
    await p.setViewportSize({ width: 390, height: 844 });
    const depasse = await p.locator('#dc-sj-demander').evaluate((b) => { b.textContent = 'La demander à Société Méditerranéenne de Matériaux de Construction…'; return [document.documentElement.scrollWidth - document.documentElement.clientWidth, b.getBoundingClientRect().right <= innerWidth]; });
    expect(depasse).toEqual([0, true]);
    await p.locator('#dc-sj-demander').evaluate((b, x) => { b.textContent = x; }, dit);
    await p.setViewportSize(taille);
    await p.locator('#dc-sj-demander').click();
    await expect.poll(async () => espace(await p.locator('#dm-texte').inputValue().catch(() => '')), { timeout: 10_000 }).toMatch(/^Bonjour, pour votre déclaration d[e'].+, il me manque la facture de cet achat : - FF-77 · Papeterie du Lac, 10\/\d\d\/\d{4}, 1 47\d,\d{3} DT Pouvez-vous me l'envoyer ici \? Une photo suffit\.$/);
    await p.screenshot({ path: path.join(PHOTOS, 'declaration-sans-justif-1390-396.png') });
    // (1.390.399) Partie, la page le dit à la place du bouton ; et la demande porte le nom du mois, pas le nombre d'achats.
    await p.locator('#modal-root .modal #ok').last().click();
    await expect.poll(async () => espace(await p.locator('#dc-sj-demandee').innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/^Demandé à Électro Wafa SARL le \d\d\/\d\d\/\d{4}, pour le \d\d\/\d\d\/\d{4}\.$/);
    expect(await p.locator('#dc-sj-demander').count()).toBe(0);
    const demandes = ((await api('GET', `/entreprises/${ent}/messages?cote=cabinet`, associe)).corps.messages as { demande: { texte: string } | null }[]).map((m) => m.demande?.texte).filter(Boolean);
    expect(demandes).toEqual([expect.stringMatching(/^Les factures d'achat d[e'].+ \d{4} qui manquent$/)]);
    await p.screenshot({ path: path.join(PHOTOS, 'declaration-sans-justif-1390-284.png') });
    expect(erreurs).toEqual([]);
  }, 120_000);
});
