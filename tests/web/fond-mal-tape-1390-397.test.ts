// Un fond de caisse mal tapé, à l'écran (1.390.397, essai S40 ; docs/caisse.md, « Un fond mal tapé se corrige »). Le dernier Z comptait
// 1 120 ; Ines tape 1 210. Son Z ne l'accuse pas de 90 dinars que personne n'a pris, et Salma l'annule d'une réponse. Le lendemain, la même
// faute se corrige la caisse ouverte ; corriger vers un tiroir plus maigre que ce que SkanFact gardait demande le code de Salma.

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
const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const enClair = jour.split('-').reverse().join('/');

describe('un fond mal tapé, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-mal-tape-'));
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

  it('le Z d\'Ines dit qu\'il ne manque sans doute rien, Salma annule l\'écart ; le lendemain, le fond se corrige la caisse ouverte', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-mt-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
    };
    const s = await inscrire('Salma', 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', s.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: s.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Salma', type: 'navigateur' } });
    const salma = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', salma, { raisonSociale: 'Maison Yasmine' })).corps.id);
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as { collection: string; cle: string; revision: number; contenu: object }[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    const compte = (id: string, name: string, kind: string, rang: number, opening: number) => ({ collection: 'accounts', cle: id, rang, revision: null, contenu: { id, name, kind, bank: '', rib: '', opening, openingDate: jour, isDefault: kind === 'banque', statementBalance: '', notes: '' } });
    const pose = await api('POST', `/entreprises/${ent}/dossier-v10`, salma, { changements: [
      { collection: '_racine', cle: 'company', rang: null, revision: fiche ? fiche.revision : null, contenu: { ...(fiche ? fiche.contenu : {}), setupDone: true, name: 'Maison Yasmine', managerName: 'Salma' } },
      compte('k-caisse', 'Caisse', 'caisse', 0, 1120), compte('k-biat', 'BIAT', 'banque', 1, 0),
      { collection: 'catalog', cle: 'foulard', rang: 0, revision: null, contenu: { id: 'foulard', label: 'Foulard', unit: 'u', unitPrice: 30, vatRate: 0 } },
    ] });
    expect(pose.statut, JSON.stringify(pose.corps)).toBe(200);
    expect((await api('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma, { code: '4826' })).statut).toBe(200);
    const p0 = await inscrire('Ines', 'Comptoir');
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, salma, { email: p0.email, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', p0.jeton, { jeton: inv })).statut).toBe(200);
    const ines = p0.jeton;
    // Hier soir : le Z comptait 1 120.
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, ines, { fond: '1120', origine: 'a_preciser' })).statut).toBe(200);
    expect(((await api('POST', `/entreprises/${ent}/caisse/fermer`, ines, { compte: '1120' })).corps.z as { ecart: string }).ecart).toBe('0.000');

    const erreurs: string[] = [];
    const ouvrir = async (jeton: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.addInitScript((j) => { if (!location.protocol.startsWith('http')) return; if (!sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); }, jeton);
      const p = await cx.newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
      await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
      for (let k = 0; k < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); k++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
      return { cx, p, texte: async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => '')), photo: (nom: string) => p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, `mal-tape-${nom}.png`) }) };
    };

    // Ines ouvre avec 1 210, confirme, vend un foulard, et compte son tiroir : 1 150.
    const c = await ouvrir(ines);
    const ouvrirLaCaisse = async (fond: string) => {
      await c.p.locator('#cs-fond').fill(fond); await c.p.locator('#cs-ouvrir').click();
      const oui = c.p.locator('#modal-root #ok');
      await expect.poll(async () => await oui.count() + await c.p.locator('#cs-ouverte').count(), { timeout: 10_000 }).toBeGreaterThan(0);
      if (await oui.count()) await oui.click();
      await expect.poll(() => c.texte('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Ines/);
    };
    await ouvrirLaCaisse('1210');
    await c.p.locator('#cs-articles .cs-art', { hasText: 'Foulard' }).click();
    await c.p.locator('#cs-encaisser').click(); await c.p.locator('#cs-valider').click();
    await expect.poll(() => c.p.locator('#cs-nouvelle').count(), { timeout: 10_000 }).toBe(1);
    await c.p.locator('#cs-nouvelle').click();
    await c.p.locator('#cs-menu-bouton').click(); await c.p.locator('#cs-fermer').click();
    await c.p.locator('#cs-tape summary').click(); await c.p.locator('#cs-compte').fill('1150'); await c.p.locator('#cs-z').click();
    await expect.poll(() => c.texte('#cs-z-ecart'), { timeout: 10_000 })
      .toBe('Il ne manque sans doute rien : à l\'ouverture, le fond tapé dépassait de 90,000 DT ce que SkanFact gardait. Dis-le à Salma : « le fond était mal tapé » remet les comptes justes. Le Z est figé : il garde ces chiffres.');
    expect(await c.p.locator('#cs-z-table .warn-text').count()).toBe(0);
    expect(await c.p.locator('#cs-z-mal-tape').count()).toBe(0);
    await c.photo('1-z-ines');
    await c.p.locator('#cs-z-ok').click();

    // Salma : la réponse qui manquait est en premier, et le Z se relit avec elle.
    const b = await ouvrir(salma);
    await expect.poll(() => b.texte('#cs-fonds'), { timeout: 10_000 }).toMatch(/Ines a ouvert la caisse avec 90,000 DT de plus que ce que SkanFact gardait/);
    await b.p.locator('#cs-fonds [data-fond]').click();
    expect(await b.texte('#cs-fond-au-z')).toBe('Le Z a trouvé 90,000 DT de moins que prévu dans le tiroir : le fond a sans doute été mal tapé.');
    expect((await b.p.locator('#cs-fond-dit option').allInnerTexts()).map(net)).toEqual(['Choisis…', 'mal tapés à l\'ouverture : le tiroir contenait 1 120,000 DT', 'apportés par le gérant', 'retirés de « BIAT »']);
    await b.p.locator('#cs-fond-dit').selectOption('mal-tape');
    await b.photo('2-dire');
    await b.p.locator('#cs-fond-ok').click();
    await expect.poll(() => b.texte('#toast'), { timeout: 10_000 }).toBe('Noté : la Trésorerie et la comptabilité ne comptent plus cet écart. Le Z garde ses chiffres.');
    await expect.poll(() => b.p.locator('#cs-fonds').count(), { timeout: 10_000 }).toBe(0);
    await b.p.locator('#cs-tabs [data-tab=tickets]').click();
    await b.p.locator('#cs-z-liste [data-z]').first().click();
    await expect.poll(() => b.texte('#cs-z-ecart'), { timeout: 10_000 }).toBe(`Le fond était mal tapé à l'ouverture (dit par Salma le ${enClair}) : le tiroir tombait juste. Le Z est figé : il garde ces chiffres.`);
    expect(await b.texte('#cs-z-table')).toContain('Écart − 90,000 DT');
    await b.photo('3-z-relu');
    await b.p.locator('#cs-z-ok').click();
    // La Trésorerie dit le tiroir compté, et la perte n'existe plus.
    const solde658 = () => b.p.evaluate((j) => { const w = window as unknown as { SkanCore: { journalEntries(d: unknown, c: unknown, p: unknown): { account: string; debit: number; credit: number }[] }; __data: { company: unknown } };
      const l = w.SkanCore.journalEntries(w.__data, w.__data.company, { from: j, to: j }); const s1 = (k: string) => l.filter((x) => x.account.startsWith(k)).reduce((t, x) => t + Math.round((x.debit - x.credit) * 1000), 0); return [s1('658'), s1('471')]; }, jour);
    expect(await solde658()).toEqual([0, 0]);

    // Le lendemain, la même faute : elle se corrige au comptoir, sans code.
    await c.p.reload();
    await expect.poll(() => c.p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    await ouvrirLaCaisse('1510');
    await c.p.locator('#cs-menu-bouton').click(); await c.p.locator('#cs-fond-corriger').click();
    expect(await c.texte('.modal p')).toBe('Tu as ouvert la caisse avec 1 510,000 DT. Tape ce que le tiroir contenait vraiment à ce moment-là, sans les ventes ni l\'argent mis ou pris depuis.');
    await c.p.locator('#fc-ok').click();
    expect(await c.texte('#toast')).toBe('Tape ce que le tiroir contenait à l\'ouverture.');
    await c.p.locator('#fc-fond').fill('1150');
    await c.photo('4-corriger');
    await c.p.locator('#fc-ok').click();
    await expect.poll(() => c.texte('#toast'), { timeout: 10_000 }).toBe('Fond corrigé : 1 150,000 DT. Le Z le dira.');
    await expect.poll(() => c.texte('#cs-ouverte'), { timeout: 10_000 }).toContain('fond 1 150,000 DT');
    // Le même montant retapé : rien n'a été corrigé, et le Z n'en dira rien.
    await c.p.locator('#cs-menu-bouton').click(); await c.p.locator('#cs-fond-corriger').click();
    await c.p.locator('#fc-fond').fill('1 150'); await c.p.locator('#fc-ok').click();
    await expect.poll(() => c.texte('#toast'), { timeout: 10_000 }).toBe('C\'est déjà le fond enregistré : rien n\'a changé.');

    // Vers un tiroir plus maigre : le code de Salma, demandé quand il le faut (au téléphone, en sombre).
    await c.p.setViewportSize({ width: 390, height: 844 });
    await c.p.evaluate(() => document.body.classList.add('dark'));
    await c.p.locator('#cs-menu-bouton').click(); await c.p.locator('#cs-fond-corriger').click();
    await c.p.locator('#fc-fond').fill('1100'); await c.p.locator('#fc-ok').click();
    await expect.poll(() => c.p.locator('#rd-code').count(), { timeout: 10_000 }).toBe(1);
    expect(await c.texte('#fc-refus')).toBe('Ce fond s\'éloigne de ce que SkanFact gardait pour ce tiroir, ou passe de l\'autre côté : il se corrige avec le code d\'un responsable présent.');
    await c.photo('5-code');
    await c.p.locator('#rd-code').fill('4826'); await c.p.locator('#fc-ok').click();
    await expect.poll(() => c.texte('#toast'), { timeout: 10_000 }).toBe('Fond corrigé : 1 100,000 DT. Le Z le dira.');
    await c.p.evaluate(() => document.body.classList.remove('dark'));
    await c.p.setViewportSize({ width: 1440, height: 900 });
    await c.p.locator('#cs-menu-bouton').click(); await c.p.locator('#cs-fermer').click();
    await c.p.locator('#cs-tape summary').click(); await c.p.locator('#cs-compte').fill('1100'); await c.p.locator('#cs-z').click();
    await expect.poll(() => c.texte('#cs-z-ecart'), { timeout: 10_000 }).toBe('Le tiroir tombe juste. Le Z est figé : il garde ces chiffres.');
    expect(await c.texte('#cs-z-table')).toMatch(/Fond de caisse 1 100,000 DT corrigé le \d\d\/\d\d,? \d\d:\d\d par Ines ; avant 1 510,000 DT corrigé le \d\d\/\d\d,? \d\d:\d\d par Ines, avec l'accord de Salma ; avant 1 150,000 DT/);
    await c.photo('6-z-corrige');
    await c.cx.close();

    // Salma tient la caisse à son tour : sa Trésorerie suit la correction sans relire la page.
    await b.p.reload();
    await expect.poll(() => b.p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    const aSalma = () => b.p.evaluate(async () => { const w = window as unknown as { skanfact: { ouvrirCaisse(f: string, c?: string, o?: string): Promise<{ id: string }>; corrigerLeFond(f: string): Promise<unknown> }; __data: { movements: { id: string; amount: number }[] } };
      const { id } = await w.skanfact.ouvrirCaisse('1200', undefined, 'a_preciser'), lire = () => w.__data.movements.filter((m) => m.id === `fond-${id}`).map((m) => m.amount), avant = lire();
      await w.skanfact.corrigerLeFond('1130'); const pendant = lire();
      await w.skanfact.corrigerLeFond('1100'); return [avant, pendant, lire()]; });
    expect(await aSalma()).toEqual([[100], [30], []]);
    await b.cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
