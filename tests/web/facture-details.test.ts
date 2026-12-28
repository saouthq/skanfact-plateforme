// Le lot facture, à l'écran (05/10/2026 ; docs/facture-details.md ; web/v10/facture-details.txt, serveur/v10/identite.ts).
// Samia tient une pâtisserie à Sfax ; son entreprise est créée sans matricule ni RIB. Elle facture des pièces montées à
// un hôtel de Sousse, avec une retenue à la source de 1 %. Ce que le parcours d'un commerçant avait trouvé, et que ce
// test tient :
//   - l'en-tête de la pièce n'imprime plus « MF » suivi de rien ; le tampon « Brouillon » ne couvre plus l'objet : pâle,
//     au milieu de la page, il s'imprime comme une encre ;
//   - avant d'émettre, ce qui manque à la fiche se nomme, et « Compléter ma fiche… » le règle sans quitter la pièce : un
//     matricule mal formé se dit sur son champ, celui d'une autre entreprise est refusé par le serveur (lui seul : E5) et
//     la fiche garde le sien ; complété, la fenêtre se relit (plus d'avertissement, « Émettre ») et le serveur porte le
//     matricule à l'entreprise ;
//   - la pièce émise porte son matricule et son RIB ; la retenue choisie dans la liste part en nombre ;
//   - la page rechargée, un paiement s'enregistre ; sa fenêtre dit « une retenue subie d'août », « de septembre » ;
//   - le menu d'une pièce émise dit ce que font ses gestes en ligne (pas de PDF joint, pas de modification) ;
//   - l'espace du client dit ce qui a déjà été payé à côté du reste ;
//   - un refus du serveur à l'émission se lit dans une fenêtre qui reste ;
//   - dans Paramètres, un matricule déjà pris est refusé seul : le reste s'enregistre, la fenêtre mène à la case, et
//     l'enregistrement suivant (un client) passe (E5).
// Les données discriminent : 2 × 96,500 à 19 %, timbre 1,000, retenue 1 % hors timbre (2,297) → 228,373 ; 100,000 payés.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type FrameLocator, type Locator, type Page } from 'playwright-core';
import pg from 'pg';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { ouvrirOnglet } from './livres.ts';
import { AN } from './outils-annee.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const CLE = 'skanfact.jeton';

describe('le lot facture, à l\'écran', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-facture-details-'));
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
  // La fenêtre du dessus (elles s'empilent : la fiche s'ouvre sur la fenêtre d'émission).
  const dessus = (p: Page) => p.locator('#modal-root .modal-bg').last();
  const boite = (a: { x: number; y: number; width: number; height: number } | null) => a ?? { x: 0, y: 0, width: 0, height: 0 };
  const croise = (a: { x: number; y: number; width: number; height: number }, b: { x: number; y: number; width: number; height: number }) =>
    a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

  // Une personne connectée (son code posé), son entreprise créée sans matricule.
  async function personne(nom: string, raisonSociale: string, matriculeFiscal?: string) {
    const email = `${nom.toLowerCase()}-facture-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const premier = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Premier', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', premier, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    const r = await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Portable', type: 'navigateur' } });
    const jeton = String((await api('POST', '/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
    const ent = String((await api('POST', '/entreprises', jeton, { raisonSociale, ...(matriculeFiscal ? { matriculeFiscal } : {}) })).corps.id);
    return { jeton, ent };
  }

  it('Samia, sans matricule ni RIB : la pièce n\'imprime rien de vide, la fiche se complète avant d\'émettre, et le reste suit', async () => {
    // Une autre entreprise porte déjà 2222222B/A/M/000.
    await personne('Karim', 'Boulangerie du Port', '2222222B/A/M/000');
    const { jeton, ent } = await personne('Samia', 'Pâtisserie Les Délices de Sfax');
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Hôtel Les Oliviers', matricule: '7654321C/A/M/000', address: 'Route touristique, 4000 Sousse' } },
    ] })).statut).toBe(200);
    const surLeServeur = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[]));
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(`${e.message} @ ${p.url()}`));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
    await p.getByRole('button', { name: /^\+? ?Nouvelle facture$/ }).first().click({ timeout: 20_000 });
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture' }).waitFor({ timeout: 15_000 });
    await plusTard(p);

    // 1. Le brouillon : le client, l'objet, une ligne, la retenue de 1 % choisie dans la liste.
    // (1.155.0) « Pour qui ? » : on tape, on prend le premier client proposé (le seul client d'un dossier est déjà pris).
    await p.locator('#ed-pq-q:visible, #ed-client:visible').first().waitFor({ timeout: 20_000 });
    if (await p.locator('#ed-pq-q').isVisible()) {
      await p.locator('#ed-pq-q').fill('Hôtel');
      await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    }
    await p.locator('input[name="subject"]').fill('Pièces montées, octobre 2026');
    if (!(await p.locator('[data-k=label]').count())) await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines tr:first-child input[data-k="label"]').fill('Pièce montée, 60 choux');
    await p.locator('#lines tr:first-child input[data-k="qty"]').fill('2');
    await p.locator('#lines tr:first-child input[data-k="unitPrice"]').fill('96.5');
    await p.locator('#lines tr:first-child input[data-k="unitPrice"]').press('Tab');
    // (1.162.0) La retenue est une puce : sa bulle propose les taux des réglages.
    await p.locator('#ed-puces [data-etq=rs]').click();
    await p.locator('[data-rs="1"]').click();
    await expect.poll(() => p.locator('select[name=withholdingRate]').inputValue()).toBe('1');

    // 2. L'aperçu : pas de « MF » sans matricule ; le tampon « Brouillon » ne couvre ni l'en-tête ni le client et l'objet,
    // et s'imprime comme une encre (pâle, multiplié : le texte qu'il croise reste noir).
    const apercu: FrameLocator = p.frameLocator('#preview');
    await expect.poll(() => apercu.locator('.parties').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain('Pièces montées, octobre 2026');
    expect(net(await apercu.locator('.brand').innerText())).toBe('Pâtisserie Les Délices de Sfax');
    const tampon = apercu.locator('.stamp');
    expect(net(await tampon.innerText())).toMatch(/^brouillon$/i);
    const [bt, bp, bh] = [boite(await tampon.boundingBox()), boite(await apercu.locator('.parties').boundingBox()), boite(await apercu.locator('.hero').boundingBox())];
    expect(bt.width).toBeGreaterThan(0);
    expect(croise(bt, bp) || croise(bt, bh)).toBe(false);
    const encre = await tampon.evaluate((el) => { const s = getComputedStyle(el); return { opacite: Number(s.opacity), melange: s.mixBlendMode }; });
    expect(encre.opacite).toBeLessThanOrEqual(0.2);
    expect(encre.melange).toBe('multiply');

    // 3. Émettre : ce qui manque se nomme, et « Compléter ma fiche… » est là.
    await p.locator('#issue').click();
    const avert = () => p.locator('#modal-root #em-avert').innerText().then(net).catch(() => '');
    await expect.poll(avert).toContain('Ton matricule fiscal manque : il est obligatoire sur une facture en Tunisie, et s\'imprime en haut de la pièce.');
    expect(await avert()).toContain('Aucun RIB n\'est renseigné');
    expect(net(await p.locator('#modal-root #ok').innerText())).toBe('Émettre quand même');
    // (1.379.0, issue 4, ENTREE-7) Le geste mis en avant est celui qui rend la facture conforme.
    expect(await p.locator('#modal-root #em-fiche').evaluate((b) => b.classList.contains('btn-primary'))).toBe(true);
    expect(await p.locator('#modal-root #ok').evaluate((b) => b.classList.contains('btn-primary'))).toBe(false);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'facture-details-1-avertissements.png') });
    await p.locator('#em-fiche').click();
    await expect.poll(() => dessus(p).locator('h2').innerText().catch(() => '')).toBe('Compléter ta fiche société');
    const fiche = dessus(p);
    // Les seuls champs qui manquent : la raison sociale est là.
    expect(await fiche.locator('#cf [name=name]').count()).toBe(0);
    // Mal formé : dit sur son champ, rien ne part.
    await fiche.locator('#cf [name=matricule]').fill('1234567');
    await fiche.locator('#ok').click();
    await expect.poll(() => fiche.locator('#cf-refus').innerText().then(net).catch(() => '')).toContain('« 1234567 » n\'a pas la forme d\'un matricule fiscal');
    expect(await fiche.locator('#cf [name=matricule]').evaluate((el) => el.closest('.field')?.classList.contains('champ-faute'))).toBe(true);
    // Celui d'une autre entreprise : le serveur le refuse, lui seul (E5), et la fiche garde le sien ; le refus se lit sur sa
    // case, et aucune autre fenêtre ne s'ouvre par-dessus.
    await fiche.locator('#cf [name=matricule]').fill('2222222B/A/M/000');
    await fiche.locator('#ok').click();
    await expect.poll(() => fiche.locator('#cf-refus').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toBe('Cette entreprise est déjà sur SkanFact. Si tu y travailles, demande l\'accès à la personne qui la gère ; sinon, relis le matricule sur ta carte d\'identification fiscale. Demander l\'accès');
    // (1.390.331) Le double créé sans matricule : la demande d'accès se propose ici aussi.
    expect(await fiche.locator('#cf-refus #cf-acces').count()).toBe(1);
    expect(await fiche.locator('#cf [name=matricule]').evaluate((el) => el.closest('.field')?.classList.contains('champ-faute'))).toBe(true);
    expect(await p.getByRole('heading', { name: 'Ton matricule fiscal n\'a pas changé' }).count()).toBe(0);
    expect((await surLeServeur()).find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu.matricule ?? '').toBe('');
    // Et la page non plus ne le garde pas : son prochain enregistrement ne repartirait pas avec lui.
    expect(await p.evaluate(() => (window as unknown as { __data: { company: { matricule?: string } } }).__data.company.matricule ?? '')).toBe('');
    // Le sien (à ce fichier seul : les tests partagent une base, tests/matricule-libre.ts), recopié de sa carte comme on
    // le fait (vu sur le serveur d'essai, E2 : la pièce l'imprimait ainsi), la banque et le RIB : la fenêtre d'émission se
    // relit.
    await fiche.locator('#cf [name=matricule]').fill('1357913 b a m 000');
    await fiche.locator('#cf [name=bank]').fill('Banque de Tunisie');
    await fiche.locator('#cf [name=rib]').fill('08100012345678901269');
    await fiche.locator('#ok').click();
    await expect.poll(() => p.locator('#modal-root .modal-bg').count()).toBe(1);
    expect(await avert()).toBe('');
    expect(net(await p.locator('#modal-root #ok').innerText())).toBe('Émettre');
    expect((await admin.query('select matricule_fiscal from socle.entreprise where id = $1', [ent])).rows[0].matricule_fiscal).toBe('1357913B/A/M/000');
    // La fiche le garde sous la même forme lisible que l'entreprise.
    expect((await surLeServeur()).find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu.matricule).toBe('1357913B/A/M/000');

    // 4. Émise : son matricule (sous sa forme lisible, en tête et au pied) et son RIB s'impriment ; la retenue est partie
    // en nombre. (1.390.329) Lue dans la demande d'émission elle-même : sur le serveur, une seconde plus tard, la page l'avait
    // déjà réenregistrée relue en nombre sur une machine lente (GitHub), et le taux émis en texte passait inaperçu.
    const emission = p.waitForRequest((r) => r.method() === 'POST' && new URL(r.url()).pathname.endsWith('/dossier-v10/emettre'));
    await p.locator('#modal-root #ok').click();
    expect(((await emission).postDataJSON() as { document: { withholdingRate: unknown } }).document.withholdingRate).toBe(1);
    await expect.poll(() => p.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toBe(`FAC-${AN}-001`);
    await expect.poll(() => apercu.locator('.brand').innerText().then(net).catch(() => '')).toBe('Pâtisserie Les Délices de Sfax MF 1357913B/A/M/000');
    expect(net(await apercu.locator('.footer').innerText())).toContain('Matricule fiscal 1357913B/A/M/000');
    expect(net(await apercu.locator('.after').innerText())).toContain('08100012345678901269');
    const f1 = (await surLeServeur()).find((o) => o.collection === 'documents' && o.contenu.number === `FAC-${AN}-001`);
    expect(f1?.contenu.withholdingRate).toBe(1);
    // (1.390.356) La fiche complétée a retiré les avertissements : la facture n'a rien d'« émis malgré ».
    expect(f1?.contenu.emiseMalgre).toBeUndefined();
    expect(await p.locator('#ed-malgre').count()).toBe(0);
    // (1.275.0, audit G04) Créée à l'écran, la facture naît en règle de calcul 2 (la remise répartie exactement, la TVA d'un taux
    // sur sa base entière), et le serveur l'a scellée ainsi.
    expect(f1?.contenu.calcul).toBe(2);
    expect((await admin.query(`select calcul from ventes.piece where entreprise = $1 and numero_texte = 'FAC-${AN}-001'`, [ent])).rows[0]?.calcul).toBe(2);

    // 5. La page rechargée, un paiement de 100,000 s'enregistre ; sa fenêtre dit le mois de la retenue, élidé.
    await p.reload();
    await p.locator('#pay').click({ timeout: 20_000 });
    const date = p.locator('#pf2 .datefield .d-txt').first();
    const rs = () => p.locator('#pf-rs').innerText().then(net).catch(() => '');
    await date.fill('15/08/2026'); await date.press('Tab');
    await expect.poll(rs).toContain('retenue subie d\'août 2026');
    await date.fill('15/09/2026'); await date.press('Tab');
    await expect.poll(rs).toContain('retenue subie de septembre 2026');
    await date.fill('05/10/2026'); await date.press('Tab');
    await expect.poll(rs).toContain('retenue subie d\'octobre 2026');
    await p.locator('#pf2 [name=amount]').fill('100');
    // (1.155.0) Le bouton dit ce qui suivra : « Enregistrer · reste … ».
    await p.locator('#modal-root #ok').click();
    await expect.poll(async () => ((await surLeServeur()).find((o) => o.contenu.number === `FAC-${AN}-001`)?.contenu.payments as unknown[] | undefined)?.length ?? 0, { timeout: 10_000 }).toBe(1);
    expect(await p.getByRole('heading', { name: 'Rien n\'a été enregistré' }).count()).toBe(0);

    // 5 bis. (1.133.0) Émise, la pièce se lit (revue du mois d'un client, point 14) : un résumé à la place des cases grisées
    // (seule l'affaire reste à choisir), ce qui est reçu et ce qui reste, et son écriture au journal des ventes, au
    // brouillard puis validée, relue à l'ouverture.
    const resume = () => p.locator('#lecture-piece').innerText().then(net).catch(() => '');
    // (1.155.0) Ce qui est reçu et ce qui reste se lit dans la phrase de l'en-tête ; le résumé dit le client, les dates
    // et le net, avec ce qui le compose (l'objet est le titre de la pièce).
    await expect.poll(() => p.locator('.ed-phrase').first().innerText().then(net).catch(() => ''), { timeout: 10_000 }).toContain('100,000 DT reçus, reste 128,373 DT');
    expect(await resume()).toMatch(new RegExp(`^Client Hôtel Les Oliviers Date \\d\\d/\\d\\d/${AN} · échéance le \\d\\d/\\d\\d/20\\d\\d Net à payer 228,373 DT · TTC 230,670 · retenue 2,297 · timbre 1,000 `));
    expect(await p.locator('#f-head [name=subject]').isVisible()).toBe(false);
    // (1.162.0) La maquette ne dessine pas l'affaire d'une pièce émise : elle ne se choisit qu'au brouillon (écart écrit
    // dans docs/maquettes-appliquees.md, à dessiner avant de revenir).
    expect(await p.locator('#ed-affaire').isVisible()).toBe(false);
    await expect.poll(() => p.locator('#lp-compta').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe('Comptabilité Rangée dans ta comptabilité : rien à faire de ton côté. · voir l\'écriture');
    const vente = ((await api('GET', `/entreprises/${ent}/compta/ecritures?journal=VT&piece=FAC-${AN}-001`, jeton)).corps.ecritures as { id: string }[]);
    expect(vente.length).toBe(1);
    const validee = await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, jeton, { ids: [vente[0]?.id] });
    expect(validee.statut, JSON.stringify(validee.corps)).toBe(200);
    const numero = ((await api('GET', `/entreprises/${ent}/compta/ecritures?journal=VT&piece=FAC-${AN}-001`, jeton)).corps.ecritures as { numero: string }[])[0]?.numero;
    const aujourdhui = new Date().toLocaleDateString('fr-FR', { timeZone: 'Africa/Tunis' });
    await p.reload();
    await expect.poll(() => p.locator('#lp-compta').innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe(`Comptabilité Validée le ${aujourdhui}, écriture n° ${numero}. · voir l'écriture`);

    // 6. Le menu d'une pièce émise, dans la liste.
    await p.evaluate(() => { location.hash = '#/factures'; });
    await p.locator('#view tr').filter({ hasText: `FAC-${AN}-001` }).getByRole('button', { name: /Actions/ }).click();
    const menu = net(await p.locator('.row-menu').last().innerText());
    expect(menu).toContain('Voir la facture émise et ses paiements');
    expect(menu).toContain('Le message porte le lien de la pièce');
    expect(menu).toContain('Le message s\'ouvre dans WhatsApp, avec le lien de la pièce');
    expect(menu).not.toMatch(/PDF est joint|prêt à glisser|la modifier/);
    await p.keyboard.press('Escape');

    // 7. L'espace du client : ce qu'il a payé, à côté du reste.
    const lien = await api('POST', `/entreprises/${ent}/espace/liens`, jeton, { client: 'c1', piece: String(f1?.cle) });
    const client = await cx.newPage();
    await client.goto(`${serveur.adresse}${String(lien.corps.adresse)}`);
    await expect.poll(() => client.locator('.reste-carte').evaluate((c) => { const t = (s: string) => (c.querySelector(s) as HTMLElement | null)?.innerText.trim() ?? ''; return [`${t('.k')} : ${t('.reste-mt')}`, t('.recu')].filter(Boolean).join(' · '); }).then(net).catch(() => ''), { timeout: 15_000 }).toBe('Reste à payer : 128,373 DT · Payé : 100,000 DT');
    await client.close();

    // 8. Un refus du serveur à l'émission : une fenêtre qui reste, avec la raison et ce qui n'a pas été fait.
    await p.getByRole('button', { name: /^\+? ?Nouvelle facture$/ }).first().click();
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture' }).waitFor({ timeout: 15_000 });
    // (1.155.0) « Pour qui ? » : on tape, on prend le premier client proposé (le seul client d'un dossier est déjà pris).
    await p.locator('#ed-pq-q:visible, #ed-client:visible').first().waitFor({ timeout: 20_000 });
    if (await p.locator('#ed-pq-q').isVisible()) {
      await p.locator('#ed-pq-q').fill('Hôtel');
      await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    }
    if (!(await p.locator('[data-k=label]').count())) await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines tr:first-child input[data-k="label"]').fill('Croissants pur beurre');
    await p.locator('#lines tr:first-child input[data-k="qty"]').fill('120');
    await p.locator('#lines tr:first-child input[data-k="unitPrice"]').fill('0.85');
    await p.locator('#lines tr:first-child input[data-k="unitPrice"]').press('Tab');
    const motif = 'Le timbre fiscal n\'est pas renseigné au 05/10/2026 : renseigne-le dans Réglages › Facture électronique.';
    await p.route('**/dossier-v10/emettre', (r) => r.fulfill({ status: 403, contentType: 'application/json', body: JSON.stringify({ motif }) }));
    await p.locator('#issue').click();
    await p.locator('#modal-root #ok').click();
    const refus: Locator = p.locator('#modal-root .modal-bg').last();
    await expect.poll(() => refus.locator('h2').innerText().catch(() => '')).toBe('La facture n\'est pas émise');
    await p.waitForTimeout(4_000);
    expect(net(await refus.innerText())).toContain(`${motif} Rien n'a été émis : elle reste en brouillon, sans numéro.`);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'facture-details-2-refus.png') });
    expect(erreurs).toEqual([]);
  }, 240_000);

  // E5 (vu sur le serveur d'essai, 06/10/2026) : dans Paramètres, un matricule déjà celui d'une autre entreprise faisait
  // refuser TOUT l'envoi ; la page le gardait, et chaque enregistrement suivant repartait avec lui — un client, un devis :
  // « Rien n'a été enregistré », avec la phrase du matricule, et « Réessayer » qui redonnait le même refus.
  // (1.390.356, essai C) « Émettre quand même » sans trace : on émettait malgré les avertissements, et plus rien ne le disait.
  // La pièce émise garde ce qui était signalé, qui l'a émise et quel jour, replié sous sa frise.
  it('Hatem émet quand même, sans matricule : la facture émise dit ce qui était signalé, par qui et quel jour', async () => {
    const { jeton, ent } = await personne('Hatem', 'Négoce du Sud');
    await api('GET', `/entreprises/${ent}/dossier-v10`, jeton);
    expect((await api('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Quincaillerie Mokhtar', matricule: '7654321C/A/M/000', address: 'Rue de Tunis, Sfax' } },
    ] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript(({ j, cle }) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem(cle)) sessionStorage.setItem(cle, j); }, { j: jeton, cle: CLE });
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(`${e.message} @ ${p.url()}`));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/factures`);
    await plusTard(p);
    await p.getByRole('button', { name: /^\+? ?Nouvelle facture$/ }).first().click({ timeout: 20_000 });
    await p.locator('#view h1').filter({ hasText: 'Nouvelle facture' }).waitFor({ timeout: 15_000 });
    await plusTard(p);
    await p.locator('#ed-pq-q:visible, #ed-client:visible').first().waitFor({ timeout: 20_000 });
    if (await p.locator('#ed-pq-q').isVisible()) {
      await p.locator('#ed-pq-q').fill('Quincaillerie');
      await p.locator('#ed-pq-liste [role=option][data-cl]').first().click();
    }
    if (!(await p.locator('[data-k=label]').count())) await p.locator('#ed-ajout').press('Enter');
    await p.locator('#lines tr:first-child input[data-k="label"]').fill('Vis inox, boîte de 200');
    await p.locator('#lines tr:first-child input[data-k="qty"]').fill('3');
    await p.locator('#lines tr:first-child input[data-k="unitPrice"]').fill('41.25');
    await p.locator('#lines tr:first-child input[data-k="unitPrice"]').press('Tab');
    await p.locator('#issue').click();
    const avert = () => p.locator('#modal-root #em-avert').innerText().then(net).catch(() => '');
    await expect.poll(avert).toContain('Ton matricule fiscal manque');
    const signale = (await p.locator('#modal-root #em-avert > .warn-box > div').allInnerTexts()).map((x) => net(x).replace(/^⚠ /, '')).filter((x) => x && !/^Compléter ma fiche/.test(x));
    expect(net(await p.locator('#modal-root #ok').innerText())).toBe('Émettre quand même');
    // Ce qui part de l'écran se décoche : rien ne part par e-mail.
    for (const c of await p.locator('#modal-root [data-apres]').all()) if (await c.isChecked()) await c.uncheck();
    await p.locator('#modal-root #ok').click();
    await expect.poll(() => p.locator('#view h1').first().innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/^FAC-\d{4}-001$/);
    // Sous la frise, replié : combien, qui, quand ; déplié, chaque phrase lue au moment du clic.
    const malgre = p.locator('#ed-malgre');
    await expect.poll(() => malgre.locator('summary').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toMatch(new RegExp(`^Émise malgré ${signale.length > 1 ? `${signale.length} avertissements` : 'un avertissement'} par Hatem le \\d{2}/\\d{2}/\\d{4}$`));
    await malgre.locator('summary').click();
    expect((await malgre.locator('li').allInnerTexts()).map(net)).toEqual(signale);
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'facture-emise-malgre.png') });
    // Le serveur la garde avec la pièce : rechargée, elle le dit encore.
    const doc = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === 'documents' && /^FAC-/.test(String(o.contenu.number)));
    expect((doc?.contenu.emiseMalgre as { avertissements: string[]; par: string }).avertissements).toEqual(signale);
    expect((doc?.contenu.emiseMalgre as { par: string }).par).toBe('Hatem');
    await p.reload();
    await expect.poll(() => p.locator('#ed-malgre summary').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toContain('Émise malgré');
    expect(erreurs).toEqual([]);
  }, 120_000);

  it('la fiche société : un matricule déjà pris est refusé seul, le reste s\'enregistre, et rien ne reste bloqué (E5)', async () => {
    // Une autre entreprise porte 4142135C/A/M/000 ; Hédi a le sien (des matricules à ce fichier seul).
    await personne('Lotfi', 'Quincaillerie El Amen', '4142135C/A/M/000');
    const { jeton, ent } = await personne('Hedi', 'Librairie Ibn Khaldoun', '7320508D/A/M/000');
    const surLeServeur = async () => (((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[]));
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(`${e.message} @ ${p.url()}`));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres/entreprise`);
    const mf = p.locator('#pf [name="matricule"]');
    await mf.waitFor({ timeout: 20_000 });
    await plusTard(p);

    // 1. Le matricule de l'autre entreprise, recopié autrement, et un téléphone : « Enregistrer ».
    await mf.fill('4142135 c a m 000');
    await p.locator('#pf [name="phone"]').fill('+216 71 245 300');
    await p.locator('#save').click();

    // 2. La fenêtre dit ce qui n'a pas changé, pourquoi, et que le reste est enregistré ; la case montre ce que la fiche
    // garde, le serveur aussi.
    const fenetre = dessus(p);
    await expect.poll(() => fenetre.locator('h2').innerText().catch(() => ''), { timeout: 10_000 }).toBe('Ton matricule fiscal n\'a pas changé');
    const dit = net(await fenetre.innerText());
    expect(dit).toContain('Tu as écrit « 4142135 c a m 000 ». Cette entreprise est déjà sur SkanFact. Si tu y travailles, demande l\'accès à la personne qui la gère ; sinon, relis le matricule sur ta carte d\'identification fiscale.');
    expect(dit).toContain('Ta fiche garde « 7320508D/A/M/000 », et tout le reste est enregistré.');
    expect(dit).not.toContain('Réessayer');
    expect(await mf.inputValue()).toBe('7320508D/A/M/000');
    const ficheServeur = async () => (await surLeServeur()).find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu ?? {};
    expect(await ficheServeur()).toMatchObject({ matricule: '7320508D/A/M/000', phone: '+216 71 245 300' });
    expect((await admin.query('select matricule_fiscal from socle.entreprise where id = $1', [ent])).rows[0].matricule_fiscal).toBe('7320508D/A/M/000');
    await p.screenshot({ animations: 'disabled', path: path.join(PHOTOS, 'facture-details-3-matricule-pris.png') });

    // 3. « Corriger mon matricule » ramène à la case.
    await fenetre.getByRole('button', { name: 'Corriger mon matricule' }).click();
    await expect.poll(() => mf.evaluate((e) => e === document.activeElement)).toBe(true);

    // 4. Rien ne reste bloqué : un client enregistré ensuite part au serveur, sans un mot du matricule.
    await p.evaluate(() => { location.hash = '#/clients'; });
    await p.getByRole('button', { name: 'Nouveau client' }).first().click({ timeout: 15_000 });
    await p.locator('#modal-root [name=name]').fill('Lycée Pilote de Sousse');
    await p.locator('#modal-root').getByRole('button', { name: 'Enregistrer', exact: true }).click();
    await expect.poll(async () => (await surLeServeur()).some((o) => o.collection === 'clients' && o.contenu.name === 'Lycée Pilote de Sousse'), { timeout: 10_000 }).toBe(true);
    expect(await p.getByRole('heading', { name: 'Rien n\'a été enregistré' }).count()).toBe(0);
    expect(await p.getByRole('heading', { name: 'Ton matricule fiscal n\'a pas changé' }).count()).toBe(0);
    expect(erreurs).toEqual([]);
  }, 180_000);

  // La fiche des Paramètres enregistrait « 1234567X » (la suite oubliée) sans un mot, et seule l'émission le disait
  // (1.87.13) : comme « Compléter ma fiche », elle le refuse avant d'écrire, et montre la case.
  it('la fiche société : un matricule mal formé est refusé avant d\'écrire, la case montrée, rien d\'autre n\'est enregistré', async () => {
    const { jeton, ent } = await personne('Ines', 'Pharmacie du Port', '8406192E/A/M/000');
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(`${e.message} @ ${p.url()}`));
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/parametres/entreprise`);
    const mf = p.locator('#pf [name="matricule"]');
    await mf.waitFor({ timeout: 20_000 });
    await plusTard(p);
    await mf.fill('8406192E');
    await p.locator('#pf [name="phone"]').fill('+216 74 400 100');
    await p.locator('#save').click();
    await expect.poll(() => p.locator('#toast').innerText().then(net).catch(() => ''), { timeout: 10_000 })
      .toContain('« 8406192E » n\'a pas la forme d\'un matricule fiscal');
    expect(await mf.evaluate((e) => e === document.activeElement)).toBe(true);
    // Rien n'est parti : ni le matricule, ni le téléphone tapé avec lui.
    await p.waitForTimeout(1500);
    const fiche = ((await api('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown> }[])
      .find((o) => o.collection === '_racine' && o.cle === 'company')?.contenu ?? {};
    expect(fiche.matricule).not.toBe('8406192E');
    expect(fiche.phone).not.toBe('+216 74 400 100');
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  it('(1.87.19) au clavier, chaque case d\'une ligne se nomme : le titre de sa colonne et le numéro de sa ligne', async () => {
    const { jeton, ent } = await personne('Kamel', 'Librairie du Lac', '5729314K/A/M/000');
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    // (1.87.20) Les listes de filtre d'une page aussi : l'année et le mois des livres de la Comptabilité.
    await p.goto(`${serveur.adresse}/v10/?e=${ent}#/compta`);
    await ouvrirOnglet(p, 'ventes');
    await expect.poll(() => p.getByRole('combobox', { name: 'Année', exact: true }).count(), { timeout: 20_000 }).toBe(1);
    expect(await p.getByRole('combobox', { name: 'Mois', exact: true }).count()).toBe(1);
    // (1.87.22) Un titre posé à côté de sa case la nomme : l'unité d'un nouvel article.
    await p.evaluate(() => { location.hash = '#/catalogue'; });
    await plusTard(p);
    await p.locator('#cat-head').getByRole('button', { name: /^(Nouvel article|Nouvelle prestation)$/ }).click();
    await expect.poll(() => p.getByRole('combobox', { name: 'Unité', exact: true }).count(), { timeout: 15_000 }).toBe(1);
    await p.keyboard.press('Escape');
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    await p.evaluate(() => { location.hash = '#/doc/new/facture'; });
    // (1.94.0, puis 1.155.0) Une pièce neuve pose le curseur sur le choix du client : la recherche de « Pour qui ? »,
    // qui propose déjà ses clients, sans traverser le menu.
    await expect.poll(() => p.evaluate(() => document.activeElement?.id), { timeout: 20_000 }).toBe('ed-pq-q');
    await plusTard(p);
    // (1.155.0) Une facture neuve n'a pas de ligne : Entrée dans la barre d'ajout en pose une.
    await p.locator('#ed-ajout').press('Enter', { timeout: 20_000 });
    await p.locator('#lines tr [data-k=qty]').first().waitFor({ timeout: 20_000 });
    await p.locator('#ed-ajout').press('Enter');
    await expect.poll(() => p.locator('#lines tr [data-k=qty]').count()).toBe(2);
    // Le nom que lit un lecteur d'écran : la quantité, le prix et la TVA de la seconde ligne.
    const seconde = p.locator('#lines tr').nth(1);
    await expect.poll(() => seconde.locator('[data-k=qty]').getAttribute('aria-label')).toBe('Qté, ligne 2');
    expect(await seconde.locator('[data-k=unitPrice]').getAttribute('aria-label')).toBe('P.U. HT, ligne 2');
    expect(await seconde.locator('[data-k=vatRate]').getAttribute('aria-label')).toBe('TVA, ligne 2');
    expect(await p.getByRole('spinbutton', { name: 'Qté, ligne 1', exact: true }).count()).toBe(1);
    // (1.93.0) Une ligne se tape d'un trait : désignation, Tab, quantité, Tab, unité, Tab, prix. « + description » se
    // glissait entre la désignation et la quantité : le 2,5 tapé tombait sur lui, la ligne restait à 1 × 0,000.
    await seconde.locator('[data-k=label]').click();
    await p.keyboard.type('Installation du réseau');
    await p.keyboard.press('Tab'); await p.keyboard.type('2,5');
    await p.keyboard.press('Tab'); await p.keyboard.press('Tab'); await p.keyboard.type('180,350');
    await p.keyboard.press('Tab');
    expect([await seconde.locator('[data-k=qty]').inputValue(), await seconde.locator('[data-k=unitPrice]').inputValue()]).toEqual(['2.5', '180.350']);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);
});
