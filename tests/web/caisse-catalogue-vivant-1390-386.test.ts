// (1.390.386, S3 et S20 ; docs/caisse.md, « Une caisse ouverte suit le catalogue ») Inès tient la caisse depuis l'ouverture ;
// Salma, à son bureau, change un prix, crée un article, une cliente et son compte bancaire. La caisse les adopte sans se recharger,
// un code inconnu redemande avant de dire non, et une ligne déjà posée garde le prix que le client a vu.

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
type Objet = { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, unknown> };

describe('une caisse ouverte suit le catalogue', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-vivant-'));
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
  const annee = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }).slice(0, 4);
  const jour = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

  it('Inès vend sans recharger : le sac créé au bureau se scanne, la ceinture baissée garde son prix sur le ticket en cours', async () => {
    const inscrire = async (nom: string, appareil: string) => {
      const email = `${nom.toLowerCase()}-vivant-${Date.now()}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
      return { email, jeton: String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
    };
    const s = await inscrire('Salma', 'Premier');
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', s.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email: s.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau de Salma', type: 'navigateur' } });
    const salma = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', salma, { raisonSociale: 'Maison Yasmine' })).corps.id);
    const lire = async () => (await api('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as Objet[];
    // Salma écrit depuis son bureau : la fiche entière, à la révision qu'elle a lue.
    const ecrire = async (collection: string, contenu: Record<string, unknown>) => {
      const objets = (await lire()).filter((o) => o.collection === collection), avant = objets.find((o) => o.cle === contenu.id);
      const rep = await api('POST', `/entreprises/${ent}/dossier-v10`, salma, { changements: [{ collection, cle: contenu.id, rang: avant ? avant.rang : objets.length, revision: avant ? avant.revision : null, contenu }] });
      expect(rep.statut, JSON.stringify(rep.corps)).toBe(200);
    };
    await lire();
    const compte = (id: string, name: string, kind: string) => ({ id, name, kind, bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: kind === 'banque', statementBalance: '', notes: '' });
    await ecrire('accounts', compte('k-caisse', 'Caisse', 'caisse'));
    await ecrire('catalog', { id: 'ceinture', label: 'Ceinture', code: '619000', unit: 'u', unitPrice: { '~n': '29.9' }, vatRate: 0, paliers: [{ min: 3, prix: 25 }] });
    await ecrire('clients', { id: 'hedi', name: 'Hédi' });
    const i = await inscrire('Ines', 'Caisse du comptoir');
    const inv = String((await api('POST', `/entreprises/${ent}/invitations`, salma, { email: i.email, roles: ['caissier'] })).corps.jeton);
    expect((await api('POST', '/invitations/accepter', i.jeton, { jeton: inv })).statut).toBe(200);

    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    // Le poste du comptoir garde sa copie : la session dans le navigateur, qui promet de garder.
    await cx.addInitScript(() => { if (navigator.storage) Object.assign(navigator.storage, { persist: async () => true, persisted: async () => true }); });
    await cx.addInitScript((j) => { if (!location.protocol.startsWith('http')) return; localStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); }, i.jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-ouvrir').count(), { timeout: 20_000 }).toBe(1);
    const plusTard = async () => { for (let k = 0; k < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); k++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
    await plusTard();
    const texte = async (sel: string) => net(await p.locator(sel).first().innerText().catch(() => ''));
    // La page ne se recharge jamais : ce repère disparaîtrait avec elle.
    await p.evaluate(() => { const w = window as unknown as { __repere: number; nouvelles: number }; w.__repere = 1; w.nouvelles = 0; window.addEventListener('skanfact-ailleurs', () => { w.nouvelles++; }); });
    const revenir = () => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    const scanner = async (code: string) => { await p.locator('#cs-scan').pressSequentially(code); await p.keyboard.press('Enter'); };

    // Le tiroir se prépare (20 DT tapés) ; Salma vend une ceinture sur sa caisse à elle. Inès, qui en reçoit la copie pour le
    // stock, ne lit pas « une pièce faite ailleurs », et ce qu'elle a tapé reste.
    await p.locator('#cs-fond').fill('20');
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, salma, { fond: '0' })).statut).toBe(200);
    const ticket = { id: 't-salma', type: 'facture', ticket: true, number: '', date: jour, clientId: '', lines: [{ itemId: 'ceinture', label: 'Ceinture', unit: 'u', qty: 1, unitPrice: { '~n': '29.9' }, vatRate: 0 }],
      discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', withholdingRate: 0, currency: 'DT', caisse: { mode: 'especes', recu: null, rendu: null },
      payments: [{ id: 'p-salma', date: jour, amount: { '~n': '29.9' }, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] };
    expect((await api('POST', `/entreprises/${ent}/dossier-v10/ticket`, salma, { document: ticket, rang: 0, netAPayer: '29.900' })).corps.numero).toBe(`TIC-${annee}-001`);
    expect((await api('POST', `/entreprises/${ent}/caisse/fermer`, salma, { compte: '29.900' })).statut).toBe(200);
    await revenir();
    await p.waitForTimeout(1_500);
    expect(await p.evaluate(() => (window as unknown as { nouvelles: number }).nouvelles)).toBe(0);
    expect(await p.locator('#cs-fond').inputValue()).toBe('20');
    await p.locator('#cs-ouvrir').click();
    await expect.poll(() => texte('#cs-ouverte'), { timeout: 10_000 }).toMatch(/^Ouverte par Ines/);

    // Un code que personne ne porte : la caisse redemande, le dit, et le laisse sélectionné pour la suite.
    await scanner('619777');
    await expect.poll(() => texte('#toast'), { timeout: 10_000 }).toContain('Aucun article ne porte le code « 619777 ».');
    expect(await p.locator('#cs-scan').inputValue()).toBe('619777');
    await p.keyboard.press('Delete');

    // Une ceinture sur le ticket, une autre dans une vente mise en attente ; Salma passe la ceinture à 27 DT et crée le sac.
    await scanner('619000');
    await expect.poll(() => texte('#cs-zone'), { timeout: 5_000 }).toContain('29,900 DT l\'unité');
    await p.locator('#cs-attente').click();
    await scanner('619000');
    await ecrire('catalog', { id: 'ceinture', label: 'Ceinture', code: '619000', unit: 'u', unitPrice: 27, vatRate: 0, paliers: [{ min: 3, prix: 25 }] });
    await ecrire('catalog', { id: 'sac', label: 'Sac cabas', code: '619001', unit: 'u', unitPrice: 60, vatRate: 0 });
    // Deux scans d'affilée : le sac inconnu, puis la ceinture. Les deux entrent, sans se mélanger dans le champ.
    await scanner('619001'); await scanner('619000');
    await expect.poll(() => p.locator('#cs-zone .ct-ligne').count(), { timeout: 10_000 }).toBe(2);
    const zone = await texte('#cs-zone');
    expect(zone).toMatch(/Ceinture 29,900 DT l'unité · prix gardé, il vient de changer − 2 \+ 59,800 DT/);
    expect(zone).toMatch(/Sac cabas 60,000 DT l'unité − 1 \+ 60,000 DT/);
    expect(await texte('#cs-encaisser')).toContain('119,800');
    // (1.390.390) La troisième ceinture a le prix par quantité de tout le monde ; reprise, la ligne retrouve le prix qu'elle a montré.
    await p.locator('#cs-zone [data-plus="0"]').click();
    await expect.poll(() => texte('#cs-zone'), { timeout: 5_000 }).toMatch(/Ceinture 25,000 DT l'unité · prix par quantité − 3 \+ 75,000 DT/);
    await p.locator('#cs-zone [data-moins="0"]').click();
    await expect.poll(() => texte('#cs-zone'), { timeout: 5_000 }).toMatch(/Ceinture 29,900 DT l'unité · prix gardé, il vient de changer − 2 \+ 59,800 DT/);
    // La tuile, elle, dit le prix d'aujourd'hui.
    await p.locator('#cs-familles [data-famille=tout]').click();
    expect(net(await p.locator('#cs-articles .cs-art', { hasText: 'Ceinture' }).innerText())).toContain('27,000');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'vivant-1-prix-garde.png') });

    // La carte attendait un compte bancaire : Salma le crée, la caisse s'en sert sans revenir en arrière.
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-paiement [data-mode=carte]').click();
    expect(await p.locator('#cs-valider').isDisabled()).toBe(true);
    await ecrire('accounts', compte('k-biat', 'BIAT', 'banque'));
    await revenir();
    await expect.poll(() => p.locator('#cs-valider').isDisabled(), { timeout: 10_000 }).toBe(false);
    await p.locator('#cs-valider').click();
    await expect.poll(() => texte('#cs-rendu-ecran'), { timeout: 10_000 }).toContain(`TIC-${annee}-002`);
    await p.locator('#cs-nouvelle').click();

    // La vente suivante prend le prix neuf ; celle qui attendait garde le sien.
    await scanner('619000');
    await expect.poll(() => texte('#cs-zone'), { timeout: 5_000 }).toContain('27,000 DT l\'unité');
    expect(await texte('#cs-zone')).not.toContain('prix gardé');
    await p.locator('#cs-zone [data-moins="0"]').click();
    await p.locator('#cs-reprendre').click();
    await p.locator('#modal-root [data-reprendre="0"]').click();
    await expect.poll(() => texte('#cs-zone'), { timeout: 5_000 }).toContain('Ceinture 29,900 DT l\'unité · prix gardé');

    // La cliente créée au bureau se choisit au comptoir.
    await ecrire('clients', { id: 'rim', name: 'Rim Gharbi', notes: 'secret' });
    await revenir();
    await p.waitForTimeout(1_200);
    await p.locator('#cs-client-bouton').click();
    await expect.poll(() => texte('#modal-root #cs-cl-liste'), { timeout: 5_000 }).toContain('Rim Gharbi');
    await p.locator('#modal-root [data-close]').first().click();

    // Une page rouverte sans réseau a gardé ce qu'elle avait adopté.
    await expect.poll(() => p.evaluate(() => (window as unknown as { __repere: number }).__repere)).toBe(1);
    await expect.poll(() => p.evaluate(async (e) => JSON.stringify((await (window as unknown as { SkanPoste: { lireCopie: (id: string) => Promise<{ contenu: unknown } | null> } })
      .SkanPoste.lireCopie(e))?.contenu ?? null).includes('Sac cabas'), ent), { timeout: 10_000 }).toBe(true);
    // Et rien de ce que Salma a écrit n'est reparti vers le serveur sous le nom d'Inès, ni en double.
    const apres = await lire();
    expect(apres.filter((o) => o.collection === 'catalog').map((o) => [o.cle, o.contenu.unitPrice])).toEqual([['ceinture', 27], ['sac', 60]]);
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('sans réseau, un code inconnu dit que le poste ne peut pas le demander', async () => {
    const email = `nadia-vivant-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Épicerie Nadia' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'lait', rang: 0, revision: null, contenu: { id: 'lait', label: 'Lait', code: '100', unit: 'u', unitPrice: 2, vatRate: 0 } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); }, jeton);
    const p = await cx.newPage();
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-ouvrir').count(), { timeout: 20_000 }).toBe(1);
    for (let k = 0; k < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); k++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined);
    await p.locator('#cs-fond').fill('20'); await p.locator('#cs-ouvrir').click();
    await p.locator('#cs-scan').waitFor({ timeout: 10_000 });
    await cx.setOffline(true);
    await p.locator('#cs-scan').fill('619888'); await p.locator('#cs-scan').press('Enter');
    await expect.poll(async () => net(await p.locator('#toast').innerText().catch(() => '')), { timeout: 10_000 })
      .toContain('Aucun article ne porte le code « 619888 » sur ce poste, et le réseau manque : s\'il vient d\'être créé, il arrive au retour du réseau.');
    // Le message se lit : le bandeau « Hors ligne », en haut du téléphone, le recouvrait.
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'vivant-2-sans-reseau.png') });
    expect(await p.evaluate(() => { const t = document.getElementById('toast')?.getBoundingClientRect(), b = document.getElementById('poste-bandeau')?.getBoundingClientRect(); return !!t && !!b && b.height > 20 && t.top >= b.bottom; })).toBe(true);
    // Dans la caisse, le message se range sous le champ qu'on tape ; ailleurs, seule sa propre place le tient sous le bandeau.
    await p.evaluate(() => { location.hash = '#/factures'; });
    await p.locator('#view h1', { hasText: 'Factures' }).waitFor({ timeout: 10_000 });
    await p.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); const m = document.getElementById('toast'); if (m) { m.textContent = 'Un message sans réseau'; m.className = 'show'; } });
    await expect.poll(() => p.evaluate(() => { const m = document.getElementById('toast')?.getBoundingClientRect(), b = document.getElementById('poste-bandeau')?.getBoundingClientRect(); return !!m && m.height > 20 && !!b && b.height > 20 && m.top >= b.bottom; }), { timeout: 5_000 }).toBe(true);
    await cx.close();
  }, 120_000);
});
