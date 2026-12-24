// La caisse tactile, à l'écran (05/10/2026 ; maquette validée par Skander ; docs/caisse.md, « La caisse tactile »).
// Nadia tient son épicerie. Au comptoir : les familles du Catalogue, la douchette, un article libre au prix qu'aucun HT
// n'atteint, une vente mise en attente et reprise, un ticket annulé puis rendu ; l'écran du client suit le ticket, le
// paiement et la monnaie ; la douchette, sur l'écran de la monnaie, commence la vente suivante. Le soir, elle compte le
// tiroir billet par billet : le Z garde le détail et dit l'écart au millime. Au téléphone : le ticket replié sous les
// tuiles, et le comptage par un pavé dans une fenêtre. À la tablette du comptoir (lot caisse 3) : le prix d'étiquette
// fait foi (2 × 1,200 = 2,400), le refus « aucun compte de caisse » porte « Créer la caisse », et une longue fenêtre
// garde « Enregistrer » au bas de l'écran.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('la caisse tactile, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-tactile-'));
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
  const plusTard = async (p: Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click().catch(() => undefined); };
  const texte = async (p: Page, sel: string) => net(await p.locator(sel).innerText().catch(() => ''));

  // L'épicerie de Nadia : sa caisse, sa banque (pour la carte), trois articles rangés en familles, le lait avec son
  // code-barres. Connectée sur l'appareil du comptoir.
  async function epicerie() {
    const email = `nadia-tactile-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Caisse du comptoir', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Épicerie Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', bank: '', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: false, statementBalance: '', notes: '' } },
      { collection: 'accounts', cle: 'k-banque', rang: 1, revision: null, contenu: { id: 'k-banque', name: 'BIAT', kind: 'banque', bank: 'BIAT', rib: '', opening: 0, openingDate: '2026-01-01', isDefault: true, statementBalance: '', notes: '' } },
      { collection: 'catalog', cle: 'lait', rang: 0, revision: null, contenu: { id: 'lait', label: 'Lait demi-écrémé 1 L', code: '6191234567890', famille: 'Crèmerie', unit: 'u', unitPrice: { '~n': '2.35' }, vatRate: 19 } },
      { collection: 'catalog', cle: 'pain', rang: 1, revision: null, contenu: { id: 'pain', label: 'Pain de mie', famille: 'Boulangerie', unit: 'u', unitPrice: { '~n': '1.2' }, vatRate: 7 } },
      { collection: 'catalog', cle: 'huile', rang: 2, revision: null, contenu: { id: 'huile', label: 'Huile d\'olive 1 L', famille: 'Épicerie', unit: 'u', unitPrice: { '~n': '12.5' }, vatRate: 19 } },
    ] })).statut).toBe(200);
    return { jeton, ent };
  }
  async function ouvrirPage(jeton: string, ent: string, o: { largeur: number; hauteur: number; doigt?: boolean }) {
    // Le navigateur d'un commerçant est à l'heure de Tunis, comme le serveur (CI rouge du 01/10/2026 sur 6bf2b1b).
    const cx = await navigateur.newContext({ viewport: { width: o.largeur, height: o.hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: !!o.doigt, hasTouch: !!o.doigt });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    // (rouge GitHub de 1.276.1) La proposition de visite arrivait après plusTard() sur une machine lente et couvrait la
    // caisse : ce test ne la regarde pas, on ne la propose pas.
    await cx.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#cs-ouverte').count(), { timeout: 20_000 }).toBe(1);
    await plusTard(p);
    return { cx, p, erreurs };
  }

  // (1.390.368) Plus vite au comptoir : « 3* », l'étiquette de la balance, la remise d'une ligne ; la page se recharge, rien
  // n'est perdu.
  it('« 3* » puis la douchette, l\'étiquette d\'une balance, la remise d\'une ligne ; la page rechargée garde le ticket et l\'attente', async () => {
    const { jeton, ent } = await epicerie();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'catalog', cle: 'gruyere', rang: 3, revision: null,
      contenu: { id: 'gruyere', label: 'Gruyère', code: '00123', famille: 'Crèmerie', unit: 'kg', unitPrice: { '~n': '30' }, vatRate: 19 } }] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 1440, hauteur: 900 });
    const lignes = async () => (await p.locator('#cs-zone .ct-ligne').allInnerTexts()).map(net);
    const taper = async (t: string) => { await p.locator('#cs-scan').fill(t); await p.locator('#cs-scan').press('Enter'); };
    await taper('3*');
    await expect.poll(() => texte(p, '.ct-pret')).toBe('× 3 au prochain');
    await taper('6191234567890');
    await expect.poll(lignes).toEqual(['Lait demi-écrémé 1 L 2,797 DT l\'unité − 3 + 8,391 DT']);
    expect(await texte(p, '.ct-pret')).toBe('Douchette prête');
    // Le gruyère pesé : 345 g à 35,700 DT le kilo.
    await taper('2100123003457');
    await expect.poll(async () => (await lignes())[1]).toBe('Gruyère 35,700 DT le kg − 0,345 + 12,317 DT');
    expect(await texte(p, '.ct-ticket-pied')).toContain('4 articles'); // trois laits et un morceau de gruyère
    // Un poids tient entre ses deux boutons.
    const [moins, poids, plus] = await Promise.all(['[data-moins="1"]', '[data-qte="1"]', '[data-plus="1"]'].map((x) => p.locator(`#cs-zone ${x}`).evaluate((e) => ({ g: e.getBoundingClientRect().left, d: e.getBoundingClientRect().right, trop: e.scrollWidth - e.clientWidth }))));
    expect((poids?.g ?? 0) >= (moins?.d ?? 1) && (poids?.d ?? 1) <= (plus?.g ?? 0) && (poids?.trop ?? 1) <= 0).toBe(true);
    // Le lait de la veille à moitié prix : la ligne le dit, le total suit, le fromage non.
    await p.locator('#cs-zone [data-nom="0"]').click();
    for (const k of ['5', '0']) await p.locator(`#modal-root [data-touche="${k}"]`).click();
    await p.locator('#modal-root #pv-ok').click();
    await expect.poll(async () => (await lignes())[0]).toBe('Lait demi-écrémé 1 L 1,398 DT l\'unité · remise 50 % − 3 + 4,195 DT');
    expect(await texte(p, '#cs-total')).toBe('16,512 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-remise-ligne.png') });
    // En attente, puis une autre vente commencée ; la page se recharge.
    await p.locator('#cs-attente').click();
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain' }).click();
    await p.reload();
    await expect.poll(() => p.locator('#cs-zone .ct-ligne').count(), { timeout: 20_000 }).toBe(1);
    expect(await texte(p, '#cs-reprendre .ct-nb')).toBe('1');
    await p.locator('#cs-reprendre').click();
    await p.locator('#modal-root [data-reprendre="0"]').click();
    await expect.poll(() => texte(p, '#cs-total')).toBe('16,512 DT');
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-valider').click();
    await expect.poll(() => texte(p, '#cs-rendu-ecran .ct-rendu-titre'), { timeout: 15_000 }).toBe('Encaissé en espèces');
    // Encaissée, elle ne revient pas ; le pain attend toujours.
    await p.reload();
    await expect.poll(() => p.locator('#cs-encaisser').count(), { timeout: 20_000 }).toBe(1);
    expect(await lignes()).toEqual([]);
    expect(await texte(p, '#cs-reprendre .ct-nb')).toBe('1');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.391) Au doigt, rien n'a le curseur au paiement : la douchette tapait dans le montant reçu, et son Entrée encaissait.
  it('un code scanné au paiement ne vend rien : l\'article revient au ticket ; un billet touché puis un montant tapé se remplacent', async () => {
    const { jeton, ent } = await epicerie();
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'catalog', cle: 'sac', rang: 3, revision: null,
      contenu: { id: 'sac', label: 'Sac cabas', code: 'REF-204', famille: 'Épicerie', unit: 'u', unitPrice: 5, vatRate: 0 } }] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 1180, hauteur: 820, doigt: true });
    const lignes = async () => (await p.locator('#cs-zone .ct-ligne').allInnerTexts()).map((t) => net(t).split(' DT')[0]);
    // La douchette : une touche toutes les quatre millisecondes, puis Entrée. L'heure de chaque touche est donnée au navigateur : sur une
    // machine chargée, celles de l'essai arrivaient au rythme d'une main, et la caisse n'y voyait plus un code.
    const cdp = await cx.newCDPSession(p);
    const scanner = async (code: string) => {
      const debut = Date.now() / 1000;
      for (const [i, c] of [...code, 'Enter'].entries()) {
        const touche = { key: c, timestamp: debut + i * 0.004, ...(c === 'Enter' ? { code: 'Enter', windowsVirtualKeyCode: 13 } : {}) };
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', ...touche, text: c === 'Enter' ? '\r' : c });
        await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', ...touche });
      }
    };
    const tickets = async () => ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string }[]).filter((o) => o.collection === 'documents').length;
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain' }).click();
    await p.locator('#cs-encaisser').click();
    await expect.poll(() => p.locator('#cs-recu').count(), { timeout: 5_000 }).toBe(1);
    expect(await p.evaluate(() => document.activeElement?.id)).not.toBe('cs-recu');
    await scanner('6191234567890');
    await expect.poll(lignes, { timeout: 5_000 }).toEqual(['Pain de mie 1,284', 'Lait demi-écrémé 1 L 2,797']);
    expect(await texte(p, '#toast')).toBe('« Lait demi-écrémé 1 L » est ajouté au ticket : rien n\'est encaissé, touche « Encaisser » quand il est complet.');
    // Une référence avec des lettres : seuls ses chiffres arrivaient dans la case.
    await p.locator('#cs-encaisser').click();
    await scanner('REF-204');
    await expect.poll(lignes, { timeout: 5_000 }).toEqual(['Pain de mie 1,284', 'Lait demi-écrémé 1 L 2,797', 'Sac cabas 5,000']);
    // Un code que personne ne porte : ni un montant, ni une vente.
    await p.locator('#cs-encaisser').click();
    await scanner('6199999999999');
    await expect.poll(() => texte(p, '#toast'), { timeout: 5_000 }).toBe('« 6199999999999 » n\'est ni un montant, ni un article, ni un bon d\'achat : rien n\'est encaissé.');
    expect(await p.locator('#cs-recu').inputValue()).toBe('');
    // Un billet touché, puis 100 tapé au clavier : 100, pas 10100.
    await p.locator('#cs-billets [data-billet="10"]').click();
    await p.keyboard.type('100');
    expect(await p.locator('#cs-recu').inputValue()).toBe('100');
    expect(await texte(p, '#cs-rendu')).toBe('90,919 DT');
    // Un montant qui n'est pas un billet : le bouton s'éteint, et la caisse dit pourquoi.
    await p.locator('#cs-recu').fill('5000');
    await expect.poll(() => texte(p, '#cs-motif'), { timeout: 5_000 }).toBe('Reçu 5 000,000 DT pour 9,081 DT : relis le montant, il ferait rendre 4 990,919 DT.');
    expect(await p.locator('#cs-valider').isDisabled()).toBe(true);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-scan-paiement.png') });
    expect(await tickets()).toBe(0);
    await p.locator('#cs-recu').fill('10'); await p.keyboard.press('Enter');
    await expect.poll(() => texte(p, '#cs-rendu-ecran'), { timeout: 15_000 }).toContain('0,919 DT');
    await expect.poll(tickets, { timeout: 10_000 }).toBe(1);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.367) La cliente paie 5 DT en espèces et le reste par carte, puis se ravise ; le Z range chaque part dans son mode.
  it('payer en plusieurs fois : une part en espèces, le reste par carte ; une part se retire ; le ticket, l\'écran du client et le Z disent les deux', async () => {
    const { jeton, ent } = await epicerie();
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 1440, hauteur: 900 });
    await p.locator('#cs-articles .cs-art', { hasText: 'Huile' }).click();
    const client = await cx.newPage();
    await client.goto(`${serveur.adresse}/plateforme/ecran-client.html?e=${ent}`);
    await p.locator('#cs-encaisser').click();
    expect(await texte(p, '.ct-apayer')).toBe('À payer 14,875 DT');
    // Éteint tant que rien n'est tapé : le bouton garde sa place.
    expect(await p.locator('#cs-partie').isDisabled()).toBe(true);
    const place = await p.locator('#cs-partie').boundingBox();
    await p.locator('#cs-pave [data-touche="5"]').click();
    await expect.poll(() => texte(p, '#cs-partie')).toBe('Prendre 5,000 DT, puis le reste');
    expect(await p.locator('#cs-partie').boundingBox()).toEqual(place);
    await p.locator('#cs-partie').click();
    await expect.poll(() => texte(p, '.ct-apayer')).toBe('Reste à payer sur 14,875 DT 9,875 DT');
    expect(await texte(p, '#cs-verses')).toBe('Espèces 5,000 DT ×');
    expect(await p.locator('#cs-paiement [data-mode=carte]').getAttribute('aria-checked')).toBe('true');
    await expect.poll(() => texte(client, 'body')).toContain('Reste à payer 9,875 DT Déjà donné : 5,000 DT en espèces, sur 14,875 DT');
    // Le bouton dit ce qui passe sur le terminal : le reste, pas le total.
    expect(await texte(p, '#cs-valider')).toBe('Valider · 9,875 DT par carte');
    // Une carte ne rend pas la monnaie : trop tapé, « Valider » s'éteint et dit pourquoi.
    for (const k of ['2', '0']) await p.locator(`#cs-pave [data-touche="${k}"]`).click();
    await expect.poll(() => texte(p, '#cs-motif')).toContain('une carte ou un chèque ne rend pas de monnaie');
    expect(await p.locator('#cs-valider').isDisabled()).toBe(true);
    for (let i = 0; i < 2; i++) await p.locator('#cs-pave [data-touche="⌫"]').click();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-plusieurs-1.png') });
    // Elle se ravise : la part se retire, puis se redonne ; de retour au ticket, ce qu'elle a donné reste dit.
    await p.locator('#cs-verses [data-verse="0"]').click();
    await expect.poll(() => texte(p, '.ct-apayer')).toBe('À payer 14,875 DT');
    await p.locator('#cs-paiement [data-mode=especes]').click();
    await p.locator('#cs-pave [data-touche="6"]').click();
    await p.locator('#cs-partie').click();
    await p.locator('#cs-revenir').click();
    expect(await texte(p, '#cs-encaisser')).toBe('Encaisser le reste · 8,875 DT');
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-paiement [data-mode=carte]').click();
    await p.locator('#cs-valider').click();
    await expect.poll(() => texte(p, '#cs-rendu-ecran .ct-rendu-titre'), { timeout: 15_000 }).toBe('Payé en plusieurs fois : rien à rendre');
    expect(await texte(p, '.ct-rendu-detail')).toBe(`Ticket TIC-${annee}-001 · 6,000 DT en espèces et 8,875 DT par carte`);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-plusieurs-2.png') });
    // La vente suivante repart à zéro.
    await p.locator('#cs-nouvelle').click();
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain' }).click();
    expect(await texte(p, '#cs-encaisser')).toBe('Encaisser 1,284 DT');
    await p.locator('#cs-tabs [data-tab=tickets]').click();
    await expect.poll(() => texte(p, '#cs-liste tbody tr')).toContain('Espèces + Carte');
    const z = (await api('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte: '56' })).corps.z as Record<string, unknown>;
    expect(z).toMatchObject({ total: '14.875', parMode: { especes: '6.000', carte: '8.875' }, attendu: '56.000', ecart: '0.000' });
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('au comptoir : familles, douchette, article libre, attente, annulation, écran du client, monnaie ; le soir, le comptage billet par billet', async () => {
    const { jeton, ent } = await epicerie();
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 1440, hauteur: 900 });
    const toast = () => texte(p, '#toast');
    const lignes = async () => (await p.locator('#cs-zone .ct-ligne').allInnerTexts()).map(net);
    const tuiles = async () => (await p.locator('#cs-articles .cs-art .cs-art-nom').allInnerTexts()).map(net);

    // 1. Les familles du Catalogue, en onglets ; aucune vente encore : pas de « Favoris », « Tout » d'abord.
    expect((await p.locator('#cs-familles [data-famille]').allInnerTexts()).map(net)).toEqual(['Tout', 'Boulangerie', 'Crèmerie', 'Épicerie']);
    expect(await tuiles()).toEqual(['Huile d\'olive 1 L', 'Lait demi-écrémé 1 L', 'Pain de mie']);
    await p.locator('#cs-familles [data-famille="f:Crèmerie"]').click();
    expect(await tuiles()).toEqual(['Lait demi-écrémé 1 L']);
    await p.locator('#cs-familles [data-famille=tout]').click();

    // 2. La douchette : le code du lait, puis Entrée, l'ajoute au ticket.
    await p.locator('#cs-scan').fill('6191234567890');
    await p.locator('#cs-scan').press('Enter');
    await expect.poll(lignes).toEqual(['Lait demi-écrémé 1 L 2,797 DT l\'unité − 1 + 2,797 DT']);

    // 3. Un article libre, 4,500 TTC à 19 % : aucun HT au millime n'y tombe ; il se vend 4,500 (1.390.386).
    await p.locator('#cs-libre').click();
    await p.locator('#modal-root [name=label]').fill('Réparation de sac'); await p.locator('#modal-root [name=nature]').selectOption('services');
    await p.locator('#modal-root [name=ttc]').fill('4,5');
    await p.locator('#modal-root #al-ok').click();
    await expect.poll(async () => (await lignes())[1]).toBe('Réparation de sac 4,500 DT l\'unité − 1 + 4,500 DT');
    expect(await texte(p, '#cs-total')).toBe('7,297 DT');

    // 4. Le client va chercher un article : la vente attend ; un pain se vend en attendant ; puis la vente reprend (le
    // pain attend à sa place). L'horloge dit combien attendent, et la liste dit ce qu'il y a dedans.
    expect(await p.locator('#cs-reprendre').isVisible()).toBe(false);
    await p.locator('#cs-attente').click();
    await expect.poll(toast).toBe('Vente mise en attente : le bouton de l\'horloge la reprend.');
    expect(await lignes()).toEqual([]);
    expect(await texte(p, '#cs-reprendre .ct-nb')).toBe('1');
    await p.locator('#cs-articles .cs-art', { hasText: 'Pain de mie' }).click();
    await p.locator('#cs-reprendre').click();
    expect(await texte(p, '#modal-root .ct-attente b')).toBe('Lait demi-écrémé 1 L, Réparation de sac');
    await p.locator('#modal-root [data-reprendre="0"]').click();
    await expect.poll(async () => (await lignes()).map((l) => l.split(' ')[0])).toEqual(['Lait', 'Réparation']);
    expect(await texte(p, '#cs-reprendre .ct-nb')).toBe('1');

    // 5. « Annuler le ticket » se répare : « Annuler » sur le bandeau le remet.
    await p.locator('#cs-vider').click();
    expect(await lignes()).toEqual([]);
    await p.locator('#toast-undo').click();
    await expect.poll(async () => (await lignes()).length).toBe(2);

    // 6. L'écran du client, ouvert sur le même poste : il demande ce que la caisse montre, et suit.
    const client = await cx.newPage();
    await client.goto(`${serveur.adresse}/plateforme/ecran-client.html?e=${ent}`);
    const vu = () => texte(client, 'body');
    await expect.poll(vu, { timeout: 10_000 }).toBe('Épicerie Ben Youssef Votre ticket 1 × Lait demi-écrémé 1 L 2,797 DT 1 × Réparation de sac 4,500 DT Total 7,297 DT 2 lignes Prix toutes taxes comprises Merci de votre visite.');
    // Le paiement : les billets proposés, puis le pavé ; un montant tapé après un billet le remplace.
    await p.locator('#cs-encaisser').click();
    expect((await p.locator('#cs-billets [data-billet]').allInnerTexts()).map(net)).toEqual(['Montant exact', '10 DT', '20 DT', '50 DT', '100 DT']);
    await p.locator('#cs-billets [data-billet="20"]').click();
    for (const k of ['5']) await p.locator(`#cs-pave [data-touche="${k}"]`).click();
    expect(await p.locator('#cs-recu').inputValue()).toBe('5');
    await expect.poll(() => texte(p, '#cs-valider')).toBe('Il manque 2,297 DT');
    expect(await p.locator('#cs-valider').isDisabled()).toBe(true);
    expect(await texte(p, '#cs-rendre-boite')).toBe('Il manque 2,297 DT');
    await p.locator('#cs-billets [data-billet="10"]').click();
    await expect.poll(() => texte(p, '#cs-valider')).toBe('Valider · rendre 2,703 DT');
    await expect.poll(vu).toContain('Paiement 1 × Lait demi-écrémé 1 L 2,797 DT 1 × Réparation de sac 4,500 DT À payer 7,297 DT Reçu 10,000 DT Votre monnaie 2,703 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-1-paiement.png') });
    await p.locator('#cs-valider').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-001 encaissé — à rendre 2,703 DT`);
    // La monnaie, en grand ; le client la lit aussi.
    expect(await texte(p, '#cs-rendu-ecran .ct-rendu-titre')).toBe('Rendre au client');
    expect(await texte(p, '#cs-a-rendre')).toBe('2,703 DT');
    await expect.poll(vu).toBe(`Épicerie Ben Youssef Merci, à bientôt ! Votre monnaie 2,703 DT Reçu 10,000 DT · payé 7,297 DT · ticket TIC-${annee}-001 Prix toutes taxes comprises Merci de votre visite.`);
    await client.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-2-ecran-client.png') });

    // 7. La douchette, sur l'écran de la monnaie : la vente suivante commence, avec l'article scanné ; un panier qui
    // revient de l'attente ne s'y mêle pas.
    await p.keyboard.type('6191234567890');
    await p.keyboard.press('Enter');
    await expect.poll(lignes).toEqual(['Lait demi-écrémé 1 L 2,797 DT l\'unité − 1 + 2,797 DT']);
    // Vendu depuis peu : le lait est maintenant un favori, en tête des onglets.
    expect((await p.locator('#cs-familles [data-famille]').allInnerTexts()).map(net)[0]).toBe('Favoris');
    // Payé par carte, le ticket ne rend rien.
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-paiement [data-mode=carte]').click();
    await p.locator('#cs-valider').click();
    await expect.poll(toast, { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-002 encaissé`);
    expect(await texte(p, '#cs-rendu-ecran .ct-rendu-titre')).toBe('Payé par carte : rien à rendre');
    await p.locator('#cs-nouvelle').click();

    // 8. Le soir : le tiroir, billet par billet (50 de fond + 7,297 d'espèces = 57,297 attendus) ; il manque 7 millimes.
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-fermer').click();
    const compter = async (i: number, n: string) => {
      await p.locator(`[data-coupure="${i}"]`).click();
      for (const k of n) await p.locator(`#cs-pave-compte [data-touche="${k}"]`).click();
    };
    // (1.390.396, revue UE1) Le Z ne se défait pas : Entrée ne ferme jamais la caisse. « Le tiroir est vide ? », Annuler, 5, Entrée :
    // cinq billets de 50 comptés, le curseur sur la coupure suivante, et la caisse reste ouverte.
    let fermetures = 0;
    await p.route('**/caisse/fermer', async (r) => { fermetures += 1; await r.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ motif: 'le serveur redémarre, réessaie', qui: [], bouton: null }) }); });
    const curseur = () => p.evaluate(() => { const a = document.activeElement as HTMLElement | null; return a?.dataset.coupure ?? a?.id ?? ''; });
    await p.locator('#cs-z').click();
    await expect.poll(() => texte(p, '#modal-root h2')).toBe('Le tiroir est vide ?');
    // Entrée ne répond pas « oui » non plus : ni d'office, ni sur le bouton.
    await p.locator('#modal-root #ok').press('Enter');
    expect(await p.locator('#modal-root #ok').count()).toBe(1);
    await p.locator('#modal-root [data-close]').click();
    await expect.poll(curseur).toBe('0');
    await p.keyboard.type('5'); await p.keyboard.press('Enter');
    expect(await p.locator('[data-coupure="0"]').getAttribute('aria-label')).toBe('Billets de 50 dinars : 5');
    expect(await p.locator('[data-coupure="1"]').getAttribute('aria-pressed')).toBe('true');
    // Même posé sur le bouton du Z, Entrée ne le sort pas, et l'écran dit quoi faire ; un chiffre y ramène au comptage.
    await p.locator('#cs-z').focus(); await p.keyboard.press('Enter');
    expect(await texte(p, '#cs-compte-refus')).toBe('Entrée ne ferme pas la caisse : clique sur le bouton, ou appuie sur Espace.');
    await p.keyboard.type('3');
    expect([await curseur(), await p.locator('[data-coupure="1"]').getAttribute('aria-label')]).toEqual(['1', 'Billets de 20 dinars : 3']);
    expect(fermetures).toBe(0);
    // Un refus du serveur : le curseur revient au comptage, et Entrée ne renvoie rien.
    // Au rythme d'une main : une espace collée au chiffre d'avant (moins de 50 ms) est celle d'une scannette, et n'appuie sur rien.
    await p.waitForTimeout(80); await p.locator('#cs-z').focus(); await p.keyboard.press('Space');
    await expect.poll(() => texte(p, '#cs-compte-refus'), { timeout: 10_000 }).not.toBe('');
    await expect.poll(curseur).toBe('1');
    const envois = fermetures;
    expect(envois).toBeGreaterThan(0);
    await p.keyboard.press('Enter');
    await p.waitForTimeout(500);
    expect([fermetures, await p.locator('#cs-z').count(), await p.locator('#cs-ouverte').count()]).toEqual([envois, 1, 1]);
    await p.unroute('**/caisse/fermer');
    await compter(0, '0'); // aucun billet de 50
    await compter(1, '2'); // 2 billets de 20
    await compter(2, '1'); // 1 billet de 10
    await compter(3, '1'); // 1 pièce de 5
    await compter(4, '1'); // 1 pièce de 2
    await compter(7, '1'); // 1 pièce de 200 millimes
    await compter(9, '1'); // 1 pièce de 50 millimes
    await compter(10, '2'); // 2 pièces de 20 millimes
    expect(await texte(p, '#cs-compte-total')).toBe('57,290 DT');
    expect(await texte(p, '#cs-compte-detail')).toBe('Billets 50,000 DT · pièces 7,290 DT');
    expect(await p.locator('[data-coupure="10"]').getAttribute('aria-label')).toBe('Pièces de 20 millimes : 2');
    // Ce que le tiroir devait contenir ne se voit pas avant le Z.
    expect(net(await p.locator('#cs-fermeture').innerText())).not.toContain('57,297');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-3-comptage.png') });
    await p.locator('#cs-z').focus(); await p.keyboard.press('Space'); // Espace, lui, ferme la caisse
    const z = () => texte(p, '#modal-root #cs-z-table');
    await expect.poll(z, { timeout: 10_000 }).toContain('Le tiroir devait contenir 57,297 DT Espèces comptées 57,290 DT 2 × 20 DT 40,000 DT 1 × 10 DT 10,000 DT 1 × 5 DT 5,000 DT 1 × 2 DT 2,000 DT 1 × 200 millimes 0,200 DT 1 × 50 millimes 0,050 DT 2 × 20 millimes 0,040 DT Écart − 0,007 DT');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-4-z.png') });
    // Au serveur, le Z garde le détail.
    const zs = (await api('GET', `/entreprises/${ent}/caisse/z`, jeton)).corps.z as { comptage?: { valeur: string; nombre: number }[]; ecart: string }[];
    expect(zs[0]).toMatchObject({ ecart: '-0.007', comptage: [{ valeur: '20.000', nombre: 2 }, { valeur: '10.000', nombre: 1 }, { valeur: '5.000', nombre: 1 },
      { valeur: '2.000', nombre: 1 }, { valeur: '0.200', nombre: 1 }, { valeur: '0.050', nombre: 1 }, { valeur: '0.020', nombre: 2 }] });
    // La bande imprimée du Z le dit aussi. (Elle s'imprime par une fenêtre du navigateur : on la lit.)
    await p.evaluate(() => { const w = window as unknown as { __imprime?: string; open: unknown };
      w.open = () => ({ document: { write: (html: string) => { w.__imprime = html; }, close: () => undefined }, print: () => undefined }); });
    await p.locator('#modal-root #cs-z-imprimer').click();
    await expect.poll(() => p.evaluate(() => (window as unknown as { __imprime?: string }).__imprime ?? ''), { timeout: 5_000 }).toContain('Z de caisse');
    const bande = net((await p.evaluate(() => (window as unknown as { __imprime?: string }).__imprime ?? '')).replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '));
    expect(bande).toContain('2 × 20 DT 40,000 DT');
    expect(bande).toContain('2 × 20 millimes 0,040 DT');
    await p.locator('#modal-root #cs-z-ok').click();
    await expect.poll(() => texte(p, '#cs-fermee h2'), { timeout: 10_000 }).toBe('La caisse est fermée.');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 180_000);

  // (1.390.397, revue UE23 et UE27) Deux finitions du comptoir.
  it('les mots des tuiles restent entiers et le stock tient dedans ; sans caissier, « Changer de caissier » mène le propriétaire à l\'équipe', async () => {
    const { jeton, ent } = await epicerie();
    const article = (id: string, label: string, ht: string, plus: Record<string, unknown> = {}) => ({ collection: 'catalog', cle: id, rang: 10, revision: null, contenu: { id, label, unit: 'u', unitPrice: { '~n': ht }, vatRate: 19, ...plus } });
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      article('t1', 'Formation sensibilisation sécurité', '134.873949'), article('t2', 'Sauvegarde externalisée', '90'), article('t3', 'Déplacement hors Grand Tunis', '60'),
      article('t4', 'Antivirus / EDR (licence 1 an)', '95', { tracked: true, stockInitial: 31, initialQty: 31 }), article('t5', 'Débroussailleuse thermique', '900', { photo: 'absente' }),
    ] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 1440, hauteur: 900 });
    // Un mot coupé occupe deux lignes ; ce qui dépasse de la tuile se lit à moitié.
    const defauts = () => p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#cs-articles .cs-art')].flatMap((tuile) => {
      const nom = tuile.querySelector('.cs-art-nom') as HTMLElement, t = nom.firstChild as Text, cadre = tuile.getBoundingClientRect(), trouves: string[] = [];
      for (const m of t.data.matchAll(/[\p{L}\d]+/gu)) {
        const r = document.createRange(); r.setStart(t, m.index); r.setEnd(t, m.index + m[0].length);
        if (new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1) trouves.push(`coupé : ${m[0]}`);
      }
      // La dernière ligne du nom ne disparaît pas sous le prix.
      if (nom.getBoundingClientRect().bottom > (nom.parentElement as HTMLElement).getBoundingClientRect().bottom + 1) trouves.push(`caché : ${t.data}`);
      for (const x of tuile.querySelectorAll('.cs-art-prix, .cs-art-stock')) if (x.getBoundingClientRect().bottom > cadre.bottom - 8 || x.getBoundingClientRect().right > cadre.right - 8) trouves.push(`dehors : ${x.textContent}`);
      return trouves;
    }));
    const tailles = () => p.evaluate(() => [...document.querySelectorAll('#cs-articles .cs-art, #cs-articles .cs-art-nom')].map((x) => { const r = x.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round).join(' '); }));
    await expect.poll(() => p.locator('#cs-articles .cs-art').count()).toBe(8);
    expect(await defauts()).toEqual([]);
    // Toucher une tuile pose sa pastille, sans changer une ligne : la suivante reste sous le doigt. (La page monte de quelques points à l'ouverture.)
    await expect.poll(() => p.evaluate(() => document.getAnimations().filter((a) => a.playState === 'running').length)).toBe(0);
    const avant = await tailles();
    for (const nom of ['Sauvegarde', 'Déplacement', 'Antivirus']) await p.locator('#cs-articles .cs-art', { hasText: nom }).click();
    await expect.poll(() => p.locator('#cs-articles .ct-badge').count()).toBe(3);
    expect(await tailles()).toEqual(avant);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-tuiles.png') });
    for (const [largeur, hauteur] of [[1366, 768], [1024, 768], [390, 844]] as const) { await p.setViewportSize({ width: largeur, height: hauteur }); await p.waitForTimeout(150); expect(await defauts(), `${largeur} px`).toEqual([]); }
    await p.evaluate(() => document.body.classList.add('dark'));
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-tuiles-telephone.png') });
    await p.evaluate(() => document.body.classList.remove('dark'));
    await p.setViewportSize({ width: 1440, height: 900 });

    // Personne à qui passer la main : le propriétaire lit quoi faire, et le bouton y mène.
    await p.locator('#cs-menu-bouton').click(); await p.locator('#cs-relais-menu').click();
    await expect.poll(() => texte(p, '#cs-aucun'), { timeout: 10_000 }).toBe('Personne ne peut encore prendre la main sur ce poste. Invite un caissier dans ton équipe. S\'il y est déjà, demande-lui de choisir son code : connecté avec son mot de passe, page Caisse, menu « ⋯ », « Mon code de caisse… ».');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-sans-caissier.png') });
    await p.locator('#cs-vers-equipe').click();
    await expect.poll(() => p.locator('#p-equipe').isVisible(), { timeout: 15_000 }).toBe(true);
    expect(await p.evaluate(() => location.hash)).toBe('#/parametres/equipe');
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('au téléphone : le ticket se replie sous les tuiles, et le tiroir se compte par un pavé dans une fenêtre', async () => {
    const { jeton, ent } = await epicerie();
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '0' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 390, hauteur: 844, doigt: true });
    await p.locator('#cs-articles .cs-art', { hasText: 'Lait demi-écrémé' }).click();
    await p.locator('#cs-articles .cs-art', { hasText: 'Lait demi-écrémé' }).click();
    // Replié : son titre, ses lignes en bref (la quantité devant le nom), son total, « Encaisser » ; pas les boutons.
    expect(await texte(p, '#cs-ticket-tirer')).toBe('Ticket · 2 articles Tout voir');
    expect(await texte(p, '#cs-zone .ct-ligne .ct-ligne-nom b')).toBe('2 × Lait demi-écrémé 1 L');
    expect(await p.locator('#cs-zone [data-plus]').isVisible()).toBe(false);
    expect(await p.locator('#cs-encaisser').isVisible()).toBe(true);
    // Le ticket, collé en bas de l'écran.
    const ticket = await p.locator('#cs-ticket').boundingBox();
    expect(Math.round((ticket?.y ?? 0) + (ticket?.height ?? 0))).toBe(844);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-5-telephone.png') });
    await p.locator('#cs-ticket-tirer').click();
    expect(await p.locator('#cs-zone [data-plus]').isVisible()).toBe(true);
    expect(await texte(p, '#cs-ticket-tirer')).toBe('Ticket · 2 articles Replier');

    // Le paiement, au doigt : chaque bouton et chaque champ fait au moins 44 × 44, et rien ne dépasse de l'écran.
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-paiement').waitFor();
    const petits = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('#cs-body button, #cs-body input')].filter((e) => {
      const r = e.getBoundingClientRect();
      return r.width > 0 && (r.width < 44 || r.height < 44);
    }).map((e) => `${e.id || e.dataset.mode || e.dataset.touche || e.dataset.billet || e.textContent?.trim()} ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
    expect(petits).toEqual([]);
    expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
    // (1.87.15) Le plus gros billet proposé : la monnaie à rendre se lit en entier dans sa case (elle se coupait en
    // « 16,70… » à côté de « Reçu du client »).
    await p.locator('#cs-body [data-billet]').last().click();
    await expect.poll(() => texte(p, '#cs-rendu')).toMatch(/^\d[\d\s\u202f]*,\d{3} DT$/);
    expect(await p.locator('#cs-rendu').evaluate((e) => e.scrollWidth <= e.clientWidth)).toBe(true);
    await p.locator('#cs-revenir').click();

    // Le soir : une coupure touchée demande son nombre dans une fenêtre (le pavé de la colonne serait loin sous la liste).
    await p.locator('#cs-menu-bouton').click();
    await p.locator('#cs-fermer').click();
    expect(await p.locator('#cs-pave-compte').isVisible()).toBe(false);
    await p.locator('[data-coupure="1"]').click();
    expect(await texte(p, '#modal-root h2')).toBe('Billets de 20 dinars');
    // Un nombre de billets n'a pas de virgule.
    expect(await p.locator('#modal-root [data-touche=","]').count()).toBe(0);
    for (const k of ['3']) await p.locator(`#modal-root [data-touche="${k}"]`).click();
    await p.locator('#modal-root #pv-ok').click();
    await expect.poll(() => texte(p, '#cs-compte-total')).toBe('60,000 DT');
    expect(await p.locator('[data-coupure="1"]').getAttribute('aria-label')).toBe('Billets de 20 dinars : 3');
    // La barre du haut tient sur une ligne : « ‹ Vente » à la place du titre.
    expect(await texte(p, '#cs-revenir-vente')).toBe('‹ Vente');
    const barre = await p.locator('.ct-tete').boundingBox(), onglets = await p.locator('#cs-tabs').boundingBox(), menu = await p.locator('#cs-menu-bouton').boundingBox();
    expect((menu?.y ?? 0) + (menu?.height ?? 0)).toBeLessThanOrEqual(onglets?.y ?? 0);
    expect(barre?.height).toBeLessThan(130);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-6-telephone-comptage.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('à la tablette du comptoir : 2 biscuits à 1,200 font 2,400 ; « Créer la caisse » sous le refus ; « Enregistrer » au bas d\'une longue fenêtre', async () => {
    // Une supérette neuve : ni caisse ni banque, un article dont l'étiquette dit 1,200 TTC (le HT gardé : 1,008).
    const { jeton, ent } = await epicerie();
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; revision: number }[];
    const rev = (cle: string) => objets.find((o) => o.collection === 'accounts' && o.cle === cle)?.revision ?? null;
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: null, revision: rev('k-caisse'), contenu: null },
      { collection: 'accounts', cle: 'k-banque', rang: null, revision: rev('k-banque'), contenu: null },
      { collection: 'catalog', cle: 'bisc', rang: 3, revision: null, contenu: { id: 'bisc', label: 'Biscuits Saïd', famille: 'Épicerie', unit: 'u', unitPrice: { '~n': '1.008' }, vatRate: 19 } },
    ] })).statut).toBe(200);
    expect((await api('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond: '50' })).statut).toBe(200);
    const { cx, p, erreurs } = await ouvrirPage(jeton, ent, { largeur: 1180, hauteur: 820, doigt: true });
    const biscuits = p.locator('#cs-articles .cs-art', { hasText: 'Biscuits Saïd' });
    await biscuits.click();
    await biscuits.click();

    // Le prix d'étiquette fait foi : 2 × 1,200 = 2,400 (et non 2,399, le HT × 2 puis la TVA).
    expect(net(await p.locator('#cs-zone .ct-ligne').innerText())).toBe('Biscuits Saïd 1,200 DT l\'unité − 2 + 2,400 DT');
    expect(await texte(p, '#cs-total')).toBe('2,400 DT');
    // Sans compte de caisse ni banque, « Encaisser » attend ; le refus porte le bouton qui le lève.
    expect(await p.locator('#cs-encaisser').isDisabled()).toBe(true);
    expect(await texte(p, '#cs-motif')).toBe('Aucun compte de caisse : crée-le pour que les espèces aillent dans le tiroir, pas à la banque. Créer la caisse');
    await p.locator('#cs-motif #cs-creer-caisse').click();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#cs-encaisser').isDisabled()).toBe(false);
    expect(await texte(p, '#cs-motif')).toBe('');

    // Payé avec un billet de 5 : rendre 2,600, et le serveur scelle le ticket à 2,400.
    await p.locator('#cs-encaisser').click();
    await p.locator('#cs-billets [data-billet="5"]').click();
    await expect.poll(() => texte(p, '#cs-valider')).toBe('Valider · rendre 2,600 DT');
    await p.locator('#cs-valider').click();
    await expect.poll(() => texte(p, '#toast'), { timeout: 10_000 }).toBe(`Ticket TIC-${annee}-001 encaissé — à rendre 2,600 DT`);
    const tickets = (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[];
    expect(tickets.find((o) => o.collection === 'documents' && o.contenu.number === `TIC-${annee}-001`)?.contenu).toMatchObject({ prixTtc: true });
    await p.locator('#cs-nouvelle').click();

    // La fiche d'un nouvel article, plus haute que l'écran : « Enregistrer » reste au bas, à portée du doigt.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/catalogue`);
    await plusTard(p);
    await p.locator('#new').click();
    const fiche = p.locator('#modal-root .modal');
    await fiche.waitFor();
    expect(await fiche.evaluate((m) => m.scrollHeight > m.clientHeight)).toBe(true);
    const enregistrer = await fiche.getByRole('button', { name: 'Enregistrer', exact: true }).boundingBox();
    const boite = await fiche.boundingBox();
    expect((enregistrer?.y ?? 9999) + (enregistrer?.height ?? 0)).toBeLessThanOrEqual((boite?.y ?? 0) + (boite?.height ?? 0));
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'tactile-7-tablette-fiche.png') });
    await cx.close();
    expect(erreurs).toEqual([]);
  }, 120_000);
});
