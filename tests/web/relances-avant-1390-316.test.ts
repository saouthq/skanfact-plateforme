// Relancer les factures d'avant SkanFact (1.390.316, suite des ventes d'avant, lots 298 et 302).
// Sonia a importé ses factures de 2025 depuis son ancien logiciel. Au Café du Port, deux sont échues et impayées (F-2025-120,
// 1 191,000 ; F-2025-122, reste 342,375) ; une troisième n'a pas d'échéance, une quatrième est payée ; l'Hôtel La Dune a été
// relancé avant-hier. Ce que ce parcours tient :
//   - la page Relances les montre avec les autres, chez leur client (1.390.469), au ton du plus grand retard ; la facture sans
//     échéance n'est pas en retard (rien n'invente une date), la payée non plus, la relancée attend sa réponse ;
//   - le menu, la phrase du haut et l'onglet les comptent (un chiffre et la liste qu'il annonce) ;
//   - « E-mail » : un message, les deux numéros, leurs dates, ce qui reste dû et le total, sans lien ni PDF ;
//   - « Je l'ai envoyé » note la relance SUR les factures d'avant ; elles attendent alors leur réponse.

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
const NOUS = '7654323D/A/M/000';
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('relancer les factures d\'avant SkanFact, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-relance-avant-'));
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
  const vente = (id: string, client: string, numero: string, date: string, echeance: string, ttc: string, reste: string, rappels: object[] = []) => ({ collection: 'ventesAvant', cle: id, rang: 0, revision: null,
    contenu: { id, number: numero, date, dueDate: echeance, clientId: client, subject: '', ttc: { '~n': ttc }, reste: { '~n': reste }, paye: reste === '0', payeLe: '', payments: [], source: 'import', importeLe: '2026-12-01', reminders: rappels } });
  const jour = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

  it('Sonia relance le Café du Port pour ses deux factures d\'avant échues, d\'un seul message', async () => {
    const email = `sonia-relance-avant-${Date.now()}@exemple.tn`;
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
      { collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision ?? null, contenu: { ...fiche?.contenu, name: 'Torréfaction Sonia', matricule: NOUS } },
      { collection: 'clients', cle: 'port', rang: 0, revision: null, contenu: { id: 'port', name: 'Café du Port', matricule: '', email: 'compta@cafeduport.tn' } },
      { collection: 'clients', cle: 'dune', rang: 1, revision: null, contenu: { id: 'dune', name: 'Hôtel La Dune', matricule: '' } },
      // Deux échues chez le Café du Port ; une sans échéance (pas en retard), une payée ; à l'Hôtel La Dune, une relancée
      // avant-hier, qui attend sa réponse.
      vente('va120', 'port', 'F-2025-120', '2025-12-20', '2026-01-20', '1191', '1191'),
      vente('va122', 'port', 'F-2025-122', '2025-12-29', '2026-02-10', '842.375', '342.375'),
      vente('va121', 'port', 'F-2025-121', '2025-12-28', '', '500', '500'),
      vente('va118', 'port', 'F-2025-118', '2025-12-02', '2026-01-02', '96', '0'),
      vente('va130', 'dune', 'F-2025-130', '2025-11-30', '2025-12-30', '2400', '2400', [{ date: jour(-2), level: 3, channel: 'email' }]),
    ] });
    expect(ok.statut, JSON.stringify(ok.corps)).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/relances`);
    await plusTard(p);
    // (1.390.469) Elles sont avec les autres, chez leur client : une ligne, un message. Ni la payée, ni celle sans échéance.
    const port = p.locator('tr[data-groupe=port]'), onglets = async () => (await p.locator('#rl-onglets [role=tab]').allInnerTexts()).map(net);
    await port.waitFor({ timeout: 20_000 });
    expect(await p.locator('#r-jour tr[data-groupe]').count()).toBe(1);
    expect(net(await port.innerText())).toMatch(/Café du Port 2 factures \d+ jours depuis le 20\/01(\/2026)? 1 533,375 jamais relancé Rappel Numéro E-mail$/);
    expect(net(await p.locator('#rl-dit').innerText())).toMatch(/^1 client à relancer : 1 533,375 (DT|TND) à récupérer depuis plus de 45 jours$/);
    // L'Hôtel La Dune, relancé avant-hier, attend sa réponse.
    expect(await onglets()).toEqual(['Aujourd\'hui 2', 'En attente 1']);
    await expect.poll(async () => net(await p.locator('#nav-relances').innerText())).toBe('2');
    // Une facture d'avant n'a pas de page à ouvrir : la ligne le dit, sans lien.
    await port.locator('[data-plier]').click();
    expect((await p.locator('.rl-fn').allInnerTexts()).map(net)).toEqual(['F-2025-120 d\'avant SkanFact', 'F-2025-122 d\'avant SkanFact']);
    expect(await p.locator('.rl-fn a').count()).toBe(0);
    expect(net(await p.locator('.rl-fm').nth(1).innerText())).toMatch(/^342,375 (DT|TND) sur 842,375 (DT|TND)$/);
    await p.screenshot({ path: path.join(PHOTOS, 'relances-avant-1.png') });

    // Un paiement : la fenêtre groupée ne connaît que les factures de SkanFact. Ici, on demande laquelle est payée (le bouton ne faisait rien).
    const paiement = p.locator('#modal-root .modal').last();
    await port.locator('[data-rowmenu]').click();
    await p.locator('.row-menu').getByText('Paiement reçu…', { exact: true }).click();
    await expect.poll(async () => net(await paiement.innerText().catch(() => ''))).toMatch(/^Quelle facture est payée \? Café du Port F-2025-120 échue le 20\/01\/2026 1 191,000 (DT|TND) F-2025-122 échue le 10\/02\/2026 342,375 (DT|TND) Annuler$/);
    await p.locator('[data-payer=va122]').click();
    await expect.poll(async () => net(await paiement.locator('h2').innerText())).toBe('Encaisser F-2025-122');
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.locator('[data-rel-client="port"][data-par="email"]').click();
    const fen = p.locator('#modal-root .modal').filter({ has: p.locator('#rgf') });
    await expect.poll(() => fen.isVisible(), { timeout: 10_000 }).toBe(true);
    expect(net(await fen.locator('h2').innerText())).toBe('Relancer Café du Port');
    expect(await fen.locator('[data-fac]').count()).toBe(2);
    expect(await fen.locator('[name=to]').inputValue()).toBe('compta@cafeduport.tn');
    const corps = (await fen.locator('[name=body]').inputValue()).replace(/[\u00a0\u202f]/g, ' ');
    expect(corps).toContain('- F-2025-120 du 20/12/2025, échue le 20/01/2026 : 1 191,000');
    expect(corps).toContain('- F-2025-122 du 29/12/2025, échue le 10/02/2026 : il reste 342,375');
    expect(corps).toContain('Total dû : 1 533,375');
    expect(corps).not.toMatch(/https?:|\.pdf|F-2025-121|F-2025-118/i);
    expect(net(await fen.locator('#ok').innerText())).toBe('Envoyer la relance des 2 factures');
    await p.screenshot({ path: path.join(PHOTOS, 'relances-avant-2.png') });
    await fen.locator('#ok').click();
    await p.locator('#rg-envoye').click();

    // Notée sur les deux factures d'avant, au ton du premier message (jamais relancées) ; elles attendent leur réponse.
    await expect.poll(async () => net(await p.locator('#toast').innerText())).toBe('Relance notée sur 2 factures de Café du Port. Annuler');
    await expect.poll(onglets).toEqual(['Aujourd\'hui', 'En attente 3']);
    expect(net(await p.locator('#rl-dit').innerText())).toMatch(/^Personne à relancer aujourd'hui : 3 factures attendent, la prochaine revient le /);
    await expect.poll(() => p.locator('#nav-relances').isHidden()).toBe(true);
    const notes = await p.evaluate(() => (window as unknown as { __data: { ventesAvant: { id: string, reminders?: { level: number, channel: string, groupe?: boolean }[], emails?: unknown[] }[] } }).__data.ventesAvant
      .map((v) => [v.id, (v.reminders || []).map((x) => `${x.level}-${x.channel}-${x.groupe ? 'g' : ''}`).join(','), (v.emails || []).length]));
    expect(notes.sort()).toEqual([['va118', '', 0], ['va120', '1-email-g', 1], ['va121', '', 0], ['va122', '1-email-g', 1], ['va130', '3-email-', 0]]);
    await expect.poll(async () => {
      const v = (await objets()).find((o) => o.collection === 'ventesAvant' && o.cle === 'va122');
      return ((v?.contenu.reminders as unknown[]) || []).length;
    }, { timeout: 15_000 }).toBe(1);
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 180_000);
});
