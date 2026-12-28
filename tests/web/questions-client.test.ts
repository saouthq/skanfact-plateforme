// Les questions du cabinet, chez le client, à la souris (brique 44 bis ; docs/cabinet.md, C34). L'écran
// est celui de SkanFact v10 ; les questions viennent des livres de l'entreprise, au serveur. Ce que le
// parcours vérifie, écran ET serveur :
//   - le client voit les questions que son cabinet lui a ENVOYÉES et n'a pas fermées — jamais une
//     question encore au brouillon chez le cabinet, ni une question fermée ;
//   - il y répond depuis l'onglet Cabinet de sa Comptabilité, ou en face de la pièce qu'elle vise :
//     la réponse est au serveur dès qu'elle est enregistrée ; les questions n'entrent jamais dans son dossier.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ouvrirOnglet } from './livres.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les questions du cabinet chez le client, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-qcl-'));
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

  type Question = { id: string; statut: string; reponse: string | null };

  it('le client voit les questions envoyées, y répond depuis l\'onglet Cabinet et en face de la pièce ; la réponse est au serveur', async () => {
    const client = await personne('client');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Menuiserie Ben Salah' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, client);
    const poser = (collection: string, cle: string, contenu: unknown) =>
      api('POST', `/entreprises/${ent}/dossier-v10`, client, { changements: [{ collection, cle, rang: 0, revision: null, contenu }] });
    await poser('suppliers', 's1', { id: 's1', name: 'Papeterie du Lac' });
    await poser('purchases', 'a1', {
      id: 'a1', kind: 'facture', supplierId: 's1', number: 'FF-12', date: '2026-08-03', currency: 'DT', exchangeRate: 1, fees: 0, withholdingRate: 0,
      tvaRecuperable: true, lines: [{ label: 'Papier', qty: 1, unitPrice: 1000, vatRate: 19, destination: 'charge', deductible: true }], payments: [],
    });
    const associe = await personne('associe');
    const cab = await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' });
    const cabinet = String(cab.corps.id);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code) })).corps.mandat);
    expect((await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
    // Quatre questions : deux parties en les posant (1.388.86), une fermée après l'envoi, une gardée (jamais partie).
    const url = `/entreprises/${ent}/compta/questions`;
    const poserQuestion = async (q: Record<string, string | boolean>) => String((await api('POST', url, associe, { periode: '2026-08', ...q })).corps.id);
    const surPiece = await poserQuestion({ piece: 'FF-12', compte: '401', objet: 'Facture illisible', texte: 'Peux-tu confirmer le montant de la facture FF-12 ?', attendu: 'confirmation' });
    const generale = await poserQuestion({ objet: 'Caisse', texte: 'Le fond de caisse de 200 DT est-il toujours en place ?' });
    const fermee = await poserQuestion({ objet: 'Déjà réglée', texte: 'Question réglée au téléphone' });
    expect((await api('POST', `${url}/${fermee}/fermer`, associe, {})).statut).toBe(200);
    await poserQuestion({ objet: 'Brouillon', texte: 'Une question pas encore partie', garder: true });
    const lues = async () => (await api('GET', url, associe)).corps.questions as Question[];
    // (1.388.92) Le cabinet relance celle sur FF-12 : la relance se dit sur sa carte, chez le client.
    expect((await api('POST', `${url}/${surPiece}/relancer`, associe, {})).corps.relances).toBe(1);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, client);
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/compta`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const toast = () => p.locator('#toast').innerText();
    const fenetre = p.locator('#modal-root .modal').last();
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const panneau = p.locator('#dc-attend');
    const surLOnglet = async () => {
      await expect.poll(async () => {
        if (!await p.locator('#dc-confie').count()) await p.locator('#c-tabs [data-tab="cabinet"]').click({ timeout: 2_000 }).catch(() => {});
        return p.locator('#dc-confie').count();
      }, { timeout: 20_000 }).toBe(1);
    };
    await surLOnglet();

    // ── L'onglet Cabinet (1.390.459) : combien de réponses il attend, la première dite en toutes lettres, et le cabinet qui tient les livres.
    // Ni la question fermée, ni celle qui n'est pas partie ─
    await expect.poll(async () => net(await panneau.innerText()), { timeout: 20_000 })
      .toBe('Ton cabinet attend 2 réponses de toi « Peux-tu confirmer le montant de la facture FF-12 ? », et 1 autre. Répondre');
    expect(net(await p.locator('#p-cabinet-mandat').innerText())).toMatch(/Cabinet Ennour Relié à ton dossier depuis le/);
    expect(await p.locator('#view').innerText()).not.toMatch(/paquet/i);
    await p.screenshot({ path: path.join(PHOTOS, 'questions-client-1-onglet.png') });

    // (1.191.0) « Répondre » mène à la conversation, la question éclairée, le curseur dans sa réponse ; le fichier se joint
    // de la carte et part dans le fil avec un mot qui nomme la question (1.94.0), la réponse ensuite.
    await panneau.getByRole('button', { name: 'Répondre', exact: true }).click();
    const reponse = (id: string) => p.locator(`[data-msg-q-texte="${id}"]`);
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.msgQTexte ?? ''), { timeout: 20_000 }).toBe(surPiece);
    expect(await p.locator(`[data-msg-q="${surPiece}"] [data-msg-q-relances]`).innerText()).toBe('relancée une fois');
    expect(await p.locator(`[data-msg-q="${generale}"] [data-msg-q-relances]`).count()).toBe(0);
    expect(p.url()).toContain('#/comptable');
    // Plus de fenêtre « Répondre à ton comptable » : la réponse se donne dans le fil.
    expect(await fenetre.count()).toBe(0);
    await reponse(generale).fill('Oui, 200 DT, compté ce matin.');
    const photo = path.join(dossier, 'fond-de-caisse.png');
    fs.writeFileSync(photo, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'));
    const joindre = p.locator(`[data-msg-q-joindre="${generale}"]`);
    expect(await joindre.innerText()).toBe('Joindre un fichier');
    // (1.388.86) Un nom long se raccourcit au milieu : l'extension reste lue et « changer » ne se coupe pas.
    const long = path.join(dossier, 'releve-de-caisse-du-matin-novembre.png');
    fs.copyFileSync(photo, long);
    const [choixLong] = await Promise.all([p.waitForEvent('filechooser'), joindre.click()]);
    await choixLong.setFiles(long);
    await expect.poll(() => joindre.innerText()).toBe('releve-de-caiss…mbre.png · changer');
    const [choix] = await Promise.all([p.waitForEvent('filechooser'), joindre.click()]);
    await choix.setFiles(photo);
    await expect.poll(() => joindre.innerText()).toBe('fond-de-caisse.png · changer');
    await p.screenshot({ path: path.join(PHOTOS, 'questions-client-3-conversation.png') });
    await p.locator(`[data-msg-q-envoyer="${generale}"]`).click();
    await expect.poll(toast, { timeout: 15_000 }).toBe('Réponse envoyée, avec « fond-de-caisse.png » : ton cabinet la lit dans ce fil.');
    const fil = (await api('GET', `/entreprises/${ent}/messages?cote=entreprise`, client)).corps.messages as { texte: string; fichier: { nom: string } | null }[];
    expect(fil.filter((m) => m.fichier).map((m) => [m.texte, m.fichier?.nom])).toEqual([['Pour ta question « Caisse ».', 'fond-de-caisse.png']]);
    // (1.388.88) À l'écran, la réponse et son fichier se lisent comme un seul envoi : le mot de liaison (gardé pour les
    // autres lectures) ne fait plus une seconde bulle, et le fichier vient juste sous la réponse.
    // Le fil se redessine juste après le message passager : on attend qu'il l'ait fait (une lecture immédiate le prenait
    // encore avec le champ de réponse ouvert).
    const ecranFil = async () => (await p.locator('[data-msg-fil]').innerText()).replace(/\s+/g, ' ');
    await expect.poll(ecranFil, { timeout: 10_000 }).toMatch(/Oui, 200 DT, compté ce matin\. fond-de-caisse\.png/);
    expect(await ecranFil()).not.toContain('Pour ta question « Caisse ».');
    await expect.poll(async () => (await lues()).find((q) => q.id === generale)).toMatchObject({ statut: 'repondue', reponse: 'Oui, 200 DT, compté ce matin.' });

    // (1.390.112, revue du 30/11, N1) Une réponse CORRIGÉE le dit et garde la précédente lisible ; le fichier remplacé sort
    // des pièces à saisir du cabinet (classé « en double » de la nouvelle réponse, qu'il peut remettre à classer).
    expect((await api('POST', `${url}/${generale}/repondre`, client, { texte: 'Non : 150 DT depuis lundi.', piece: { genre: 'achat', id: 'a1', libelle: 'FF-12' } })).statut).toBe(200);
    const fil2 = (await api('GET', `/entreprises/${ent}/messages?cote=entreprise`, client)).corps.messages as { texte: string; fichier: { nom: string } | null }[];
    expect(fil2.map((m) => m.texte)).toContain('Réponse corrigée pour ta question « Caisse ». Elle remplace la précédente (« Oui, 200 DT, compté ce matin. ») et sa pièce jointe.');
    const auCabinet = (await api('GET', `/entreprises/${ent}/messages?cote=cabinet`, associe)).corps.messages as { fichier: { nom: string } | null; classee: { raison: string } | null }[];
    expect(auCabinet.filter((m) => m.fichier).map((m) => [m.fichier?.nom, m.classee?.raison ?? null])).toEqual([['fond-de-caisse.png', 'double']]);

    // (1.388.88) « Corriger ma réponse » rouvre la fenêtre : son fichier se choisit par un bouton en français, et le nom
    // choisi s'affiche à côté — plus le champ du navigateur (« Choose File », dans la langue du système).
    // (1.390.459) Le lien est sous la réponse, dans la conversation ; une question sans réponse ne l'a pas.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/comptable`);
    await p.locator(`[data-msg-q-corriger="${generale}"]`).click({ timeout: 20_000 });
    expect(await p.locator(`[data-msg-q-corriger="${surPiece}"]`).count()).toBe(0);
    await fenetre.locator('#qf-joindre').waitFor({ timeout: 10_000 });
    expect(await fenetre.locator('input[name=fichier]').isHidden()).toBe(true);
    expect(await fenetre.locator('#qf-nom').innerText()).toBe('Aucun fichier choisi');
    const [choixQf] = await Promise.all([p.waitForEvent('filechooser'), fenetre.locator('#qf-joindre').click()]);
    await choixQf.setFiles(photo);
    await expect.poll(() => fenetre.locator('#qf-nom').innerText()).toBe('fond-de-caisse.png');
    expect(await fenetre.locator('#qf-joindre').innerText()).toBe('Changer de fichier…');
    await fenetre.locator('[data-close]').click();
    // Un fichier choisi est une saisie : la fenêtre demande avant de le jeter.
    await p.getByRole('button', { name: 'Abandonner la saisie', exact: true }).click({ timeout: 5_000 });
    await expect.poll(() => p.locator('#qf-joindre').count()).toBe(0);

    // ── En face de la pièce qu'elle vise : l'achat FF-12 ; « Répondre » mène à la même conversation ──────────
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/a1`);
    await expect.poll(() => p.locator('#q-piece').innerText(), { timeout: 20_000 }).toMatch(/Peux-tu confirmer le montant de la facture FF-12/);
    await p.screenshot({ path: path.join(PHOTOS, 'questions-client-2-piece.png') });
    await p.locator(`#q-piece [data-qrep="${surPiece}"]`).click();
    await expect.poll(() => p.evaluate(() => (document.activeElement as HTMLElement | null)?.dataset.msgQTexte ?? ''), { timeout: 20_000 }).toBe(surPiece);
    expect(await p.locator(`[data-msg-q-joindre="${surPiece}"]`).innerText()).toBe('Joindre un fichier');
    // Ni le fil ni la relecture des trente secondes ne répondent plus : si l'onglet « Cabinet » n'attend plus rien, c'est que le geste l'a dit.
    // (Sur une machine lente, l'une ou l'autre passait avant qu'on change de page, et l'essai ne prouvait plus rien.)
    const relectures = /\/messages(\/attente)?(\?|$)/;
    await p.route(relectures, (r) => (r.request().method() === 'GET' ? r.fulfill({ status: 503, contentType: 'application/json', body: '{"motif":"essai"}' }) : r.fallback()));
    await reponse(surPiece).fill('Oui : 1 190,000 DT TTC.');
    await p.locator(`[data-msg-q-envoyer="${surPiece}"]`).click();
    await expect.poll(async () => (await lues()).find((q) => q.id === surPiece), { timeout: 15_000 }).toMatchObject({ statut: 'repondue', reponse: 'Oui : 1 190,000 DT TTC.' });
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/achat/a1`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(1_500);
    expect(await p.locator('#q-piece').count()).toBe(0);

    // Les questions n'entrent jamais dans le dossier de l'entreprise.
    const objets = (await api('GET', `/entreprises/${ent}/dossier-v10`, client)).corps.objets as { collection: string; cle: string; contenu: unknown }[];
    expect(objets.filter((o) => o.collection === 'questionsCabinet')).toEqual([]);
    expect(objets.filter((o) => o.cle === 'questionsCabinet').map((o) => o.contenu)).toEqual([[]]);

    // ── 1.94.0 : une question envoyée pendant que l'écran est ouvert y arrive, sans recharger la page ──
    // (le pont relit les questions toutes les deux minutes, et quand l'onglet revient au premier plan).
    await p.evaluate(() => { location.hash = '#/compta'; (window as unknown as { pasRecharge: boolean }).pasRecharge = true; });
    await surLOnglet();
    // Tout est répondu : il n'attend plus rien, et l'encadré n'est plus là.
    expect(await panneau.count()).toBe(0);
    await p.unroute(relectures);
    await poserQuestion({ objet: 'Achat FF-30', texte: 'Qui est le fournisseur de l\'achat FF-30 ?' });
    // (1.388.86) Elle est partie en la posant ; l'envoi emporte la gardée d'avant.
    expect((await api('POST', `${url}/envoyer`, associe, { annee: 2026 })).corps.envoyees).toBe(1);
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await expect.poll(() => panneau.innerText(), { timeout: 20_000 }).toMatch(/Qui est le fournisseur de l'achat FF-30/);
    expect(await p.evaluate(() => (window as unknown as { pasRecharge?: boolean }).pasRecharge)).toBe(true);
    // Un champ de l'écran où la personne est en train de choisir ne se redessine pas sous elle : la question attend.
    type Fenetre = { champ?: Element | undefined };
    await ouvrirOnglet(p, 'ventes');
    await p.locator('#c-year').waitFor({ state: 'visible' });
    await p.locator('#c-year').focus();
    expect(await p.evaluate(() => { const c = document.activeElement; (window as unknown as Fenetre).champ = c ?? undefined; return c?.id; })).toBe('c-year');
    await poserQuestion({ objet: 'Caisse 2', texte: 'Et le fond de caisse de septembre ?' });
    await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await p.waitForTimeout(1_500);
    expect(await p.evaluate(() => { const c = (window as unknown as Fenetre).champ; return !!c && c.isConnected && document.activeElement === c; })).toBe(true);

    // ── (1.94.0) « Envoyer au comptable… » : son cabinet lit déjà les ventes, le bouton n'est plus le geste principal ──
    // La page rechargée sur la Comptabilité, sans un geste : le cabinet s'apprend APRÈS le premier dessin, qui se refait. L'ordre est tenu ici
    // (sur une machine lente, la réponse arrivait avant le dessin : rien ne se redessinait, et l'essai ne prouvait plus rien).
    // (1.390.460) Elle s'ouvre sur « Le mois », qui dit la même chose de son cabinet.
    let laisserPasser = () => {};
    const dessinee = new Promise<void>((ok) => { laisserPasser = ok; });
    await p.route(relectures, async (r) => { await dessinee; await r.fallback(); });
    await p.reload();
    await expect.poll(() => p.locator('#cm-comptable').innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/dans un seul dossier/);
    laisserPasser();
    await expect.poll(() => p.locator('#cm-comptable').innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/en direct\s: tu n'as rien à lui envoyer/);
    await p.unroute(relectures);
    await ouvrirOnglet(p, 'ventes');
    await p.locator('#exp-comptable').waitFor({ timeout: 20_000 });
    await expect.poll(() => p.locator('#exp-cabinet-lit').count(), { timeout: 20_000 }).toBe(1);
    expect(await p.locator('#exp-comptable').getAttribute('class')).not.toContain('btn-primary');
    // (1.130.0) Point 17 de la revue du mois d'un client : il envoie par e-mail, à quelqu'un d'autre ; son nom le dit.
    expect((await p.locator('#exp-comptable').innerText()).trim()).toBe('Envoyer par e-mail…');

    // ── (1.192.0) Écrire à son cabinet depuis une vente, comme depuis un achat : la conversation s'ouvre, la pièce nommée ──
    await poser('clients', 'c1', { id: 'c1', name: 'Quincaillerie Ben Salah', matricule: '', address: '', email: '', phone: '', currency: 'DT' });
    await poser('documents', 'd7', { id: 'd7', type: 'devis', number: 'D-2026-007', date: '2026-08-05', dueDate: '2026-08-05', clientId: 'c1', subject: 'Outillage', status: 'brouillon',
      lines: [{ label: 'Perceuse', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }], discountRate: 0, applyStamp: false, withholdingRate: 0,
      currency: 'DT', exchangeRate: '', payments: [] });
    // Posée après l'ouverture : la page se recharge pour la connaître (la même adresse ne recharge pas).
    await p.goto('about:blank');
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/doc/d7`);
    await p.locator('#more-btn').waitFor({ timeout: 20_000 });
    await expect.poll(async () => {
      if (!await p.getByRole('menuitem').filter({ hasText: 'Écrire au cabinet sur cette pièce' }).count()) await p.locator('#more-btn').click({ timeout: 2_000 }).catch(() => {});
      return p.getByRole('menuitem').filter({ hasText: 'Écrire au cabinet sur cette pièce' }).count();
    }, { timeout: 20_000 }).toBe(1);
    await p.getByRole('menuitem').filter({ hasText: 'Écrire au cabinet sur cette pièce' }).click();
    await expect.poll(() => p.locator('.msg-joint').first().innerText().catch(() => ''), { timeout: 20_000 }).toMatch(/^Devis · D-2026-007 · Quincaillerie Ben Salah · /);
    expect(p.url()).toContain('#/comptable');
    expect(erreurs).toEqual([]);
  }, 180_000);
});
