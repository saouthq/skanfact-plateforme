// Les guides, rejoués à l'écran (essai sur la production du 14/12/2026, mission « Guides » ; docs/essai-prod.md). Un
// débutant a suivi chaque visite guidée ; ce parcours tient ce qu'il a trouvé faux.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
// Le jour à Tunis, celui de l'application : à minuit et demi à Tunis, la date UTC est encore la veille (la CI échouait sur 1.390.320).
const AUJOURDHUI = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

describe('les guides, rejoués à l\'écran (essai sur la production, mission « Guides »)', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-guides-'));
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
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };

  async function personne() {
    const email = `guides-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Mehdi', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Gharbi Distribution SARL' })).corps.id);
    return { jeton, ent };
  }
  async function poser(jeton: string, ent: string, changements: unknown[]) {
    const r = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  }
  async function fiche(jeton: string, ent: string) {
    return ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === '_racine' && o.cle === 'company');
  }
  // Un commerce au réel, un salarié, un fournisseur et sa facture d'achat sans justificatif, un compte en banque.
  async function commerce(jeton: string, ent: string) {
    const f = await fiche(jeton, ent);
    const n = (x: string) => ({ '~n': x });
    await poser(jeton, ent, [
      { collection: '_racine', cle: 'company', rang: null, revision: f?.revision ?? null,
        contenu: { ...f?.contenu, setupDone: true, name: 'Gharbi Distribution SARL', activity: 'commerce', address: '12 rue de Marseille\n1000 Tunis' } },
      { collection: 'accounts', cle: 'b', rang: 0, revision: null, contenu: { id: 'b', kind: 'banque', name: 'BIAT', isDefault: true, openingBalance: 10000, openingDate: '2026-01-01' } },
      { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Karim Jlassi', grossSalary: 1450, hireDate: '2025-03-10', contract: 'cdi', active: true } },
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Grossiste Ben Salah', matricule: '0912345B/A/M/000', paymentTermsDays: 30 } },
      { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', kind: 'facture', number: 'GBS-1207', date: AUJOURDHUI, dueDate: AUJOURDHUI, supplierId: 's1',
        currency: 'DT', fees: 1, createdAt: Date.now(), lines: [{ label: 'Cartons de lait', qty: 12, unitPrice: n('23.45'), vatRate: 19, destination: 'charge' }] } },
    ]);
  }
  async function ouvrir(jeton: string, ent: string, route: string, largeur = 1440, hauteur = 900) {
    const cn = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cn.addInitScript((j) => {
      if (!location.protocol.startsWith('http')) return;
      sessionStorage.setItem('skanfact.jeton', j);
      localStorage.setItem('skanfact.visites', JSON.stringify({ proposer: false }));
    }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}${route}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    await p.waitForTimeout(600);
    await plusTard(p);
    return { p, erreurs, fermer: () => cn.close() };
  }
  type Etape = { titre?: string; cible?: unknown; action?: string } | null;
  const etape = (p: Page) => p.evaluate(() => (window as unknown as { Visite: { etapeCourante: () => Etape } }).Visite.etapeCourante());
  const enCours = (p: Page) => p.evaluate(() => (window as unknown as { Visite: { enCours: () => { id: string; index: number; total: number; perdu: boolean; fin: boolean } | null } }).Visite.enCours());
  // Un guide lancé depuis « Me guider », comme le débutant.
  async function lancer(p: Page, id: string) {
    await p.goto(`${p.url().split('#')[0]}#/guide`);
    await p.locator(`#view [data-visite="${id}"]`).first().click({ timeout: 15_000 }).catch(async (x) => { await p.screenshot({ path: path.join(PHOTOS, `guides-echec-${id}.png`) }); throw x; });
    await expect.poll(async () => (await enCours(p))?.id).toBe(id);
    await p.waitForTimeout(900);
  }

  // Ce que la bulle désigne : le premier élément VISIBLE parmi les cibles de l'étape (la règle du moteur), son texte.
  const visee = (p: Page) => p.evaluate(() => {
    const e = (window as unknown as { Visite: { etapeCourante: () => { cible?: unknown } | null } }).Visite.etapeCourante();
    const liste = !e || !e.cible ? [] : Array.isArray(e.cible) ? e.cible : [e.cible];
    for (const sel of liste) {
      if (typeof sel !== 'string') continue;
      // Visible comme le moteur le juge : une case rangée dans un volet <details> fermé garde une boîte dans Chromium.
      const vu = (x: Element) => x.getClientRects().length > 0 && x.checkVisibility() && !(x.closest('details:not([open])') && !x.closest('summary'));
      const el = [...document.querySelectorAll(sel)].find(vu) as HTMLElement | undefined;
      if (el) return { sel, texte: (el.innerText || el.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim() };
    }
    return null;
  });
  const titreEtape = async (p: Page) => (await etape(p))?.titre ?? '';
  const bulle = async (p: Page) => net(await p.locator('#visite-bulle').innerText().catch(() => ''));
  const suivant = (p: Page) => p.locator('#visite-bulle .vb-suiv').first().click();
  // La visite arrêtée (Échap), puis chaque fenêtre refermée, une question « abandonner ? » comprise.
  async function toutFermer(p: Page) {
    await p.keyboard.press('Escape');
    for (let i = 0; i < 4 && await p.locator('#modal-root .modal').count(); i++) {
      const f = p.locator('#modal-root .modal').last();
      const abandon = f.getByRole('button', { name: /Abandonner|Quitter sans|Ne pas enregistrer|Fermer sans/ });
      await (await abandon.count() ? abandon.first() : f.locator('[data-close]').first()).click({ timeout: 3_000 }).catch(() => p.keyboard.press('Escape'));
      await p.waitForTimeout(250);
    }
  }
  const photo = (p: Page, nom: string) => p.screenshot({ path: path.join(PHOTOS, `guides-${nom}.png`) });

  it('Paie : le congé, l\'avance, le pointage et les bulletins ouvrent eux-mêmes leur vue, et montrent un bouton qui existe', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');

    // « Noter un congé ou une absence » : « Aujourd'hui », puis « Congés et absences » ; la bulle nomme le vrai bouton.
    await lancer(p, 'conge');
    await expect.poll(async () => (await visee(p))?.sel).toBe('#new-lv');
    expect((await visee(p))?.texte).toBe('Un congé ou une absence');
    expect(await bulle(p)).toContain('Clique sur « Un congé ou une absence »');
    expect(await bulle(p)).not.toContain('+ Congé ou absence');
    await photo(p, 'conge');
    await p.locator('#new-lv').click();
    await expect.poll(() => titreEtape(p)).toBe('La nature');
    expect((await enCours(p))?.perdu).toBe(false);
    await toutFermer(p);

    // « Accorder une avance sur salaire » : « L'équipe », puis « Avances et prêts ».
    await lancer(p, 'avance');
    await expect.poll(async () => (await visee(p))?.sel).toBe('#new-av');
    expect(await bulle(p)).toContain('Clique sur « Une avance »');
    await p.locator('#new-av').click();
    await expect.poll(() => titreEtape(p)).toBe('Le montant prêté');
    await toutFermer(p);

    // « Pointer à la main » : la grille du mois (« Le mois », étape « Pointer »), pas la journée ; jamais « perdus de vue ».
    await lancer(p, 'pointage');
    await expect.poll(async () => (await visee(p))?.sel).toBe('#p-mois');
    await p.waitForTimeout(1500);
    expect((await enCours(p))?.perdu).toBe(false);
    expect(await bulle(p)).not.toContain('perdus de vue');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Une période d\'un coup');
    expect((await visee(p))?.texte).toContain('Une absence sur plusieurs jours');
    await photo(p, 'pointage');
    await p.keyboard.press('Escape');

    // « Établir les bulletins du mois » : le salarié est là depuis 2025, novembre attend ses bulletins ; la bulle montre
    // le bouton qui les établit.
    await lancer(p, 'bulletin');
    await expect.poll(async () => (await visee(p))?.sel).toBe('#p-gen');
    expect((await enCours(p))?.perdu).toBe(false);
    await photo(p, 'bulletin');
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);

  it('Paie : sans bulletin à établir aujourd\'hui, « Établir les bulletins » dit quand, au lieu de finir sur « établis »', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    // Embauché ce mois-ci, et l'on est le 14 : rien à établir avant le 25 (le mois d'avant ne le connaissait pas). L'horloge
    // de la page est posée au 14, pour que le test dise la même chose quel que soit le jour où il tourne.
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[];
    const e1 = objets.find((o) => o.collection === 'employees' && o.cle === 'e1');
    await poser(jeton, ent, [{ collection: 'employees', cle: 'e1', rang: 0, revision: e1?.revision ?? null, contenu: { ...e1?.contenu, hireDate: `${AUJOURDHUI.slice(0, 7)}-01` } }]);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');
    await p.clock.setFixedTime(new Date(`${AUJOURDHUI.slice(0, 7)}-14T10:00:00+01:00`));
    expect(await p.evaluate(() => (window as unknown as { SkanCore: { today: () => string } }).SkanCore.today())).toBe(`${AUJOURDHUI.slice(0, 7)}-14`);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/guide`);
    const ligne = p.locator('#view li').filter({ hasText: 'Établir les bulletins du mois' });
    await expect.poll(() => ligne.locator('button').last().isDisabled()).toBe(true);
    expect(net(await ligne.innerText())).toContain('à partir du 25');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('Achats : la facture d\'achat fait écrire sa ligne ; le règlement guide sa fenêtre ; le justificatif montre « Joindre la pièce »', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');

    // « Saisir une facture d'achat », à la lettre : chaque bulle, puis « Enregistrer » — qui enregistre.
    const avant = await p.evaluate(() => ((window as unknown as { __data: { purchases: unknown[] } }).__data.purchases || []).length);
    await lancer(p, 'achat');
    await p.locator('.page-head #new, .vide-utile .btn-primary').first().click();
    await expect.poll(() => titreEtape(p)).toMatch(/Comment arrive la pièce|Le fournisseur/);
    if (await titreEtape(p) === 'Comment arrive la pièce ?') await p.locator('#ac-main').click();
    await expect.poll(() => titreEtape(p)).toMatch(/Le justificatif d'abord|Le fournisseur/);
    if (await titreEtape(p) === 'Le justificatif d\'abord') await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Le fournisseur');
    await p.locator('[data-combo="supplierId"] .combo-btn').click();
    await p.locator('.combo-pop li, .combo-list li, [role="option"]').filter({ hasText: 'Grossiste Ben Salah' }).first().click();
    await suivant(p);
    // « Son numéro » est facultatif : la visite le saute quand la case n'est pas à l'écran.
    await expect.poll(() => titreEtape(p)).toMatch(/Son numéro|Ce que tu as acheté/);
    if (await titreEtape(p) === 'Son numéro') await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Ce que tu as acheté');
    await p.locator('#b-lines tr:first-child input[data-k="label"]').fill('Bidons d\'huile 5 L');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Son prix');
    await p.locator('#b-lines tr:first-child input[data-k="unitPrice"]').fill('47,385');
    await p.locator('#b-lines tr:first-child input[data-k="unitPrice"]').press('Tab');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Où ça va');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Enregistrer');
    await photo(p, 'achat');
    await p.locator('#save').click();
    await expect.poll(() => p.evaluate(() => ((window as unknown as { __data: { purchases: unknown[] } }).__data.purchases || []).length)).toBe(avant + 1);
    await expect.poll(() => bulle(p)).toContain('Ton achat est enregistré');
    await p.keyboard.press('Escape');

    // « Régler un fournisseur » : la fenêtre du règlement s'ouvre, la visite la guide (pas « une question par-dessus »).
    await lancer(p, 'regler');
    await expect.poll(() => titreEtape(p)).toBe('Ce que tu dois');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Régler');
    await p.locator('[data-payx]').first().click();
    await expect.poll(() => titreEtape(p)).toBe('Le montant');
    expect(await bulle(p)).not.toContain('par-dessus');
    await photo(p, 'regler');
    await toutFermer(p);

    // « Joindre un justificatif » : la bulle montre « Joindre la pièce », et le fichier joint fait avancer la visite.
    // (1.390.275) Sur une machine lente, la fenêtre du règlement refermée ramène encore à sa page APRÈS ce saut : on
    // revient à l'achat tant que l'écran n'y est pas (la CI échouait sur 1.390.273 et 1.390.274, jamais ici).
    await expect.poll(async () => {
      if (!p.url().endsWith('#/achat/a1')) await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/a1`);
      return p.locator('#ac-band-justif').isVisible();
    }, { timeout: 30_000 }).toBe(true);
    await lancer(p, 'justificatif');
    await expect.poll(async () => (await visee(p))?.texte).toBe('Joindre la pièce');
    expect(await bulle(p)).toContain('Clique sur « Joindre la pièce »');
    const fichier = path.join(dossier, 'facture-ben-salah.png');
    fs.writeFileSync(fichier, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), p.locator('#ac-band-justif [data-frise="attach-top"]').click()]);
    await choix.setFiles(fichier);
    await expect.poll(() => titreEtape(p), { timeout: 20_000 }).toBe('Où il est rangé');
    await photo(p, 'justificatif');
    await p.keyboard.press('Escape');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 240_000);

  it('Le client montre les cases de « Plus de détails » ouvertes ; le bien fait remplir ses trois cases obligatoires', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/dashboard');

    await lancer(p, 'premier-client');
    await p.locator('.page-head #new, .vide-utile .btn-primary').first().click();
    await expect.poll(() => titreEtape(p)).toBe('Son nom');
    await p.locator('#modal-root .modal input[name="name"]').fill('Épicerie Ben Ammar');
    const vus: string[] = [];
    for (let i = 0; i < 10 && await titreEtape(p) !== 'Enregistrer'; i++) {
      const t = await titreEtape(p);
      await suivant(p);
      await expect.poll(() => titreEtape(p)).not.toBe(t);
      const v = await visee(p);
      vus.push(`${await titreEtape(p)} : ${v ? 'vu' : 'rien'}`);
      if (await titreEtape(p) === 'La retenue à la source') await photo(p, 'client-retenue');
    }
    expect(vus).toEqual(['Son matricule fiscal : vu', 'Son téléphone : vu', 'Son adresse : vu', 'La personne à contacter : vu', 'La retenue à la source : vu',
      'Le timbre fiscal : vu', 'Son adresse mail : vu', 'Un client à l\'étranger : vu', 'Enregistrer : vu']);
    expect((await enCours(p))?.perdu).toBe(false);
    await toutFermer(p);

    // « Créer la fiche d'un bien », à la lettre : nom, famille, prix, puis « Enregistrer » — qui enregistre.
    await lancer(p, 'immobilisation');
    await p.locator('#new-imm').click();
    await expect.poll(() => titreEtape(p)).toBe('Son nom');
    await p.locator('#modal-root .modal input[name="label"]').fill('Ordinateur portable du bureau');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Sa famille');
    await p.locator('#modal-root .modal select[name="category"]').selectOption({ index: 1 });
    await expect.poll(() => p.locator('#visite-bulle .vb-suiv').first().isDisabled()).toBe(false);
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Son prix hors taxes');
    await p.locator('#modal-root .modal input[name="amount"]').fill('2450.5');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Enregistrer');
    await p.locator('#modal-root .modal .modal-actions .btn-primary').click();
    await expect.poll(() => p.evaluate(() => ((window as unknown as { __data: { assets: unknown[] } }).__data.assets || []).length)).toBe(1);
    await expect.poll(() => bulle(p)).toContain('Le bien est enregistré');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 180_000);
  it('La visite des Réglages garde « sur 18 » d\'un bout à l\'autre, et chaque chapitre porte le titre de sa page', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/parametres');
    await lancer(p, 'page-parametres');
    const vus: { chapitre: number | null; titre: string; tete: string }[] = [];
    for (let i = 0; i < 60; i++) {
      const c = await enCours(p) as { fin: boolean; chapitre: number | null } | null;
      if (!c || c.fin) break;
      vus.push({ chapitre: c.chapitre, titre: (await etape(p))?.titre ?? '', tete: (await bulle(p)).slice(0, 60) });
      if (vus.length === 6) await photo(p, 'parametres-envois');
      await suivant(p);
      await p.waitForTimeout(700);
    }
    await toutFermer(p);
    const chapitres = vus.filter((v) => v.chapitre !== null);
    // Le compte des chapitres ne fond pas en route (avant : 1/9, puis 2/8, puis 3/6).
    expect(new Set(chapitres.map((v) => (/SUR (\d+)/.exec(v.tete) || [])[1]))).toEqual(new Set(['18']));
    // (maquette des Réglages, 14/12/2026) Le menu des pages, la vue d'ensemble et les seize pages : toutes visitées,
    // celles sans bouton comprises.
    expect(new Set(chapitres.map((v) => v.chapitre)).size).toBe(18);
    // « Envois » et « L'application » ont leur propre titre (avant : « Identité de l'entreprise », celui d'un onglet caché).
    const titres = chapitres.map((v) => v.titre);
    expect(titres).toContain('E-mails');
    expect(titres).toContain('Affichage');
    // Le titre d'un volet ne déborde pas sur les autres pages : « Identité » n'est lu qu'une fois, dans « Entreprise ».
    expect(titres.filter((t) => t === 'Identité')).toHaveLength(1);
    // Un bloc qui garde un volet caché AVANT son intitulé visible prend l'intitulé visible, pas celui du volet caché
    // (l'onglet Envois s'appelait « Identité de l'entreprise »).
    const lus = await p.evaluate(() => {
      const r = document.createElement('div');
      r.id = 'essai-titre';
      r.innerHTML = '<div class="panel"><div hidden><h2>Identité</h2></div><div class="carte-tete"><h2>Couleur</h2></div><button type="button" data-rg-teinte="accentColor" data-v="#123456">a</button></div>';
      document.querySelector('#view')?.appendChild(r);
      const v = (window as unknown as { Visite: { etapesDeLaVue: (o: object) => { titre: string }[] } }).Visite.etapesDeLaVue({ racine: '#essai-titre' });
      r.remove();
      return v.map((e) => e.titre);
    });
    expect(lus).toEqual(['Couleur']);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 200_000);
  it('La caisse « à venir » : ni sa visite dans « Me guider », ni « la page marche normalement » au-dessus de « arrive bientôt »', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/guide');
    const visiteCaisse = () => p.locator('#view [data-visite="page-caisse"]').count();
    // Ouverte (le serveur d'essai ouvre tout) : la visite de la page se propose, et le bandeau du menu vient (la caisse
    // n'est pas dans le menu choisi) — sans quoi les deux « pas là » ci-dessous ne prouveraient rien.
    await p.evaluate(() => { (window as unknown as { __data: { company: { modules: string[] } } }).__data.company.modules = ['ventes']; });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/dashboard`);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/guide`);
    await expect.poll(visiteCaisse).toBeGreaterThan(0);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(() => p.locator('#view .mod-banner').count()).toBe(1);
    // « À venir », comme sur la production.
    await p.evaluate(() => { (window as unknown as { __aVenir: string[] }).__aVenir = ['caisse']; });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/guide`);
    await p.locator('#view [data-visite]').first().waitFor();
    expect(await visiteCaisse()).toBe(0);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/caisse`);
    await expect.poll(async () => net(await p.locator('#view').innerText())).toMatch(/arrive bientôt/i);
    expect(await p.locator('#view .mod-banner').count()).toBe(0);
    await photo(p, 'caisse-a-venir');
    expect(erreurs).toEqual([]);
    await fermer();
  }, 120_000);

  it('Les textes : « ton entreprise », le RIB seulement si l\'on attend des virements, le vrai nom du bouton d\'envoi, pas de guide sans question', async () => {
    const { jeton, ent } = await personne();
    await commerce(jeton, ent);
    const n = (x: string) => ({ '~n': x });
    await poser(jeton, ent, [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Épicerie Ben Ammar' } },
      { collection: 'documents', cle: 'd1', rang: 0, revision: null, contenu: { id: 'd1', type: 'devis', status: 'brouillon', number: 'DEV-2026-0007', date: AUJOURDHUI, clientId: 'c1',
        currency: 'DT', createdAt: Date.now(), lines: [{ label: 'Bidons d\'huile 5 L', qty: 7, unitPrice: n('47.385'), vatRate: 19 }] } },
    ]);
    const { p, erreurs, fermer } = await ouvrir(jeton, ent, '#/guide');

    // « Répondre aux questions de mon comptable » : sans question reçue, le guide ne s'ouvre pas, et dit où elles arriveront.
    const repondre = p.locator('#view li').filter({ hasText: 'Répondre aux questions de mon comptable' });
    await expect.poll(() => repondre.locator('button').last().isDisabled()).toBe(true);
    expect(net(await repondre.innerText())).toContain('aucune question');

    // « Démarrer dans ma vraie entreprise » : un commerce, payé au comptoir, n'a pas de RIB à donner.
    const rib = await p.evaluate(() => (window as unknown as { SkanCore: { ribAttendu: (c: unknown) => boolean }; __data: { company: unknown } }).SkanCore.ribAttendu((window as unknown as { __data: { company: unknown } }).__data.company));
    expect(rib).toBe(false);
    await lancer(p, 'premiers-pas');
    expect(await bulle(p)).toContain('c\'est ton entreprise');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toBe('Tes premiers pas');
    expect(await bulle(p)).not.toContain('RIB');
    await suivant(p);
    await expect.poll(() => titreEtape(p)).toMatch(/Le bouton de chaque étape|Me guider/);
    if (await titreEtape(p) === 'Le bouton de chaque étape' && !(await p.locator('.premiers-pas .encours .pp-guide').count())) expect(await bulle(p)).not.toContain('juste à côté');
    await toutFermer(p);

    // « Envoyer un devis ou une facture » : la bulle nomme le bouton qu'elle montre.
    await lancer(p, 'envoyer');
    await expect.poll(async () => (await visee(p))?.sel).toBe('#email');
    const nom = (await visee(p))?.texte ?? '';
    expect(nom).not.toBe('');
    expect(await bulle(p)).toContain(`Clique sur « ${nom} »`);
    await photo(p, 'envoyer');
    await toutFermer(p);
    // Le même devis déjà envoyé : le geste est rangé dans « ⋯ » (1.390.389), et la bulle nomme la ligne du menu ouvert.
    const d1 = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === 'documents' && o.cle === 'd1');
    await poser(jeton, ent, [{ collection: 'documents', cle: 'd1', rang: 0, revision: d1?.revision ?? null, contenu: { ...d1?.contenu, status: 'envoyé' } }]);
    await p.reload();
    await lancer(p, 'envoyer');
    await expect.poll(async () => (await visee(p))?.sel).toBe('#more-btn');
    expect(await bulle(p)).toContain('Clique sur les trois points « ⋯ »');
    await p.locator('#more-btn').click();
    await expect.poll(() => titreEtape(p)).toBe('Le message se prépare');
    await expect.poll(async () => (await visee(p))?.texte ?? '').toBe('Envoyer par e-mail…');
    await expect.poll(() => bulle(p)).toContain('Clique sur « Envoyer par e-mail… »');
    await photo(p, 'envoyer-menu');
    await toutFermer(p);
    expect(erreurs).toEqual([]);
    await fermer();
  }, 150_000);
});
