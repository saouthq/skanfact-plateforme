// L'argent d'une ouverture, à l'écran, après relecture (1.390.391 ; docs/caisse.md, « Le fond de l'ouverture entre dans la
// Trésorerie »). Salma tape dans la Trésorerie le virement que deux ouvertures attendent : un seul le dit, et les deux tiroirs tombent
// juste. Son comptable interne ne lit pas à l'accueil une question qu'il ne peut pas répondre. Un mois clôturé ne bouge plus.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };

describe('l\'argent d\'une ouverture, entre deux tiroirs', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-deux-tiroirs-'));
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
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/[\s\u202f]+/g, ' ').trim();
  const jourDe = (n: number) => new Date(Date.now() - n * 86_400_000).toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
  const jour = jourDe(0);

  it('Salma tape le virement que deux ouvertures attendent : 60 et 40, plus rien à préciser ; le comptable n\'a pas la question ; un mois clôturé ne bouge plus', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-tiroirs-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
    };
    const s = await inscrire('Salma', 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', s.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: s.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Salma', type: 'navigateur' } });
    const salma = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', salma, { raisonSociale: 'Maison Yasmine' })).corps.id);
    const lire = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as Objet[];
    const envoyer = async (changements: unknown[]) => { const x = await api('POST', `/entreprises/${ent}/dossier-v10`, salma, { changements }); expect(x.statut, JSON.stringify(x.corps)).toBe(200); };
    const fiche = (await lire()).find((o) => o.collection === '_racine' && o.cle === 'company');
    const compte = (id: string, name: string, kind: string, rang: number, opening: number) => ({ collection: 'accounts', cle: id, rang, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening, openingDate: jourDe(5), isDefault: kind === 'banque', statementBalance: '', notes: '' } });
    await envoyer([
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, name: 'Maison Yasmine', managerName: 'Salma', city: 'Tunis' } },
      compte('k-bas', 'Rez-de-chaussée', 'caisse', 0, 0), compte('k-biat', 'BIAT', 'banque', 1, 0),
    ]);
    const membre = async (nom: string, poste: string, role: string) => {
      const p = await inscrire(nom, poste);
      const inv = String((await api('POST', `/entreprises/${ent}/invitations`, salma, { email: p.email, roles: [role] })).corps.jeton);
      expect((await api('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
      return p.jeton;
    };
    const ines = await membre('Ines', 'Comptoir du bas', 'caissier'), rania = await membre('Rania', 'Comptoir du haut', 'caissier');
    const sonia = await membre('Sonia', 'Bureau de Sonia', 'comptabilite_interne');
    const etage = String((await api('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).corps.id);
    const ouvrirCaisse = async (jeton: string, fond: string, caisse?: string) => String((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, origine: 'a_preciser', ...(caisse ? { caisse } : {}) })).corps.id);
    const fermer = async (jeton: string, compte2: string) => ((await api('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte: compte2 })).corps.z as { ecart: string }).ecart;
    // L'étage a cent dinars, apportés par Salma. Le lendemain il en a soixante, et le rez-de-chaussée quarante : deux questions.
    const premier = await ouvrirCaisse(rania, '100', etage);
    expect((await api('PUT', `/entreprises/${ent}/caisse/fond/${premier}`, salma, { origine: 'apport' })).statut).toBe(200);
    expect(await fermer(rania, '100')).toBe('0.000');
    await ouvrirCaisse(rania, '60', etage);
    await ouvrirCaisse(ines, '40');

    const erreurs: string[] = [];
    const ouvrir = async (jeton: string, ancre: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.addInitScript((j) => { if (!location.protocol.startsWith('http')) return; if (!sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); }, jeton);
      const p = await cx.newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.goto(`${serveur.adresse}/v10/?e=${ent}${ancre}`);
      const plusTard = async () => { for (let k = 0; k < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); k++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
      return { cx, p, plusTard, texte: async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => '')) };
    };
    const QUESTION = 'à préciser';
    const taper = async (x: Awaited<ReturnType<typeof ouvrir>>, date = '') => {
      await x.p.locator('#new-move').click();
      const f = x.p.locator('#modal-root #mf2');
      await f.locator('[name=kind]').selectOption('virement');
      if (date) await x.p.evaluate((d) => { const i = document.querySelector('#modal-root #mf2 [name=date]') as HTMLInputElement; i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); }, date);
      await f.locator('[name=amount]').fill('40');
      await f.locator('[name=accountId]').selectOption(`caisse-${etage}`);
      await f.locator('[name=versAccountId]').selectOption('k-bas');
      await x.p.locator('#modal-root #ok').last().click();
      await expect.poll(async () => net(await x.p.locator('#modal-root .modal-bg').last().innerText().catch(() => '')), { timeout: 5_000 }).toContain('Ces 40,000 DT sont déjà notés');
      await x.p.locator('#modal-root .modal-bg').last().locator('#ok').click();
    };

    // Sonia tient la comptabilité : l'accueil ne lui demande pas ce que la page Caisse ne lui montrerait pas. Le même virement, tapé par
    // elle, s'arrête : la réponse est à Salma, et rien ne s'écrit deux fois.
    const c = await ouvrir(sonia, '#/dashboard');
    await expect.poll(() => c.texte('#view h1'), { timeout: 20_000 }).not.toBe('');
    await c.plusTard();
    await c.p.waitForTimeout(1_000);
    expect(await c.texte('#view')).not.toContain(QUESTION);
    await c.p.evaluate(() => { location.hash = '#/tresorerie'; });
    await c.p.locator('#new-move').waitFor({ timeout: 15_000 });
    await taper(c);
    await expect.poll(async () => net(await c.p.locator('#modal-root .modal-bg').last().innerText().catch(() => '')), { timeout: 5_000 }).toContain('Salma répond sur la page Caisse, d\'un geste, et les deux tiroirs tombent juste. Rien n\'est enregistré ici.');
    await c.cx.close();
    expect((await lire()).filter((o) => o.collection === 'movements' && o.contenu.kind === 'virement')).toHaveLength(0);

    // Salma, elle, a la question ; elle tape son virement dans la Trésorerie, et dit que c'est le même argent.
    const b = await ouvrir(salma, '#/dashboard');
    await expect.poll(() => b.texte('#view'), { timeout: 20_000 }).toContain('2 ouvertures de caisse à préciser');
    await b.plusTard();
    await b.p.evaluate(() => { location.hash = '#/tresorerie'; });
    await b.p.locator('#new-move').waitFor({ timeout: 15_000 });
    await taper(b);
    await expect.poll(() => b.texte('#toast'), { timeout: 10_000 }).toBe(`Noté à la date de l'ouverture, ${jour.split('-').reverse().join('/')} : les deux tiroirs tombent juste.`);
    const solde = async (nom: string) => net(await b.p.locator('#tr-comptes .tr-compte', { hasText: nom }).first().locator('.tr-c-solde > b').innerText().catch(() => ''));
    await expect.poll(async () => [await solde('Étage'), await solde('Rez-de-chaussée')], { timeout: 10_000 }).toEqual(['60,000 DT', '40,000 DT']);
    await b.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroirs-1-virement.png') });
    expect((await api('GET', `/entreprises/${ent}/caisse`, salma)).corps).not.toHaveProperty('fonds');
    expect([await fermer(rania, '60'), await fermer(ines, '40')]).toEqual(['0.000', '0.000']);

    // Une ouverture d'avant-hier, encore à préciser, et la période close jusqu'à hier : la question le dit au lieu de changer un mois
    // transmis au comptable.
    const vieux = await ouvrirCaisse(ines, '45');
    const objets = await lire(), m = objets.find((o) => o.cle === `fond-${vieux}`), clos = objets.find((o) => o.collection === '_racine' && o.cle === 'closedUntil');
    await envoyer([{ collection: 'movements', cle: `fond-${vieux}`, rang: 9, revision: m?.revision, contenu: { ...m?.contenu, date: jourDe(2) } }, { collection: '_racine', cle: 'closedUntil', rang: null, revision: clos?.revision ?? null, contenu: jourDe(1) }]);
    await b.p.goto('about:blank');
    await b.p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await b.p.locator('#cs-fonds [data-fond]').click({ timeout: 20_000 });
    await expect.poll(() => b.texte('#modal-root .modal h2'), { timeout: 5_000 }).toBe('Période clôturée');
    expect(await b.p.locator('#modal-root #cs-fond-dit').count()).toBe(0);
    await b.p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tiroirs-2-cloture.png') });
    await b.cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
