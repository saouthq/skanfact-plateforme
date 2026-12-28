// L'entrée refaite (lot entrée, 06/10/2026 ; maquettes validées par Skander, docs/entree.md), jouée à la souris dans un
// vrai navigateur : le mot de passe oublié de bout en bout (proposé seulement si le serveur sait envoyer l'e-mail), la
// jauge du mot de passe et « Afficher », la forme du matricule dite pendant la frappe avec le haut de la facture qui se
// dessine, les codes de secours copiés et téléchargés, et l'écran d'ouverture qui coche ce qui est fait. Et le code
// reçu par e-mail (lot onboarding, 0076) : « Vérifie ton e-mail » à l'inscription (une adresse mal tapée s'y corrige),
// « C'est bien toi ? » sur un appareil inconnu ; le code du téléphone, exigé du seul comptable d'un cabinet quand le serveur
// n'envoie pas d'e-mails (avec le relais, le code par e-mail lui suffit : décision de Skander du 12/10/2026, 0081).

import { exigerLeCode } from '../socle/cabinet-tenu.ts';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { LONGUEUR_MINIMALE } from '../../commun/compte.ts';
import { motif, rendre, t, typoFr } from '../../textes/index.ts';
import '../../web/src/textes.ts';
import type { Courriel } from '../../serveur/courriel.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import * as jsqr from 'jsqr';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const VERSION = '1.4.2 · 0a1b2c3';
const titre = (cle: string, v: Record<string, string | number> = {}) => { const s = rendre(t(cle, v), 'fr'); return s.charAt(0).toUpperCase() + s.slice(1); };
const phrase = (cle: string, v: Record<string, string | number> = {}) => typoFr(rendre(motif(cle, v), 'fr'));

describe('l\'entrée refaite, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  let sansCourriel: Awaited<ReturnType<typeof demarrer>>;
  const partis: Courriel[] = [];
  // Ce qui partirait chez le fournisseur de SMS (0081) : le numéro et le texte.
  const sms: { telephone: string; texte: string }[] = [];
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-entree-'));
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    const c = { ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VERSION: VERSION }), port: 0, web: dossier, livreurMs: 60_000 };
    serveur = await demarrer(c, { courriel: { envoyer: async (m) => { partis.push(m); } }, sms: { envoyer: async (telephone, texte) => { sms.push({ telephone, texte }); } } });
    sansCourriel = await demarrer(c);
    navigateur = await chromium.launch();
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await sansCourriel?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const champ = (p: Page, cle: string) => p.locator('label.field').filter({ hasText: titre(cle) }).locator('input');
  const bouton = (p: Page, cle: string) => p.getByRole('button', { name: titre(cle), exact: true });
  const ecran = (p: Page, cle: string, v: Record<string, string> = {}) => p.getByRole('heading', { level: 1, name: titre(cle, v) }).waitFor({ timeout: 10_000 });
  // (1.387.82, issue 4, ENTREE-3) « Besoin d'aide ? » est sur l'écran, une fois, et montre l'adresse de SkanFact.
  const aideUneFois = async (p: Page) => {
    const aide = p.getByRole('button', { name: titre('ecran.connexion.aide'), exact: true });
    expect(await aide.count()).toBe(1);
    await aide.click();
    expect(await p.locator('.ent-aide-carte .ent-aide-adresse').innerText()).toBe('contact@skanfact.tn');
    await aide.click();
  };
  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => (await (await fetch(`${serveur.adresse}/v1${chemin}`, {
    method: methode, headers: { ...(corps === undefined ? {} : { 'content-type': 'application/json' }), ...(jeton ? { authorization: `Bearer ${jeton}` } : {}) },
    ...(corps === undefined ? {} : { body: JSON.stringify(corps) }),
  })).json()) as Record<string, unknown>;
  // Le dernier code parti par SMS (« Ton code SkanFact : 482 913 »).
  const codeSms = () => (/(\d{3}) (\d{3})$/.exec(sms.at(-1)?.texte ?? '') ?? []).slice(1, 3).join('');
  // Le dernier code parti à cette adresse, lu dans l'objet de l'e-mail (« Ton code SkanFact : 482913 »).
  const codeRecu = (email: string) => /(\d{6})$/.exec(partis.filter((m) => m.a === email).at(-1)?.objet ?? '')?.[1] ?? '';
  let n = 0;
  const MDP_PERSONNE = 'Un-bon-mot-de-passe';
  async function personne() {
    const email = `entree-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Amine Gharbi', motDePasse: MDP_PERSONNE });
    // Ce serveur envoie des e-mails : la première connexion vérifie l'adresse, par le code reçu.
    const defi = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP_PERSONNE, appareil: { nom: 'Essai', type: 'navigateur' } })).defi);
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi, code: codeRecu(email) })).jeton);
    return { email, jeton };
  }
  async function page(jeton?: string, adresse = serveur.adresse) {
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', acceptDownloads: true });
    await cx.grantPermissions(['clipboard-read', 'clipboard-write'], { origin: adresse });
    const p = await cx.newPage();
    if (jeton) await p.addInitScript((j) => sessionStorage.setItem('skanfact.jeton', j), jeton);
    return p;
  }

  it('mot de passe oublié : proposé seulement si l\'e-mail peut partir ; le lien reçu choisit un nouveau mot de passe, qui ouvre ensuite le compte', async () => {
    const { email } = await personne();
    // Un serveur sans relais d'e-mails ne propose rien qu'il ne saurait faire.
    const sans = await page(undefined, sansCourriel.adresse);
    await sans.goto(sansCourriel.adresse);
    await ecran(sans, 'ecran.connexion.titre');
    await expect.poll(async () => (await sans.locator('body').innerText()).length).toBeGreaterThan(0);
    await sans.waitForTimeout(500);
    expect(await bouton(sans, 'ecran.connexion.oublie').count()).toBe(0);
    await sans.context().close();

    const p = await page();
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.connexion.titre');
    await champ(p, 'ecran.connexion.email').fill(email);
    await bouton(p, 'ecran.connexion.oublie').click();
    await ecran(p, 'ecran.oubli.titre');
    await aideUneFois(p);
    // L'adresse tapée à la connexion est déjà là.
    expect(await champ(p, 'ecran.connexion.email').inputValue()).toBe(email);
    const avant = partis.length;
    await bouton(p, 'ecran.oubli.bouton').click();
    await ecran(p, 'ecran.oubli.envoye_titre');
    expect(await p.getByRole('status').filter({ hasText: email }).innerText()).toBe(phrase('ecran.oubli.envoye', { email }));
    expect(partis.length).toBe(avant + 1);
    const lien = /https?:\/\/[^\s]+\?reinitialiser=[A-Za-z0-9_-]+/.exec(partis.at(-1)?.texte ?? '')?.[0] ?? '';
    expect(lien.startsWith(`${serveur.adresse}/?reinitialiser=`)).toBe(true);

    // Le lien de l'e-mail : le jeton quitte l'adresse aussitôt.
    await p.goto(lien);
    await ecran(p, 'ecran.nouveau.titre');
    await aideUneFois(p);
    expect(new URL(p.url()).search).toBe('');
    await champ(p, 'ecran.connexion.mot_de_passe').fill('court');
    expect(await p.locator('.ent-aide[aria-live]').innerText()).toBe(phrase('ecran.inscription.encore', { n: LONGUEUR_MINIMALE - 5 }));
    // (1.390.187) Assez long mais évident : la jauge le dit, comme le serveur le refusera.
    await champ(p, 'ecran.connexion.mot_de_passe').fill('1234567890');
    expect(await p.locator('.ent-aide[aria-live]').innerText()).toBe(phrase('ecran.inscription.evident'));
    expect(await p.locator('.ent-aide[aria-live]').evaluate((e) => e.classList.contains('ok'))).toBe(false);
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Une-phrase-toute-neuve');
    await p.screenshot({ path: path.join(PHOTOS, 'entree-nouveau-mot-de-passe.png') });
    await bouton(p, 'ecran.nouveau.bouton').click();
    await ecran(p, 'ecran.connexion.titre');
    await expect.poll(() => p.locator('#toast').innerText()).toBe(phrase('ecran.nouveau.fait'));
    // Le même lien ne sert plus : il le dit, et propose d'en demander un autre.
    await p.goto(lien);
    await ecran(p, 'ecran.nouveau.perime_titre');
    await bouton(p, 'ecran.nouveau.redemander').click();
    await ecran(p, 'ecran.oubli.titre');
    // Le nouveau mot de passe ouvre le compte. Cet appareil, SkanFact ne le connaît pas : « C'est bien toi ? », un code
    // part à l'adresse, à demi cachée à l'écran ; « Renvoyer le code » attend ses 30 secondes. Puis la porte (il n'a pas
    // encore d'entreprise).
    // (0219) Ce code à chaque nouvel appareil est un choix de « Ton compte » : cette personne l'a fait.
    await admin.query('update socle.utilisateur set code_courriel = true where email = $1', [email]);
    await p.goto(serveur.adresse);
    await champ(p, 'ecran.connexion.email').fill(email);
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Une-phrase-toute-neuve');
    const envoyes = partis.length;
    await bouton(p, 'ecran.connexion.bouton').click();
    await ecran(p, 'ecran.courriel.titre_appareil');
    expect(partis.length).toBe(envoyes + 1);
    // (1.390.266, essai A) Revenir se connecter envoie un nouveau code : la carte dit que seul le plus récent vaut.
    expect(await p.locator('.ent-dernier').innerText()).toBe(phrase('ecran.courriel.dernier'));
    expect(partis.at(-1)?.texte).toContain('depuis un nouvel appareil');
    expect(await p.locator('.ent-entete [data-donnee]').innerText()).toBe('e•••••@exemple.tn');
    expect(await p.locator('.ent-renvoi button').innerText()).toMatch(/^Renvoyer le code dans \d+ s$/);
    expect(await p.locator('.ent-renvoi button').isDisabled()).toBe(true);
    await expect.poll(() => champ(p, 'ecran.courriel.champ_appareil').evaluate((i) => i === document.activeElement)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'entree-bien-toi.png') });
    await champ(p, 'ecran.courriel.champ_appareil').fill(codeRecu(email));
    await bouton(p, 'ecran.courriel.bouton').click();
    await ecran(p, 'ecran.porte.titre');
    await p.context().close();
  });

  // Le code par SMS (0081) : l'écran de connexion dit où le code est parti sans montrer le numéro en entier, et
  // « Renvoyer le SMS » attend ses 30 secondes ; le lien du mot de passe oublié d'un compte au SMS ne suffit pas seul :
  // le code se demande par SMS, sur la page du lien.
  it('le code par SMS : la connexion dit le numéro à demi caché et attend 30 secondes pour renvoyer ; le mot de passe oublié demande le code reçu par SMS', async () => {
    const { email, jeton } = await personne();
    await api('POST', '/moi/code/sms/preparer', jeton, { telephone: '22 123 456' });
    await api('POST', '/moi/code/sms/activer', jeton, { code: codeSms() });
    expect((await api('GET', '/moi', jeton)).code_methode).toBe('sms');

    const p = await page();
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.connexion.titre');
    await champ(p, 'ecran.connexion.email').fill(email);
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    const avant = sms.length;
    await bouton(p, 'ecran.connexion.bouton').click();
    await ecran(p, 'ecran.code.titre');
    expect(sms.length).toBe(avant + 1);
    expect(sms.at(-1)).toEqual({ telephone: '+21622123456', texte: expect.stringMatching(/^Ton code SkanFact : \d{3} \d{3}$/) });
    expect(await p.locator('.ent-entete [data-donnee]').innerText()).toBe('+216 \u2022\u2022 \u2022\u2022\u2022 456');
    expect(await p.locator('.ent-renvoi button').innerText()).toMatch(/^Renvoyer le SMS dans \d+ s$/);
    expect(await p.locator('.ent-renvoi button').isDisabled()).toBe(true);
    await expect.poll(() => champ(p, 'ecran.code.sms_champ').evaluate((i) => i === document.activeElement)).toBe(true);
    await p.screenshot({ path: path.join(PHOTOS, 'entree-code-sms.png') });
    await aideUneFois(p);
    const bon = codeSms();
    await champ(p, 'ecran.code.sms_champ').fill(bon === '000000' ? '111111' : '000000');
    await bouton(p, 'ecran.code.bouton').click();
    await expect.poll(() => champ(p, 'ecran.code.sms_champ').getAttribute('aria-invalid')).toBe('true');
    await champ(p, 'ecran.code.sms_champ').fill(bon);
    await bouton(p, 'ecran.code.bouton').click();
    await ecran(p, 'ecran.porte.titre');
    await p.context().close();

    // Le mot de passe oublié : le lien de l'e-mail, puis le code demandé par SMS.
    const q = await page();
    await q.goto(serveur.adresse);
    await ecran(q, 'ecran.connexion.titre');
    await champ(q, 'ecran.connexion.email').fill(email);
    await bouton(q, 'ecran.connexion.oublie').click();
    await ecran(q, 'ecran.oubli.titre');
    await bouton(q, 'ecran.oubli.bouton').click();
    await ecran(q, 'ecran.oubli.envoye_titre');
    const lien = /https?:\/\/[^\s]+\?reinitialiser=[A-Za-z0-9_-]+/.exec(partis.at(-1)?.texte ?? '')?.[0] ?? '';
    await q.goto(lien);
    await ecran(q, 'ecran.nouveau.titre');
    const avantOubli = sms.length;
    await bouton(q, 'ecran.nouveau.recevoir_sms').click();
    await expect.poll(() => sms.length).toBe(avantOubli + 1);
    await expect.poll(() => q.locator('.ent-renvoi .ent-aide').innerText()).toContain('+216 \u2022\u2022 \u2022\u2022\u2022 456');
    expect(await q.locator('.ent-renvoi button').innerText()).toMatch(/^Renvoyer le SMS dans \d+ s$/);
    await champ(q, 'ecran.connexion.mot_de_passe').fill('Une-phrase-toute-neuve');
    await champ(q, 'ecran.nouveau.code').fill(codeSms());
    await q.screenshot({ path: path.join(PHOTOS, 'entree-oubli-sms.png') });
    await bouton(q, 'ecran.nouveau.bouton').click();
    await ecran(q, 'ecran.connexion.titre');
    await expect.poll(() => q.locator('#toast').innerText()).toBe(phrase('ecran.nouveau.fait'));
    await q.context().close();
  });

  it('créer son compte : « Vérifie ton e-mail » tient au rechargement ; une adresse mal tapée se corrige, et le code part à la bonne', async () => {
    const faute = `amine.gharbi-${++n}-${Date.now()}@exmple.tn`;
    const bonne = faute.replace('@exmple.tn', '@exemple.tn');
    const p = await page();
    await p.goto(serveur.adresse);
    await bouton(p, 'ecran.connexion.creer_entreprise').click();
    await ecran(p, 'ecran.inscription.titre_entreprise');
    await champ(p, 'ecran.connexion.email').fill(faute);
    await champ(p, 'ecran.inscription.nom').fill('Amine Gharbi');
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    await bouton(p, 'ecran.inscription.bouton').click();
    // L'étape 1 sur 3 : l'adresse en entier (la faute s'y voit), et le curseur dans la case du code.
    await ecran(p, 'ecran.courriel.titre_inscription');
    const adresse = p.locator('.ent-entete [data-donnee]');
    expect(await adresse.innerText()).toBe(faute);
    await expect.poll(() => champ(p, 'ecran.courriel.champ_inscription').evaluate((i) => i === document.activeElement)).toBe(true);
    const premier = codeRecu(faute);
    expect(premier).toMatch(/^\d{6}$/);
    expect(partis.at(-1)?.texte).toContain('pour vérifier ton adresse e-mail');
    // Recharger la page ne perd pas l'écran : le défi se garde dans l'onglet.
    await p.reload();
    await ecran(p, 'ecran.courriel.titre_inscription');
    expect(await adresse.innerText()).toBe(faute);
    // « Ce n'est pas ton adresse ? La corriger » : le nouveau code part à la bonne adresse, l'ancien ne vaut plus.
    await p.getByRole('button', { name: titre('ecran.courriel.corriger'), exact: true }).click();
    expect(await champ(p, 'ecran.courriel.corriger_champ').inputValue()).toBe(faute);
    await champ(p, 'ecran.courriel.corriger_champ').fill(bonne);
    await p.screenshot({ path: path.join(PHOTOS, 'entree-corriger-adresse.png') });
    await bouton(p, 'ecran.courriel.corriger_bouton').click();
    await expect.poll(() => p.locator('#toast').innerText()).toBe(phrase('ecran.courriel.corrigee'));
    expect(await adresse.innerText()).toBe(bonne);
    const second = codeRecu(bonne);
    expect(second).toMatch(/^\d{6}$/);
    await champ(p, 'ecran.courriel.champ_inscription').fill(premier === second ? '000000' : premier);
    await bouton(p, 'ecran.courriel.bouton_inscription').click();
    await expect.poll(() => p.getByRole('alert').first().innerText()).toBe(phrase('connexion.code_faux_courriel'));
    // Rechargée, la page garde l'adresse corrigée ; le bon code vérifie l'adresse, et la porte s'ouvre.
    await p.reload();
    await ecran(p, 'ecran.courriel.titre_inscription');
    expect(await adresse.innerText()).toBe(bonne);
    await champ(p, 'ecran.courriel.champ_inscription').fill(second);
    await bouton(p, 'ecran.courriel.bouton_inscription').click();
    await ecran(p, 'ecran.porte.titre');
    await expect.poll(() => p.locator('#toast').innerText()).toBe(phrase('ecran.courriel.verifiee'));
    // Le message se lit sous la barre du haut, pas dessus : il y cachait les étapes juste quand il annonçait la première
    // faite (recette de l'abonnement, 23/10/2026).
    const barre = await p.locator('.ent-barre').boundingBox();
    await expect.poll(async () => (await p.locator('#toast.show').boundingBox())?.y ?? -1).toBeGreaterThanOrEqual((barre?.y ?? 0) + (barre?.height ?? 0));
    expect((await admin.query('select email, adresse_verifiee_le is not null verifiee from socle.utilisateur where email in ($1, $2)', [faute, bonne])).rows)
      .toEqual([{ email: bonne, verifiee: true }]);
    await p.context().close();
  });

  // (1.390.385, essai du cabinet) Après « Créer mon compte comptable », l'écran du code reparlait de « Ton entreprise », de ses
  // factures et de sa TVA.
  it('le compte d\'un comptable : devant le code reçu par e-mail, la page parle encore de son cabinet', async () => {
    const p = await page();
    await p.goto(serveur.adresse);
    await bouton(p, 'ecran.connexion.creer_cabinet').click();
    await ecran(p, 'ecran.inscription.titre_cabinet');
    await champ(p, 'ecran.connexion.email').fill(`nejla-${++n}-${Date.now()}@exemple.tn`);
    await champ(p, 'ecran.inscription.nom').fill('Nejla Ennour');
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    await bouton(p, 'ecran.inscription.bouton').click();
    await ecran(p, 'ecran.courriel.titre_inscription');
    const etapes = () => p.locator('.ent-etapes-liste b').allInnerTexts();
    expect(await etapes()).toEqual([titre('ecran.etape.compte'), titre('ecran.etape.cabinet'), titre('ecran.vitrine.cabinet_depart_titre')]);
    // Rechargée, elle n'oublie pas pourquoi on est venu.
    await p.reload();
    await ecran(p, 'ecran.courriel.titre_inscription');
    expect((await etapes())[1]).toBe(titre('ecran.etape.cabinet'));
    await p.context().close();
  });

  // Vu le 19/10/2026 sur l'outil humain : « Créer mon compte » avec une adresse déjà inscrite répondait « une erreur de notre
  // côté » ; et ni « Bon retour » ni « Créer ton compte » ne posaient le curseur, la première lettre tapée se perdait.
  it('le curseur attend dans le premier champ à remplir ; une adresse déjà inscrite : la même suite qu\'une inscription, et le lien du mot de passe oublié par e-mail', async () => {
    const deja = await personne();
    const p = await page();
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.connexion.titre');
    await expect.poll(() => champ(p, 'ecran.connexion.email').evaluate((i) => i === document.activeElement)).toBe(true);
    await bouton(p, 'ecran.connexion.creer_entreprise').click();
    await ecran(p, 'ecran.inscription.titre_entreprise');
    await expect.poll(() => champ(p, 'ecran.inscription.nom').evaluate((i) => i === document.activeElement)).toBe(true);
    // Le nom se tape d'emblée ; puis l'adresse (déjà inscrite) et un autre mot de passe.
    await p.keyboard.type('Amine Gharbi');
    expect(await champ(p, 'ecran.inscription.nom').inputValue()).toBe('Amine Gharbi');
    await champ(p, 'ecran.connexion.email').fill(deja.email);
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Un-tout-autre-mot-de-passe');
    const avant = partis.length;
    await bouton(p, 'ecran.inscription.bouton').click();
    // Pas de refus : la page de connexion, l'adresse remplie, le curseur au mot de passe, et une phrase vraie dans les deux cas.
    await ecran(p, 'ecran.connexion.titre');
    // (issue 4, ENTREE-16) La phrase reste écrite sur l'écran de connexion, au-delà des huit secondes d'un message.
    await expect.poll(() => p.locator('#entree-note').innerText().catch(() => '')).toBe(phrase('ecran.inscription.faite_courriel'));
    await p.waitForTimeout(9_000);
    expect(await p.locator('#entree-note').isVisible()).toBe(true);
    expect(await champ(p, 'ecran.connexion.email').inputValue()).toBe(deja.email);
    await expect.poll(() => champ(p, 'ecran.connexion.mot_de_passe').evaluate((i) => i === document.activeElement)).toBe(true);
    // L'e-mail : le lien du mot de passe oublié, avec ce qui s'est passé ; aucun code de vérification d'une inscription.
    await expect.poll(() => partis.length).toBe(avant + 1);
    expect(partis.at(-1)).toMatchObject({ a: deja.email, objet: rendre(t('connexion.deja_inscrit_objet'), 'fr') });
    // Le compte n'a pas bougé : son mot de passe l'ouvre toujours (un appareil inconnu : le code par e-mail, comme avant).
    expect((await api('POST', '/connexion', undefined, { email: deja.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Essai', type: 'navigateur' } })).etat).not.toBe('refuse');
    await p.context().close();
  });

  it('créer son compte : la jauge dit pendant la frappe ce qui manque, « Afficher » montre le mot de passe', async () => {
    const p = await page();
    await p.goto(serveur.adresse);
    await bouton(p, 'ecran.connexion.creer_entreprise').click();
    await ecran(p, 'ecran.inscription.titre_entreprise');
    // Chaque case porte le nom de son libellé, seul : le libellé contient la bulle « i » (un bouton), à laquelle le navigateur
    // le reliait ; la case restait sans nom, et un clic sur le libellé ne posait pas le curseur (recette du 23/10/2026).
    for (const cle of ['ecran.connexion.email', 'ecran.inscription.nom']) expect(await p.getByRole('textbox', { name: titre(cle), exact: true }).count()).toBe(1);
    for (const cle of ['ecran.connexion.email', 'ecran.inscription.nom', 'ecran.connexion.mot_de_passe']) {
      expect(await p.getByLabel(titre(cle), { exact: true }).evaluate((e) => e.tagName)).toBe('INPUT');
    }
    await p.locator('label.field').filter({ hasText: titre('ecran.inscription.nom') }).locator('span').first().click({ position: { x: 4, y: 6 } });
    await expect.poll(() => champ(p, 'ecran.inscription.nom').evaluate((i) => i === document.activeElement)).toBe(true);
    const mdp = champ(p, 'ecran.connexion.mot_de_passe');
    const aide = p.locator('.ent-aide[aria-live]');
    expect(await aide.innerText()).toBe(phrase('ecran.inscription.mot_de_passe_aide', { min: LONGUEUR_MINIMALE }));
    await mdp.fill('a'.repeat(LONGUEUR_MINIMALE - 1));
    expect(await aide.innerText()).toBe(phrase('ecran.inscription.encore_un'));
    expect(await p.locator('.ent-jauge span.plein').count()).toBe(1);
    // (1.390.187) Une répétition se devine : la jauge la refuse ; quatorze caractères variés sont « bons ».
    await mdp.fill('cheval-agrafe-pile'.slice(0, LONGUEUR_MINIMALE + 4));
    expect(await aide.innerText()).toBe(phrase('ecran.inscription.assez'));
    expect(await p.locator('.ent-jauge span.plein').count()).toBe(4);
    expect(await mdp.getAttribute('type')).toBe('password');
    await p.getByRole('button', { name: titre('ecran.champ.afficher_mdp') }).click();
    expect(await mdp.getAttribute('type')).toBe('text');
    await p.getByRole('button', { name: titre('ecran.champ.cacher_mdp') }).click();
    expect(await mdp.getAttribute('type')).toBe('password');
    await p.context().close();
  });

  it('ton entreprise : la forme du matricule se dit pendant la frappe, et le haut de la facture se dessine avec ce qui est tapé', async () => {
    const { jeton } = await personne();
    const p = await page(jeton);
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.porte.titre');
    await bouton(p, 'ecran.porte.demarrer_bouton').click();
    await ecran(p, 'ecran.porte.entreprise_titre');
    const aide = p.locator('.ent-champ').filter({ has: champ(p, 'ecran.porte.matricule') }).locator('.ent-aide');
    expect(await aide.innerText()).toBe(phrase('ecran.porte.mf_ou'));
    await champ(p, 'ecran.porte.raison').fill('Gharbi Informatique SARL');
    await champ(p, 'ecran.porte.matricule').fill('1234567A');
    expect(await aide.innerText()).toBe(phrase('ecran.porte.mf_debut'));
    await champ(p, 'ecran.porte.matricule').fill('1234567O/A/M/000');
    expect(await aide.innerText()).toBe(phrase('ecran.porte.mf_faux'));
    await champ(p, 'ecran.porte.matricule').fill('1234567 a a m 000');
    expect(await aide.innerText()).toBe(phrase('ecran.porte.mf_ok'));
    expect(await p.locator('.ent-deux > .ent-apercu .ent-apercu-nom').innerText()).toBe(`Gharbi Informatique SARL\n${rendre(t('ecran.porte.apercu_mf'), 'fr')} : 1234567A/A/M/000`);
    await p.screenshot({ path: path.join(PHOTOS, 'entree-ton-entreprise.png') });
    // (issue 18, ENT2-8) Recharger en route ne ramène pas à la porte : « Ton entreprise » reste, avec ce qui est tapé.
    await p.reload();
    await ecran(p, 'ecran.porte.entreprise_titre');
    expect(await champ(p, 'ecran.porte.raison').inputValue()).toBe('Gharbi Informatique SARL');
    expect(await champ(p, 'ecran.porte.matricule').inputValue()).toBe('1234567 a a m 000');
    await p.context().close();
  });

  it('la sécurité du comptable d\'un cabinet : son cabinet se dit ; les codes de secours se copient et se téléchargent ; l\'ouverture coche ce qui est fait', async () => {
    const { email, jeton } = await personne();
    // Le code du téléphone n'est exigé que du comptable d'un cabinet, qui voit les comptes et les salaires de ses clients
    // (0076), sur un serveur qui n'envoie pas d'e-mails (avec le relais, le code par e-mail lui suffit, 0081) : son
    // cabinet créé, il le met en place d'abord.
    await exigerLeCode((c, x) => api('POST', c, jeton, x), admin, String((await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' })).id));
    const p = await page(jeton, sansCourriel.adresse);
    // L'écran d'ouverture ne dure que le temps du chargement : un observateur note ce qu'il montre, dans l'onglet.
    await p.addInitScript(() => {
      if (location.pathname !== '/') return;
      new MutationObserver(() => {
        const o = document.querySelector('.ent-ouverture');
        if (!o?.querySelector('li')) return;
        sessionStorage.setItem('essai.ouverture', JSON.stringify({
          titre: o.querySelector('h1')?.textContent ?? '', nom: o.querySelector('.ent-ouverture-nom')?.textContent ?? '',
          lignes: [...o.querySelectorAll('li')].map((l) => l.textContent ?? ''),
        }));
      }).observe(document, { childList: true, subtree: true });
    });
    await p.goto(sansCourriel.adresse);
    await ecran(p, 'ecran.code_requis.titre');
    expect(await p.locator('.ent-bandeau').innerText()).toBe(titre('ecran.code_requis.cabinet', { nom: 'Cabinet Ennour' }));
    await bouton(p, 'ecran.code_requis.bouton').click();
    await ecran(p, 'ecran.code_pose.titre');
    // Le téléphone scanne le code QR : l'image dessinée, relue par un lecteur de QR, dit l'adresse du compte ; la clé
    // écrite en clair est la sienne, et le lien l'ouvre dans l'application.
    const qr = p.getByRole('img', { name: phrase('ecran.code_pose.qr') });
    // Le cadre vient avant son dessin : on ne lit que le code tracé.
    await expect.poll(() => qr.locator('svg').count(), { timeout: 15_000 }).toBe(1);
    const pixels = await qr.evaluate(async (el) => {
      const img = new Image();
      img.src = `data:image/svg+xml;base64,${btoa(new XMLSerializer().serializeToString(el.querySelector('svg') as SVGElement))}`;
      await img.decode();
      const c = document.createElement('canvas');
      c.width = 400; c.height = 400;
      const g = c.getContext('2d') as CanvasRenderingContext2D;
      g.fillStyle = '#fff'; g.fillRect(0, 0, 400, 400); g.drawImage(img, 0, 0, 400, 400);
      return Array.from(g.getImageData(0, 0, 400, 400).data);
    });
    const lu = jsqr.default.default(Uint8ClampedArray.from(pixels), 400, 400)?.data ?? '';
    expect(lu).toMatch(new RegExp(`^otpauth://totp/SkanFact%3A${encodeURIComponent(email).replace(/\./g, '\\.')}\\?secret=[A-Z2-7]+&issuer=SkanFact&digits=6&period=30$`));
    expect((await p.locator('.code-cle').innerText()).replace(/\s/g, '')).toBe(new URL(lu).searchParams.get('secret'));
    expect(await p.getByRole('link', { name: titre('ecran.code_pose.ouvrir') }).getAttribute('href')).toBe(lu);
    const codes = (await p.locator('.ent-secours li').allInnerTexts()).map((c) => c.trim());
    expect(codes).toHaveLength(10);
    // Copier : les dix codes, un par ligne.
    await p.locator('.ent-secours').getByRole('button', { name: titre('ecran.code_pose.copier'), exact: true }).click();
    await expect.poll(() => p.evaluate(() => navigator.clipboard.readText())).toBe(codes.join('\n'));
    // Télécharger : un fichier texte qui les porte tous.
    const [fichier] = await Promise.all([p.waitForEvent('download'), bouton(p, 'ecran.code_pose.telecharger').click()]);
    expect(fichier.suggestedFilename()).toBe('skanfact-codes-de-secours.txt');
    const contenu = fs.readFileSync(await fichier.path(), 'utf8');
    for (const c of codes) expect(contenu).toContain(c);
    // Sans la case cochée, le refus passe en bas de l'écran : un message long y reste le temps d'être lu (plus que les
    // 2,6 secondes d'une confirmation), sinon il s'efface avant la fin de sa phrase.
    await bouton(p, 'ecran.code_pose.bouton').click();
    await expect.poll(() => p.locator('#toast.show').innerText().catch(() => '')).toBe(phrase('ecran.code_pose.garde_avant'));
    // (1.390.36, issue 4 ENTREE-18) Le message passager parle dans la police de l'entrée, pas dans celle du système.
    expect(await p.locator('#toast').evaluate((e) => getComputedStyle(e).fontFamily)).toMatch(/^"?Instrument Sans Variable/);
    await p.waitForTimeout(3_500);
    expect(await p.locator('#toast.show').innerText().catch(() => '')).toBe(phrase('ecran.code_pose.garde_avant'));
    // La case cochée, un code faux n'active rien : le refus le dit, sur son champ, et le compte n'a toujours pas de code.
    const cle = (await p.locator('.code-cle').innerText()).replace(/\s/g, '');
    await p.getByRole('checkbox', { name: titre('ecran.code_pose.garde') }).check();
    const juste = codeTotp(depuisBase32(cle), Date.now());
    await champ(p, 'ecran.code_pose.essai').fill(juste === '000000' ? '111111' : '000000');
    await bouton(p, 'ecran.code_pose.bouton').click();
    await expect.poll(() => p.getByRole('alert').first().innerText()).toBe(phrase('compte.code_essai_faux'));
    // Le curseur revient dans le champ juste après le refus (sur GitHub, Node 24, le refus se lisait un instant avant) : on
    // attend l'état que la personne voit.
    await expect.poll(() => champ(p, 'ecran.code_pose.essai').evaluate((e) => e === document.activeElement && e.getAttribute('aria-invalid') === 'true')).toBe(true);
    expect((await api('GET', '/moi', jeton)).code_methode).toBeNull();
    // Le premier code juste : l'ouverture coche ce qui est fait le temps que l'application arrive.
    await champ(p, 'ecran.code_pose.essai').fill(codeTotp(depuisBase32(cle), Date.now()));
    await bouton(p, 'ecran.code_pose.bouton').click();
    await p.waitForURL(/\/v10\/cabinet\/\?c=[0-9a-f-]{36}/, { timeout: 15_000 });
    // Ce que l'écran d'ouverture a montré, noté par l'observateur de la page (il garde la dernière version, avant que
    // l'application ne la remplace).
    expect(JSON.parse(await p.evaluate(() => sessionStorage.getItem('essai.ouverture') ?? 'null'))).toEqual({
      titre: titre('ecran.ouverture.cabinet_titre'), nom: 'Cabinet Ennour',
      lignes: [titre('ecran.ouverture.compte'), titre('ecran.ouverture.protege'), titre('ecran.ouverture.cabinet'), titre('ecran.ouverture.charge')],
    });
    await p.context().close();
    // (1.390.32, issue 4 ENTREE-24) Un autre appareil, par un code de secours : l'écran dit combien il en reste avant
    // d'ouvrir le cabinet (un message passager ne survivrait pas au chargement de l'application).
    const q = await page(undefined, sansCourriel.adresse);
    await q.goto(sansCourriel.adresse);
    await champ(q, 'ecran.connexion.email').fill(email);
    await champ(q, 'ecran.connexion.mot_de_passe').fill(MDP_PERSONNE);
    await bouton(q, 'ecran.connexion.bouton').click();
    await ecran(q, 'ecran.code.titre');
    await q.locator('#code-perdu').click();
    await ecran(q, 'ecran.code.titre_secours');
    await champ(q, 'ecran.code.champ_secours').fill(codes[0] ?? '');
    await bouton(q, 'ecran.code.bouton').click();
    await ecran(q, 'ecran.code.entre_secours');
    expect(await q.locator('.ent-carte').innerText()).toContain(phrase('ecran.code.secours_reste', { n: 9 }));
    await bouton(q, 'ecran.code.continuer').click();
    await q.waitForURL(/\/v10\/cabinet\/\?c=[0-9a-f-]{36}/, { timeout: 15_000 });
    await q.context().close();
  });

  // Ce que le parcours sur app.skanfact.tn a relevé le 06/10/2026, une fois l'entrée en ligne.
  it('l\'entrée ne bouge pas sous la frappe et dit vrai : la clé se coupe entre ses groupes, le refus montre la case, rien ne se dit fait avant la vérification', async () => {
    const { jeton } = await personne();
    const p = await page(jeton);
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.porte.titre');
    await bouton(p, 'ecran.porte.demarrer_bouton').click();
    await ecran(p, 'ecran.porte.entreprise_titre');
    // L'aide du matricule change de hauteur pendant la frappe : le champ du dessus ne bouge pas pour autant — ni le
    // bouton du dessous (lot débutant 2 : il remontait de 39 px sous la souris au dernier caractère tapé).
    const haut = async () => (await champ(p, 'ecran.porte.raison').boundingBox())?.y;
    const bas = async () => (await p.locator('.ent-deux > form button[type=submit]').boundingBox())?.y;
    const avant = await haut();
    const avantBas = await bas();
    const aide = p.locator('.ent-champ').filter({ has: champ(p, 'ecran.porte.matricule') }).locator('.ent-aide');
    // La hauteur du TEXTE de l'aide (sa case, elle, garde la hauteur de la plus longue phrase).
    const hauteurTexte = () => aide.evaluate((el) => { const r = document.createRange(); r.selectNodeContents(el); return Math.round(r.getBoundingClientRect().height); });
    const hauteurs = [await hauteurTexte()];
    await champ(p, 'ecran.porte.raison').fill('Gharbi Informatique SARL');
    await champ(p, 'ecran.porte.matricule').fill('1234567A');
    hauteurs.push(await hauteurTexte());
    expect(await haut()).toBe(avant);
    expect(await bas()).toBe(avantBas);
    await champ(p, 'ecran.porte.matricule').fill('1234567A/A/M/000');
    hauteurs.push(await hauteurTexte());
    expect(await haut()).toBe(avant);
    expect(await bas()).toBe(avantBas);
    // L'instrument a mesuré : la phrase de l'aide a bien changé de hauteur.
    expect(new Set(hauteurs).size).toBeGreaterThan(1);
    // L'aide du matricule garde désormais sa place (lot débutant 2) : plus rien ne change de hauteur ici, et une page
    // centrée en hauteur ne se verrait plus. L'instrument fait grandir le formulaire lui-même, comme le ferait une aide
    // de plus, et le haut de la page ne bouge pas.
    // Dans une fenêtre assez haute pour que la page y tienne avec de la place autour : une page plus haute que sa fenêtre ne
    // se centre pas, et l'instrument n'y verrait rien (la nuit du 20/10/2026, sur la machine de GitHub, aux polices un peu
    // plus grandes, la page centrée restait verte). Il exige d'avoir mesuré : sous le contenu de la scène, plus de place
    // libre que ce qu'il ajoute (160 points), son espace du bas compris.
    await p.setViewportSize({ width: 1440, height: 2400 });
    expect(await p.locator('.ent-scene').evaluate((s) => s.getBoundingClientRect().bottom - (s.lastElementChild?.getBoundingClientRect().bottom ?? 0))).toBeGreaterThan(300);
    const enHaut = await haut();
    await p.locator('.ent-deux > form').evaluate((f) => { const d = document.createElement('div'); d.id = 'essai-hauteur'; d.style.height = '160px'; f.append(d); });
    expect(await haut()).toBe(enHaut);
    await p.locator('#essai-hauteur').evaluate((d) => d.remove());
    await p.setViewportSize({ width: 1440, height: 900 });
    // Au téléphone, la phrase ne dit pas « à côté » ; et (1.390.60) elle promet de le voir « se dessiner pendant que tu
    // tapes » : le grand aperçu, sous le bouton, ne se voyait pas. Le haut de la facture se pose entre le titre et le
    // premier champ, reste en vue pendant la frappe du dernier champ, et la note (« se règlent ensuite ») reste lisible.
    await p.setViewportSize({ width: 390, height: 664 });
    expect(await p.locator('.ent-titre-page p').innerText()).not.toMatch(/à côté/);
    const mini = p.locator('.ent-apercu-mini');
    expect(await mini.isVisible()).toBe(true);
    expect(await p.locator('.ent-deux > .ent-apercu .ent-apercu-page').isVisible()).toBe(false);
    const ordre = await p.locator('.ent-deux > form').evaluate((f) => {
      const r = (q: string) => (f.querySelector(q) as HTMLElement).getBoundingClientRect();
      const m = r('.ent-apercu-mini'), t = r('.ent-titre-page'), c = r('input');
      return t.bottom <= m.top + 1 && m.bottom <= c.top + 1;
    });
    expect(ordre).toBe(true);
    await champ(p, 'ecran.porte.ville').click();
    await champ(p, 'ecran.porte.ville').fill('Sfax');
    const vu = await p.evaluate(() => {
      const m = (document.querySelector('.ent-apercu-mini') as HTMLElement).getBoundingClientRect(), a = (document.activeElement as HTMLElement).getBoundingClientRect();
      return m.top >= 0 && m.bottom <= a.top && a.bottom <= innerHeight;
    });
    expect(vu).toBe(true);
    expect(await mini.locator('.ent-apercu-nom').innerText()).toMatch(/^Gharbi Informatique SARL/);
    expect(await p.locator('.ent-deux > .ent-apercu > .ent-aide').isVisible()).toBe(true);
    // (1.390.62) La carte du cabinet, au téléphone : le pied passe sur deux rangées (le bouton principal en bas) ;
    // « Retour », seul sur la sienne, se centre au lieu de flotter contre le bord droit.
    await bouton(p, 'ecran.porte.retour').click();
    await bouton(p, 'ecran.porte.cabinet_lien').click();
    await ecran(p, 'ecran.porte.cabinet_titre');
    const decale = await p.locator('.ent-carte-pied').evaluate((pied) => {
      const r = pied.getBoundingClientRect();
      const autre = [...pied.children].find((e) => !e.matches('.btn-primary, .ent-principal')) as HTMLElement;
      const b = autre.getBoundingClientRect(), pr = (pied.querySelector('.btn-primary, .ent-principal') as HTMLElement).getBoundingClientRect();
      return { centre: Math.abs((b.left + b.right) / 2 - (r.left + r.right) / 2), dessus: b.bottom <= pr.top + 1 };
    });
    expect(decale.dessus).toBe(true);
    expect(decale.centre).toBeLessThan(2);
    await p.setViewportSize({ width: 1440, height: 900 });
    // L'écran du code, que seul le comptable d'un cabinet met en place d'abord (0076), sur un serveur sans e-mails (0081).
    await exigerLeCode((c, x) => api('POST', c, jeton, x), admin, String((await api('POST', '/cabinets', jeton, { nom: 'Cabinet Gharbi' })).id));
    await p.goto(sansCourriel.adresse);
    await ecran(p, 'ecran.code_requis.titre');
    await bouton(p, 'ecran.code_requis.bouton').click();
    await ecran(p, 'ecran.code_pose.titre');
    // La clé à taper à la main tient sur plusieurs lignes, mais aucun groupe de quatre ne se coupe.
    const cle = await p.locator('.code-cle').evaluate((el) => {
      const texte = el.firstChild as Text;
      const lignes = (r: Range) => new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size;
      const tout = document.createRange(); tout.selectNodeContents(el);
      let i = 0;
      const groupes = (texte.textContent ?? '').split(' ').map((g) => {
        const r = document.createRange(); r.setStart(texte, i); r.setEnd(texte, i + g.length); i += g.length + 1; return lignes(r);
      });
      return { lignes: lignes(tout), groupes };
    });
    expect(cle.lignes).toBeGreaterThan(1);
    expect(cle.groupes.every((n) => n === 1)).toBe(true);
    // « Vérifier » sans la case cochée : le refus montre la case (sa bordure change) et y met le curseur.
    const caseGarde = p.locator('.ent-secours label.check');
    const bord = () => caseGarde.evaluate((e) => getComputedStyle(e).borderTopColor);
    const bordAvant = await bord();
    await champ(p, 'ecran.code_pose.essai').fill('123456');
    const verifier = bouton(p, 'ecran.code_pose.bouton');
    await verifier.click();
    expect(await p.evaluate(() => document.activeElement?.getAttribute('type'))).toBe('checkbox');
    expect(await bord()).not.toBe(bordAvant);
    // Cocher ne déplace pas le bouton, et rien ne dit le code en place tant qu'il n'est pas vérifié.
    const place = await verifier.boundingBox();
    await p.getByRole('checkbox', { name: titre('ecran.code_pose.garde') }).check();
    expect(await verifier.boundingBox()).toEqual(place);
    // Avec ses six chiffres, l'aide dit « prêt » ; sans eux, ce qui reste à faire : jamais « parfait ».
    await champ(p, 'ecran.code_pose.essai').fill('');
    expect(await p.locator('.ent-pose-pied .ent-aide').innerText()).toMatch(/il reste à taper le code/);
    expect(await p.locator('.ent-pose-pied .ent-aide').innerText()).not.toMatch(/parfait|sera demandé/i);
    await p.context().close();
  });

  // Le code n'est exigé que du comptable d'un cabinet (0076), et seulement d'un serveur qui n'envoie pas d'e-mails : avec
  // le relais, le code par e-mail lui suffit (décision de Skander du 12/10/2026, 0081), et son cabinet s'ouvre. Sans
  // relais, la propriétaire d'une entreprise qui crée ensuite son cabinet n'ouvre plus rien sans lui (le serveur refuse
  // tout, sauf de le mettre en place) ; la page de son entreprise comme celle de son cabinet la renvoient à l'écran du
  // code, au lieu de dire une erreur.
  it('devenue comptable d\'un cabinet sans code : avec le relais d\'e-mails, son cabinet s\'ouvre ; sans lui, la page de son entreprise, puis celle du cabinet, la renvoient à l\'écran du code', async () => {
    const { jeton } = await personne();
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Librairie Ennour' })).id);
    const p = await page(jeton, sansCourriel.adresse);
    await p.goto(`${sansCourriel.adresse}/v10/?e=${ent}`);
    await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
    const cabinet = String((await api('POST', '/cabinets', jeton, { nom: 'Cabinet Ennour' })).id);
    await exigerLeCode((c, x) => api('POST', c, jeton, x), admin, cabinet);
    // Avec le relais d'e-mails : le code par e-mail tient lieu de code, le cabinet s'ouvre sans rien demander.
    const avecRelais = await page(jeton);
    await avecRelais.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}`);
    await avecRelais.locator('#view h1').first().waitFor({ timeout: 20_000 });
    expect(new URL(avecRelais.url()).pathname).toBe('/v10/cabinet/');
    expect((await api('GET', '/moi', jeton)).codeAConfigurer).toBe(false);
    await avecRelais.context().close();
    // La page de son entreprise, rouverte dans un onglet neuf : l'ancien part de lui-même vers l'écran du code à son
    // prochain appel au serveur, et le recharger pouvait tomber au milieu (« net::ERR_ABORTED », vu sur GitHub le
    // 09/10/2026). La page s'en va avant d'avoir fini de se charger : on attend qu'elle soit partie (« commit »), puis
    // l'écran où elle arrive.
    const cx = p.context();
    await p.close();
    const q = await cx.newPage();
    await q.addInitScript((j) => sessionStorage.setItem('skanfact.jeton', j), jeton);
    await q.goto(`${sansCourriel.adresse}/v10/?e=${ent}`, { waitUntil: 'commit' });
    await ecran(q, 'ecran.code_requis.titre');
    expect(new URL(q.url()).pathname).toBe('/');
    expect(await q.locator('.ent-bandeau').innerText()).toBe(titre('ecran.code_requis.cabinet', { nom: 'Cabinet Ennour' }));
    await q.goto(`${sansCourriel.adresse}/v10/cabinet/?c=${cabinet}`, { waitUntil: 'commit' });
    await ecran(q, 'ecran.code_requis.titre');
    expect(new URL(q.url()).pathname).toBe('/');
    await cx.close();
  });
  // 1.379.0 (issue 4, ENTREE-3 et ENTREE-2).
  it('« Besoin d\'aide ? » montre l\'adresse de SkanFact sans quitter la page ; une session fermée dit pourquoi on est dehors', async () => {
    const p = await page();
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.connexion.titre');
    expect(await p.locator('#session-finie').count()).toBe(0);
    expect(await p.locator('a[href*="contact.html"]').count()).toBe(0);
    await p.getByRole('button', { name: titre('ecran.connexion.aide'), exact: true }).click();
    await expect.poll(() => p.locator('.ent-aide-carte').innerText()).toContain('contact@skanfact.tn');
    expect(new URL(p.url()).origin).toBe(new URL(serveur.adresse).origin);
    // Ce que posent les deux applications quand le serveur répond « session finie ».
    await p.evaluate(() => sessionStorage.setItem('skanfact.sortie', '1'));
    await p.reload();
    await ecran(p, 'ecran.connexion.titre');
    await expect.poll(() => p.locator('#session-finie').innerText()).toBe(phrase('ecran.connexion.session_finie'));
    await p.screenshot({ path: path.join(PHOTOS, 'entree-session-finie.png') });
    // (1.387.82, issue 4, ENTREE-2) Sur l'ordinateur d'un autre, rien n'a pu être gardé : l'entrée le dit.
    await p.evaluate(() => sessionStorage.setItem('skanfact.sortie', 'perdu'));
    await p.reload();
    await ecran(p, 'ecran.connexion.titre');
    await expect.poll(async () => (await p.locator('#session-finie').innerText()).replace(/[\s\u202f\u00a0]+/g, ' ')).toBe(`${phrase('ecran.connexion.session_finie')} ${phrase('ecran.connexion.session_perdu')}`.replace(/[\s\u202f\u00a0]+/g, ' '));
    await p.context().close();
  });

  it('la connexion : un formulaire vide nomme chaque case sans message en double ; un refus garde sa place, vide le mot de passe et le montre ; trop d\'essais fait attendre le bouton ; un code périmé propose de recommencer ; « Précédent » revient ; le thème choisi se retient (issue 4)', async () => {
    const p = await page();
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.connexion.titre');
    // (ENTREE-8) La porte ne promet que ce que les premiers pas font : un devis, ou une facture.
    expect(phrase('ecran.porte.demarrer_puce1')).toMatch(/devis/);
    // (ENTREE-11) Formulaire vide : les deux cases disent ce qui leur manque, le curseur va à l'adresse, aucun message en bas.
    const h0 = (await p.locator('.ent-formulaire').boundingBox())?.height ?? 0;
    await bouton(p, 'ecran.connexion.bouton').click();
    await expect.poll(() => champ(p, 'ecran.connexion.email').getAttribute('aria-invalid')).toBe('true');
    expect(await champ(p, 'ecran.connexion.mot_de_passe').getAttribute('aria-invalid')).toBe('true');
    expect(await p.locator('.ent-champ').filter({ has: champ(p, 'ecran.connexion.email') }).innerText()).toContain(phrase('ecran.connexion.email_manque'));
    expect(await p.locator('.ent-champ').filter({ has: champ(p, 'ecran.connexion.mot_de_passe') }).innerText()).toContain(phrase('ecran.connexion.mot_de_passe_manque'));
    expect(await p.evaluate(() => document.activeElement?.getAttribute('type'))).toBe('email');
    await p.waitForTimeout(400);
    expect(await p.locator('#toast.show').count()).toBe(0);
    // (ENTREE-4) Le refus part à la première frappe, sa place reste : rien ne remonte sous le curseur.
    const h1 = (await p.locator('.ent-formulaire').boundingBox())?.height ?? 0;
    const y1 = (await bouton(p, 'ecran.connexion.bouton').boundingBox())?.y ?? 0;
    expect(h1).toBeGreaterThan(h0);
    await champ(p, 'ecran.connexion.email').pressSequentially('a');
    await expect.poll(() => champ(p, 'ecran.connexion.email').getAttribute('aria-invalid')).toBe(null);
    expect((await p.locator('.ent-formulaire').boundingBox())?.height).toBe(h1);
    expect((await bouton(p, 'ecran.connexion.bouton').boundingBox())?.y).toBe(y1);
    // (ENTREE-10) Un mot de passe faux : la case se vide et dit pourquoi.
    const { email } = await personne();
    await champ(p, 'ecran.connexion.email').fill(email);
    await champ(p, 'ecran.connexion.mot_de_passe').fill('pas-le-bon-mot-de-passe');
    await bouton(p, 'ecran.connexion.bouton').click();
    await expect.poll(() => champ(p, 'ecran.connexion.mot_de_passe').getAttribute('aria-invalid')).toBe('true');
    expect(await champ(p, 'ecran.connexion.mot_de_passe').inputValue()).toBe('');
    // (ENTREE-11) Le refus se lit sous la case, une seule fois : pas de message en bas de l'écran.
    await p.waitForTimeout(500);
    expect(await p.locator('#toast.show').count()).toBe(0);
    // Trop d'essais : le bouton attend, éteint, et dit combien de temps.
    const principal = p.locator('.ent-formulaire button[type=submit]');
    for (let i = 0; i < 12 && !/^Réessayer dans \d+:\d\d$/.test((await principal.innerText()).trim()); i++) {
      await champ(p, 'ecran.connexion.mot_de_passe').fill('pas-le-bon-mot-de-passe');
      await principal.click();
      await p.waitForTimeout(300);
    }
    expect((await principal.innerText()).trim()).toMatch(/^Réessayer dans \d+:\d\d$/);
    expect(await principal.isDisabled()).toBe(true);
    await p.context().close();
    // Un code périmé ne se répare pas en retapant : « Recommencer la connexion » ramène à la connexion.
    const autre = await personne();
    // (0219) Le code par e-mail à chaque nouvel appareil est un choix : il l'a fait.
    await api('POST', '/moi/code/courriel', autre.jeton, { actif: true });
    const q = await page();
    await q.goto(serveur.adresse);
    await ecran(q, 'ecran.connexion.titre');
    await champ(q, 'ecran.connexion.email').fill(autre.email);
    await champ(q, 'ecran.connexion.mot_de_passe').fill(MDP_PERSONNE);
    await bouton(q, 'ecran.connexion.bouton').click();
    await q.locator('input[autocomplete="one-time-code"]').first().waitFor({ timeout: 10_000 });
    await admin.query("update socle.defi_connexion set expire_le = now() - interval '1 minute' where resolu_le is null and utilisateur = (select id from socle.utilisateur where lower(email) = lower($1))", [autre.email]);
    await q.locator('input[autocomplete="one-time-code"]').first().fill('123456');
    await q.locator('button.btn-primary[type=submit]').first().click();
    await bouton(q, 'ecran.code.recommencer').waitFor({ timeout: 10_000 });
    await bouton(q, 'ecran.code.recommencer').click();
    await ecran(q, 'ecran.connexion.titre');
    // (ENTREE-12) « Précédent » revient à l'écran d'avant, sans quitter SkanFact.
    await q.getByRole('button', { name: titre('ecran.connexion.creer_entreprise'), exact: true }).click();
    await q.locator('h1').filter({ hasNotText: titre('ecran.connexion.titre') }).first().waitFor({ timeout: 10_000 });
    await q.goBack();
    await ecran(q, 'ecran.connexion.titre');
    expect(new URL(q.url()).origin).toBe(new URL(serveur.adresse).origin);
    // (ENTREE-17) Le thème choisi dans l'application se retient pour l'entrée ; sinon, celui du système.
    await q.evaluate(() => localStorage.setItem('skanfact.theme', 'dark'));
    await q.reload();
    await ecran(q, 'ecran.connexion.titre');
    expect(await q.evaluate(() => document.body.classList.contains('dark'))).toBe(true);
    await q.emulateMedia({ colorScheme: 'dark' });
    await q.evaluate(() => localStorage.setItem('skanfact.theme', 'light'));
    await q.reload();
    await ecran(q, 'ecran.connexion.titre');
    expect(await q.evaluate(() => document.body.classList.contains('dark'))).toBe(false);
    await q.context().close();
  }, 120_000);
  it('le téléphone perdu, et les codes de secours avec (1.390.350) : depuis l\'écran du code, un lien part ; ouvert, il se confirme d\'un clic ; « Arrêter la demande » arrête tout, une fois', async () => {
    const { email, jeton } = await personne();
    expect((await api('POST', '/moi/code', jeton, { methode: 'application' })).cle).toBeTruthy();
    const q = await page();
    await q.goto(serveur.adresse);
    await champ(q, 'ecran.connexion.email').fill(email);
    await champ(q, 'ecran.connexion.mot_de_passe').fill(MDP_PERSONNE);
    await bouton(q, 'ecran.connexion.bouton').click();
    await ecran(q, 'ecran.code.titre');
    // Le geste ne se propose qu'une fois sur le code de secours : qui a encore ses codes n'en a pas besoin.
    expect(await q.locator('#code-tout-perdu').count()).toBe(0);
    await q.locator('#code-perdu').click();
    await q.locator('#code-tout-perdu').click();
    await ecran(q, 'ecran.perdu.titre');
    expect(await q.locator('#perdu-etapes li').allInnerTexts()).toEqual([phrase('ecran.perdu.etape1'), phrase('ecran.perdu.etape2'), phrase('ecran.perdu.etape3')]);
    await q.screenshot({ path: path.join(PHOTOS, 'entree-telephone-perdu.png') });
    const avant = partis.length;
    await bouton(q, 'ecran.perdu.bouton').click();
    await ecran(q, 'ecran.perdu.parti_titre');
    expect(partis.slice(avant).map((m) => m.a)).toEqual([email]);
    const lienDe = (param: string) => new RegExp(`https?://[^\\s]+\\?${param}=[A-Za-z0-9_-]+`).exec(partis.filter((m) => m.a === email).at(-1)?.texte ?? '')?.[0] ?? '';
    // Le lien ouvert ne décide rien seul : il faut le clic. Il quitte l'adresse aussitôt.
    await q.goto(lienDe('code-perdu').replace(/^https?:\/\/[^/]+/, serveur.adresse));
    await ecran(q, 'ecran.perdu.confirmer_titre');
    expect(q.url()).not.toContain('code-perdu');
    await q.screenshot({ path: path.join(PHOTOS, 'entree-telephone-perdu-confirmer.png') });
    await bouton(q, 'ecran.perdu.confirmer_bouton').click();
    await ecran(q, 'ecran.perdu.confirme_titre');
    expect(await q.locator('#perdu-fait').innerText()).toMatch(/^Le code sera retiré de ton compte le \d{2}\/\d{2}\/\d{4} à \d{2}:\d{2}/);
    const arreter = lienDe('code-garde').replace(/^https?:\/\/[^/]+/, serveur.adresse);
    await q.goto(arreter);
    await ecran(q, 'ecran.perdu.annuler_titre');
    await bouton(q, 'ecran.perdu.annuler_bouton').click();
    await ecran(q, 'ecran.perdu.annule_titre');
    expect((await api('GET', '/moi', jeton)).code_methode).toBe('application');
    // Une seconde fois : il n'y a plus rien à arrêter, la carte le dit et ne garde que le retour.
    await q.goto(arreter);
    await ecran(q, 'ecran.perdu.annuler_titre');
    await bouton(q, 'ecran.perdu.annuler_bouton').click();
    await expect.poll(() => q.locator('#perdu-refus').innerText().catch(() => '')).toBe(phrase('perdu.annulation_perimee'));
    expect(await bouton(q, 'ecran.perdu.annuler_bouton').count()).toBe(0);
    await q.context().close();
  }, 120_000);

  // (1.390.389, le quatrième essai, au téléphone ; docs/entree.md) Un plombier sur un appareil neuf, et l'employée qu'il invite.
  it('au téléphone : le premier bouton sans défiler, le matricule déjà pris dit quoi faire ; un appareil neuf ouvre la vraie entreprise', async () => {
    const telephone = async (jeton?: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 390, height: 664 }, locale: 'fr-FR', isMobile: true, hasTouch: true });
      const p = await cx.newPage();
      if (jeton) await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
      return p;
    };
    const dansLEcran = (l: ReturnType<Page['locator']>) => l.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; });
    // Celui qui a déjà pris ce matricule.
    const premier = await personne();
    await api('POST', '/moi/code', premier.jeton, { methode: 'application' });
    const matricule = `${String(Date.now()).slice(-7)}A/A/M/000`;
    const prise = await api('POST', '/entreprises', premier.jeton, { raisonSociale: 'Un inconnu SUARL', matriculeFiscal: matricule });
    expect(prise.id, JSON.stringify(prise)).toBeTruthy();

    const { jeton } = await personne();
    const p = await telephone(jeton);
    await p.goto(serveur.adresse);
    await ecran(p, 'ecran.porte.titre');
    // Le premier choix se touche sans faire défiler, et le suivant dépasse.
    await p.screenshot({ path: path.join(PHOTOS, 'essai4-porte-telephone.png') });
    const choix = p.locator('.ent-choix > *');
    expect(await dansLEcran(choix.nth(0).getByRole('button').first())).toBe(true);
    expect(await choix.nth(1).evaluate((e) => e.getBoundingClientRect().top < innerHeight)).toBe(true);
    await bouton(p, 'ecran.porte.demarrer_bouton').tap();
    await ecran(p, 'ecran.porte.entreprise_titre');
    await champ(p, 'ecran.porte.raison').fill('Mongi Plomberie');
    await champ(p, 'ecran.porte.matricule').fill(matricule);
    await bouton(p, 'ecran.porte.creer').tap();
    const acces = p.locator('#porte-acces');
    await acces.waitFor({ timeout: 10_000 });
    await p.waitForTimeout(400);
    await p.screenshot({ path: path.join(PHOTOS, 'essai4-matricule-pris.png') });
    expect(await acces.evaluate((e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight ? 'à l\'écran' : `${Math.round(r.top)} à ${Math.round(r.bottom)} sur ${innerHeight}`; })).toBe('à l\'écran');
    expect(await acces.innerText()).toContain(phrase('ecran.porte.acces_sans'));
    // (1.390.391) Et ne promet pas de l'ajouter ensuite : Réglages le refuse aussi, tant qu'une autre entreprise le porte.
    expect(await acces.innerText()).toMatch(/Réglages le refusera tant que l.autre entreprise le porte/);
    await p.context().close();

    // L'exemple d'abord, sa vraie entreprise ensuite ; puis un téléphone neuf, où rien n'est retenu : la vraie.
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    await api('POST', '/entreprises-essai', jeton);
    const vraie = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Mongi Plomberie' })).id);
    const neuf = await telephone(jeton);
    await neuf.goto(serveur.adresse);
    await neuf.waitForURL(/\/v10\//, { timeout: 20_000 });
    expect(new URL(neuf.url()).searchParams.get('e')).toBe(vraie);
    await neuf.context().close();

    // Emna, invitée : elle vérifie son adresse devant ce qui l'attend, pas devant les trois étapes d'une entreprise à créer.
    const emna = `emna-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', `/entreprises/${vraie}/invitations`, jeton, { email: emna, roles: ['commercial'] });
    const lien = /\?invitation=[A-Za-z0-9_-]+/.exec(partis.filter((m) => m.a === emna).at(-1)?.texte ?? '')?.[0] ?? '';
    const q = await telephone();
    await q.setViewportSize({ width: 1280, height: 800 });
    await q.goto(`${serveur.adresse}/${lien}`);
    await champ(q, 'ecran.inscription.nom').fill('Emna Sassi');
    await champ(q, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    await bouton(q, 'ecran.inscription.bouton').click();
    await ecran(q, 'ecran.courriel.titre_inscription');
    expect(await q.locator('.ent-cote-haut .etape').innerText()).toBe(titre('ecran.invitation.etape'));
    await q.getByRole('heading', { level: 2, name: titre('ecran.vitrine.invitation_titre', { ou: 'Mongi Plomberie' }) }).waitFor();
    await q.screenshot({ path: path.join(PHOTOS, 'essai4-invitee-code.png') });
    await q.context().close();
  }, 120_000);

  // (1.390.455, Skander, 27/12/2026) « Quand on m'a invité et que j'ai appuyé sur le lien, il m'a redirigé vers créer un compte
  // directement alors que j'en avais un » : le choix se lit au-dessus du formulaire, sur les deux écrans, et un navigateur où
  // quelqu'un est déjà entré s'ouvre sur la connexion.
  it('un lien d\'invitation demande d\'abord si on a un compte ; un navigateur déjà venu s\'ouvre sur la connexion', async () => {
    const { jeton } = await personne(), lui = await personne();
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Ines Couture' })).id);
    await api('POST', `/entreprises/${ent}/invitations`, jeton, { email: lui.email, roles: ['administrateur'] });
    const lien = /\?invitation=[A-Za-z0-9_-]+/.exec(partis.filter((m) => m.a === lui.email).at(-1)?.texte ?? '')?.[0] ?? '';
    // Un navigateur neuf : la création, et le choix au-dessus des cases.
    const p = await (await navigateur.newContext({ viewport: { width: 1280, height: 800 }, locale: 'fr-FR' })).newPage();
    await p.goto(`${serveur.adresse}/${lien}`);
    await ecran(p, 'ecran.inscription.titre');
    const choix = p.locator('.ent-choix-compte'), nouveau = bouton(p, 'ecran.invitation.nouveau'), deja = bouton(p, 'ecran.invitation.deja');
    expect([await nouveau.getAttribute('aria-pressed'), await deja.getAttribute('aria-pressed')]).toEqual(['true', 'false']);
    expect(await choix.evaluate((x) => !!(x.compareDocumentPosition(document.querySelector('form input') as Node) & Node.DOCUMENT_POSITION_FOLLOWING))).toBe(true);
    // Un seul chemin vers la connexion : le petit lien du haut ne le redit pas.
    expect(await bouton(p, 'ecran.inscription.se_connecter').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'entree-invitation-1-nouveau.png') });
    await deja.click();
    await ecran(p, 'ecran.connexion.titre');
    expect(await champ(p, 'ecran.connexion.email').inputValue()).toBe(lui.email);
    await expect.poll(() => champ(p, 'ecran.connexion.mot_de_passe').evaluate((i) => i === document.activeElement)).toBe(true);
    expect(await deja.getAttribute('aria-pressed')).toBe('true');
    // Les deux portes du bas (« mon entreprise », « mon cabinet ») ne servent pas à qui est invité.
    expect(await p.locator('.ent-deux-portes').count()).toBe(0);
    await p.screenshot({ path: path.join(PHOTOS, 'entree-invitation-2-deja.png') });
    await nouveau.click();
    await ecran(p, 'ecran.inscription.titre');
    await deja.click();
    await champ(p, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    await bouton(p, 'ecran.connexion.bouton').click();
    await p.waitForURL(/\/v10\//, { timeout: 20_000 });
    expect(new URL(p.url()).searchParams.get('e')).toBe(ent);
    await p.context().close();

    // Un navigateur où quelqu'un est déjà entré : la connexion d'emblée, l'adresse invitée remplie, sans dire si elle a un compte.
    const inconnue = `sana-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', `/entreprises/${ent}/invitations`, jeton, { email: inconnue, roles: ['commercial'] });
    const autre = /\?invitation=[A-Za-z0-9_-]+/.exec(partis.filter((m) => m.a === inconnue).at(-1)?.texte ?? '')?.[0] ?? '';
    const q = await (await navigateur.newContext({ viewport: { width: 390, height: 664 }, locale: 'fr-FR', isMobile: true, hasTouch: true })).newPage();
    await q.addInitScript(() => { if (location.protocol.startsWith('http')) localStorage.setItem('skanfact.appareils', JSON.stringify(['0b7f0c1e-0000-4000-8000-000000000001'])); });
    await q.goto(`${serveur.adresse}/${autre}`);
    await ecran(q, 'ecran.connexion.titre');
    await expect.poll(() => champ(q, 'ecran.connexion.email').inputValue()).toBe(inconnue);
    const c = await q.locator('.ent-choix-compte').boundingBox();
    expect(c && c.x >= 0 && c.x + c.width <= 390).toBe(true);
    await q.screenshot({ path: path.join(PHOTOS, 'entree-invitation-3-telephone.png') });
    await bouton(q, 'ecran.invitation.nouveau').tap();
    await ecran(q, 'ecran.inscription.titre');
    await q.context().close();
  }, 120_000);

  // (1.390.449) Sur un réseau lent, on tape avant que le lien soit lu : la page se refaisait à son arrivée, et le nom tapé disparaissait.
  it('une invitation lue après les premières frappes remplit l\'adresse, et ce qui est tapé reste', async () => {
    const { jeton } = await personne();
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Ines Couture' })).id);
    const rym = `rym-${++n}-${Date.now()}@exemple.tn`;
    await api('POST', `/entreprises/${ent}/invitations`, jeton, { email: rym, roles: ['commercial'] });
    const lien = /\?invitation=[A-Za-z0-9_-]+/.exec(partis.filter((m) => m.a === rym).at(-1)?.texte ?? '')?.[0] ?? '';
    const ouvrir = async () => {
      const p = await (await navigateur.newContext({ viewport: { width: 390, height: 664 }, locale: 'fr-FR', isMobile: true, hasTouch: true })).newPage();
      let lire: () => void = () => undefined;
      const attente = new Promise<void>((r) => { lire = r; });
      await p.route('**/invitations/apercu', async (r) => { await attente; await r.continue(); });
      await p.goto(`${serveur.adresse}/${lien}`);
      return { p, lire };
    };
    const a = await ouvrir();
    await champ(a.p, 'ecran.inscription.nom').fill('Rym Sassi');
    await champ(a.p, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    a.lire();
    await expect.poll(() => champ(a.p, 'ecran.connexion.email').inputValue(), { timeout: 10_000 }).toBe(rym);
    expect([await champ(a.p, 'ecran.inscription.nom').inputValue(), await champ(a.p, 'ecran.connexion.mot_de_passe').inputValue()]).toEqual(['Rym Sassi', 'Un-bon-mot-de-passe']);
    await bouton(a.p, 'ecran.inscription.bouton').tap();
    await ecran(a.p, 'ecran.courriel.titre_inscription');
    await a.p.context().close();

    // Elle a déjà un compte : même chose à la connexion.
    const b = await ouvrir();
    await bouton(b.p, 'ecran.invitation.deja').tap();
    await champ(b.p, 'ecran.connexion.mot_de_passe').fill('Un-bon-mot-de-passe');
    b.lire();
    await expect.poll(() => champ(b.p, 'ecran.connexion.email').inputValue(), { timeout: 10_000 }).toBe(rym);
    expect(await champ(b.p, 'ecran.connexion.mot_de_passe').inputValue()).toBe('Un-bon-mot-de-passe');
    await b.p.context().close();
  }, 120_000);
});
