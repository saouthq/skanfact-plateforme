// Le Cabinet au téléphone (brique 110 ; 14 § 2.6). L'instrument de rendu de l'entreprise (tests/instrument-rendu.ts)
// passe les pages du Cabinet, sur un vrai téléphone (390 points, au doigt) et sur un ordinateur : aucune ne défile de
// côté, rien ne sort de l'écran, et au doigt tout se touche. Les écrans pensés pour un ordinateur (un dossier, les
// écritures ; le tableau de bord ne l'est plus depuis la 1.194.0) le disent sous leur titre au téléphone, et seulement là.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { problemes } from '../instrument-rendu.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le Cabinet au téléphone', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cabtel-'));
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
  const personne = async (nom: string) => {
    const email = `${nom}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };

  it('les pages du Cabinet, sur un téléphone et un ordinateur : rien ne déborde, au doigt tout se touche, et les écrans d\'ordinateur le disent', async () => {
    // Un client au nom long (il doit tenir), un achat dans ses livres, validé ; son cabinet, qui a son mandat ; un dossier tenu.
    const client = await personne('client');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Société Méditerranéenne de Matériaux de Construction' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, client);
    const envoyer = (collection: string, cle: string, contenu: unknown) =>
      api('POST', `/entreprises/${ent}/dossier-v10`, client, { changements: [{ collection, cle, rang: 0, revision: null, contenu }] });
    await envoyer('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    expect((await envoyer('purchases', 'a1', {
      id: 'a1', kind: 'facture', supplierId: 's1', number: 'FF-1', date: '2026-08-03', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0,
      tvaRecuperable: true, lines: [{ label: 'Papier', qty: 1, unitPrice: 1000, vatRate: 19, destination: 'charge', deductible: true }], payments: [],
    })).statut).toBe(200);
    const associe = await personne('associe');
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' });
    const cabinet = String(cab.corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code) })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    const tenu = await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Boulangerie Ennour' });
    expect(tenu.statut).toBe(201);
    expect((await api('POST', `/entreprises/${ent}/compta/valider`, associe, { jusqua: '2026-08-31' })).corps.validees).toBe(1);

    expect((await api('PUT', `/cabinets/${cabinet}/fiches/${ent}`, associe, { contenu: { contact: 'Nour Hamdi', phone: '+216 22 333 444', email: 'nour@exemple.tn' }, revision: null })).statut).toBeLessThan(300);

    // `ordinateur` : un écran pensé pour un grand écran (14 § 2.6), qui le dit au téléphone.
    const PAGES: { nom: string; hash: string; ordinateur?: true }[] = [
      { nom: 'dossiers', hash: '#/dossiers' },
      { nom: 'relances', hash: '#/relances' },
      { nom: 'echeances', hash: '#/echeances' },
      { nom: 'reglages', hash: '#/reglages' },
      { nom: 'ecritures', hash: '#/ecritures', ordinateur: true },
      { nom: 'production', hash: '#/production' },   // (1.194.0) le Tableau de bord est fait pour le téléphone
      { nom: 'dossier', hash: `#/dossier/${ent}/suivi`, ordinateur: true },
      // Un dossier sans e-mail ni téléphone : « email à renseigner » s'y touche (le client du dessus a les siens depuis la revue du 23/12).
      { nom: 'dossier-sans-coordonnees', hash: `#/dossier/${String(tenu.corps.entreprise)}/suivi`, ordinateur: true },
      // (1.170.0) La fiche du dossier est faite pour le téléphone (sa maquette) : elle ne se dit pas « pensée pour un ordinateur ».
      { nom: 'fiche', hash: `#/dossier/${ent}` },
      // (1.171.0) Le classeur du dossier : fait pour le téléphone aussi (ses puces des mois).
      { nom: 'classeur', hash: `#/dossier/${ent}/classeur` },
      { nom: 'balance', hash: `#/dossier/${ent}/comptabilite/balance/2026`, ordinateur: true },
      // (1.390.175, IFACE-2) Le grand livre et le lettrage : 519 et 431 points pour un écran de 390 à la revue.
      { nom: 'grand-livre', hash: `#/dossier/${ent}/comptabilite/grand-livre/2026`, ordinateur: true },
      { nom: 'lettrage', hash: `#/dossier/${ent}/comptabilite/lettrage/2026`, ordinateur: true },
    ];
    const faux: string[] = [];
    let vus = 0;
    const invitationsTelephone: string[] = [];
    let invitationsOrdinateur = 0;
    for (const largeur of [390, 1440]) {
      const doigt = largeur < 760;
      const contexte = await navigateur.newContext({ viewport: { width: largeur, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', isMobile: doigt, hasTouch: doigt });
      await contexte.addInitScript((j) => sessionStorage.setItem('skanfact.jeton', j), associe);
      const page = await contexte.newPage();
      const erreurs: string[] = [];
      page.on('pageerror', (x) => erreurs.push(x.message));
      // (1.194.0) Ouvert sur sa première page : l'invitation « Première fois ? » (une par ouverture) s'y pose et s'y ferme.
      await page.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}${PAGES[0]?.hash ?? ''}`);
      await page.locator('#view h1').first().waitFor({ timeout: 15_000 });
      for (const pg2 of PAGES) {
        await page.evaluate((h) => { location.hash = h; }, pg2.hash);
        const nom = `cabinet-${pg2.nom}-${largeur}`;
        await page.locator('#view h1').first().waitFor({ timeout: 10_000 });
        // Les pages du Cabinet se dessinent souvent en deux temps (le serveur répond) : on attend que la page tienne.
        await page.waitForTimeout(1200);
        // (1.390.65) Au téléphone, l'invitation « Première fois sur cet écran ? » ne se pose plus (elle couvrait les chiffres de la
        // fiche d'un dossier) : la visite reste dans « Guide-moi », comme dans l'app entreprise (DIR-16).
        if (doigt && await page.locator('#guide-appel').count()) invitationsTelephone.push(nom);
        if (!doigt && await page.locator('#guide-appel').count()) invitationsOrdinateur++;
        for (let i = 0; i < 3 && await page.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await page.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
        await page.waitForTimeout(300);
        faux.push(...(await page.evaluate(problemes, [doigt, largeur] as [boolean, number])).map((x) => `${nom} : ${x}`));
        if (pg2.nom === 'dossier-sans-coordonnees') expect(await page.locator('.lien-manque[data-ident]').allInnerTexts()).toEqual(['email à renseigner', 'téléphone à renseigner']);
        // (revue du 23/12) Le numéro s'appelle d'un toucher : la carte « Le contact » partout ; au téléphone, un bouton en tête, sorti du « ⋯ ».
        if (pg2.nom === 'fiche') {
          expect(await page.locator('#page-fd .cd-kvs a').evaluateAll((l) => l.map((a) => [a.textContent, a.getAttribute('href')]))).toEqual([['+216 22 333 444', 'tel:+21622333444'], ['nour@exemple.tn', 'mailto:nour@exemple.tn']]);
          expect(await page.locator('#fd-appeler').count()).toBe(doigt ? 1 : 0);
          if (doigt) expect([await page.locator('#fd-appeler').innerText(), await page.locator('#fd-appeler').getAttribute('href')]).toEqual(['Appeler Nour', 'tel:+21622333444']);
          await page.locator('#fd-menu').click();
          expect(await page.locator('[data-fd-m="appeler"]').count()).toBe(doigt ? 0 : 1);
          await page.keyboard.press('Escape');
        }
        // (1.139.0) La liste des dossiers : le nom de chaque client se lit (au téléphone, sa case s'écrasait à zéro). (1.169.0,
        // la liste de la maquette) Au téléphone, des cartes ; les vues tiennent sur une rangée, qui défile.
        if (pg2.nom === 'dossiers') {
          const ecrases = await page.locator('#page-tb td.cl b, #page-tb .cd-c-h b').evaluateAll((x) => x.filter((e) => e.getBoundingClientRect().width < 40).map((e) => e.textContent));
          if (ecrases.length) faux.push(`${nom} : nom du client écrasé (${ecrases.join(', ')})`);
          if (doigt) {
            if (!await page.locator('#page-tb [data-cd-carte]').count()) faux.push(`${nom} : pas de cartes au téléphone`);
            const rangs = await page.locator('#page-tb [role=tab][data-cd-vue]').evaluateAll((x) => new Set(x.map((e) => Math.round(e.getBoundingClientRect().top))).size);
            if (rangs !== 1) faux.push(`${nom} : les vues sur ${rangs} rangées`);
          }
        }
        // (CABDECLARER-26) Au téléphone, la frise choisit le mois : la bande « Période » ne la double plus, l'état du livre reste ;
        // la carte d'un compte de la balance se titre par son intitulé, pas par son numéro.
        if (pg2.nom === 'balance' && doigt) {
          if (!await page.locator('#c-compta .cp-an').count()) faux.push(`${nom} : pas de frise des mois (le test ne verrait rien)`);
          if (await page.locator('#lv-mode').isVisible()) faux.push(`${nom} : la bande « Période » reste sous la frise`);
          if (!await page.locator('#c-livre-etat').isVisible()) faux.push(`${nom} : l'état du livre a disparu avec la bande`);
          const titre = (await page.locator('#c-livres table.list[data-cartes="oui"] tbody tr').first().locator('td[data-tel="titre"]').innerText().catch(() => '')).trim();
          if (!titre || /^\d+$/.test(titre)) faux.push(`${nom} : la carte d'un compte se titre « ${titre} », pas par son intitulé`);
        }
        const avis = await page.locator('#bandeau-ordinateur').count();
        if (avis !== (pg2.ordinateur && doigt ? 1 : 0)) faux.push(`${nom} : ${avis ? 'dit « pensé pour un ordinateur » sans l\'être' : 'ne dit pas qu\'il est pensé pour un ordinateur'}`);
        await page.screenshot({ path: path.join(PHOTOS, `${nom}.png`), fullPage: true });
        vus++;
      }
      faux.push(...erreurs.map((x) => `${largeur} : erreur de la page : ${x}`));
      await contexte.close();
    }
    expect(faux).toEqual([]);
    expect(vus).toBe(PAGES.length * 2);
    expect(invitationsTelephone).toEqual([]);
    // À l'ordinateur, elle se propose toujours : la règle est celle du téléphone seul.
    expect(invitationsOrdinateur).toBeGreaterThan(0);
  }, 400_000);

  // « Tes premiers pas » du Cabinet : le corps de la page Dossiers tant qu'elle est vide (le cabinet du test précédent a
  // des dossiers, et le panneau n'y est qu'une ligne de « À faire »). C'est celui de la v10 : celui de l'entreprise est
  // celui de la plateforme (`.pp2`, sa mise en page du téléphone dans premiers-pas.css). Au téléphone, les boutons d'une
  // étape passent sous son texte (telephone.css) ; à côté, ils lui laissaient 32 points, un mot par ligne (brique 105).
  // Aucun test ne montrait plus ce panneau-là au téléphone depuis le 09/10/2026, et sa preuve restait verte (13/10/2026).
  it('le Cabinet qui commence, au téléphone : « Tes premiers pas » ne déborde pas, et chaque étape garde son texte en entier', async () => {
    const associe = await personne('debut');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Nour' })).corps.id);
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', isMobile: true, hasTouch: true });
    await contexte.addInitScript((j) => sessionStorage.setItem('skanfact.jeton', j), associe);
    const page = await contexte.newPage();
    const erreurs: string[] = [];
    page.on('pageerror', (x) => erreurs.push(x.message));
    try {
      await page.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossiers`);
      const panneau = page.locator('#view .premiers-pas');
      await panneau.locator('.pp-list li').first().waitFor({ timeout: 15_000 });
      for (let i = 0; i < 3 && await page.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await page.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      await page.waitForTimeout(300);
      // La photo d'abord : un défaut se regarde.
      await page.screenshot({ path: path.join(PHOTOS, 'cabinet-premiers-pas-390.png'), fullPage: true });
      expect(await page.evaluate(problemes, [true, 390] as [boolean, number])).toEqual([]);
      // Les boutons d'une étape passent sous son texte, alignés sur lui.
      const deTravers = await panneau.evaluate((el) => {
        const ecarts: string[] = [];
        for (const li of el.querySelectorAll('.pp-list li')) {
          const texte = li.querySelector('.pp-txt')?.getBoundingClientRect();
          const bouton = li.querySelector('.pp-go > :first-child')?.getBoundingClientRect();
          if (texte && bouton && (bouton.top < texte.bottom - 1 || Math.abs(bouton.left - texte.left) > 1)) ecarts.push(li.querySelector('strong')?.textContent ?? '');
        }
        return ecarts;
      });
      expect(deTravers).toEqual([]);
      // Chaque « Me guider » dit vers quelle étape il guide : plusieurs boutons du même nom ne se distinguent pas (1.87.4).
      const guides = await panneau.locator('.pp-guide').evaluateAll((l) => l.map((b) => b.getAttribute('aria-label') ?? b.textContent?.trim()));
      expect(guides.length).toBeGreaterThan(1);
      expect(new Set(guides).size).toBe(guides.length);
      // (1.152.0, maquette « Barre v3 ») Plus de « Menu » : la cloche au bout de la barre du haut, les onglets en bas.
      const cloche = await page.locator('#b-cloche').boundingBox();
      expect(390 - ((cloche?.x ?? 0) + (cloche?.width ?? 0))).toBeLessThan(24);
      expect(await page.locator('.sb-onglets .sb-onglet .nom').allInnerTexts()).toEqual(['Tableau', 'Messages', 'Échéances', 'Plus']);
      expect(erreurs).toEqual([]);
    } finally {
      await contexte.close();
    }
  }, 120_000);

  // (1.390.62) Le tableau de bord d'un cabinet tout neuf, au téléphone : le premier écran d'un comptable. Le geste de chaque
  // étape (« Charger le dossier d'exemple », le code et « Copier »…) passe sous sa phrase, aligné sur elle : à côté, il la
  // serrait dans une colonne de 140 points, un mot ou deux par ligne. Et le titre part de la marge.
  it('le tableau de bord d\'un cabinet neuf, au téléphone : chaque étape garde sa phrase en entier, son geste dessous', async () => {
    const associe = await personne('neuf');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Trabelsi' })).corps.id);
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', isMobile: true, hasTouch: true });
    await contexte.addInitScript((j) => sessionStorage.setItem('skanfact.jeton', j), associe);
    const page = await contexte.newPage();
    const erreurs: string[] = [];
    page.on('pageerror', (x) => erreurs.push(x.message));
    try {
      await page.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/production`);
      const carte = page.locator('#view .cab-neuf');
      await carte.locator('.afaire-ligne').first().waitFor({ timeout: 15_000 });
      for (let i = 0; i < 3 && await page.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await page.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
      await page.waitForTimeout(300);
      await page.screenshot({ path: path.join(PHOTOS, 'cabinet-neuf-tableau-390.png'), fullPage: true });
      expect(await page.evaluate(problemes, [true, 390] as [boolean, number])).toEqual([]);
      const deTravers = await carte.evaluate((el) => {
        const ecarts: string[] = [];
        for (const l of el.querySelectorAll('.afaire-ligne')) {
          const texte = l.querySelector('.afaire-txt')?.getBoundingClientRect();
          const geste = l.querySelector('.gestes-etape > :first-child')?.getBoundingClientRect();
          if (texte && geste && (geste.top < texte.bottom - 1 || Math.abs(geste.left - texte.left) > 1)) ecarts.push(l.querySelector('b')?.textContent ?? '');
        }
        return ecarts;
      });
      expect(deTravers).toEqual([]);
      expect(await carte.locator('.gestes-etape').count()).toBeGreaterThan(2);
      const tete = await page.locator('#page-bord .a-tete').evaluate((h) => Math.abs((h.querySelector('h1') as HTMLElement).getBoundingClientRect().left - h.getBoundingClientRect().left));
      expect(tete).toBeLessThan(1);
      expect(erreurs).toEqual([]);
    } finally {
      await contexte.close();
    }
  }, 120_000);

  // (1.390.160, C5) Au téléphone, l'invitation « Première fois sur cet écran ? » se posait dans le coin bas, sur « Voir mes
  // dossiers » de la carte « Aucun mois fini à suivre » : le bouton ne recevait plus le doigt. Elle ne couvre plus un geste.
  it('le tableau de bord d\'un cabinet qui a un dossier mais aucun mois fini, au téléphone : l\'invitation ne couvre pas « Voir mes dossiers »', async () => {
    const associe = await personne('c5');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ferjani' })).corps.id);
    expect((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Épicerie Ferjani' })).statut).toBe(201);
    const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR', isMobile: true, hasTouch: true });
    await contexte.addInitScript((j) => sessionStorage.setItem('skanfact.jeton', j), associe);
    const page = await contexte.newPage();
    const erreurs: string[] = [];
    page.on('pageerror', (x) => erreurs.push(x.message));
    try {
      await page.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/production`);
      const bouton = page.locator('#tb-vers-dossiers');
      await bouton.waitFor({ timeout: 15_000 });
      await page.waitForTimeout(2500);
      // Amené au milieu de l'écran comme le pouce le ferait (en bas, la barre d'onglets passe devant), il reçoit le doigt
      await bouton.evaluate((b) => b.scrollIntoView({ block: 'center' }));
      await page.waitForTimeout(300);
      // Le bouton reçoit le doigt : l'élément sous son centre est lui (ou ce qu'il contient).
      expect(await bouton.evaluate((b) => { const r = b.getBoundingClientRect(); const x = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return !!x && b.contains(x); })).toBe(true);
      // Si l'invitation s'est posée, elle ne recouvre aucun bouton, lien ou champ de la page.
      const couvre = await page.evaluate(() => {
        const g = document.getElementById('guide-appel'); if (!g) return [];
        const a = g.getBoundingClientRect();
        return [...document.querySelectorAll('#view button, #view a[href], #view input, #view select')].filter((e) => {
          const r = e.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && r.left < a.right && r.right > a.left && r.top < a.bottom && r.bottom > a.top;
        }).map((e) => (e.textContent || '').trim());
      });
      expect(couvre).toEqual([]);
      await page.screenshot({ path: path.join(PHOTOS, 'cabinet-c5-tableau-390.png') });
      await bouton.tap();
      await expect.poll(() => page.evaluate(() => location.hash), { timeout: 10_000 }).toBe('#/dossiers');
      expect(erreurs).toEqual([]);
    } finally {
      await contexte.close();
    }
  }, 120_000);
});
