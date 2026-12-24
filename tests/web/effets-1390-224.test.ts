// Le suivi des effets (1.390.224, essai C). Si Mokhtar, grossiste à Sfax, garde son carnet « pour les chèques et les
// traites » : le portefeuille était une liste en lecture seule, rien ne proposait de les remettre à la banque, et un impayé
// ne se disait qu'en ouvrant la facture. Ici : le chèque qui tombe dans cinq jours est « à remettre » ; la remise (le
// bordereau) se fait pour deux effets d'un coup, sur le compte choisi ; elle s'annule ; le chèque échu revenu impayé se dit
// depuis la Trésorerie, et la facture redevient due.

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

describe('le suivi des chèques et des traites reçus (1.390.224)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-effets-1390-224-'));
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
  const n = (x: string) => ({ '~n': x });

  it('à remettre, remis sur Attijari, de nouveau en main ; le chèque échu revient impayé depuis la Trésorerie', async () => {
    const nour = await personne('nour');
    const ent = String((await api('POST', '/entreprises-essai', nour)).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, nour);
    const client = { id: 'c1', name: 'Quincaillerie Ben Salah', city: 'Sfax', email: '', paymentTermsDays: 30, withholdingRate: 0 };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: n('8000'), openingDate: '2026-01-01', isDefault: true, statementBalance: '' } },
      { collection: 'accounts', cle: 'att', rang: 1, revision: null, contenu: { id: 'att', name: 'Attijari', kind: 'banque', bank: 'Attijari', rib: '', opening: n('0'), openingDate: '2026-01-01', isDefault: false, statementBalance: '' } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: client },
    ] })).statut).toBe(200);
    // Trois factures aux montants qui ne tombent pas ronds (TVA 19 %, un timbre), refaits à la main.
    const facture = (id: string, date: string, ht: string, rang: number) => ({ id, type: 'facture', number: '', status: 'brouillon', date, dueDate: date, clientId: 'c1', createdAt: rang, subject: 'Robinetterie',
      lines: [{ label: 'Robinetterie, lot', description: '', qty: n('1'), unit: '', unitPrice: n(ht), vatRate: 19 }],
      discountRate: 0, withholdingRate: 0, applyStamp: true, stampFee: 1, exchangeRate: '', notes: '', currency: 'DT', regimeTva: 'reel', payments: [] });
    for (const [id, date, ht, net] of [['f1', '2026-11-02', '500.123', '596.146'], ['f2', '2026-11-03', '321.456', '383.533'], ['f3', '2026-10-01', '1000.004', '1191.005']] as const) {
      const em = await api('POST', `/entreprises/${ent}/dossier-v10/emettre`, nour, { document: facture(id, date, ht, 10), client, revision: null, rang: 30, netAPayer: net });
      expect(em.statut, JSON.stringify(em.corps)).toBe(200);
    }
    const objet = async (cle: string) => ((await api('GET', `/entreprises/${ent}/dossier-v10`, nour)).corps.objets as Obj[]).find((o) => o.collection === 'documents' && o.cle === cle) as Obj;
    const regler = async (cle: string, paiement: Obj) => {
      const o = await objet(cle);
      expect((await api('POST', `/entreprises/${ent}/dossier-v10`, nour, { changements: [{ collection: 'documents', cle, rang: o.rang, revision: o.revision, contenu: { ...o.contenu, payments: [paiement] } }] })).statut).toBe(200);
    };
    await regler('f1', { id: 'ch1', date: '2026-11-16', amount: n('596.146'), method: 'cheque', reference: '0042137', accountId: 'biat', note: '', effet: { recuLe: '2026-11-10' } });
    await regler('f2', { id: 'tr1', date: '2027-01-15', amount: n('383.533'), method: 'traite', reference: 'LCN 0091', accountId: 'biat', note: '', effet: { recuLe: '2026-11-12' } });
    await regler('f3', { id: 'ch3', date: '2026-11-05', amount: n('1191.005'), method: 'cheque', reference: '0007781', accountId: 'biat', note: '', effet: { recuLe: '2026-11-01' } });

    const erreurs: string[] = [];
    const cx = await contexte(nour);
    await cx.clock.setFixedTime(new Date('2026-11-13T10:00:00+01:00'));
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    p.on('pageerror', (x) => erreurs.push(x.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/tresorerie`);
    await p.locator('#tr-effets').waitFor({ timeout: 30_000 });
    await plusTard(p);
    // Le chèque du 16/11 tombe dans trois jours : « à remettre », annoncé dans « À surveiller » ; la traite de janvier est en main.
    expect(net(await p.locator('#tr-s-remettre-l').innerText())).toContain('1 chèque à remettre à la banque : 596,146 DT');
    const rang = (ref: string) => p.locator('#tr-effets tbody tr').filter({ hasText: ref }).first();
    expect(net(await rang('0042137').innerText())).toContain('À remettre encore en main');
    expect(net(await rang('LCN 0091').innerText())).toContain('En main');
    await p.screenshot({ path: path.join(PHOTOS, 'effets-1390-224-portefeuille.png'), fullPage: true });

    // Le bordereau : le chèque déjà coché, la traite ajoutée, Attijari choisi.
    await p.locator('#tr-s-remettre').click();
    const fen = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fen.locator('#rm-tot').innerText().catch(() => '')), { timeout: 10_000 }).toBe('1 chèque · 596,146 DT');
    expect(await fen.locator('#rm-liste input[type=checkbox]:checked').count()).toBe(1);
    await fen.locator('#rm-liste label').filter({ hasText: 'LCN 0091' }).locator('input').check();
    expect(net(await fen.locator('#rm-tot').innerText())).toBe('1 chèque et 1 traite · 979,679 DT');
    await fen.locator('[name=accountId]').selectOption('att');
    await p.screenshot({ path: path.join(PHOTOS, 'effets-1390-224-bordereau.png') });
    await fen.getByRole('button', { name: 'Enregistrer la remise' }).click();
    // (1.390.410) Le bordereau à imprimer s'ouvre tout de suite ; il se rouvre ensuite depuis « Remises à la banque ».
    await expect.poll(async () => net(await p.locator('#modal-root .modal h2').last().innerText().catch(() => '')), { timeout: 5_000 }).toBe('Remise à la banque du 13/11/2026');
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Fermer' }).click();
    const paiement = async (cle: string) => ((await objet(cle)).contenu.payments as Obj[])[0] ?? {};
    await expect.poll(async () => [(await paiement('f1')).effet, (await paiement('f1')).accountId, (await paiement('f2')).effet, (await paiement('f2')).accountId], { timeout: 10_000 })
      .toEqual([{ recuLe: '2026-11-10', remisLe: '2026-11-13' }, 'att', { recuLe: '2026-11-12', remisLe: '2026-11-13' }, 'att']);
    // L'échéance ne bouge pas : le chèque arrive sur Attijari le 16/11.
    expect((await paiement('f1')).date).toBe('2026-11-16');
    await expect.poll(async () => net(await rang('0042137').innerText().catch(() => '')), { timeout: 10_000 }).toContain('Remis à la banque le 13/11/2026, Attijari');
    expect(await p.locator('#tr-s-remettre-l').count()).toBe(0);

    // La traite n'était pas partie : elle redevient « en main », la remise s'efface, le compte reste.
    await rang('LCN 0091').locator('[data-rowmenu]').click();
    await p.getByRole('menuitem', { name: /Il est encore en main/ }).click();
    await expect.poll(async () => (await paiement('f2')).effet, { timeout: 10_000 }).toEqual({ recuLe: '2026-11-12' });
    await expect.poll(async () => net(await rang('LCN 0091').innerText().catch(() => '')), { timeout: 10_000 }).toContain('En main');

    // Le chèque échu le 05/11, compté sur la BIAT, revient impayé : il se dit depuis « Effets échus ».
    const echu = p.locator('#tr-echus tbody tr').filter({ hasText: '0007781' }).first();
    expect(net(await echu.innerText())).toContain('Encaissé sur BIAT');
    await echu.locator('[data-rowmenu]').click();
    await p.getByRole('menuitem', { name: /Le chèque est revenu impayé/ }).click();
    const fenR = p.locator('#modal-root .modal').last();
    await expect.poll(async () => net(await fenR.innerText().catch(() => '')), { timeout: 10_000 }).toContain('redeviendra due de 1 191,005 DT');
    await fenR.locator('[name=frais]').fill('12,500');
    await fenR.getByRole('button', { name: 'Enregistrer le rejet' }).click();
    await expect.poll(async () => ((await objet('f3')).contenu.payments as Obj[]).map((x) => [x.date, Number(typeof x.amount === 'object' && x.amount ? x.amount['~n'] : x.amount), x.rejetDe ?? '']), { timeout: 10_000 })
      .toEqual([['2026-11-05', 1191.005, ''], ['2026-11-13', -1191.005, 'ch3']]);
    await expect.poll(async () => p.locator('#tr-echus').count(), { timeout: 10_000 }).toBe(0);

    // La facture dit la remise sous la date du chèque.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/f1`);
    await expect.poll(async () => net(await p.locator('#pay-body').innerText().catch(() => '')), { timeout: 20_000 }).toContain('10/11/2026 remis le 13/11/2026, encaissé le 16/11/2026');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);
});
