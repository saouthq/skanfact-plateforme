// (1.390.387) Ce que l'IA lit d'une pièce d'achat, recalculé et vérifié jusqu'à l'enregistrement, à la souris (essai comptable
// du 23/12/2026 : un ticket enregistré 19 % trop cher « Aucune case douteuse à la lecture », une facture au forfait à « 19 % ·
// lue », une vérification perdue en quittant l'écran, une puce qui changeait la mauvaise ligne). L'IA est jouée : aucun appel
// réel ne part. La règle du calcul se prouve sans écran dans tests/achats/lecture-calcul-1390-387.test.ts ; ici :
//   - un ticket en TTC se remplit et s'enregistre à ce qu'il a coûté, l'écran dit d'où vient chaque hors taxes ;
//   - ce qui ne retombe pas reste en ambre sur la pièce, s'éteint quand le total retombe, et se redemande avant d'écrire, par
//     « Enregistrer » comme par « Enregistrer et continuer » ;
//   - un taux que la pièce n'écrit pas est à trancher, et la phrase « tout a été vérifié » ne se lit que quand c'est vrai ;
//   - quitter pendant la vérification garde la pièce sur l'appareil, doutes et justificatif compris ;
//   - « Vérifier en série » : la puce de la ligne 2 change la ligne 2, un avoir se confirme, un total illisible n'est pas « sans doute ».

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import type { AppelIA, ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { libererMatricule } from '../matricule-libre.ts';
import { teifDe } from '../teif-recu.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const PHOTO = path.join(RACINE, 'tests/donnees/lecture/quincaillerie-photo.jpg');
const NOUS = '7654321B/A/M/000';
type L = [string, string, string | null, string | null, string?];
const piece = (numero: string, lignes: L[], o: Partial<ReponseIA> = {}): ReponseIA => ({
  estUneFacture: true, vu: 'une facture', nature: 'facture', fournisseur: 'Droguerie du Port', matricules: [{ valeur: '1390022T/A/M/000', de: 'emetteur' }, { valeur: NOUS, de: 'client' }],
  numero, date: '2026-10-05', echeance: null, objet: null, refFacture: null, devise: 'TND', prixLignes: '',
  lignes: lignes.map(([designation, quantite, prixUnitaire, montant, tauxTva]) => ({ designation, quantite, prixUnitaire, montant, tauxTva: tauxTva || null, remise: null })),
  totalHT: null, totalTVA: null, tvas: [], remiseTotale: null, timbre: null, fodec: null, retenue: null, totalTTC: null, netAPayer: null, ou: [], doutes: [], ...o,
});
// 64,300 + 3 × 5,900 + 4 × 2,750 = 93,000 TTC, soit 78,151 hors taxes et 14,849 de TVA à 19 %.
const TICKET = piece('T-4417', [['Robinet', '1', '64.300', '64.300'], ['Colliers', '3', '5.900', '17.700'], ['Joints', '4', '2.750', '11.000']],
  { nature: 'ticket', totalHT: '78.151', totalTVA: '14.849', tvas: [{ taux: '19', base: null, montant: '14.849' }], totalTTC: '93.000' });
const FORFAIT = piece('41', [['Portraits', '1', '350.000', '350.000'], ['Retouches', '10', '8.500', '85.000']], { totalHT: '435.000', timbre: '1.000', netAPayer: '436.000' });
// Le prix du premier article mal lu (64,300 au lieu de 54,300) : rien ne retombe.
const FAUSSE = piece('T-4418', [['Robinet', '1', '64.300', null, '19'], ['Colliers', '3', '5.900', null, '19']], { totalHT: '72.000', totalTVA: '13.680', timbre: '1.000', totalTTC: '86.680', netAPayer: '86.680' });

describe('la lecture de l\'IA, vérifiée jusqu\'à l\'enregistrement', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-lecture-verifiee-'));
  let reponse: ReponseIA = TICKET;
  // Une photo d'un lot porte à sa fin le numéro de la pièce qu'elle montre.
  const lot = new Map<string, ReponseIA>();
  let retenir: Promise<void> | null = null;
  const ia: AppelIA = async ({ fichier }) => {
    if (retenir) await retenir;
    const marque = /PIECE:(\S+)$/.exec(fichier.subarray(-40).toString('latin1'))?.[1];
    return { stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify((marque && lot.get(marque)) || reponse) }] };
  };
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 }, { ia });
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const t = await r.text();
    return { statut: r.status, corps: (t ? JSON.parse(t) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  const nb = (x: unknown) => Number(x && typeof x === 'object' && '~n' in x ? (x as { '~n': string })['~n'] : x);

  // Nadia, son atelier, et la Droguerie du Port dans ses fournisseurs. `garde` : sa session est gardée (« mon ordinateur »).
  // (L21) L'écran de la lecture se charge avec la première photo : s'il ne vient pas, la photo ne part pas pour rien.
  it('la lecture qui ne se charge pas n\'envoie pas la photo ; elle le dit, et le geste suivant réussit', async () => {
    const n = await nadia();
    reponse = TICKET;
    // Sans le service des écrans : il garde lecture.js dès qu'il a le temps, et la page l'aurait déjà.
    const { p, fermer } = await ouvrir(n.jeton, n.ent, { sansService: true });
    let parties = 0;
    p.on('request', (r) => { if (r.method() === 'POST' && /\/lecture/.test(new URL(r.url()).pathname)) parties += 1; });
    await p.route(/\/v10\/lecture\.js/, (r) => r.abort());
    await lire(p);
    const dit = p.locator('#modal-root .modal').getByText('La lecture ne s\'est pas chargée');
    await dit.waitFor({ timeout: 15_000 });
    await photo(p, '11-pas-chargee');
    expect(parties).toBe(0);
    // (1.390.391) « Réessayer » relit la même photo : elle n'est pas à rechoisir.
    await p.unroute(/\/v10\/lecture\.js/);
    await p.locator('#lec-ko-relire').click();
    await comprise(p);
    expect(parties).toBeGreaterThan(0);
    await fermer();
  }, 120_000);

  // (1.390.391) Un téléphone où aucune lecture n'a servi, le réseau tombé : la photo se jetait avec la fenêtre.
  it('sans réseau avant toute lecture : la photo se joint à la main, attend, et rejoint l\'achat quand le réseau revient', async () => {
    const n = await nadia();
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent, { viewport: { width: 390, height: 664 }, sansService: true });
    await expect.poll(() => p.locator('#photo').isVisible(), { timeout: 10_000 }).toBe(true);
    await p.context().setOffline(true);
    await lire(p);
    await p.locator('#lec-ko-main').click({ timeout: 15_000 });
    await expect.poll(() => p.locator('#toast').innerText().then(net), { timeout: 15_000 }).toContain('Pas de réseau : la photo se joindra toute seule');
    await p.context().setOffline(false);
    await p.evaluate(() => { window.dispatchEvent(new Event('online')); });
    await expect.poll(() => p.locator('#attachments [data-open]').evaluateAll((l) => new Set(l.map((x) => (x as HTMLElement).dataset.open)).size), { timeout: 25_000 }).toBe(1);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  async function nadia(achats: Record<string, unknown>[] = []) {
    const email = `nadia-lv-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Atelier Nadia' })).corps.id);
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    await libererMatricule(inject('pgAdmin'), NOUS);
    const ok = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Atelier Nadia', matricule: NOUS } },
      { collection: 'suppliers', cle: 'port', rang: 0, revision: null, contenu: { id: 'port', name: 'Droguerie du Port', matricule: '1390022T/A/M/000' } },
      ...achats.map((a, i) => ({ collection: 'purchases', cle: String(a.id), rang: i, revision: null, contenu: a }))] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);
    const de = async (col: string) => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).filter((o) => o.collection === col).map((o) => o.contenu);
    // Ce que le serveur a compté de chaque achat, en millimes.
    const comptes = async () => (await admin.query('select numero_fournisseur numero, nature, total_ht::text ht, total_tva::text tva, total_ttc::text ttc from achats.piece where entreprise = $1 order by numero_fournisseur', [ent])).rows as { numero: string; nature: string; ht: string; tva: string; ttc: string }[];
    return { jeton, ent, de, comptes };
  }
  async function ouvrir(jeton: string, ent: string, o: { viewport?: { width: number; height: number }; garde?: boolean; page?: string; sansService?: boolean } = {}) {
    const cn = await navigateur.newContext({ viewport: o.viewport ?? { width: 1440, height: 900 }, locale: 'fr-FR', serviceWorkers: o.sansService ? 'block' : 'allow', ...(o.viewport && o.viewport.width < 600 ? { hasTouch: true, isMobile: true } : {}) });
    await cn.addInitScript(([j, g]) => { if (location.protocol.startsWith('http')) (g ? localStorage : sessionStorage).setItem('skanfact.jeton', j as string); }, [jeton, !!o.garde] as const);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/${o.page ?? 'achat/new'}`);
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toMatch(/achat/i);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    return { p, erreurs, fermer: () => cn.close() };
  }
  async function lire(p: Page) {
    await expect.poll(() => p.locator('#photo').isVisible(), { timeout: 10_000 }).toBe(true);
    const selecteur = p.waitForEvent('filechooser');
    await p.locator('#photo').click();
    await (await selecteur).setFiles(PHOTO);
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Lire avec l\'IA' }).click();
  }
  const comprise = (p: Page) => p.locator('#ac-lecture').getByText('Ce que SkanFact a compris').waitFor({ timeout: 30_000 });
  const ligneLue = (p: Page, nom: string) => p.locator('#ac-lecture .ac-lec-l').filter({ has: p.locator('.n', { hasText: nom }) });
  const photo = (p: Page, nom: string) => p.screenshot({ path: path.join(PHOTOS, `lecture-verifiee-${nom}.png`) });
  const versAccueil = (p: Page) => p.locator('a[href="#/dashboard"]:visible').first().click();
  const bandeau = (p: Page) => p.locator('#ac-lu-ia').innerText().then(net);

  it('au téléphone, un ticket en TTC se remplit et s\'enregistre à ce qu\'il a coûté, sans rien demander', async () => {
    const n = await nadia();
    reponse = TICKET;
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent, { viewport: { width: 390, height: 844 } });
    await lire(p); await comprise(p);
    expect(net(await ligneLue(p, 'Colliers').innerText())).toMatch(/^Colliers 3 × 4,958 = 14,874 · TVA 19 % 3 × 5,900 = 17,700 TTC sur la pièce, hors taxes ici · en charge$/);
    expect(net(await ligneLue(p, 'Total').innerText())).toBe('Total recalculé 93,000 = total de la pièce, au millime HT 78,151 · TVA 14,849');
    expect(net(await p.locator('.ed-tete .ed-pill').innerText())).toBe('Vérifiée');
    await ligneLue(p, 'Total').scrollIntoViewIfNeeded();
    await photo(p, '1-ticket-tel');
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(await bandeau(p)).toBe('Lue par l\'IA Aucune case douteuse à la lecture ; les totaux tombent juste au millime.');
    await photo(p, '2-ticket-rempli-tel');
    await p.evaluate(() => { (document.querySelector('#save') as HTMLButtonElement | null)?.click(); });
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: 'T-4417', nature: 'facture', ht: '78151', tva: '14849', ttc: '93000' }]);
    expect(await p.locator('#lec-points').count()).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('rien ne retombe : le doute reste sur la pièce, l\'enregistrement le redemande, « Corriger » n\'écrit rien ; le prix juste l\'éteint', async () => {
    const n = await nadia();
    reponse = FAUSSE;
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    await lire(p); await comprise(p);
    expect(net(await ligneLue(p, 'Total').innerText())).toMatch(/Le total fait 98,580 DT, la pièce dit 86,680 DT HT 82,000 · TVA 15,580 · timbre 1,000/);
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    const DOUTE = 'Lue par l\'IA : 1 case à vérifier Le total fait 98,580 DT, la pièce dit 86,680 DT. Compare avec la photo avant d\'enregistrer.';
    expect(await bandeau(p)).toBe(DOUTE);
    expect(net(await p.locator('#toast .toast-txt').innerText())).toContain('1 case à revoir');
    expect(net(await p.locator('#ac-avant').innerText())).toContain('Le total fait 98,580 DT, la pièce dit 86,680 DT');
    await photo(p, '3-doute');
    await p.locator('#save').click();
    const question = p.locator('#modal-root .modal').filter({ hasText: 'Le total n\'est pas celui de la pièce' });
    await question.waitFor({ timeout: 10_000 });
    expect(net(await question.innerText())).toMatch(/Le total fait 98,580 DT, la pièce dit 86,680 DT .*L'enregistrer quand même Corriger$/);
    expect(await question.locator('.btn-primary').innerText()).toBe('Corriger');
    await photo(p, '4-question');
    await question.getByRole('button', { name: 'Corriger' }).click();
    expect(await n.de('purchases')).toEqual([]);
    // Quitter en enregistrant pose la même question (sur un poste qui ne garde rien).
    await versAccueil(p);
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Enregistrer et continuer' }).click();
    await question.waitFor({ timeout: 10_000 });
    await question.getByRole('button', { name: 'Corriger' }).click();
    expect(await n.de('purchases')).toEqual([]);
    // Le prix corrigé : le total retombe, le doute s'éteint ; cassé de nouveau, il se rallume.
    const prix = p.locator('#b-lines tr[data-i="0"] input[data-k=unitPrice]');
    await prix.fill('54.300');
    await expect.poll(() => bandeau(p)).toMatch(/les totaux tombent juste au millime, net à payer compris\.$/);
    expect(await p.locator('#ac-lu-ia').evaluate((x) => x.classList.contains('info'))).toBe(true);
    await prix.fill('55.300');
    await expect.poll(() => bandeau(p)).toContain('Le total fait 87,870 DT, la pièce dit 86,680 DT');
    await prix.fill('54.300');
    await p.locator('#save').click();
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: 'T-4418', nature: 'facture', ht: '72000', tva: '13680', ttc: '86680' }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('une facture sans TVA écrite : 0 % proposé, à trancher ; confirmé, l\'achat vaut son net à payer', async () => {
    const n = await nadia();
    reponse = FORFAIT;
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    await lire(p); await comprise(p);
    expect(net(await ligneLue(p, 'Portraits').innerText())).toMatch(/350,000 · TVA à trancher/);
    expect(await ligneLue(p, 'Portraits').innerText()).not.toMatch(/\blue\b/);
    const taux = ligneLue(p, 'Taux de TVA');
    expect(net(await taux.innerText())).toMatch(/la pièce n'écrit aucune TVA : 0 % 7 % 13 % 19 % 0 % proposé, le taux qui tombe sur le total : à trancher, pour toutes les lignes$/);
    await taux.scrollIntoViewIfNeeded();
    await photo(p, '5-sans-tva');
    // Remplie sans trancher : le doute suit, et se redemande.
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(await bandeau(p)).toBe('Lue par l\'IA : 1 case à vérifier La pièce n\'écrit aucune TVA : 0 % est proposé, pas lu. Compare avec la photo avant d\'enregistrer.');
    expect(await p.locator('#b-lines select[data-k=vatRate]').evaluateAll((xs) => xs.map((x) => [(x as HTMLSelectElement).value, x.classList.contains('lu-douteux')]))).toEqual([['0', true], ['0', true]]);
    await p.locator('#save').click();
    const question = p.locator('#modal-root .modal').filter({ hasText: '1 point de la lecture reste à vérifier' });
    await question.waitFor({ timeout: 10_000 });
    await question.getByRole('button', { name: 'Vérifier' }).click();
    // « C'est juste » : tranché, plus rien à redemander.
    await p.locator('#ac-avant [data-avant=lu]').click();
    await expect.poll(() => bandeau(p)).toBe('Lue par l\'IA, et tout a été vérifié Les cases douteuses ont été tranchées ; les totaux tombent juste au millime, net à payer compris.');
    await p.locator('#save').click();
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: '41', nature: 'facture', ht: '435000', tva: '0', ttc: '436000' }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('un ticket sans TVA écrite, passé à 19 % sur la pièce, garde ce qui a été payé', async () => {
    const n = await nadia();
    reponse = piece('C-7', [['Cafés', '2', '4.250', '8.500']], { nature: 'ticket', totalTTC: '8.500' });
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    await lire(p); await comprise(p);
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#b-lines tr[data-i="0"] .ligne-reperes').innerText())).toBe('8,500 TTC sur la pièce');
    await p.locator('#b-lines tr[data-i="0"] select[data-k=vatRate]').selectOption('19');
    await expect.poll(() => p.locator('#b-totals').innerText().then(net)).toMatch(/Total HT 7,143 TVA 1,357 .*Total TTC 8,500/);
    expect(await bandeau(p)).toMatch(/les totaux tombent juste au millime\.$/);
    await p.locator('#save').click();
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: 'C-7', nature: 'facture', ht: '7143', tva: '1357', ttc: '8500' }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('la même facture lue une seconde fois se dit dès la lecture ; « Enregistrer quand même » l\'enregistre bien', async () => {
    const n = await nadia([{ id: 'deja', kind: 'facture', supplierId: 'port', number: 'T-4417', date: '2026-10-05', dueDate: '2026-11-04', subject: '', category: '', notes: '', fees: 0, withholdingRate: 0, currency: 'DT', exchangeRate: 1, payments: [], attachments: [],
      lines: [{ label: 'Robinet', qty: 1, unit: '', unitPrice: { '~n': '78.151' }, vatRate: 19, destination: 'charge', deductible: true }] }]);
    reponse = TICKET;
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    await lire(p); await comprise(p);
    expect(net(await ligneLue(p, 'Déjà saisie ?').innerText())).toMatch(/oui : T-4417 est déjà saisie, du 05\/10\/2026/);
    // (M36) La case en alerte compte dans le titre et dans le bouton.
    expect(net(await p.locator('.ed-tete .ed-pill').innerText())).toBe('1 case à vérifier');
    expect(net(await p.locator('#lec-remplir').innerText())).toBe('Remplir la pièce · 1 à revoir');
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(await bandeau(p)).toMatch(/T-4417 est déjà dans tes achats/);
    await p.locator('#save').click();
    await p.locator('#db-oui').click();
    await expect.poll(n.comptes, { timeout: 15_000 }).toMatchObject([{ numero: 'T-4417' }, { numero: 'T-4417', ttc: '93000' }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  // M25 : le geste qui perdait tout, sans une question, est de quitter PENDANT la vérification (le formulaire dessous est vide).
  it('quitter pendant la vérification garde la pièce sur l\'appareil : ses lignes, sa photo et ses doutes se reprennent', async () => {
    const n = await nadia();
    reponse = FAUSSE;
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent, { garde: true });
    await lire(p); await comprise(p);
    await versAccueil(p);
    await expect.poll(() => p.locator('#toast .toast-txt').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Facture d'achat gardée sur cet appareil/);
    await photo(p, '6-gardee');
    // L'onglet rouvert plus tard : l'écran de la lecture n'est pas encore chargé (docs/leger.md, L21), la pièce l'attend.
    await p.reload();
    await p.locator('a[href="#/dashboard"]:visible').first().waitFor({ timeout: 20_000 });
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    const reprise = p.locator('#ac-reprendre');
    await reprise.waitFor({ timeout: 15_000 });
    expect(net(await reprise.innerText())).toMatch(/2 lignes · 98,580 DT · le justificatif joint/);
    await reprise.getByRole('button', { name: 'Reprendre', exact: true }).click();
    await expect.poll(() => bandeau(p), { timeout: 15_000 }).toContain('Le total fait 98,580 DT, la pièce dit 86,680 DT');
    expect(await p.locator('#b-lines input[data-k=label]').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value))).toEqual(['Robinet', 'Colliers']);
    await expect.poll(() => p.locator('#ac-avant').innerText().then(net)).toContain('Justificatif joint : quincaillerie-photo.jpg');
    // Enregistrée telle quelle : la question revient, le doute n'a pas été perdu en route.
    await p.locator('#save').click();
    await p.locator('#lec-quand').click();
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: 'T-4418', nature: 'facture', ht: '82000', tva: '15580', ttc: '98580' }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('quitter pendant que l\'IA lit garde la photo ; sur un poste partagé, la question se pose et « Rester » garde la vérification', async () => {
    const n = await nadia();
    reponse = TICKET;
    let liberer = () => {};
    retenir = new Promise((ok) => { liberer = ok; });
    const chezElle = await ouvrir(n.jeton, n.ent, { garde: true });
    try {
      await lire(chezElle.p);
      await chezElle.p.locator('#ac-lecture .ac-lec-cours').waitFor({ timeout: 15_000 });
      await versAccueil(chezElle.p);
      await expect.poll(() => chezElle.p.locator('#toast .toast-txt').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/^Facture d'achat gardée sur cet appareil/);
    } finally { liberer(); retenir = null; }
    await chezElle.p.evaluate(() => { location.hash = '#/achat/new'; });
    await expect.poll(() => chezElle.p.locator('#ac-reprendre').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toMatch(/le justificatif joint/);
    // Ce que l'IA a fini par lire ne se pose pas sur la pièce ouverte entre-temps.
    expect(await chezElle.p.locator('#ac-lecture').count()).toBe(0);
    await chezElle.fermer();
    const partage = await ouvrir(n.jeton, n.ent);
    await lire(partage.p); await comprise(partage.p);
    await versAccueil(partage.p);
    const question = partage.p.locator('#modal-root .modal').filter({ hasText: 'Quitter sans enregistrer ?' });
    await question.waitFor({ timeout: 10_000 });
    expect(net(await question.innerText())).toContain('Rien ne se garde sur cet ordinateur');
    await question.getByRole('button', { name: 'Rester pour compléter' }).click();
    expect(await partage.p.locator('#ac-lecture').getByText('Ce que SkanFact a compris').isVisible()).toBe(true);
    expect([...chezElle.erreurs, ...partage.erreurs]).toEqual([]);
    await partage.fermer();
  }, 120_000);

  // « Vérifier en série » : les lectures d'un lot, plusieurs factures d'un coup.
  async function serie(p: Page, pieces: ReponseIA[]) {
    lot.clear();
    const photos = fs.mkdtempSync(path.join(os.tmpdir(), 'lot-'));
    const fichiers = pieces.map((r, i) => { lot.set(String(r.numero), r); const f = path.join(photos, `IMG_000${i + 1}.JPG`); fs.writeFileSync(f, Buffer.concat([fs.readFileSync(PHOTO), Buffer.from(`PIECE:${r.numero}`, 'latin1')])); return f; });
    await p.evaluate(() => { location.hash = '#/achats'; });
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 20_000 }).toBe('Achats et dépenses');
    const choixFichiers = p.waitForEvent('filechooser');
    await p.locator('#import-ia').click();
    await (await choixFichiers).setFiles(fichiers);
    await p.locator('#modal-root .modal').getByRole('button', { name: `Lire ${pieces.length} factures` }).click();
    await expect.poll(() => p.locator('#pile-av h2').innerText().then(net).catch(() => ''), { timeout: 60_000 }).toBe(`${pieces.length} factures à vérifier`);
    if (await p.locator('#modal-root .modal').count()) await p.keyboard.press('Escape');
    await p.locator('#pile-suivante').click();
    await expect.poll(() => p.locator('#view h1').first().innerText(), { timeout: 15_000 }).toBe('Vérifier les factures lues');
  }
  const choisir = (p: Page, fichier: string) => p.locator('[data-vs-item]').filter({ hasText: fichier }).click();
  const caseSerie = (p: Page, cle: string) => p.locator(`[data-vs-ligne="${cle}"]`);
  const enregistrer = async (p: Page) => { await p.locator('#vs-ok').click(); };

  it('(1.390.390) depuis la pile, « Saisir à la main » se garde comme toute saisie ; une correction restée après un ↶ aussi', async () => {
    const n = await nadia();
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent, { garde: true });
    await serie(p, [{ ...TICKET, numero: 'P-1' }, { ...TICKET, numero: 'P-2' }]);
    const aLaMain = async (q: Page) => {
      await choisir(q, 'IMG_0001.JPG');
      await q.locator('#vs-complete').click();
      await comprise(q);
      await q.locator('#lec-main').click();
      await q.locator('#b-lines input[data-k=label]').first().fill('Robinet à la main');
      await q.locator('#b-lines input[data-k=unitPrice]').first().fill('12,500');
    };
    const garde = () => p.locator('#toast').innerText().then(net).catch(() => '');
    await aLaMain(p);
    await versAccueil(p);
    await expect.poll(garde, { timeout: 15_000 }).toMatch(/^Facture d'achat gardée sur cet appareil.*Rouvrir/);
    await p.locator('#toast').getByRole('button', { name: 'Rouvrir' }).click();
    await expect.poll(() => p.locator('#b-lines input[data-k=label]').first().inputValue().catch(() => ''), { timeout: 15_000 }).toBe('Robinet à la main');
    // Enregistrée, elle sort de la pile avec sa photo.
    await p.locator('#b-head [data-combo=supplierId] .combo-btn').click();
    await p.locator('#b-head [data-combo=supplierId] .combo-pop').getByText('Droguerie du Port').first().click();
    await p.locator('[name=number]').first().fill('MAIN-1');
    await p.locator('#save').click();
    await expect.poll(async () => (await n.de('purchases')).map((x) => [x.number, (x.attachments || []).length]), { timeout: 15_000 }).toEqual([['MAIN-1', 1]]);
    await expect.poll(async () => (await n.de('aVerifier')).map((x) => x.nom), { timeout: 15_000 }).toEqual(['IMG_0002.JPG']);
    // La seconde, remplie depuis la lecture : deux corrections, une annulée ; celle qui reste se garde.
    await p.evaluate(() => { location.hash = '#/achats/verifier'; });
    await choisir(p, 'IMG_0002.JPG');
    await p.locator('#vs-complete').click();
    await comprise(p);
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    await p.locator('#b-lines input[data-k=label]').nth(0).fill('Robinet chromé');
    await p.locator('#b-lines input[data-k=label]').nth(0).press('Tab');
    await p.waitForTimeout(900);
    await p.locator('#b-lines input[data-k=label]').nth(1).fill('Colliers inox');
    await p.locator('#b-lines input[data-k=label]').nth(1).press('Tab');
    await p.waitForTimeout(900);
    await p.locator('#ac-annuler').click();
    const noms = () => p.locator('#b-lines input[data-k=label]').evaluateAll((xs) => xs.map((x) => (x as HTMLInputElement).value));
    await expect.poll(noms, { timeout: 10_000 }).toEqual(['Robinet chromé', 'Colliers', 'Joints']);
    await versAccueil(p);
    await expect.poll(garde, { timeout: 15_000 }).toMatch(/^Facture d'achat gardée sur cet appareil/);
    await p.reload();
    await p.locator('a[href="#/dashboard"]:visible').first().waitFor({ timeout: 20_000 });
    await p.evaluate(() => { location.hash = '#/achat/new'; });
    await p.locator('#ac-reprendre').getByRole('button', { name: 'Reprendre', exact: true }).click();
    await expect.poll(noms, { timeout: 15_000 }).toEqual(['Robinet chromé', 'Colliers', 'Joints']);
    expect(erreurs).toEqual([]);
    await fermer();
    // Sur un poste partagé, la question se pose.
    const partage = await ouvrir(n.jeton, n.ent);
    await partage.p.evaluate(() => { location.hash = '#/achats/verifier'; });
    await choisir(partage.p, 'IMG_0002.JPG');
    await partage.p.locator('#vs-complete').click();
    await comprise(partage.p);
    await partage.p.locator('#lec-main').click();
    await partage.p.locator('#b-lines input[data-k=label]').first().fill('Tapé ici');
    await versAccueil(partage.p);
    await partage.p.locator('#modal-root .modal').filter({ hasText: 'Quitter sans enregistrer ?' }).waitFor({ timeout: 10_000 });
    await partage.fermer();
  }, 240_000);

  it('en série : la puce de la ligne 2 change la ligne 2, un doute de la ligne 1 se voit, un total tranché change le total comparé', async () => {
    const n = await nadia();
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    const FLOUE = piece('S-1', [['Ramettes', '26', '12.500', null, '19'], ['Cartouches', '8', '48.900', null, '19']], { totalHT: '543.400', totalTVA: '103.246', timbre: '1.000', totalTTC: '647.646',
      doutes: [{ champ: 'quantite', ligne: 2, valeurs: ['8', '6'], raison: 'quantité tachée' }, { champ: 'quantite', ligne: 1, valeurs: ['26', '20'], raison: 'le 0 ou le 6' }] });
    const TOTAL = { ...TICKET, numero: 'S-2', totalTTC: '98.000', doutes: [{ champ: 'totalTTC' as const, ligne: null, valeurs: ['93.000', '98.000'], raison: 'le 3 ou le 8' }] };
    await serie(p, [FLOUE, TOTAL]);
    await choisir(p, 'IMG_0001.JPG');
    expect(net(await caseSerie(p, 'ligne:1').innerText())).toMatch(/Ramettes .*le 0 ou le 6 : 26 20/);
    expect(net(await caseSerie(p, 'ligne:2').innerText())).toMatch(/Cartouches .*quantité tachée : 8 6/);
    // Le compte dit ce qui se voit en orange : les deux lignes et le total.
    expect(net(await p.locator('.vs-lu-t .badge').innerText())).toBe('3 points à revoir');
    expect(await p.locator('.vs-case.revoir').count()).toBe(3);
    await photo(p, '7-serie-doutes');
    await caseSerie(p, 'ligne:2').getByRole('button', { name: /^6/ }).click();
    await expect.poll(() => caseSerie(p, 'ligne:2').innerText().then(net)).toMatch(/Cartouches 6 × 48,900/);
    expect(net(await caseSerie(p, 'ligne:1').innerText())).toMatch(/Ramettes 26 × 12,500/);
    // La touche Entrée passe par la même question que le bouton.
    await p.locator('#vs-num').press('Enter');
    await p.locator('#lec-points').waitFor({ timeout: 10_000 });
    await p.locator('#lec-corriger').click();
    expect(await n.de('purchases')).toEqual([]);
    await caseSerie(p, 'ligne:1').getByRole('button', { name: /^20/ }).click();
    await expect.poll(() => caseSerie(p, 'totalTTC').innerText().then(net)).toMatch(/recalculé = total de la pièce, au millime/);
    await enregistrer(p);
    await expect.poll(n.comptes, { timeout: 15_000 }).toMatchObject([{ numero: 'S-1', ttc: '647646' }]);
    await choisir(p, 'IMG_0002.JPG');
    await expect.poll(() => caseSerie(p, 'totalTTC').innerText().then(net)).toMatch(/le total fait 93,000 DT, la pièce dit 98,000 DT/);
    await caseSerie(p, 'totalTTC').getByRole('button', { name: /^93/ }).click();
    await expect.poll(() => p.locator('.vs-lu .vs-lu-t').innerText().then(net)).toMatch(/Sans doute$/);
    expect(net(await caseSerie(p, 'ligne:2').innerText())).toMatch(/3 × 5,900 = 17,700 TTC sur la pièce, hors taxes ici/);
    await enregistrer(p);
    await expect.poll(n.comptes, { timeout: 15_000 }).toMatchObject([{ numero: 'S-1' }, { numero: 'S-2', ht: '78151', tva: '14849', ttc: '93000' }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('en série : un taux non écrit, un total illisible et un avoir ne sont pas « sans doute » ; l\'avoir confirmé diminue la dette', async () => {
    const n = await nadia([{ id: 'f90', kind: 'facture', supplierId: 'port', number: 'D-090', date: '2026-10-01', dueDate: '2026-10-31', subject: '', category: '', notes: '', fees: 0, withholdingRate: 0, currency: 'DT', exchangeRate: 1, payments: [], attachments: [],
      lines: [{ label: 'Colliers', qty: 20, unit: '', unitPrice: 5, vatRate: 19, destination: 'charge', deductible: true }] }]);
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    const ILLISIBLE = piece('S-4', [['Vis', '2', '10.000', '20.000', '19']], { totalHT: '20.000', totalTVA: '3.800' });
    const AVOIR = piece('AV-3', [['Retour colliers', '3', '5.000', '15.000', '19']], { nature: 'avoir', refFacture: 'D-090', totalHT: '15.000', totalTVA: '2.850', totalTTC: '17.850' });
    await serie(p, [{ ...FORFAIT, numero: 'S-3' }, ILLISIBLE, AVOIR]);
    expect(await p.locator('#vs-dun-coup').count()).toBe(0);
    await choisir(p, 'IMG_0001.JPG');
    expect(net(await caseSerie(p, 'taux').innerText())).toMatch(/Taux de TVA 0 % proposé la pièce n'écrit aucune TVA taux non écrit, à trancher : 0 % ✓ 7 % 13 % 19 %/);
    await choisir(p, 'IMG_0002.JPG');
    expect(net(await caseSerie(p, 'totalTTC').innerText())).toMatch(/aucun total à payer lu : compare avec la photo/);
    await choisir(p, 'IMG_0003.JPG');
    expect(net(await caseSerie(p, 'nature').innerText())).toMatch(/Avoir fournisseur il diminue ce que tu dois au fournisseur · il corrige D-090 à confirmer : C'est un avoir C'est une facture/);
    await photo(p, '8-serie-avoir');
    await caseSerie(p, 'nature').getByRole('button', { name: 'C\'est un avoir' }).click();
    await expect.poll(() => p.locator('.vs-lu .vs-lu-t').innerText().then(net)).toMatch(/Sans doute$/);
    await enregistrer(p);
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: 'AV-3', nature: 'avoir', ht: '15000', tva: '2850', ttc: '17850' }, { numero: 'D-090', nature: 'facture', ht: '100000', tva: '19000', ttc: '119000' }]);
    const avoir = (await n.de('purchases')).find((x) => x.number === 'AV-3');
    expect([avoir?.achatLie, avoir?.lines.map((l: Record<string, unknown>) => nb(l.qty))]).toEqual(['f90', [3]]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  // (1.390.390) Le seuil du jour ne vaut pas pour un avoir : il suit la retenue de la facture qu'il corrige.
  it('un avoir rangé depuis la série suit la retenue de sa facture, même sous le seuil', async () => {
    const n = await nadia([{ id: 'f91', kind: 'facture', supplierId: 'port', number: 'D-091', date: '2026-10-01', dueDate: '2026-10-31', subject: '', category: '', notes: '', fees: 0, withholdingRate: 1, currency: 'DT', exchangeRate: 1, payments: [], attachments: [],
      lines: [{ label: 'Colliers', qty: 1000, unit: '', unitPrice: 5, vatRate: 19, destination: 'charge', deductible: true }] }]);
    const proprio = String((await admin.query('select utilisateur from socle.membre where entreprise = $1', [n.ent])).rows[0].utilisateur);
    await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par) values ($1, 'retenue.seuil', '1000000', '2000-01-01', 'Règle de l''essai', $2)`, [n.ent, proprio]);
    const port = ((await api('GET', `/entreprises/${n.ent}/dossier-v10`, n.jeton)).corps.objets as Objet[]).find((o) => o.collection === 'suppliers');
    expect((await api('POST', `/entreprises/${n.ent}/dossier-v10`, n.jeton, { changements: [{ collection: 'suppliers', cle: 'port', rang: 0, revision: port?.revision, contenu: { ...port?.contenu, withholdingRate: 1 } }] })).statut).toBe(200);
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    // 100 × 5,000 = 500,000 HT, 595,000 TTC : sous les 1 000 DT, mais sa facture (5 950,000) a retenu 1 %.
    await serie(p, [piece('AV-6', [['Retour colliers', '100', '5.000', '500.000', '19']], { nature: 'avoir', refFacture: 'D-091', totalHT: '500.000', totalTVA: '95.000', totalTTC: '595.000' }), { ...FORFAIT, numero: 'S-9' }]);
    await choisir(p, 'IMG_0001.JPG');
    await caseSerie(p, 'nature').getByRole('button', { name: 'C\'est un avoir' }).click();
    await enregistrer(p);
    await expect.poll(async () => (await n.de('purchases')).some((x) => x.number === 'AV-6'), { timeout: 15_000 }).toBe(true);
    const chiffres = await p.evaluate(() => {
      const w = window as unknown as { SkanCore: Record<string, (...x: unknown[]) => Record<string, number>>; __data: Record<string, unknown> & { purchases: Record<string, unknown>[] } };
      const C = w.SkanCore, d = w.__data, co = d.company, av = d.purchases.find((x) => x.number === 'AV-6') ?? {}, f = d.purchases.find((x) => x.number === 'D-091') ?? {};
      return [av.seuilRetenue ?? null, C.purchaseTotals?.(av, co).withholding, C.purchaseBalance?.(f, co, d).remaining, C.retenueAOperer?.(f, co, d)];
    });
    expect(chiffres).toEqual([null, 5.95, 5301.45, 53.55]);
    // Le serveur compte la même retenue (5,950), et la même dette sur la facture.
    expect((await admin.query('select seuil_retenue from achats.piece where entreprise = $1 and numero_fournisseur = $2', [n.ent, 'AV-6'])).rows).toEqual([{ seuil_retenue: null }]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  // (1.390.391) Une seule règle pour les trois portes : la même facture lue depuis une photo ou un fichier El Fatoora
  // s'enregistrait sans la retenue que la série lui donnait ; et la page annonçait 3 % sous le seuil.
  const avecRetenue = async (achats: Record<string, unknown>[] = []) => {
    const n = await nadia(achats);
    const proprio = String((await admin.query('select utilisateur from socle.membre where entreprise = $1', [n.ent])).rows[0].utilisateur);
    await admin.query(`insert into socle.regle_entreprise (entreprise, code, valeur, debut, motif, cree_par) values ($1, 'retenue.seuil', '1000000', '2000-01-01', 'Règle de l''essai', $2)`, [n.ent, proprio]);
    const port = ((await api('GET', `/entreprises/${n.ent}/dossier-v10`, n.jeton)).corps.objets as Objet[]).find((o) => o.collection === 'suppliers');
    // 3 % sur sa fiche, sauf le 4 octobre : une attestation d'exonération le couvre ce jour-là.
    const contenu = { ...port?.contenu, withholdingRate: 3, exonerationsRS: [{ du: '2026-10-04', au: '2026-10-04', numero: 'EX-1' }] };
    expect((await api('POST', `/entreprises/${n.ent}/dossier-v10`, n.jeton, { changements: [{ collection: 'suppliers', cle: 'port', rang: 0, revision: port?.revision, contenu }] })).statut).toBe(200);
    return n;
  };
  it('la même facture porte la même retenue par une photo, un fichier El Fatoora ou la série, et la page annonce celle de la pièce', async () => {
    // La facture que l'avoir corrige a retenu 1 % (pas les 3 % de la fiche) : il la suit.
    const n = await avecRetenue([{ id: 'f92', kind: 'facture', supplierId: 'port', number: 'D-092', date: '2026-10-01', dueDate: '2026-10-31', subject: '', category: '', notes: '', fees: 0, withholdingRate: 1, currency: 'DT', exchangeRate: 1, payments: [], attachments: [],
      lines: [{ label: 'Colliers', qty: 1000, unit: '', unitPrice: 5, vatRate: 19, destination: 'charge', deductible: true }] }]);
    // Au-dessus du seuil (2 975,000 hors timbre), au-dessous (595,000), le jour de l'exonération, et l'avoir de 595,000.
    const cas = [
      { cle: 'HAUTE', qte: 500, ht: '2500.000', tva: '475.000', ttc: '2976.000', date: '2026-10-05', dit: /^Retenue 3 % · 89,250 DT règle de la fiche du fournisseur$/, attendu: [3, 89.25, 2886.75] },
      { cle: 'BASSE', qte: 100, ht: '500.000', tva: '95.000', ttc: '596.000', date: '2026-10-05', dit: /^Retenue aucune · 595,000 DT TTC hors timbre, sous le seuil règle de la fiche du fournisseur$/, attendu: [3, 0, 596] },
      { cle: 'EXO', qte: 500, ht: '2500.000', tva: '475.000', ttc: '2976.000', date: '2026-10-04', dit: /^Retenue aucune règle de la fiche du fournisseur$/, attendu: [0, 0, 2976] },
      { cle: 'AVOIR', qte: 100, ht: '500.000', tva: '95.000', ttc: '595.000', date: '2026-10-06', dit: /^Retenue 1 % · 5,950 DT comme la facture qu'il corrige, D-092$/, attendu: [1, 5.95, 589.05] },
    ];
    const lue = (porte: string, c: (typeof cas)[number]) => piece(`${porte}-${c.cle}`, [['Colliers', String(c.qte), '5.000', c.ht, '19']],
      { totalHT: c.ht, totalTVA: c.tva, totalTTC: c.ttc, date: c.date, ...(c.cle === 'AVOIR' ? { nature: 'avoir', refFacture: 'D-092' } : { timbre: '1.000', netAPayer: c.ttc }) });
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    const range = (numero: string) => expect.poll(async () => (await n.de('purchases')).some((x) => x.number === numero), { timeout: 15_000 }).toBe(true);
    const neuf = async () => { await p.evaluate(() => { location.hash = '#/achats'; }); await p.locator('#view h1').getByText('Achats et dépenses').waitFor(); await p.evaluate(() => { location.hash = '#/achat/new'; }); await p.locator('#ac-zone').waitFor({ timeout: 15_000 }); };
    for (const c of cas) {
      await neuf();
      reponse = lue('P', c);
      await lire(p); await comprise(p);
      if (c.cle === 'AVOIR') await ligneLue(p, 'Nature').getByRole('button', { name: 'C\'est un avoir' }).click();
      await expect.poll(() => ligneLue(p, 'Retenue').innerText().then(net)).toMatch(c.dit);
      if (c.cle === 'BASSE') { await ligneLue(p, 'Retenue').scrollIntoViewIfNeeded(); await photo(p, '15-retenue-sous-seuil'); }
      await p.locator('#lec-remplir').click();
      await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
      if (c.cle === 'HAUTE') await photo(p, '16-retenue-remplie');
      await p.locator('#save').click();
      await range(`P-${c.cle}`);
    }
    for (const c of cas) {
      await neuf();
      const { xml } = teifDe({ numero: `X-${c.cle}`, date: c.date, ...(c.cle === 'AVOIR' ? { avoir: 'D-092' } : { timbre: 1 }), fournisseur: { mf: '1390022T/A/M/000', nom: 'Droguerie du Port' }, acheteur: { mf: NOUS, nom: 'Atelier Nadia' },
        lignes: [{ code: 'COL', nom: 'Colliers', qte: c.qte, pu: 5, taux: 19 }] });
      await p.evaluate((x) => {
        const dt = new DataTransfer(); dt.items.add(new File([x], 'facture.xml', { type: 'text/xml' }));
        document.querySelector('#ac-zone')?.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      }, xml);
      await p.locator('#ac-lecture').getByText('Ce que dit le fichier El Fatoora').waitFor({ timeout: 15_000 });
      expect(net(await ligneLue(p, 'Retenue').innerText())).toMatch(c.dit);
      if (c.cle === 'AVOIR') { await ligneLue(p, 'Retenue').scrollIntoViewIfNeeded(); await photo(p, '17-retenue-xml'); }
      await p.locator('#tf-remplir').click();
      await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
      await p.locator('#save').click();
      await range(`X-${c.cle}`);
    }
    await serie(p, cas.map((c) => lue('S', c)));
    for (const [i, c] of cas.entries()) {
      await choisir(p, `IMG_000${i + 1}.JPG`);
      if (c.cle === 'AVOIR') await caseSerie(p, 'nature').getByRole('button', { name: 'C\'est un avoir' }).click();
      await enregistrer(p);
      await range(`S-${c.cle}`);
    }
    const chiffres = await p.evaluate(() => {
      const w = window as unknown as { SkanCore: { purchaseTotals: (x: unknown, co: unknown) => Record<string, number> }; __data: { company: unknown; purchases: Record<string, unknown>[] } };
      return Object.fromEntries(w.__data.purchases.map((x) => { const t = w.SkanCore.purchaseTotals(x, w.__data.company); return [x.number, [x.withholdingRate, t.withholding, t.netToPay]]; }));
    });
    for (const c of cas) expect(['P', 'X', 'S'].map((porte) => chiffres[`${porte}-${c.cle}`]), c.cle).toEqual([c.attendu, c.attendu, c.attendu]);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 240_000);

  it('un taux de retenue choisi à la main reste après la lecture ; en euros, le seuil attend le taux de change', async () => {
    const n = await avecRetenue();
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    // En euros : 476,000 EUR ne se comparent pas à 1 000 DT sans taux de change.
    reponse = piece('E-1', [['Colliers', '80', '5.00', '400.00', '19']], { devise: 'EUR', totalHT: '400.00', totalTVA: '76.00', totalTTC: '476.00' });
    await lire(p); await comprise(p);
    expect(net(await ligneLue(p, 'Retenue').innerText())).toBe('Retenue 3 % à partir de 1 000,000 DT TTC : le taux de change le dira règle de la fiche du fournisseur');
    await p.locator('#lec-main').click();
    const taux = p.locator('#view select[name=withholdingRate]');
    await taux.selectOption('1.5');
    await p.evaluate(() => {
      (window as unknown as { __ocrDemo: unknown }).__ocrDemo = { supplier: 'Droguerie du Port', number: 'M-1', date: '05/10/2026', lines: [{ label: 'Colliers', qty: '500', unitPrice: '5,000', vatRate: '19', total: '2 500,000' }], totalHT: '2 500,000' };
      document.dispatchEvent(new Event('skanfact:ocr-demo'));
    });
    await p.locator('#modal-root .modal').getByRole('button', { name: 'Remplir la pièce' }).click();
    await expect.poll(() => p.locator('[name=number]').first().inputValue(), { timeout: 15_000 }).toBe('M-1');
    expect(await taux.inputValue()).toBe('1.5');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('(1.390.390) en série : des montants négatifs dits « facture » et un taux qui ne couvre pas toute la pièce sont « à revoir » ; un clic par case les règle', async () => {
    const n = await nadia();
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    const NEGATIVE = piece('R-7', [['Régularisation 2025', '-2', '50.000', '-100.000', '19']], { totalHT: '-100.000', totalTVA: '-19.000', totalTTC: '-119.000' });
    const TUILES = piece('S-9', [['Tuiles', '10', '10.000', '100.000'], ['Transport', '1', '30.000', '30.000']], { totalHT: '130.000', totalTVA: '19.000', tvas: [{ taux: '19', base: '100.000', montant: '19.000' }], timbre: '1.000', totalTTC: '150.000', netAPayer: '150.000' });
    await serie(p, [NEGATIVE, TUILES]);
    expect(await p.locator('#vs-dun-coup').count()).toBe(0);
    await choisir(p, 'IMG_0001.JPG');
    expect(net(await caseSerie(p, 'nature').innerText())).toMatch(/Nature Avoir fournisseur il diminue ce que tu dois au fournisseur à confirmer : C'est un avoir ✓ C'est une facture$/);
    await caseSerie(p, 'nature').getByRole('button', { name: 'C\'est une facture' }).click();
    await expect.poll(() => caseSerie(p, 'nature').innerText().then(net)).toMatch(/Facture ses montants sont négatifs : en facture, elle augmente ce que tu dois/);
    await photo(p, '12-serie-negative');
    await caseSerie(p, 'nature').getByRole('button', { name: 'C\'est un avoir' }).click();
    await expect.poll(() => p.locator('.vs-lu .vs-lu-t').innerText().then(net)).toMatch(/Sans doute$/);
    await enregistrer(p);
    await expect.poll(n.comptes, { timeout: 15_000 }).toEqual([{ numero: 'R-7', nature: 'avoir', ht: '100000', tva: '19000', ttc: '119000' }]);
    await choisir(p, 'IMG_0002.JPG');
    expect(net(await caseSerie(p, 'ligne:1').innerText())).toMatch(/Tuiles 10 × 10,000 DT = 100,000 DT · TVA à trancher taux écrit au pied, pas ici, à trancher : 0 % 19 % ✓$/);
    expect(net(await caseSerie(p, 'totalTTC').innerText())).toMatch(/^\d+ Total 150,000/);
    await photo(p, '13-serie-tuiles');
    await caseSerie(p, 'ligne:1').getByRole('button', { name: '19 %' }).click();
    await caseSerie(p, 'ligne:2').getByRole('button', { name: '0 %' }).click();
    await expect.poll(() => p.locator('.vs-lu .vs-lu-t').innerText().then(net)).toMatch(/Sans doute$/);
    await enregistrer(p);
    await expect.poll(async () => (await n.comptes()).find((x) => x.numero === 'S-9'), { timeout: 15_000 }).toEqual({ numero: 'S-9', nature: 'facture', ht: '130000', tva: '19000', ttc: '150000' });
    expect(erreurs).toEqual([]);
    await fermer();
    // La même, seule, au téléphone : l'écart du timbre se dit, et le geste qui l'éteint.
    reponse = piece('T-80', [['Courses', '1', '45.500', '45.500', '19']], { nature: 'ticket', timbre: '0.100', totalTTC: '45.500' });
    const tel = await ouvrir(n.jeton, n.ent, { viewport: { width: 390, height: 844 } });
    await lire(tel.p); await comprise(tel.p);
    expect(net(await ligneLue(tel.p, 'Total').innerText())).toMatch(/Le total fait 45,600 DT, la pièce dit 45,500 DT : la différence est le timbre \(déjà compté dans une ligne \? vide « Timbre et frais »\)/);
    await ligneLue(tel.p, 'Total').scrollIntoViewIfNeeded();
    await photo(tel.p, '14-timbre-tel');
    await tel.p.locator('#lec-remplir').click();
    await tel.p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    await tel.p.locator('[name=fees]').first().evaluate((x) => { (x as HTMLInputElement).value = ''; x.dispatchEvent(new Event('input', { bubbles: true })); x.dispatchEvent(new Event('change', { bubbles: true })); });
    await expect.poll(() => bandeau(tel.p), { timeout: 10_000 }).toBe('Lue par l\'IA Aucune case douteuse à la lecture ; les totaux tombent juste au millime.');
    expect(tel.erreurs).toEqual([]);
    await tel.fermer();
  }, 180_000);

  it('un avoir en photo se confirme, se remplit en avoir rattaché à sa facture ; « C\'est une facture » le retourne', async () => {
    const n = await nadia([{ id: 'f90', kind: 'facture', supplierId: 'port', number: 'D-090', date: '2026-10-01', dueDate: '2026-10-31', subject: '', category: '', notes: '', fees: 0, withholdingRate: 0, currency: 'DT', exchangeRate: 1, payments: [], attachments: [],
      lines: [{ label: 'Colliers', qty: 20, unit: '', unitPrice: 5, vatRate: 19, destination: 'charge', deductible: true }] }]);
    reponse = piece('AV-5', [['Retour colliers', '-3', '5.000', '-15.000', '19']], { nature: 'avoir', refFacture: 'D-090', totalHT: '-15.000', totalTVA: '-2.850', totalTTC: '-17.850' });
    const { p, erreurs, fermer } = await ouvrir(n.jeton, n.ent);
    await lire(p); await comprise(p);
    const nature = ligneLue(p, 'Nature');
    expect(net(await nature.innerText())).toMatch(/elle se lit comme un avoir : C'est un avoir C'est une facture un avoir diminue ce que tu dois au fournisseur : confirme-le · il corrige D-090, dans tes achats : il s'y rattache/);
    await photo(p, '9-avoir');
    await nature.getByRole('button', { name: 'C\'est une facture' }).click();
    // (1.390.390) Ses montants sont négatifs : dite « facture », la case reste ouverte et dit ce que ça change.
    await expect.poll(() => nature.innerText().then(net)).toMatch(/Nature ses montants sont négatifs : en facture, elle augmente ce que tu dois au fournisseur au lieu de le diminuer :/);
    expect(await p.locator('.ed-tete .ed-pill').innerText().then(net)).toBe('1 case à vérifier');
    await nature.getByRole('button', { name: 'C\'est un avoir' }).click();
    await expect.poll(() => p.locator('.ed-tete .ed-pill').innerText().then(net)).toBe('Vérifiée');
    await p.locator('#lec-remplir').click();
    await p.locator('#ac-lu-ia').waitFor({ timeout: 15_000 });
    expect(net(await p.locator('#view h1').first().innerText())).toMatch(/avoir fournisseur/i);
    await p.locator('#save').click();
    await expect.poll(n.comptes, { timeout: 15_000 }).toMatchObject([{ numero: 'AV-5', nature: 'avoir', ttc: '17850' }, { numero: 'D-090' }]);
    expect((await n.de('purchases')).find((x) => x.number === 'AV-5')?.achatLie).toBe('f90');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);
});
