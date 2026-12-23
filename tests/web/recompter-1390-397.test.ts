// Un gros écart se recompte avant de fermer, à l'écran (1.390.397, revue UE2 ; docs/caisse.md, « Un gros écart se recompte »). Ines oublie un
// billet de dix : « Ton compte ne tombe pas juste. Tu recomptes ? », sans un montant. Elle recompte, la caisse se ferme juste. Le lendemain, au
// téléphone, l'écart reste : elle ferme quand même, et dit ce qu'elle en sait. Salma lit le premier compte et le mot, et règle l'écart.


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

describe('un gros écart se recompte, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-recompter-'));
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

  it('Ines compte dix dinars de moins : on lui propose de recompter, une fois ; Salma lit le premier compte, et le mot de l\'écart qui reste', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-rc-${Date.now()}@exemple.tn`;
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
      compte('k-caisse', 'Caisse', 'caisse', 0, 50), compte('k-biat', 'BIAT', 'banque', 1, 0),
      { collection: 'catalog', cle: 'foulard', rang: 0, revision: null, contenu: { id: 'foulard', label: 'Foulard', unit: 'u', unitPrice: 30, vatRate: 0 } },
    ] });
    expect(pose.statut, JSON.stringify(pose.corps)).toBe(200);
    expect((await api('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma, { code: '4826' })).statut).toBe(200);
    const p0 = await inscrire('Ines', 'Comptoir');
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, salma, { email: p0.email, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', p0.jeton, { jeton: inv })).statut).toBe(200);
    const ines = p0.jeton;

    const erreurs: string[] = [];
    const ouvrir = async (jeton: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.addInitScript((j) => { if (!location.protocol.startsWith('http')) return; if (!sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); }, jeton);
      const p = await cx.newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
      await expect.poll(() => p.locator('#cs-puce, #cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
      for (let k = 0; k < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); k++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
      return { cx, p, texte: async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => '')), photo: (nom: string) => p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, `recompter-${nom}.png`) }) };
    };


    const c = await ouvrir(ines);
    const ouvrirLaCaisse = async (fond: string) => {
      await c.p.locator('#cs-fond').fill(fond); await c.p.locator('#cs-ouvrir').click();
      await expect.poll(() => c.texte('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Ines/);
    };
    const compter = async () => { await c.p.locator('#cs-menu-bouton').click(); await c.p.locator('#cs-fermer').click(); await expect.poll(() => c.p.locator('#cs-z').count(), { timeout: 10_000 }).toBe(1); };
    const question = () => c.texte('#modal-root .modal h2');
    await ouvrirLaCaisse('50');
    await c.p.locator('#cs-articles .cs-art', { hasText: 'Foulard' }).click();
    await c.p.locator('#cs-encaisser').click(); await c.p.locator('#cs-valider').click();
    await expect.poll(() => c.p.locator('#cs-nouvelle').count(), { timeout: 10_000 }).toBe(1);
    await c.p.locator('#cs-nouvelle').click();

    // 80 dinars dans le tiroir ; elle compte un billet de 50 et un de 20.
    await compter();
    await c.p.locator('[data-coupure="0"]').click(); await c.p.keyboard.press('1');
    await c.p.locator('[data-coupure="1"]').click(); await c.p.keyboard.press('1');
    expect(await c.texte('#cs-compte-total')).toBe('70,000 DT');
    // Sans réseau, rien ne se demande et rien ne se ferme : le compte reste à l'écran.
    await c.cx.setOffline(true);
    await c.p.locator('#cs-z').click();
    await expect.poll(() => c.texte('#cs-compte-refus'), { timeout: 15_000 }).toMatch(/réseau|serveur/);
    expect(await question()).toBe('');
    expect(await c.texte('#cs-compte-total')).toBe('70,000 DT');
    await c.cx.setOffline(false);
    await c.p.locator('#cs-z').click();
    await expect.poll(question, { timeout: 15_000 }).toBe('Ton compte ne tombe pas juste. Tu recomptes ?');
    // Ni montant, ni sens ; et le premier compte n'est pas un secret pour elle.
    const dit = await c.texte('#modal-root .modal');
    expect(dit).toContain('Ton premier compte est gardé : Salma le lira sur le Z.');
    expect(dit).not.toMatch(/\d|manque|de trop|de moins/);
    await c.photo('1-question');
    // Entrée répond « Recompter », jamais « Fermer quand même ».
    expect(await c.p.evaluate(() => document.activeElement?.id)).toBe('rz-recompter');
    await c.p.locator('#rz-fermer').focus(); await c.p.keyboard.press('Enter');
    expect(await question()).toContain('Tu recomptes ?');
    await c.p.keyboard.press('Escape');
    await expect.poll(() => c.texte('#cs-compte-refus'), { timeout: 5_000 }).toBe('Recompte les espèces, puis ferme : cette fois, la caisse se ferme avec le compte que tu donnes.');
    expect(await c.p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.coupure)).toBe('1');
    await c.photo('2-recompter');
    // Le billet de dix était là.
    await c.p.locator('[data-coupure="2"]').click(); await c.p.keyboard.press('1');
    await c.p.locator('#cs-z').click();
    await expect.poll(() => c.texte('#cs-z-ecart'), { timeout: 10_000 }).toBe('Le tiroir tombe juste. Le Z est figé : il garde ces chiffres.');
    expect(await c.p.locator('#cs-z-mot').count()).toBe(0);
    expect(await c.texte('#cs-z-table')).not.toContain('premier compte');
    await c.p.locator('#cs-z-ok').click();

    // Le lendemain, au téléphone, en sombre : quarante au lieu de quatre-vingts, et elle le sait.
    await expect.poll(() => c.p.locator('#cs-fond').count(), { timeout: 20_000 }).toBe(1);
    await ouvrirLaCaisse('80');
    await c.p.setViewportSize({ width: 390, height: 844 });
    await c.p.evaluate(() => document.body.classList.add('dark'));
    await compter();
    await c.p.locator('#cs-tape summary').click(); await c.p.locator('#cs-compte').fill('40');
    await c.p.locator('#cs-z').click();
    await expect.poll(question, { timeout: 15_000 }).toBe('Ton compte ne tombe pas juste. Tu recomptes ?');
    await c.photo('3-telephone-question');
    await c.p.locator('#rz-fermer').click();
    await expect.poll(() => c.texte('#cs-z-ecart'), { timeout: 10_000 }).toBe('Il manque de l\'argent dans le tiroir. Le Z est figé : il garde ces chiffres.');
    await c.p.locator('#cs-z-ok').click();
    expect(await c.texte('#cs-z-mot-refus')).toBe('Écris ce que tu sais de cet écart, ou « je ne sais pas ».');
    await c.p.locator('#cs-z-mot').scrollIntoViewIfNeeded();
    await c.photo('4-telephone-mot');
    // Échap, un mot commencé : la question d'abord. Abandonné, la fenêtre se ferme et l'écran suit : la caisse est fermée, plus de comptage mort.
    await c.p.locator('#cs-z-mot').fill('Salma a');
    await c.p.keyboard.press('Escape');
    await expect.poll(async () => net(await c.p.locator('#modal-root').innerText()), { timeout: 5_000 }).toMatch(/Abandonner cette saisie \? .*L'écart restera sans explication\./);
    await c.p.locator('#modal-root .modal-actions .btn', { hasText: 'Continuer la saisie' }).click();
    expect(await c.p.locator('#cs-z-mot').inputValue()).toBe('Salma a');
    await c.p.keyboard.press('Escape');
    await c.p.locator('#modal-root .modal-actions .btn', { hasText: 'Abandonner la saisie' }).click();
    await expect.poll(() => c.p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => c.p.locator('#cs-fond').count(), { timeout: 10_000 }).toBe(1);
    expect(await c.p.locator('#cs-z').count()).toBe(0);
    // Le mot sauté s'écrit encore depuis « Les Z », sans être réclamé.
    await c.p.locator('#cs-tabs [data-tab=tickets]').click();
    await c.p.locator('#cs-z-liste [data-z]').first().click();
    await expect.poll(() => c.p.locator('#cs-z-mot').count(), { timeout: 10_000 }).toBe(1);
    await c.p.locator('#cs-z-ok').click();
    await expect.poll(() => c.p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await c.p.locator('#cs-z-liste [data-z]').first().click();
    await c.p.locator('#cs-z-mot').fill('Salma a pris quarante dinars pour le livreur');
    await c.p.locator('#cs-z-ok').click();
    await expect.poll(() => c.p.locator('#modal-root .modal').count(), { timeout: 10_000 }).toBe(0);
    await c.p.locator('#cs-z-liste [data-z]').first().click();
    await expect.poll(() => c.texte('#cs-z-mot-dit'), { timeout: 10_000 }).toContain('pour le livreur');
    expect(await c.p.locator('#cs-z-mot').count()).toBe(0);
    await c.p.keyboard.press('Escape');
    await c.cx.close();

    // Salma : les deux Z, chacun avec le premier compte ; le dernier, avec le mot d'Ines.
    const b = await ouvrir(salma);
    await b.p.locator('#cs-tabs [data-tab=tickets]').click();
    await b.p.locator('#cs-z-liste [data-z]').first().click();
    await expect.poll(() => b.texte('#cs-z-mot-dit'), { timeout: 10_000 }).toBe('Ines : « Salma a pris quarante dinars pour le livreur »');
    expect(await b.texte('#cs-z-table')).toMatch(/premier compte, le \d\d\/\d\d,? \d\d:\d\d par Ines : SkanFact a demandé de recompter 40,000 DT/);
    await b.photo('5-z-direction');
    await b.p.locator('#cs-z-ok').click();
    await b.p.locator('#cs-tabs [data-tab=tickets]').click();
    await b.p.locator('#cs-z-liste [data-z]').nth(1).click();
    await expect.poll(() => b.texte('#cs-z-table'), { timeout: 10_000 }).toMatch(/Espèces comptées 80,000 DT .*recompter 70,000 DT Écart 0,000 DT/);
    await b.p.locator('#cs-z-ok').click();

    // Et elle règle l'écart : trente dinars dans sa boutique.
    await b.p.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres`);
    await b.p.locator('#set-tabs button[data-tab=caisse]').click({ timeout: 20_000 });
    const champ = b.p.locator('#pf input[name=caisseRecompterDes]');
    await expect.poll(() => champ.count(), { timeout: 20_000 }).toBe(1);
    expect(await champ.getAttribute('placeholder')).toBe('5');
    expect(net(await b.p.locator('#pf label:has(input[name=caisseRecompterDes])').innerText())).toContain('À RÉGLER');
    await b.photo('6-reglage');
    await champ.fill('30');
    await champ.scrollIntoViewIfNeeded();
    await b.photo('7-reglage-30');
    await b.p.locator('#save-bar #save').click();
    await expect.poll(async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as { cle: string; contenu: Record<string, unknown> }[]).find((o) => o.cle === 'company')?.contenu.caisseRecompterDes, { timeout: 15_000 }).toBe(30);
    await b.cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);
});
