// Encaisser une facture d'avant SkanFact, à la souris (1.390.302).
// Hela a importé ses factures de 2025 (lot 298). Deux restent dues : F-2025-120 au Café du Port (1 191,000 DT, échue le
// 20/01/2026) et F-2025-121 (500,000 DT, sans échéance). Ce que ce parcours tient :
//   - l'accueil les dit à côté de « On te doit » (« et 1 691,000 d'avant SkanFact ») ; le lien ouvre leur liste, avec le
//     même total (une fonction compte et liste) ;
//   - « Encaisser » : 691,125 reçus par chèque sur F-2025-120 ; le reste (499,875) se lit aussitôt dans la liste et à
//     l'accueil ; « Annuler » remet tout ; réencaissé, la Trésorerie le montre sur la BIAT ;
//   - un montant trop grand est refusé en le disant, la case montrée, et rien n'est enregistré.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { libererMatricule } from '../matricule-libre.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const NOUS = '7654322C/A/M/000';
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('encaisser une facture d\'avant SkanFact, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-avant-'));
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
  const net = (x: string) => x.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
  const vente = (id: string, numero: string, date: string, echeance: string, ttc: string) => ({ collection: 'ventesAvant', cle: id, rang: 0, revision: null,
    contenu: { id, number: numero, date, dueDate: echeance, clientId: 'port', subject: '', ttc: { '~n': ttc }, reste: { '~n': ttc }, paye: false, payeLe: '', payments: [], source: 'import', importeLe: '2026-12-01' } });

  it('Hela encaisse en partie F-2025-120 : la liste, l\'accueil et la Trésorerie disent le même reste ; « Annuler » défait', async () => {
    const email = `hela-avant-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Hela', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const c = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: c.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Torréfaction Hela' })).corps.id);
    const objets = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
    const fiche = (await objets()).find((o) => o.collection === '_racine' && o.cle === 'company');
    await libererMatricule(inject('pgAdmin'), NOUS);
    const ok = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Torréfaction Hela', matricule: NOUS } },
      { collection: 'accounts', cle: 'biat', rang: 0, revision: null, contenu: { id: 'biat', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: { '~n': '0' }, openingDate: '2026-01-01', isDefault: true } },
      { collection: 'accounts', cle: 'tiroir', rang: 1, revision: null, contenu: { id: 'tiroir', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: { '~n': '0' }, openingDate: '2026-01-01', isDefault: false } },
      { collection: 'clients', cle: 'port', rang: 0, revision: null, contenu: { id: 'port', name: 'Café du Port', matricule: '' } },
      vente('va120', 'F-2025-120', '2025-12-20', '2026-01-20', '1191'),
      vente('va121', 'F-2025-121', '2025-12-28', '', '500'),
    ] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/dashboard`);
    await plusTard(p);

    // L'accueil : « On te doit » dit les factures d'avant à part, en retard (l'une est échue).
    const lien = p.locator('#a-avant');
    await expect.poll(() => lien.count(), { timeout: 20_000 }).toBe(1);
    expect(net(await lien.innerText())).toMatch(/^et 1 691,000 d'avant SkanFact$/);
    expect(await p.locator('[data-stat="encaisser"] .x').getAttribute('class')).toContain('alerte');
    // Aucune facture émise dans SkanFact : la carte ne dit pas « rien à encaisser » à côté de 1 691,000.
    expect(net(await p.locator('[data-stat="encaisser"] .sub').innerText())).toMatch(/^(DT|TND) · aucune facture SkanFact à encaisser$/);
    await lien.click();

    // La liste : la même somme, la plus en retard d'abord.
    const liste = p.locator('#modal-root .modal').filter({ has: p.locator('#va-liste') });
    await expect.poll(() => liste.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await liste.locator('#va-t').innerText())).toMatch(/^2 factures d'avant SkanFact · 1 691,000 (DT|TND) à encaisser, dont 1 191,000 (DT|TND) en retard$/);
    expect(await liste.locator('#va-liste tbody tr td:nth-child(2) b').allInnerTexts()).toEqual(['F-2025-120', 'F-2025-121']);
    await liste.locator('[data-va-encaisser="va120"]').click();

    // La fenêtre « Encaisser » : trop, puis juste. Le refus montre la case ; rien n'est enregistré.
    const fen = p.locator('#modal-root .modal').filter({ has: p.locator('#va-ok') });
    await expect.poll(() => fen.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await fen.locator('h2').innerText())).toBe('Encaisser F-2025-120');
    expect(await fen.locator('#va-montant').inputValue().then(net)).toBe('1 191,000');
    await fen.locator('#va-montant').fill('1191,001');
    await fen.locator('#va-ok').click();
    await expect.poll(async () => net(await fen.locator('#va-refus').innerText())).toMatch(/^Le montant reçu \(1 191,001.*\) dépasse ce qui reste à encaisser \(1 191,000.*\)\.$/);
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('va-montant');
    await fen.locator('#va-montant').fill('691,125');
    expect(await fen.locator('#va-refus').isHidden()).toBe(true);
    // Des espèces vont dans la caisse, un chèque à la banque.
    await fen.locator('#va-mode').selectOption('especes');
    expect(await fen.locator('#va-compte').inputValue()).toBe('tiroir');
    await fen.locator('#va-mode').selectOption('cheque');
    expect(await fen.locator('#va-compte').inputValue()).toBe('biat');
    await fen.locator('#va-ref').fill('CHQ 0081123');
    await p.screenshot({ path: path.join(PHOTOS, 'ventes-avant-encaisser.png') });
    await fen.locator('#va-ok').click();
    await expect.poll(() => fen.count()).toBe(0);

    // Aussitôt : la liste redit le reste ; l'accueil derrière aussi.
    await expect.poll(async () => net(await liste.locator('#va-t').innerText())).toMatch(/^2 factures d'avant SkanFact · 999,875 (DT|TND) à encaisser, dont 499,875 (DT|TND) en retard$/);
    // « Annuler » remet tout.
    await p.locator('#toast-undo').click();
    await expect.poll(async () => net(await liste.locator('#va-t').innerText())).toMatch(/^2 factures d'avant SkanFact · 1 691,000/);
    // Réencaissé, puis enregistré au serveur.
    await liste.locator('[data-va-encaisser="va120"]').click();
    await expect.poll(() => fen.isVisible(), { timeout: 10_000 }).toBe(true);
    await fen.locator('#va-montant').fill('691,125');
    await fen.locator('#va-mode').selectOption('cheque');
    await fen.locator('#va-ok').click();
    await expect.poll(() => fen.count()).toBe(0);
    await liste.getByRole('button', { name: 'Fermer' }).click();
    await expect.poll(async () => net(await p.locator('#a-avant').innerText())).toMatch(/^et 999,875 d'avant SkanFact$/);
    await expect.poll(async () => {
      const v = (await objets()).find((o) => o.collection === 'ventesAvant' && o.cle === 'va120');
      return JSON.stringify(v?.contenu.reste);
    }, { timeout: 15_000 }).toMatch(/499\.875/);

    // La Trésorerie : l'encaissement sur la BIAT, au nom du client.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/tresorerie`);
    await plusTard(p);
    await expect.poll(() => p.locator('#t-tabs').count(), { timeout: 20_000 }).toBe(1);
    await p.locator('#t-tabs').getByRole('tab', { name: /^Mouvements/ }).click();
    const ligne = p.locator('#t-moves tbody tr').filter({ hasText: 'F-2025-120' });
    await expect.poll(() => ligne.count(), { timeout: 20_000 }).toBe(1);
    const texte = net(await ligne.innerText());
    expect(texte).toContain('Café du Port');
    expect(texte).toContain('691,125');

    // La fiche du client : ses factures d'avant, ce qui reste, et « Encaisser » sur celle qui n'est pas soldée.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/client/port`);
    await plusTard(p);
    await expect.poll(() => p.locator('[data-onglet="avant"]').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    await p.locator('[data-onglet="avant"]').first().click();
    await expect.poll(async () => net(await p.locator('#cf-avant-t').innerText()), { timeout: 10_000 }).toMatch(/^2 factures d'avant SkanFact · 1 691,000 .* · 999,875 .* restent à encaisser$/);
    expect(net(await p.locator('#cf-avant tbody tr').filter({ hasText: 'F-2025-120' }).innerText())).toContain('1 règlement noté');
    expect(await p.locator('#cf-avant [data-va-encaisser]').count()).toBe(2);
    await p.locator('#cf-avant [data-va-encaisser="va121"]').click();
    await expect.poll(async () => net(await fen.locator('h2').innerText()), { timeout: 10_000 }).toBe('Encaisser F-2025-121');
    await fen.getByRole('button', { name: 'Fermer' }).click();
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 180_000);
});
