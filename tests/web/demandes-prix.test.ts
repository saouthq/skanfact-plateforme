// Une demande de prix à deux fournisseurs, leurs réponses comparées, puis la commande chez le moins cher, à la
// souris (brique 89 ; 14 § 3.2 : « demande de prix, commande fournisseur… » ; web/v10/commandes-fournisseurs.txt).
// Ce que le parcours vérifie :
//   - la demande se crée, prend son numéro (DP-…, 1.390.422) et s'imprime SANS prix, avec la demande de les donner ;
//   - (constat 104) « Envoyer la demande… » ouvre la messagerie, comme la commande ; sans e-mail, il le dit d'abord ;
//   - (constat 103) « Demander aussi à… » ne choisit personne, et ne propose pas « Dépenses diverses » ;
//   - (constat 108) la demande écartée se dit « non retenue », et nomme la commande passée ailleurs ;
//   - « Demander aussi à… » : la même demande chez un autre fournisseur, sans prix ; les deux se comparent ;
//   - commander sans le prix du fournisseur est refusé, et le refus dit quoi saisir ;
//   - le moins cher se lit (en gras), « Commander chez… » en fait la commande et écarte l'autre demande ;
//   - au téléphone, la comparaison tient dans la largeur (son tableau défile dans son cadre).
// Les données discriminent : 17,250 contre 16,900 le sac.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { pdfTelecharge } from '../pdf-telecharge.ts';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('une demande de prix envoyée à deux fournisseurs, comparée, puis commandée chez le moins cher, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-demandes-prix-'));
  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    // Un nom de fichier accentué : Chromium le garde si sa langue est en UTF-8 (sans LANG, il le remplace par « download »).
    navigateur = await chromium.launch({ env: { ...process.env, LANG: 'C.UTF-8' } });
    fs.mkdirSync(PHOTOS, { recursive: true });
  }, 120_000);
  afterAll(async () => { await navigateur?.close(); await serveur?.arreter(); await admin.end(); fs.rmSync(dossier, { recursive: true, force: true }); });

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const net = (t: string) => t.replace(/\s+/g, ' ').trim();
  const plusTard = async (p: Page) => {
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) {
      await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click({ timeout: 3_000 }).catch(() => undefined);
    }
  };
  const titre = (p: Page) => p.locator('#view h1').first().innerText().then(net);
  const choisir = async (p: Page, conteneur: string, cherche: string) => {
    await p.locator(`${conteneur} .combo-btn`).click();
    await p.locator(`${conteneur} .combo-q`).fill(cherche);
    await p.locator(`${conteneur} .combo-list [role=option]`).first().click();
  };
  it('Nadia demande ses prix à deux fournisseurs, compare leurs réponses, puis commande chez le moins cher', async () => {
    const email = `nadia-demandes-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Chrome sur Linux', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte', matricule: '7654321B/A/M/000' } },
      { collection: 'suppliers', cle: 's2', rang: 1, revision: null, contenu: { id: 's2', name: 'Béton du Nord', matricule: '1234567C/A/M/000', email: 'devis@beton.example' } },
      { collection: 'suppliers', cle: 's3', rang: 2, revision: null, contenu: { id: 's3', name: 'Dépenses diverses', divers: true } },
      { collection: 'suppliers', cle: 's4', rang: 3, revision: null, contenu: { id: 's4', name: 'Agrégats du Cap' } },
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unit: 'sac', unitPrice: 21, unitCost: { '~n': '17.25' }, vatRate: 19, tracked: true } },
    ] });
    expect(ecrit.statut).toBe(200);

    const cn = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' });
    await cn.addInitScript((j) => {
      if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j);
      // Le message ouvert dans la messagerie est un lien : on le garde au lieu de le suivre.
      const clic = HTMLAnchorElement.prototype.click;
      HTMLAnchorElement.prototype.click = function (this: HTMLAnchorElement) {
        if (this.href.startsWith('mailto:')) { (window as unknown as { __mailto: string }).__mailto = this.href; return; }
        clic.call(this);
      };
    }, jeton);
    const p = await cn.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/commandesf`);
    await expect.poll(() => titre(p), { timeout: 20_000 }).toBe('Commandes fournisseurs i');
    await plusTard(p);

    // 1. La demande, chez Ciments de Bizerte : 100 sacs. Le coût du catalogue ne se pose pas dans « Prix répondu ».
    await p.locator('#cf-new-demande').click();
    await expect.poll(() => titre(p)).toMatch(/^Nouvelle demande de prix/);
    await plusTard(p);
    await p.locator('[data-combo=supplierId] .combo-btn').click();
    expect((await p.locator('[data-combo=supplierId] [role=option] .ci-main').evaluateAll((xs) => xs.map((x) => x.firstChild?.textContent ?? '')))).toEqual(['Agrégats du Cap', 'Béton du Nord', 'Ciments de Bizerte']);
    await p.locator('[data-combo=supplierId] .combo-btn').click();
    await choisir(p, '[data-combo=supplierId]', 'Bizerte');
    await choisir(p, '#cf-cat', 'Ciment');
    expect(await p.locator('#cf-lines [data-k=unitPrice][data-i="0"]').inputValue()).toMatch(/^0?(,000)?$/);
    await p.locator('#cf-lines [data-k=qty][data-i="0"]').fill('100');
    await p.locator('#save').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Demande de prix DP-\d{4}-001/);
    expect(net(await p.locator('#view .ed-h1').innerText())).toContain('demande de prix');
    expect(net(await p.locator('#cf-sous').innerText())).toBe('Ciments de Bizerte');
    expect(await p.locator('#cf-recevoir').count()).toBe(0);
    // Elle se nomme comme telle, jusque dans ses titres.
    expect((await p.locator('#view .panel h2').allInnerTexts()).map(net).filter((t) => /^(La|Notes)/.test(t))).toEqual(['La demande i', 'Notes (imprimées sur la demande)']);

    // 2. Elle s'imprime sans prix, avec la demande de les donner.
    // Le PDF fait par le serveur (1.88.0), relu tel que le fournisseur le reçoit.
    // « Envoyer la demande… » est l'étape suivante ; sans e-mail, il le dit et propose de la télécharger.
    expect((await p.locator('#view .btn-primary').allInnerTexts()).map(net)).toEqual(['Envoyer la demande…']);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'demandes-prix-1-demande.png') });
    await p.locator('#cf-envoyer').click();
    const sansMail = p.locator('#modal-root .modal').last();
    await expect.poll(() => sansMail.innerText().then(net)).toContain('Ciments de Bizerte n\'a pas d\'adresse e-mail dans sa fiche');
    const texte = net((await pdfTelecharge(p, () => sansMail.getByRole('button', { name: 'Télécharger la demande', exact: true }).click())).texte);
    expect(texte).toMatch(/Demande de prix/i);
    expect(texte).toMatch(/DP-\d{4}-001/);
    expect(texte).toContain('Merci de nous indiquer vos prix unitaires hors taxes et votre délai de livraison pour ces articles.');
    expect(texte).toMatch(/Ciment gris 50 kg 100/);
    expect(texte).not.toMatch(/17,250|Total/i);

    // 3. Bizerte répond au téléphone : 17,250 le sac. Puis « Demander aussi à… » Béton du Nord : la même demande, SANS ce prix
    // (il vient d'un autre fournisseur) ; les deux se comparent. Sans une réponse déjà écrite, une copie « avec les prix » se
    // lisait comme une copie sans.
    await expect.poll(() => p.locator('#modal-root > *').count()).toBe(0);
    await p.locator('#cf-lines [data-k=unitPrice][data-i="0"]').fill('17,25');
    await p.locator('#save').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toMatch(/nregistr/);
    await p.locator('#cf-aussi').click();
    // Personne n'est choisi d'avance : « Créer la demande » le demande au lieu de partir chez le premier de la liste.
    expect(net(await p.locator('[data-combo=aussi] .combo-val').innerText())).toBe('— Choisir un fournisseur —');
    await p.locator('#aussi-ok').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toContain('Choisis le fournisseur à qui demander aussi ses prix.');
    await p.locator('[data-combo=aussi] .combo-btn').click();
    expect((await p.locator('[data-combo=aussi] [role=option] .ci-main').evaluateAll((xs) => xs.map((x) => x.firstChild?.textContent ?? '')))).toEqual(['Agrégats du Cap', 'Béton du Nord']);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'demandes-prix-1b-demander-aussi.png') });
    await p.locator('[data-combo=aussi] .combo-q').fill('Béton');
    await p.locator('[data-combo=aussi] [role=option]').first().click();
    await p.locator('#aussi-ok').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Demande de prix DP-\d{4}-002/);
    expect(net(await p.locator('#view .ed-h1').innerText())).toContain('demande de prix');
    expect(net(await p.locator('#cf-sous').innerText())).toBe('Béton du Nord');
    expect(await p.locator('#cf-lines [data-k=unitPrice][data-i="0"]').inputValue()).toMatch(/^0(,000)?$/);
    expect(net(await p.locator('#cf-comparer').innerText())).toMatch(/Ciment gris 50 kg 100 sacs 17,250 DT sans réponse Total HT 1 725,000 DT incomplète/);
    // Son e-mail est connu : le PDF se télécharge et le message s'ouvre, à lui, avec ce qu'on attend en retour.
    const pdf2 = await pdfTelecharge(p, () => p.locator('#cf-envoyer').click());
    expect(pdf2.nom).toMatch(/^DP-\d{4}-002_Beton_du_Nord\.pdf$/);
    await expect.poll(() => p.evaluate(() => (window as unknown as { __mailto?: string }).__mailto ?? ''), { timeout: 15_000 }).not.toBe('');
    const mail = new URL(await p.evaluate(() => (window as unknown as { __mailto: string }).__mailto));
    expect(decodeURIComponent(mail.pathname)).toBe('devis@beton.example');
    expect(mail.searchParams.get('subject')).toMatch(/^Demande de prix DP-\d{4}-002 — Matériaux Ben Youssef$/);
    expect(mail.searchParams.get('body')).toContain('Merci de nous indiquer vos prix unitaires hors taxes et votre délai de livraison pour ces articles.');
    await expect.poll(() => p.locator('#toast').innerText().then(net)).toBe('Message ouvert dans ta messagerie — joins-y la demande de prix, téléchargée dans tes Téléchargements');
    await expect.poll(() => p.locator('#cf-envoyer').innerText().then(net)).toBe('Envoyer la demande…');

    // 4. Commander sans son prix : refusé, et le refus dit quoi saisir.
    const ici = await p.evaluate(() => location.hash.split('/').pop() ?? '');
    await p.locator(`[data-commander="${ici}"]`).click();
    await expect.poll(() => p.locator('#toast').innerText()).toContain('Saisis d\'abord le prix que Béton du Nord t\'a répondu pour Ciment gris 50 kg');
    expect(await titre(p)).toMatch(/^Demande de prix/);

    // 5. Bizerte a répondu 17,250, le Nord répond 16,900. Le moins cher se lit en gras ; son bouton est le principal.
    await p.locator('#cf-comparer thead a').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Demande de prix DP-\d{4}-001/);
    expect(await p.locator('#cf-lines [data-k=unitPrice][data-i="0"]').inputValue()).toBe('17,250');
    await expect.poll(async () => net(await p.locator('#cf-comparer').innerText())).toMatch(/17,250 DT sans réponse/);
    await p.locator('#cf-comparer thead a').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Demande de prix DP-\d{4}-002/);
    await p.locator('#cf-lines [data-k=unitPrice][data-i="0"]').fill('16.9');
    await p.locator('#save').click();
    await expect.poll(async () => net(await p.locator('#cf-comparer').innerText())).toMatch(/Ciment gris 50 kg 100 sacs 17,250 DT 16,900 DT Total HT 1 725,000 DT 1 690,000 DT Commander chez Ciments de Bizerte Commander chez Béton du Nord/);
    expect((await p.locator('#cf-comparer b').allInnerTexts()).map(net)).toEqual(['16,900 DT', 'Total HT', '1 690,000 DT']);
    // (1.288.0) L'étape suivante est dans la colonne de droite : commander chez le moins cher ; le tableau n'a plus de vert.
    expect(await p.locator('#cf-comparer .btn-primary').count()).toBe(0);
    expect(net(await p.locator('#ed-geste .btn-primary').innerText())).toBe('Commander chez Béton du Nord');
    expect(net(await p.locator('#ed-geste .ed-phrase').innerText())).toMatch(/^Le moins cher pour l'ensemble : 1 690,000 DT HT\./);
    await p.locator('#cf-comparer').scrollIntoViewIfNeeded();
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'demandes-prix-2-comparaison.png') });

    // 6. Commander chez Béton du Nord : sa demande devient la commande, l'autre est écartée.
    await p.locator('#ed-geste .btn-primary').click();
    // Elle prend son numéro de bon de commande : la suite des commandes n'a pas été entamée par les demandes.
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Commande BCF-\d{4}-001/);
    expect(net(await p.locator('#toast').innerText())).toMatch(/^La demande DP-\d{4}-002 devient la commande BCF-\d{4}-001 chez Béton du Nord ; l'autre demande est écartée\./);
    // Elle devient la commande en brouillon : rien n'est encore parti, l'étape suivante est de l'envoyer.
    expect(net(await p.locator('#view .ed-h1').innerText())).toContain('brouillon');
    expect(net(await p.locator('#cf-sous').innerText())).toBe('Béton du Nord');
    expect(net(await p.locator('#ed-geste .btn-primary').innerText())).toBe('Envoyer au fournisseur…');
    expect(net(await p.locator('#toast').innerText())).toMatch(/Envoie-la-lui : « Envoyer au fournisseur… »\.$/);
    // Le bon de commande cite la demande à laquelle le fournisseur a répondu, et porte ses prix.
    const bon = net((await pdfTelecharge(p, () => p.locator('#cf-pdf').click())).texte);
    expect(bon).toMatch(/Bon de commande/i);
    expect(bon).toMatch(/Suite à .*Demande de prix DP-\d{4}-002/i);
    expect(bon).toMatch(/16,900/);
    await p.evaluate(() => { location.hash = '#/commandesf'; });
    await expect.poll(async () => net(await p.locator('#cf-list').innerText()), { timeout: 10_000 })
      .toMatch(/DP-\d{4}-001 Ciments de Bizerte .* non retenue 1 725,000 DT — BCF-\d{4}-001 Béton du Nord .* brouillon 1 690,000 DT —$/);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'demandes-prix-3-liste.png') });

    // 7. La demande écartée se relit comme une demande, et dit où la commande est partie.
    await p.locator('#cf-list a').filter({ hasText: /^DP-/ }).click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Demande de prix DP-\d{4}-001/);
    expect(net(await p.locator('#view .ed-h1').innerText())).toContain('non retenue');
    expect(net(await p.locator('#ed-geste .ed-etat').innerText())).toMatch(/^Non retenue : tu as commandé chez Béton du Nord, BCF-\d{4}-001\.$/);
    expect(await p.locator('#cf-head select[name=status]').evaluate((s) => (s as HTMLSelectElement).selectedOptions[0]?.textContent)).toBe('Non retenue');
    expect(await p.locator('#cf-frise').count()).toBe(0);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'demandes-prix-5-non-retenue.png') });
    await p.locator('#ed-geste .ed-etat a').click();
    await expect.poll(() => titre(p), { timeout: 10_000 }).toMatch(/^Commande BCF-\d{4}-001/);
    expect(erreurs).toEqual([]);
    await cn.close();
  }, 180_000);

  it('au téléphone, la comparaison des réponses tient dans la largeur', async () => {
    const email = `nadia-demandes-tel-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Téléphone', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    // Un nombre à virgule s'écrit { '~n': … } dans le dossier (l'argent n'y est jamais un nombre à virgule).
    const ligne = (pu: string) => [{ label: 'Ciment gris 50 kg', qty: 100, unit: 'sac', unitPrice: { '~n': pu }, vatRate: 19 }];
    const demande = (id: string, s: string, n: string, pu: string) => ({ id, type: 'commandeFournisseur', number: n, status: 'demande', date: '2026-10-01', supplierId: s, currency: 'DT', groupe: 'd1', lines: ligne(pu) });
    const ecrit = await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
      { collection: 'suppliers', cle: 's2', rang: 1, revision: null, contenu: { id: 's2', name: 'Béton du Nord' } },
      { collection: 'supplierOrders', cle: 'd1', rang: 0, revision: null, contenu: demande('d1', 's1', 'BCF-2026-001', '17.25') },
      { collection: 'supplierOrders', cle: 'd2', rang: 1, revision: null, contenu: demande('d2', 's2', 'BCF-2026-002', '16.9') },
    ] });
    expect(ecrit.statut).toBe(200);
    const tel = await navigateur.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, locale: 'fr-FR' });
    await tel.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const t = await tel.newPage();
    await t.goto(`${serveur.adresse}/v10/?e=${ent}#/commandef/d1`);
    await expect.poll(() => titre(t), { timeout: 20_000 }).toMatch(/^Demande de prix BCF-2026-001/);
    await plusTard(t);
    // (1.288.0) Les lignes se rangent en cartes : le prix répondu se lit dans l'écran, pas caché à droite d'un tableau qui défile.
    const prix = await t.locator('#cf-lines [data-k=unitPrice]').first().boundingBox();
    expect(prix && prix.x + prix.width).toBeLessThanOrEqual(390);
    await t.locator('#cf-comparer').scrollIntoViewIfNeeded();
    expect(await t.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    await t.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'demandes-prix-4-telephone.png') });
    await tel.close();
  }, 120_000);
});
