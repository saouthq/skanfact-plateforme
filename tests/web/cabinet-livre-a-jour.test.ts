// Le livre d'un dossier se relit quand il a bougé (1.79.0 ; docs/recette.md, « 1.79.0 »), à la souris. Leïla regarde le
// livre-journal d'un client pendant que des mouvements y arrivent :
//   - en revenant sur la fenêtre, « Consulter » compte le nouveau brouillard sans recharger la page ;
//   - en passant à « Déclarer », l'en-tête du livre et la déclaration sont lus au même moment : un seul chiffre ;
//   - pendant une saisie, rien ne se redessine sous la main ;
//   - (1.80.0, 1.168.0) aux Échéances, une déclaration pas prête le dit avant d'être marquée déposée ; le client à réviser
//     y a sa ligne, et « Réviser » ouvre sa révision ;
//   - (1.82.0) l'en-tête du dossier dit le mois à valider, et l'efface une fois tout validé ;
//   - (1.102.0) la Paie se relit aussi : le salarié que le client vient de déclarer paraît en revenant sur la fenêtre.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('le livre d\'un dossier se relit quand il a bougé, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-livre-a-jour-'));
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
  const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
  const annee = aujourdhui.slice(0, 4);

  it('Consulter se relit en revenant sur la fenêtre, Déclarer dit le même chiffre que l\'en-tête, la saisie ne bouge pas', async () => {
    const personne = async (qui: string) => {
      const email = `${qui}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
      await api('POST', '/inscription', undefined, { email, nom: qui, motDePasse: 'Un-bon-mot-de-passe' });
      const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
      await api('POST', '/moi/code', jeton, { methode: 'application' });
      return jeton;
    };
    const leila = await personne('leila');
    const cab = await api('POST', '/cabinets', leila, { nom: 'Cabinet Ennour' });
    const cabinet = String(cab.corps.id);
    // Son client, sur SkanFact, lui a confié son dossier (le mandat accepté) : c'est lui qui vend et encaisse.
    const client = await personne('client');
    const ent = String((await api('POST', '/entreprises', client, { raisonSociale: 'Droguerie du Port' })).corps.id);
    await api('GET', `/entreprises/${ent}/dossier-v10`, client);
    const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, client, { codeCabinet: String(cab.corps.code), perimetre: ['comptabilite', 'declarations', 'paie'] })).corps.mandat);
    await api('POST', `/cabinets/${cabinet}/mandats/${mandat}/accepter`, leila);
    const frais = (id: string, montant: string) => ({ collection: 'movements', cle: id, rang: 0, revision: null,
      contenu: { id, date: aujourdhui, kind: 'banque', amount: { '~n': montant }, accountId: 'k-banque', method: 'virement', label: `Frais ${id}` } });
    const envoyer = async (changements: unknown[]) => expect((await api('POST', `/entreprises/${ent}/dossier-v10`, client, { changements })).statut).toBe(200);
    // Le solde de départ de la BIAT date d'avant les frais du mois dernier (étape 4) : un flux daté AVANT lui y serait déjà
    // compris, et ne s'écrirait pas à la banque (1.357.7).
    const ouverte = new Date(Date.parse(`${aujourdhui}T12:00:00Z`) - 60 * 86_400_000).toISOString().slice(0, 10);
    await envoyer([{ collection: 'accounts', cle: 'k-banque', rang: 0, revision: null,
      contenu: { id: 'k-banque', name: 'BIAT', kind: 'banque', bank: '', rib: '', opening: 0, openingDate: ouverte, isDefault: true, statementBalance: '', notes: '' } },
    frais('m1', '7.125')]);

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, leila);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/dossier/${ent}/comptabilite/journal/${annee}`);
    await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    const enTete = () => p.locator('#lv-brouillard').locator('xpath=..').innerText().then((t) => t.trim()).catch(() => '');
    await expect.poll(enTete, { timeout: 15_000 }).toBe('Compter 1 écriture en brouillard');

    // 1. Un mouvement arrive pendant que Leïla est ailleurs ; elle revient sur la fenêtre : le livre le compte.
    await envoyer([frais('m2', '3.5')]);
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(enTete, { timeout: 10_000 }).toBe('Compter 2 écritures en brouillard');

    // (1.100.0) Le livre-journal vide : « Voir le brouillard » arrive AU brouillard, sous la grille (il arrivait en haut de
    // la saisie, le brouillard hors de l'écran), et le curseur attend quand même dans « Pièce ». (1.215.0) Le brouillard est plus
    // court (lignes de la maquette) : la page ne défile plus assez pour le mettre dans la moitié haute ; il est à l'écran, son
    // titre et ses premières lignes lisibles.
    await p.locator('#lv-vers-saisie').click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toMatch(/comptabilite\/saisie\//);
    await expect.poll(() => p.evaluate(() => { const r = document.querySelector('#sa-brouillard')?.getBoundingClientRect(); return !!r && r.top >= 0 && r.top < innerHeight - 160; }), { timeout: 5_000 }).toBe(true);
    expect(await p.evaluate(() => document.activeElement?.id)).toBe('sa-piece');
    await p.locator('.seg button, button').filter({ hasText: /^Consulter$/ }).first().click();
    await p.locator('#lv-vers-saisie').waitFor({ timeout: 15_000 });

    // 2. Un autre arrive ; elle passe à « Déclarer » : l'en-tête et la déclaration du mois, lus au même moment.
    await envoyer([frais('m3', '1.75')]);
    await p.locator('.seg button, button').filter({ hasText: /^Déclarer et clôturer$/ }).first().click();
    const declaration = p.locator('#c-livres');
    await expect.poll(() => declaration.innerText(), { timeout: 15_000 }).toMatch(/3 pièces d[e'’][^.]* attendent encore au brouillard/);
    expect(await enTete()).toBe('Compter 3 écritures en brouillard');
    // (1.379.0, issue 6, CAB-1) L'avertissement se lit AU-DESSUS des étapes, aucune étape n'est en vert, et « Préparer »
    // demande d'abord : préparer quand même, aller voir le brouillard, ou renoncer.
    expect(await p.locator('#dc-brouillard-avant').evaluate((b) => !!b.nextElementSibling?.classList.contains('dc-etapes'))).toBe(true);
    expect(await p.locator('.dc-etapes .btn-primary').count()).toBe(0);
    expect(await p.locator('#dc-controles').count()).toBe(0);
    await p.locator('#dc-preparer').click();
    const question = p.locator('#modal-root .modal').last();
    await expect.poll(() => question.locator('h2').innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/a encore 3 pièces au brouillard$/);
    expect(await question.locator('.modal-actions button').allInnerTexts()).toEqual(['Annuler', 'Préparer quand même', 'Voir le brouillard']);
    await question.locator('#no').click();
    await expect.poll(() => p.locator('#modal-root .modal').count()).toBe(0);
    expect(await p.locator('#dc-preparer').innerText()).toBe('Préparer la déclaration');

    // 3. Dans la saisie, un mouvement qui arrive ne redessine rien sous la main (le contenu marqué reste le même).
    await p.locator('button').filter({ hasText: /^Saisir/ }).first().click();
    await expect.poll(() => p.evaluate(() => location.hash), { timeout: 15_000 }).toMatch(/comptabilite\/saisie\//);
    await p.waitForTimeout(800);
    // La saisie s'ouvre le curseur dans « Pièce » (1.87.7), et un champ tenu ne se redessine jamais : Leïla l'a quitté
    // (elle relit sa saisie), et c'est la saisie elle-même qui ne bouge pas.
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.evaluate(() => { const e = document.querySelector('#c-livres')?.firstElementChild as (Element & { marque?: number }) | null | undefined; if (e) e.marque = 1; });
    await envoyer([frais('m4', '2.25')]);
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await p.waitForTimeout(1500);
    expect(await p.evaluate(() => (document.querySelector('#c-livres')?.firstElementChild as (Element & { marque?: number }) | null)?.marque)).toBe(1);
    // (1.100.0) Une pièce venue de SkanFact ne se reprend pas dans la grille : ses comptes se lisent avant de la valider.
    // (revue du 23/12) D'un clic sur sa ligne, ou en tête de son menu : l'écriture entière, sans quitter la liste.
    const br = p.locator('tr.br-ligne').first();
    const piece = (await br.locator('td').nth(2).innerText()).trim();
    expect(piece).not.toBe('—');
    const adresse = await p.evaluate(() => location.hash);
    const lireFenetre = async () => {
      await expect.poll(() => p.locator('#ve-tete').innerText().catch(() => ''), { timeout: 10_000 }).toMatch(/au brouillard, sans numéro/);
      expect(await p.locator('#modal-root h2').innerText()).toContain(piece);
      expect(await p.locator('#ve-lignes tbody tr').count()).toBeGreaterThanOrEqual(2);
      expect((await p.locator('#ve-justif').innerText()).replace(/\s+/g, ' ')).toMatch(/le bouton « ⋯ » au bout de sa ligne\.$/);
      await p.keyboard.press('Escape');
      await expect.poll(() => p.locator('#ve-tete').count()).toBe(0);
      expect(await p.evaluate(() => location.hash)).toBe(adresse);
    };
    await br.locator('td').nth(3).click();
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-brouillard-ecriture.png') });
    await lireFenetre();
    await br.locator('[data-rowmenu]').click();
    await expect.poll(() => p.locator('.row-menu').last().innerText()).toMatch(/^Voir l'écriture entière\s[^\n]*\nValider cette écriture/);
    await p.locator('.row-menu').last().getByText('Voir l\'écriture entière', { exact: true }).click();
    await lireFenetre();
    // Au livre-journal, le même geste, sous le même nom.
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/journal/${annee}`);
    await p.locator('#lv-brouillard').waitFor({ timeout: 15_000 });
    if (!await p.locator('#lv-brouillard').isChecked()) await p.locator('#lv-brouillard').check();
    await p.locator('#lv-q').fill(piece);
    await expect.poll(() => p.locator('#c-livres').innerText()).toContain(piece);
    await p.locator('#c-livres').getByRole('button', { name: /Actions/ }).first().click();
    await expect.poll(() => p.locator('.row-menu').last().innerText()).toMatch(/^Voir l'écriture entière\s[^\n]*\nValider cette écriture/);
    await p.keyboard.press('Escape');

    // 3 bis. (1.102.0) À la Paie, le client déclare son premier salarié : en revenant sur la fenêtre, il paraît (Hatem lisait
    //    « Aucun salarié déclaré » jusqu'à recharger la page, recette du 21/10/2026).
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/paie/${annee}`);
    await expect.poll(() => p.locator('#c-livres').innerText(), { timeout: 15_000 }).toMatch(/Aucun salarié déclaré/);
    // Le livre déjà à jour de ses écritures (m4 attendait depuis la saisie) : seule la paie change ensuite.
    await p.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await p.waitForTimeout(1500);
    expect((await api('POST', `/entreprises/${ent}/paie/dossier`, client, { changements: [{ collection: 'employees', cle: 's1', rang: null, revision: null,
      contenu: { id: 's1', name: 'Salarié Revenu Sur La Fenêtre', grossSalary: 1250, hireDate: `${annee}-01-02`, contract: 'cdi', headOfFamily: false, children: 0, active: true, method: 'virement', iban: '' } }] })).statut).toBe(200);
    await p.evaluate(() => window.dispatchEvent(new Event('focus')));
    await expect.poll(() => p.locator('#c-livres').innerText(), { timeout: 10_000 }).toContain('Salarié Revenu Sur La Fenêtre');

    // 4. (1.80.0) Aux Échéances : sans mois terminé, le calendrier vide dit sa vraie raison ; une pièce du mois dernier au
    //    brouillard, et la TVA de ce mois-là est « à valider » : « Marquer déposée » le dit avant de pointer.
    await p.evaluate(() => { location.hash = '#/echeances'; });
    await expect.poll(() => p.locator('#view').innerText(), { timeout: 15_000 }).toMatch(/Droguerie du Port n'a encore rien à déclarer sur un mois terminé/);
    const premierDuMois = new Date(`${aujourdhui.slice(0, 7)}-01T12:00:00Z`);
    const moisDernier = new Date(premierDuMois.getTime() - 5 * 86_400_000).toISOString().slice(0, 10);
    await envoyer([{ ...frais('m5', '1.5'), contenu: { ...frais('m5', '1.5').contenu, date: moisDernier } }]);
    await p.reload();
    // (1.168.0) Les Échéances de la maquette : le dossier « à réviser » sur sa ligne, avec son geste ; marquer toute la
    // déclaration déposée dit d'abord pour qui elle n'est pas prête.
    const ligne = p.locator('#page-ech .ec-det .ec-r').filter({ hasText: 'Droguerie du Port' });
    await ligne.waitFor({ timeout: 15_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    expect(await ligne.innerText()).toMatch(/À réviser/);
    await p.getByRole('button', { name: 'Les gestes de la déclaration' }).click();
    await p.getByRole('menuitem', { name: /Marquer toute/ }).click();
    const fenetre = p.locator('#modal-root .modal').last();
    await expect.poll(() => fenetre.locator('h2').innerText()).toMatch(/^Marquer toute la .+ déposée \?$/);
    expect(await fenetre.innerText()).toMatch(/Elle n'est pas prête pour 1 dossier : Droguerie du Port est à réviser/);
    await fenetre.getByRole('button', { name: 'Marquer déposée quand même', exact: true }).click();
    await expect.poll(() => ligne.innerText()).toMatch(/Déposée/);
    await ligne.getByRole('button', { name: /Les autres gestes/ }).click();
    await p.getByRole('menuitem', { name: /Annuler « déposée »/ }).click();
    await expect.poll(() => ligne.innerText()).toMatch(/À réviser/);
    await ligne.getByRole('button', { name: /^Réviser / }).click();
    // « Réviser » ouvre la révision du dossier ; la saisie, où l'on valide le brouillard, est à côté.
    await expect.poll(() => p.evaluate(() => location.hash)).toContain(`#/dossier/${ent}/comptabilite/revision`);
    await p.evaluate((h) => { location.hash = h; }, `#/dossier/${ent}/comptabilite/saisie/${moisDernier.slice(0, 4)}`);

    // 5. (1.82.0) L'en-tête du dossier dit le mois à valider ; tout validé, la phrase s'efface sans recharger la page.
    const aValider = p.locator('#d-avalider');
    await expect.poll(() => aValider.isVisible(), { timeout: 15_000 }).toBe(true);
    expect(await aValider.innerText()).toMatch(/^\s*· 1 mois à valider$/);
    await p.locator('button').filter({ hasText: /^Valider (les \d+ écritures|la seule écriture) de BQ$/ }).first().click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: /^Valider (l'écriture|les \d+ écritures)$/ }).click();
    // (1.131.0) Tout entré : un message bref, plus de fenêtre à fermer.
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 15_000 }).toMatch(/validées? sous/);
    await expect.poll(() => aValider.isVisible(), { timeout: 15_000 }).toBe(false);
    expect(erreurs).toEqual([]);
  }, 180_000);
});
