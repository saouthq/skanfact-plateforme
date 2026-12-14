// Essai en production du 14/12/2026 (Yasmine, « Réglages ») — ce qui était cassé ou faux dans les écrans de réglages, joué
// à la souris comme elle l'a joué : la recherche des réglages qui allume la pastille d'avant et surligne le « de » de
// « Recommandé » ; l'image de marque enregistrée qui renvoie en haut de la page ; Ctrl K qui ne trouve ni « mode sombre »
// ni « changer mon e-mail » et propose « Caisse et tickets », absente ; au téléphone, « DevisAu quotidien » dans « Plus » et
// « Ta facture à ton image » sans sa facture ; « Mot de passe seul » en vert.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const net = (t: string) => t.replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ').trim();

describe('Essai en production du 14/12/2026 : les réglages', () => {
  let nav: Browser; let serveur: Awaited<ReturnType<typeof demarrer>>;
  const partis: { a: string; objet: string }[] = [];
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-reglages-essai-prod-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    // Un relais d'e-mails, comme en production : « Mot de passe seul » s'y disait en vert, et l'assistant y propose l'adresse du compte.
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 },
      { courriel: { envoyer: async (m) => { partis.push(m); } } });
    nav = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8' } });
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await nav?.close(); await serveur?.arreter(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (m: string, c: string, j?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${c}`, { method: m, headers: { ...(j ? { authorization: `Bearer ${j}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) }, ...(corps === undefined ? {} : { body: JSON.stringify(corps) }) });
    const t = await r.text(); return { statut: r.status, corps: (t ? JSON.parse(t) : {}) as Record<string, unknown> };
  };
  // Yasmine s'inscrit et se connecte ; avec un relais, la première connexion demande le code reçu par e-mail.
  const inscrire = async (email: string) => {
    await api('POST', '/inscription', undefined, { email, nom: 'Yasmine Trabelsi', motDePasse: 'Un-bon-mot-de-passe' });
    let c = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } });
    if (c.corps.etat === 'code') {
      const cd = /(\d{6})$/.exec(partis.filter((m) => m.a === email).at(-1)?.objet ?? '')?.[1] ?? '';
      c = await api('POST', '/connexion/code', undefined, { defi: c.corps.defi, code: cd });
    }
    return String(c.corps.jeton);
  };
  // Yasmine, sa boutique en nom propre, montée par l'API : la fiche faite, le métier choisi (le commerce : Devis, Factures,
  // Achats « Au quotidien »). `code` : son compte a un code de connexion (sans lui, « Mot de passe seul »).
  const monter = async (code = true) => {
    // Une adresse longue et sans trait d'union (le navigateur coupe après un trait d'union), comme la sienne : elle sortait
    // du menu du nom.
    const j = await inscrire(`yasmine.trabelsi.boutique.${Date.now()}${Math.random().toString(36).slice(2, 7)}@exemplemessagerie.tn`);
    if (code) await api('POST', '/moi/code', j, { methode: 'application' });
    const ent = String((await api('POST', '/entreprises', j, { raisonSociale: 'Boutique Yasmine Trabelsi' })).corps.id);
    const o = (await api('GET', `/entreprises/${ent}/dossier-v10`, j)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const f = o.find((x) => x.collection === '_racine' && x.cle === 'company');
    await api('POST', `/entreprises/${ent}/dossier-v10`, j, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: f ? f.revision : null,
      contenu: { ...(f ? f.contenu : {}), setupDone: true, activity: 'commerce', formeJuridique: 'physique', address: 'Rue de Rome 14\n4000 Sousse', phone: '+216 73 123 456' } }] });
    return { j, ent };
  };
  const ouvrir = async (x: { j: string; ent: string }, adresse: string, telephone = false) => {
    const cx = await nav.newContext({ viewport: telephone ? { width: 390, height: 844 } : { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(telephone ? { hasTouch: true } : {}) });
    await cx.addInitScript((jj) => { if (location.protocol.startsWith('http')) { sessionStorage.setItem('skanfact.jeton', jj); localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false })); } }, x.j);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${x.ent}${adresse}`);
    await p.locator('#view .page-head').first().waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3000 }).catch(() => undefined);
    return { p, erreurs };
  };
  const onglet = async (p: Page, id: string) => {
    await p.locator(`#set-tabs [data-tab="${id}"]`).click();
    await expect.poll(() => p.locator(`section[data-pane="${id}"]`).first().isVisible(), { timeout: 10_000 }).toBe(true);
  };

  it('l\'ordinateur : la pastille du panneau trouvé s\'allume, seuls les mots se surlignent, et l\'image de marque enregistrée garde la page où elle était', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '#/parametres');
    await p.locator('#set-tabs').waitFor({ timeout: 25_000 });

    // La bulle « i » de « Raison sociale » s'ouvre SOUS le champ qu'elle explique, et pas sur le menu de gauche.
    const champ = p.locator('#pf label.field:has(input[name="name"])');
    await champ.locator('button.i').click();
    await p.locator('#info-pop').waitFor({ timeout: 5_000 });
    // (rouge GitHub de 1ae64380) Sur une machine chargée, la bulle est dans la page avant d'être posée : sa boîte est
    // encore vide. On attend qu'elle ait une place, puis on la lit.
    await expect.poll(async () => (await p.locator('#info-pop').boundingBox()) !== null, { timeout: 10_000 }).toBe(true);
    const bulle = await p.locator('#info-pop').boundingBox(), rc = await champ.boundingBox(), vue = await p.locator('#view').boundingBox();
    expect(bulle && rc && bulle.y >= rc.y + rc.height).toBe(true);
    expect(bulle && vue && bulle.x >= vue.x).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-bulle.png') });
    await p.locator('#info-pop .ip-close').click();

    // Le menu du nom : l'adresse e-mail tient dans le menu (elle sortait à droite, coupée).
    await p.locator('#b-moi').click();
    const titre = p.locator('.sb-moi .menu-titre').first();
    await titre.waitFor({ timeout: 5_000 });
    expect(await titre.evaluate((e) => e.scrollWidth <= e.clientWidth + 1)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-menu.png') });
    await p.keyboard.press('Escape');

    await onglet(p, 'documents');

    // Elle clique « Image de marque » dans le sommaire, puis cherche « timbre » et ouvre le résultat : c'est la pastille
    // des Règles de facturation qui s'allume, et elle seule.
    await p.locator('#set-somm [data-somm="p-marque"]').click();
    await p.locator('#set-q').fill('timbre');
    await p.locator('#set-res [data-go="p-facturation"]').click();
    await expect.poll(() => p.locator('#set-somm .somm-chip.ici').evaluateAll((l) => l.map((b) => (b as HTMLElement).dataset.somm)), { timeout: 5_000 }).toEqual(['p-facturation']);
    expect(await p.locator('#set-somm [data-somm="p-facturation"]').getAttribute('aria-current')).toBe('true');

    // « mot de passe » : « mot » et « passe » se surlignent, jamais le « de » d'un autre mot (« Recommandé »).
    await p.locator('#set-q').fill('mot de passe');
    await expect.poll(() => p.locator('#set-res .set-hit').count(), { timeout: 5_000 }).toBeGreaterThan(0);
    const marques = (await p.locator('#set-res mark').allInnerTexts()).map((t) => t.toLowerCase());
    expect(marques.length).toBeGreaterThan(0);
    expect([...new Set(marques)].sort()).toEqual(['mot', 'passe']);
    await p.locator('#set-q').fill('');

    // L'image de marque : on descend jusqu'à elle, on change la couleur, on enregistre — la page reste sur le panneau.
    await p.locator('#p-marque').scrollIntoViewIfNeeded();
    await p.locator('#view').evaluate((v) => { const m = document.getElementById('p-marque'); if (m) v.scrollTop += m.getBoundingClientRect().top - 200; });
    await p.waitForTimeout(300);
    const avant = await p.locator('#view').evaluate((v) => v.scrollTop);
    expect(avant).toBeGreaterThan(300);
    await p.locator('#marque-apercu').click();
    await p.locator('#mq-apercu').waitFor({ timeout: 10_000 });
    expect(net(await p.locator('.marque > p').first().innerText())).not.toMatch(/à droite/);
    await p.locator('[data-mq-accent]').nth(3).click();
    await p.locator('#mq-ok').click();
    await expect.poll(() => p.locator('#mq-apercu').count(), { timeout: 10_000 }).toBe(0);
    await p.waitForTimeout(500);
    expect(Math.abs(await p.locator('#view').evaluate((v) => v.scrollTop) - avant)).toBeLessThanOrEqual(2);
    const boite = await p.locator('#p-marque').boundingBox();
    expect(boite && boite.y > 0 && boite.y < 900).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-ordinateur.png') });
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('la palette : « mode sombre », « changer mon e-mail », « supprimer mon compte », « modèle de facture » mènent au réglage ; la caisse et El Fatoora à venir ne trompent pas', async () => {
    const x = await monter();
    process.env.SKANFACT_A_VENIR = 'caisse,efacture';
    try {
      const { p, erreurs } = await ouvrir(x, '#/parametres');
      await p.locator('#set-tabs').waitFor({ timeout: 25_000 });
      const chercher = async (q: string) => {
        if (await p.locator('#palette-root').isHidden()) await p.keyboard.press('Control+k');
        await p.locator('#pal-q').waitFor({ timeout: 5_000 });
        await p.locator('#pal-q').fill(q);
        await p.waitForTimeout(250);
        // Le nom de chaque résultat (sans sa ligne d'explication).
        return p.locator('#pal-res .res .main').evaluateAll((l) => l.map((m) => (m.firstChild?.textContent || '').replace(/\s+/g, ' ').trim()));
      };
      expect(await chercher('mode sombre')).toContain('Paramètres → Apparence');
      expect(await chercher('changer mon e-mail')).toContain('Paramètres → Ton compte');
      expect(await chercher('supprimer mon compte')).toContain('Paramètres → Ton compte');
      const modele = await chercher('modèle de facture');
      expect(modele).toContain('Ta facture à ton image (logo, cachet, couleurs)');
      expect(modele).toContain('Paramètres → Image de marque (sur tes documents)');
      // « timbre » : la caisse est « À venir », son panneau n'est pas dans la page — la palette ne le propose pas.
      const timbre = await chercher('timbre');
      expect(timbre).toContain('Paramètres → Règles de facturation');
      expect(timbre).not.toContain('Paramètres → Caisse et tickets');
      await p.keyboard.press('Escape');
      // El Fatoora à venir : sa bulle ne décrit plus une case qui n'est pas là.
      await onglet(p, 'documents');
      expect(await p.locator('#p-efacture h2 button.i').count()).toBe(0);
      expect(net(await p.locator('#efacture-a-venir').innerText())).toMatch(/^À venir/);
      expect(erreurs).toEqual([]);
      await p.context().close();
    } finally { process.env.SKANFACT_A_VENIR = ''; }
  }, 120_000);

  it('le téléphone : « Plus » nomme chaque page sans « Au quotidien » collé, et « Ta facture à ton image » montre la facture au-dessus des choix', async () => {
    const x = await monter();
    const { p, erreurs } = await ouvrir(x, '#/dashboard', true);
    await p.locator('[data-tel="plus"]').waitFor({ timeout: 15_000 });
    await p.locator('[data-tel="plus"]').click();
    const plus = p.locator('.sb-plus');
    await expect.poll(() => plus.isVisible(), { timeout: 5_000 }).toBe(true);
    const noms = (await plus.locator('.lib').allInnerTexts()).map(net);
    // Le commerce épingle ses pages « Au quotidien » : elles sont aussi dans leur famille, sous leur seul nom.
    expect(noms).toEqual(expect.arrayContaining(['Devis', 'Factures']));
    expect(noms.filter((n) => /Au quotidien/.test(n))).toEqual([]);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-plus.png') });
    // Le bas du volet : « Paramètres » porte une roue dentée, pas le soleil d'un thème.
    expect(await plus.locator('.plus-pied a[href="#/parametres"] svg').innerHTML()).not.toContain('M4.9 4.9 7 7');
    await plus.locator('.plus-pied a[href="#/parametres"]').click();
    await p.locator('#set-tabs').waitFor({ timeout: 25_000 });
    await onglet(p, 'documents');
    // La numérotation : « FAC-2026-001 » tient sur une ligne.
    const num = p.locator('[data-num-prochaine="facture"]');
    const hautNum = (await num.boundingBox())?.height ?? 0;
    expect(hautNum).toBeGreaterThan(0);
    expect(hautNum).toBeLessThan(30);
    // Le résumé de l'image de marque : une colonne, chaque bloc de toute la largeur.
    const blocs = await p.locator('.mq-resume > .mq-bloc').evaluateAll((l) => l.map((e) => e.getBoundingClientRect().width));
    expect(Math.min(...blocs)).toBeGreaterThan(250);
    await p.locator('#marque-apercu').scrollIntoViewIfNeeded();
    await p.locator('#marque-apercu').click();
    const apercu = p.locator('#mq-apercu');
    await apercu.waitFor({ timeout: 10_000 });
    await p.waitForTimeout(600);
    const a = await apercu.boundingBox(), choix = await p.locator('#mq-choix').boundingBox();
    expect(a && a.width).toBeGreaterThan(300);
    expect(a && a.height).toBeGreaterThan(300);
    expect(a && choix && a.y < choix.y).toBe(true);
    // La facture d'aperçu se dessine dedans, avec son numéro.
    await expect.poll(() => apercu.evaluate((f) => (f as HTMLIFrameElement).contentDocument?.body?.innerText || ''), { timeout: 10_000 }).toMatch(/FAC-\d{4}-\d{3}/);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-marque-telephone.png') });
    expect(erreurs).toEqual([]);
    await p.context().close();
  }, 120_000);

  it('l\'assistant au téléphone : « Utiliser » et l\'adresse du compte tiennent sur une ligne', async () => {
    const email = `yasmine-trabelsi-boutique-${Date.now()}@exemple.tn`;
    const j = await inscrire(email);
    const ent = String((await api('POST', '/entreprises', j, { raisonSociale: 'Boutique Yasmine Trabelsi' })).corps.id);
    // L'assistant commencé, à son premier écran (« Où te joindre ? ») : comme après la porte.
    const o = (await api('GET', `/entreprises/${ent}/dossier-v10`, j)).corps.objets as { collection: string; cle: string; revision: number; contenu: Record<string, unknown> }[];
    const f = o.find((x) => x.collection === '_racine' && x.cle === 'company');
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, j, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: f ? f.revision : null,
      contenu: { ...(f ? f.contenu : {}), setupStarted: true, setupStep: 0 } }] })).statut).toBe(200);
    const cx = await nav.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', hasTouch: true });
    await cx.addInitScript((jj) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', jj); }, j);
    const p = await cx.newPage();
    await p.goto(`${serveur.adresse}/v10/?e=${ent}`);
    const puce = p.locator('#as-mail-compte');
    await expect.poll(() => puce.evaluate((b) => getComputedStyle(b).visibility).catch(() => ''), { timeout: 25_000 }).toBe('visible');
    expect(net(await puce.getAttribute('title') || '')).toBe(`Utiliser ${email}`);
    const b = await puce.boundingBox();
    expect(b && b.height).toBeLessThanOrEqual(46);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-assistant.png') });
    await cx.close();
  }, 120_000);

  it('Ton compte : « Mot de passe seul » se dit en orange, comme un avertissement, et « Par application » en vert', async () => {
    const sans = await monter(false);
    const { p, erreurs } = await ouvrir(sans, '#/parametres');
    await p.locator('#set-tabs').waitFor({ timeout: 25_000 });
    await onglet(p, 'compte');
    const etat = p.locator('#cpt-etat');
    await etat.waitFor({ timeout: 15_000 });
    expect(net(await etat.innerText())).toBe('Mot de passe seul');
    expect(await etat.getAttribute('class')).toMatch(/\bcpt-attente\b/);
    await p.screenshot({ path: path.join(PHOTOS, 'reglages-essai-prod-compte.png') });
    await p.context().close();
    const avec = await monter(true);
    const o = await ouvrir(avec, '#/parametres');
    await o.p.locator('#set-tabs').waitFor({ timeout: 25_000 });
    await onglet(o.p, 'compte');
    await o.p.locator('#cpt-etat').waitFor({ timeout: 15_000 });
    expect(net(await o.p.locator('#cpt-etat').innerText())).toBe('Par application');
    expect(await o.p.locator('#cpt-etat').getAttribute('class')).toMatch(/\bcpt-ok\b/);
    expect([...erreurs, ...o.erreurs]).toEqual([]);
    await o.p.context().close();
  }, 120_000);
});
