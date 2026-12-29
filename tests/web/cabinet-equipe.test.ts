// L'équipe du cabinet, à la souris (brique 46 ; docs/cabinet.md, C36). Les écrans sont ceux du Cabinet
// v10 (Réglages → L'équipe, la fiche d'un dossier) et l'entrée de la plateforme (le lien d'invitation).
// Ce que le parcours vérifie, écran ET serveur :
//   - l'associé invite par l'adresse ; le lien, ouvert par la personne connectée avec cette adresse,
//     la fait entrer dans le cabinet ;
//   - un rôle posé dans la fiche d'un dossier le lui confie : il est dans son portefeuille ;
//   - son rôle se change ; retirée, elle n'ouvre plus le cabinet ; sa propre ligne n'a pas de menu.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { ecranDeLaPlateforme } from '../moteur/v10.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const compta = ecranDeLaPlateforme('compta.js') as { computePayslip: (e: unknown, i: unknown, s: unknown) => Record<string, number>; baremesPaie: (r: unknown) => unknown };
const enc = (v: unknown): unknown => (typeof v === 'number' && !Number.isInteger(v) ? { '~n': String(v) }
  : Array.isArray(v) ? v.map(enc) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, enc(x)])) : v);
const LATIFA = { id: 's1', name: 'Latifa Ayari', grossSalary: 540, hireDate: '2025-02-01', contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'especes', iban: '', cnss: '', primes: [] };

describe('l\'équipe du cabinet, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-eq-'));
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

  type Equipe = { membres: { membre: string; utilisateur: string; nom: string; roles: string[] }[]; invitations: unknown[]; affectations: { entreprise: string; role: string }[] };

  it('inviter par l\'adresse, rejoindre par le lien, confier un dossier, changer le rôle, retirer', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const cafe = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Café des Arts' })).corps.entreprise);
    const equipe = async () => (await api('GET', `/cabinets/${cabinet}/equipe`, associe)).corps as Equipe;

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const aller = async (h: string) => {
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}${h}`);
      await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(800);
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    };
    const toast = () => p.locator('#toast').innerText();
    const fenetre = p.locator('#modal-root .modal').last();
    const ouvrir = async (bouton: string, dedans: string) => expect.poll(async () => {
      if (!await p.locator(dedans).count()) await p.locator(bouton).first().click({ timeout: 2_000 }).catch(() => {});
      return p.locator(dedans).count();
    }, { timeout: 30_000 }).toBe(1);
    const menu = async (cle: string, geste: string) => {
      await expect.poll(async () => {
        if (!await p.getByRole('menuitem').filter({ hasText: geste }).count()) await p.locator(`[data-rowmenu="${cle}"]`).first().click({ timeout: 2_000 }).catch(() => {});
        return p.getByRole('menuitem').filter({ hasText: geste }).count();
      }, { timeout: 30_000 }).toBe(1);
      await p.getByRole('menuitem').filter({ hasText: geste }).click();
    };

    // ── Inviter par l'adresse ─────────────────────────────────────────────────────────────────────
    await aller('#/reglages');
    await ouvrir('#set-tabs [data-tab="cabinet"], #set-tabs button:has-text("Mon cabinet")', '#eq-add');
    await expect.poll(() => p.locator('#eq-moi').innerText()).toMatch(/^Tu es connecté sous le nom de associe\s—\sSupervision\./);
    const moi = (await equipe()).membres[0]?.utilisateur;
    expect(await p.locator(`[data-rowmenu="EQ:${moi}"]`).count()).toBe(0);
    const adresse = `amine-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await ouvrir('#eq-add', '#eq-email');
    // (1.390.27, issue 6 CAB-20) Une adresse mal écrite dit ce qui cloche, et pas seulement « écris son adresse ».
    const refusDe = async (texte: string) => {
      await fenetre.locator('#eq-email').fill(texte);
      await fenetre.locator('#eq-ok').click();
      await expect.poll(() => p.locator('#toast .toast-txt').innerText().then((t) => t.replace(/\s+/g, ' '))).toContain(texte);
      return (await p.locator('#toast .toast-txt').innerText()).replace(/\s+/g, ' ');
    };
    expect(await refusDe('pas-une-adresse')).toContain('il y manque le « @ »');
    expect(await refusDe('amine@cabinet')).toContain('il manque la fin');
    await fenetre.locator('#eq-email').fill(adresse);
    await fenetre.locator('#eq-role').selectOption('validation');
    await fenetre.locator('#eq-ok').click();
    await p.locator('#eq-lien').waitFor({ timeout: 15_000 });
    const lien = await p.locator('#eq-lien').inputValue();
    // (issue 18, ENT2-10) La même fenêtre que celle de l'entreprise : « Copier le lien » en geste principal, WhatsApp et e-mail.
    expect(await p.locator('#eq-copier').getAttribute('class')).toContain('btn-primary');
    expect(await p.locator('#eq-whatsapp').getAttribute('href')).toContain('https://wa.me/?text=');
    expect(await p.locator('#eq-mail').getAttribute('href')).toMatch(/^mailto:/);
    expect(lien).toMatch(new RegExp(`^${serveur.adresse.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}/\\?invitation=`));
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-1-lien.png') });
    await fenetre.getByRole('button', { name: 'Fermer', exact: true }).click();
    await expect.poll(() => p.locator('#eq-invitations').innerText()).toMatch(new RegExp(adresse.replace(/[.]/g, '\\.')));

    // ── (1.390.288, essai A) Le lien ouvert sans compte : la vitrine dit « rejoins » le cabinet, pas les trois étapes d'une entreprise.
    const vierge = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    await vierge.goto(lien);
    await expect.poll(async () => (await vierge.locator('body').innerText()).replace(/\s+/g, ' '), { timeout: 20_000 }).toMatch(/Rejoins Cabinet Ennour .* t'a invité dans son équipe/i);
    expect((await vierge.locator('body').innerText()).replace(/\s+/g, ' ')).not.toMatch(/trois étapes|ton entreprise|ton activité/i);
    await vierge.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-0-invitation.png') });
    await vierge.close();

    // ── La personne ouvre le lien, connectée avec cette adresse : elle entre dans le cabinet ──────
    await api('POST', '/inscription', undefined, { email: adresse, nom: 'Amine', motDePasse: 'Un-bon-mot-de-passe' });
    const amine = String((await api('POST', '/connexion', undefined, { email: adresse, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', amine, { methode: 'application' });
    const a = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    a.on('pageerror', (e) => erreurs.push(e.message));
    await a.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, amine);
    await a.goto(lien);
    await a.waitForURL(new RegExp(`/v10/cabinet/\\?c=${cabinet}`), { timeout: 20_000 });
    await expect.poll(async () => (await equipe()).membres.map((m) => [m.nom, m.roles])).toEqual([['Amine', ['revision']], ['associe', ['supervision']]]);
    const utilAmine = String((await equipe()).membres.find((m) => m.nom === 'Amine')?.utilisateur);
    // (1.390.288, essai A) Les réglages du cabinet se lisent sans se modifier quand on n'est pas associé : le refus d'abord.
    await a.evaluate(() => { location.hash = '#/reglages'; });
    await a.locator('#set-tabs [data-tab="cabinet"]').click({ timeout: 15_000 });
    await expect.poll(async () => (await a.locator('#set-lecture-cabinet').innerText().catch(() => '')).replace(/\s+/g, ' ').trim(), { timeout: 15_000 })
      .toBe('Ces réglages sont ceux du cabinet : tu les lis, seule la supervision les change. Ton compte et tes appareils, eux, sont à toi (onglet « Ton compte »).');
    expect(await a.locator('#c-name').isDisabled()).toBe(true);
    expect(await a.locator('#c-save').isDisabled()).toBe(true);
    await a.locator('#set-tabs [data-tab="compta"]').click();
    await expect.poll(() => a.locator('#set-lecture-compta').count()).toBe(1);
    expect(await a.locator('section[data-pane="compta"] :is([data-enreg], [data-touche-reset], input, select):not([disabled])').count()).toBe(0);
    await a.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-reglages-lecture.png') });

    // ── Un rôle posé dans la fiche du dossier le lui confie (l'état du cabinet se relit à l'ouverture) ─
    // (1.390.399) Les questions des clients sont retenues : la page se redessine quand elles arrivent, et le rôle choisi
    // avant doit tenir (sur une machine lente, il revenait à « pas confié » entre le choix et « Enregistrer »).
    let lire = () => {};
    const vanne = new Promise<void>((r) => { lire = r; });
    const lentes = /\/v1\/cabinets\/[^/]+\/questions/;
    await p.route(lentes, async (r) => { await vanne; await r.continue(); });
    await aller(`#/dossier/${cafe}/suivi`);
    await p.reload();
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await expect.poll(async () => {
      if (!await p.locator(`#d-droits .dr-role[data-collab="${utilAmine}"]`).count()) await p.getByRole('tab', { name: 'Suivi' }).first().click({ timeout: 2_000 }).catch(() => {});
      return p.locator(`#d-droits .dr-role[data-collab="${utilAmine}"]`).count();
    }, { timeout: 30_000 }).toBe(1);
    expect(await p.locator('#d-droits').innerText()).toMatch(/Ce dossier n'est confié à personne\s:\sseule la supervision y travaille\./);
    const roleAmine = p.locator(`#d-droits .dr-role[data-collab="${utilAmine}"]`);
    await roleAmine.selectOption('validation');
    await p.evaluate(() => { document.querySelector('#d-droits')?.setAttribute('data-avant-les-questions', 'oui'); });
    lire();
    await expect.poll(() => p.locator('#d-droits:not([data-avant-les-questions])').count(), { timeout: 15_000 }).toBe(1);
    await expect.poll(() => roleAmine.inputValue()).toBe('validation');
    expect(await p.locator('#dr-save').getAttribute('class')).toContain('btn-primary');
    await p.unroute(lentes);
    await p.locator('#dr-save').click();
    await expect.poll(async () => (await equipe()).affectations.map((x) => [x.entreprise, x.role])).toEqual([[cafe, 'revision']]);
    expect(((await api('GET', `/cabinets/${cabinet}/portefeuille`, amine)).corps.dossiers as { entreprise: string }[]).map((d) => d.entreprise)).toEqual([cafe]);

    // ── (1.390.383) Le suiveur d'un dossier est qui le tient, même quand l'associé y a aussi un rôle : avant, « validation »
    // passait derrière lui, et le dossier se disait suivi par l'associé.
    const utilAssocie = String((await equipe()).membres.find((m) => m.nom === 'associe')?.utilisateur);
    const poser = async (role: string) => {
      // Le tableau se redessine une fois l'enregistrement d'avant revenu : on choisit, et on vérifie que le choix tient.
      const choix = p.locator(`#d-droits .dr-role[data-collab="${utilAssocie}"]`);
      await expect.poll(async () => { await choix.selectOption(role); await p.waitForTimeout(400); return choix.inputValue(); }, { timeout: 15_000 }).toBe(role);
      await p.locator('#dr-save').click();
      await expect.poll(async () => (await equipe()).affectations.length).toBe(role ? 2 : 1);
    };
    await poser('supervision');
    await aller('#/dossiers');
    await expect.poll(() => p.locator('#page-tb tr[data-id] .cd-p').first().getAttribute('title'), { timeout: 15_000 }).toBe('Amine');
    await aller(`#/dossier/${cafe}/suivi`);
    await p.locator(`#d-droits .dr-role[data-collab="${utilAssocie}"]`).waitFor({ timeout: 15_000 });
    await poser('');

    // ── Elle n'est pas associée : la page des dossiers ne lui propose pas d'en ajouter (1.169.0 : la maquette ; avant, le
    // bouton s'y trouvait et le refus venait avant la saisie, 1.87.5). Ses dossiers, eux, s'y lisent.
    await a.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossiers`);
    await a.locator('#page-tb tr[data-id]').first().waitFor({ timeout: 15_000 });
    expect(await a.locator('#new-d').count()).toBe(0);
    // L'associé, lui, ouvre la fiche.
    await aller('#/dossiers');
    await p.locator('#new-d').click();
    await expect.poll(() => fenetre.locator('h2').innerText().catch(() => ''), { timeout: 15_000 }).toBe('Ajouter un client');
    await fenetre.locator('#no').click();

    // ── Son rôle se change ; retirée, elle n'ouvre plus le cabinet ─────────────────────────────────
    await aller('#/reglages');
    await ouvrir('#set-tabs [data-tab="cabinet"], #set-tabs button:has-text("Mon cabinet")', '#eq-add');
    await menu(`EQ:${utilAmine}`, 'Changer son rôle');
    // (1.390.383) La fenêtre dit avant que le rôle vaut aussi sur le dossier confié ; le message le redit, et le dossier suit.
    expect((await fenetre.locator('#eq-suit').innerText()).trim()).toBe('Le nouveau rôle vaut tout de suite, sur son dossier confié aussi.');
    await fenetre.locator('#eq-role').selectOption('saisie');
    await fenetre.locator('#eq-ok').click();
    await expect.poll(toast).toBe('Rôle enregistré, au cabinet et sur son dossier confié.');
    expect((await equipe() as unknown as { affectations: { role: string }[] }).affectations.map((a) => a.role)).toEqual(['saisie']);
    await expect.poll(async () => (await equipe()).membres.find((m) => m.nom === 'Amine')?.roles).toEqual(['saisie']);
    await menu(`EQ:${utilAmine}`, 'Retirer du cabinet');
    // (1.390.28, issue 6 CAB-19) La question et le message disent la personne par son nom, sans lui choisir un genre.
    const question = (await fenetre.innerText()).replace(/\s+/g, ' ');
    expect(question).toContain('Amine n\'ouvrira plus le cabinet');
    expect(question).not.toMatch(/qu'il a validées|Il n'ouvrira/);
    await fenetre.getByRole('button', { name: 'Retirer', exact: true }).click();
    await expect.poll(toast).toMatch(/Amine ne fait plus partie du cabinet\./);
    expect((await equipe()).membres.map((m) => m.nom)).toEqual(['associe']);
    expect((await api('GET', '/cabinets', amine)).corps.cabinets).toEqual([]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-2-retire.png') });
    expect(erreurs).toEqual([]);
  }, 240_000);

  // (1.390.385, essai du cabinet, N3) Anis saisit et fait la paie : la case s'ajoute à son rôle, décochée au départ.
  it('« Fait aussi la paie » : décochée au départ, cochée elle ouvre les salaires de ses dossiers, sans lui donner la validation', async () => {
    const associe = await personne('Nejla');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const cafe = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Café des Arts' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${cafe}/compta/exercices`, associe, { annee: 2026, ouverture: [] })).statut).toBe(201);
    expect((await api('POST', `/entreprises/${cafe}/paie/dossier`, associe, { changements: [{ collection: 'employees', cle: 's1', rang: null, revision: null,
      contenu: LATIFA }] })).statut).toBe(200);
    const page = async (jeton: string) => {
      const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
      p.on('pageerror', (e) => erreurs.push(e.message));
      await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, jeton);
      return p;
    };
    const plusTard = async (p: import('playwright-core').Page) => { for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click(); };
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    const erreurs: string[] = [];
    const p = await page(associe);
    const reglages = async () => {
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/reglages`);
      await p.reload();
      await p.locator('#view h1').first().waitFor({ timeout: 20_000 });
      await plusTard(p);
      await p.locator('#set-tabs [data-tab="cabinet"], #set-tabs button:has-text("Mon cabinet")').first().click();
      await p.locator('#eq-add').waitFor({ timeout: 15_000 });
    };
    const fenetre = p.locator('#modal-root .modal').last();

    // Inviter : la case est là, décochée, et dit ce qu'elle ouvre. « Supervision » la coche et la ferme ; revenir la rend décochée.
    await reglages();
    await p.locator('#eq-add').click();
    const adresse = `anis-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await fenetre.locator('#eq-email').fill(adresse);
    const paie = fenetre.locator('#eq-paie');
    expect([await paie.isChecked(), await paie.isEnabled()]).toEqual([false, true]);
    expect(net(await fenetre.locator('#eq-paie-dit').innerText())).toBe('Les salaires s\'ouvrent sur les dossiers confiés, quand le client a confié sa paie au cabinet.');
    await fenetre.locator('#eq-role').selectOption('supervision');
    expect([await paie.isChecked(), await paie.isEnabled()]).toEqual([true, false]);
    await fenetre.locator('#eq-role').selectOption('saisie');
    expect([await paie.isChecked(), await paie.isEnabled()]).toEqual([false, true]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-4-paie.png') });
    await fenetre.locator('#eq-ok').click();
    await p.locator('#eq-lien').waitFor({ timeout: 15_000 });
    const jetonInvite = new URL(await p.locator('#eq-lien').inputValue()).searchParams.get('invitation');
    await api('POST', '/inscription', undefined, { email: adresse, nom: 'Anis', motDePasse: 'Un-bon-mot-de-passe' });
    const anis = String((await api('POST', '/connexion', undefined, { email: adresse, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', anis, { methode: 'application' });
    expect((await api('POST', '/invitations/accepter', anis, { jeton: jetonInvite })).statut).toBe(200);
    const membre = (await api('GET', `/cabinets/${cabinet}/equipe`, associe)).corps.membres as { membre: string; utilisateur: string; nom: string; paie: boolean }[];
    const lui = membre.find((m) => m.nom === 'Anis');
    expect(lui?.paie).toBe(false);
    const mandat = ((await api('GET', `/cabinets/${cabinet}/portefeuille`, associe)).corps.dossiers as { entreprise: string; mandat: string }[]).find((d) => d.entreprise === cafe)?.mandat;
    expect((await api('PUT', `/cabinets/${cabinet}/mandats/${mandat}/affectations/${lui?.membre}`, associe, { role: 'saisie' })).statut).toBe(200);

    // Anis, sans la case : la page Paie dit qu'elle est fermée, et la porte exacte pour l'ouvrir.
    const a = await page(anis);
    const saPaie = async () => { await a.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${cafe}/comptabilite/paie/2026`); await a.reload(); await a.locator('#view h1').first().waitFor({ timeout: 20_000 }); await plusTard(a); };
    await saPaie();
    await expect.poll(() => a.locator('#pa-refus-role').innerText().then(net).catch(() => ''), { timeout: 20_000 }).toMatch(/La supervision du cabinet te l'ouvre dans Le cabinet › L'équipe : « Changer son rôle », la case « Fait aussi la paie »\. Recharge ensuite cette page\.$/);

    // Nejla coche la case, sans toucher au rôle : la liste et la trace le disent.
    await reglages();
    await expect.poll(() => p.locator('#eq-panel').innerText().then(net)).toMatch(/Anis Saisie — Écrit au brouillard, importe, rapproche\. Ne valide pas\. Ne voit pas la paie\./);
    await p.locator(`[data-rowmenu="EQ:${lui?.utilisateur}"]`).click();
    await p.getByRole('menuitem').filter({ hasText: 'Changer son rôle' }).click();
    await fenetre.locator('#eq-paie').check();
    await fenetre.locator('#eq-ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toBe('Anis fait aussi la paie.');
    await expect.poll(() => p.locator('#eq-panel').innerText().then(net)).toMatch(/Anis Saisie \+ la paie — Écrit au brouillard/);
    expect(net(await p.locator('#eq-trace tr').first().innerText())).toMatch(/Nejla a donné la paie à Anis, en plus de son rôle\.$/);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-5-liste.png') });

    // Anis recharge : le salarié est là. Il saisit toujours, il ne valide toujours pas.
    await saPaie();
    await expect.poll(() => a.locator('#pa-mois').count(), { timeout: 20_000 }).toBe(1);
    expect(await a.locator('#pa-refus-role').count()).toBe(0);
    await a.locator('.pa-so [data-pa-vue="salaries"]').click();
    await expect.poll(() => a.locator('#view').innerText().then(net), { timeout: 15_000 }).toContain('Latifa Ayari');
    const e = await api('POST', `/entreprises/${cafe}/compta/ecritures`, anis, { date: '2026-01-15', journal: 'OD', piece: 'OD-1', libelle: 'Honoraires', lignes: [{ compte: '6226', debit: '10,250' }, { compte: '401', credit: '10,250' }] });
    expect(e.statut).toBe(201);
    expect((await api('POST', `/entreprises/${cafe}/compta/ecritures/valider`, anis, { ids: [e.corps.id] })).statut).toBe(403);
    // Son bulletin de janvier passé au brouillard, la Paie ne lui offre pas un bouton qui refuserait : elle dit qui valide.
    const saisie = { gross: 540, workedDays: 26, absentDays: 0, bonuses: [], deductions: [] };
    const bulletin = await api('POST', `/entreprises/${cafe}/paie/dossier`, anis, { changements: [{ collection: 'payslips', cle: 'p1', rang: null, revision: null,
      contenu: enc({ id: 'p1', employeeId: 's1', year: 2026, month: 1, ...saisie, computed: compta.computePayslip(LATIFA, saisie, compta.baremesPaie({})), paidDate: '', accountId: '', method: 'especes', reference: '', issuedAt: '2026-01-31', valideLe: '2026-01-31' }) }] });
    expect(bulletin.statut, JSON.stringify(bulletin.corps)).toBe(200);
    await saPaie();
    await a.locator('#pa-mois').selectOption('1');
    await expect.poll(() => a.locator('#pa-qui-valide').first().innerText().then(net).catch(() => ''), { timeout: 15_000 }).toBe('Nejla la valide.');
    expect(await a.locator('#pa-valider').count()).toBe(0);
    await a.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-6-paie-anis.png') });
    expect(erreurs).toEqual([]);
  }, 180_000);

  it('la visite « Travailler à plusieurs » invite par l\'adresse et se joue jusqu\'au bout', async () => {
    const associe = await personne('associe');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/guide`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    await p.waitForTimeout(800);
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const visite = p.locator('li.g-ligne, .g-carte').filter({ hasText: 'Travailler à plusieurs' });
    await expect.poll(() => visite.count()).toBe(1);
    expect(await visite.innerText()).toMatch(/Inviter une personne par son adresse/);
    await visite.locator('button[data-visite="equipe"]').click();
    const bulle = p.locator('#visite-bulle');
    await expect.poll(() => bulle.innerText()).toMatch(/Chacun entre avec son propre compte/);
    await bulle.getByRole('button', { name: 'Suivant' }).click();
    await expect.poll(() => bulle.innerText()).toMatch(/Inviter quelqu'un/);
    await p.waitForTimeout(1_000);
    await p.locator('#eq-add').click();
    await expect.poll(() => bulle.innerText()).toMatch(/Son adresse/);
    const adresse = `amine-${Date.now()}@exemple.tn`;
    await p.locator('#modal-root #eq-email').fill(adresse);
    await bulle.getByRole('button', { name: 'Suivant' }).click();
    await expect.poll(() => bulle.innerText()).toMatch(/Son rôle/);
    await bulle.getByRole('button', { name: 'Suivant' }).click();
    await expect.poll(() => bulle.innerText()).toMatch(/Inviter/);
    await p.waitForTimeout(1_000);
    await p.locator('#modal-root #eq-ok').click();
    await expect.poll(() => bulle.innerText()).toMatch(/Le lien à transmettre/);
    expect(await bulle.innerText()).toMatch(/Si la fenêtre dit «\sL.invitation est partie\s»/);
    await p.waitForTimeout(1_000);
    await p.locator('#modal-root [data-close]').click();
    await expect.poll(() => bulle.innerText()).toMatch(/Ton invitation est prête/);
    const eq = (await api('GET', `/cabinets/${cabinet}/equipe`, associe)).corps as { invitations: { email: string }[] };
    expect(eq.invitations.map((i) => i.email)).toEqual([adresse]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-equipe-3-visite.png') });
    expect(erreurs).toEqual([]);
  }, 180_000);
});
