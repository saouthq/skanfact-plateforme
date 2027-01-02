// Les guides d'écritures et le journal retenu, à la souris (brique 50 ; docs/cabinet.md, C40). Les
// écrans sont ceux du Cabinet v10 (Réglages → Comptabilité → Guides d'écritures ; la grille de saisie).
// Ce que le parcours vérifie, écran ET serveur :
//   - un guide se crée dans son formulaire et se garde au serveur (un taux en texte décimal) ; il se
//     relit après rechargement ;
//   - dans la grille, il préremplit la pièce depuis un montant, et l'écriture enregistrée au serveur
//     porte exactement les lignes de l'écran (deux chemins, un chiffre) ;
//   - le journal choisi dans la grille est retenu pour ce dossier ;
//   - le guide se modifie, puis se supprime après confirmation.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');

describe('les guides d\'écritures, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-cab-guides-'));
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

  type Guide = { id: string; nom: string; journal: string; lignes: { compte: string; sens: string; montant: string; taux: string; base: boolean; solde: boolean; base2?: true }[] };
  type Ligne = { compte: string; debit: string; credit: string };

  it('créer un guide, s\'en servir dans la saisie, retenir le journal, modifier puis supprimer le guide', async () => {
    const associe = await personne('Karim');
    const cabinet = String((await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps.id);
    const garage = String((await api('POST', `/cabinets/${cabinet}/dossiers`, associe, { raisonSociale: 'Garage du Port' })).corps.entreprise);
    expect((await api('POST', `/entreprises/${garage}/compta/exercices`, associe, { annee: 2026, ouverture: [] })).statut).toBe(201);
    const guides = async () => ((await api('GET', `/cabinets/${cabinet}/reglages`, associe)).corps.contenu as { guides?: Guide[] }).guides ?? [];

    const erreurs: string[] = [];
    const p = await (await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR' })).newPage();
    p.on('pageerror', (e) => erreurs.push(e.message + ' ' + (e.stack ?? '').split('\n').slice(0, 3).join(' / ')));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    const aller = async (h: string) => {
      await p.goto('about:blank');
      await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}${h}`);
      await p.locator('#view h1').first().waitFor({ timeout: 15_000 });
      await p.waitForTimeout(800);
      for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
    };
    const toast = () => p.locator('#toast').innerText();
    const fenetre = p.locator('#modal-root .modal').last();
    const ouvrir = async (bouton: string, dedans: string) => expect.poll(async () => {
      if (!await p.locator(dedans).isVisible()) await p.locator(bouton).first().click({ timeout: 2_000 }).catch(() => {});
      return p.locator(dedans).isVisible();
    }, { timeout: 30_000 }).toBe(true);

    // ── (1.386.0, issue 11 constat 20) Depuis la saisie d'un dossier, « Écrire un premier guide… » mène aux Réglages
    // et garde le chemin du retour (on quittait le dossier sans moyen d'y revenir) ; ailleurs, le retour s'oublie. ──
    await aller(`#/dossier/${garage}/comptabilite/saisie/2026`);
    if (await p.locator('#sx-abos[aria-expanded="false"]').count()) await p.locator('#sx-abos').click();
    await p.locator('#ab-guides').click();
    await expect.poll(() => p.locator('#set-retour').innerText().catch(() => ''), { timeout: 15_000 }).toBe('← Revenir à la saisie de Garage du Port');
    await expect.poll(() => p.locator('#sr-guide-new').isVisible()).toBe(true);
    await p.locator('#set-retour').click();
    await expect.poll(() => p.url()).toContain(`#/dossier/${garage}/comptabilite/saisie/2026`);
    await p.locator('#ab-guides').waitFor({ timeout: 15_000 });
    // (1.386.9, issue 11, CABSAISIE-20) Le « ⋯ » de la Saisie ouvre d'abord SES outils, puis les gestes du dossier.
    await p.locator('.cp-menu').click();
    await expect.poll(async () => (await p.getByRole('menuitem').allInnerTexts()).map((t) => t.split('\n')[0]).slice(0, 4), { timeout: 10_000 })
      .toEqual(['Écritures qui reviennent', 'Les guides d\'écritures', 'Les touches de la grille', 'Modifier la fiche']);
    await p.getByRole('menuitem').filter({ hasText: 'Les touches de la grille' }).click();
    await expect.poll(() => p.locator('#set-retour').innerText().catch(() => ''), { timeout: 15_000 }).toBe('← Revenir à la saisie de Garage du Port');
    await p.locator('#set-retour').click();
    await p.locator('#ab-guides').waitFor({ timeout: 15_000 });
    await p.evaluate(() => { location.hash = '#/reglages'; });
    await p.locator('#set-tabs').waitFor({ timeout: 15_000 });
    expect(await p.locator('#set-retour').count()).toBe(0);

    // ── Un guide : le loyer (la base), sa TVA à 19 %, le fournisseur au solde ─────────────────────
    await aller('#/reglages');
    await ouvrir('#set-tabs [data-tab="compta"]', '#sr-guide-new');
    await ouvrir('#sr-guide-new', '#g-nom');
    await fenetre.locator('#g-nom').fill('Loyer du garage');
    await fenetre.locator('#g-journal').selectOption('OD');
    await fenetre.locator('#g-add').click();
    const ligneG = (i: number) => fenetre.locator(`#g-lignes tr[data-i="${i}"]`);
    await ligneG(0).locator('[data-k="compte"]').fill('6132');
    await ligneG(0).locator('[data-k="libelle"]').fill('Loyer');
    await ligneG(1).locator('[data-k="compte"]').fill('401');
    await ligneG(2).locator('[data-k="compte"]').fill('4366');
    await ligneG(2).locator('[data-k="taux"]').fill('19');
    await ligneG(2).locator('[data-k="taux"]').dispatchEvent('change');
    // (1.390.425, constat 147) La case « Compte » ne montrait que trois chiffres sur six, celle du taux coupait les siens et la
    // croix sortait de la fenêtre. On mesure avec six chiffres et un taux à deux décimales, puis on remet la ligne.
    const tient = async (largeur: number) => {
      await p.setViewportSize({ width: largeur, height: 900 });
      await ligneG(2).locator('[data-k="compte"]').fill('436620');
      await ligneG(2).locator('[data-k="taux"]').fill('19,25');
      await ligneG(2).locator('[data-k="montant"]').fill('12 500,000');
      const vu = await fenetre.evaluate((m) => {
        const coupe = (x: Element) => x.scrollWidth > x.clientWidth + 1;
        const cadre = m.getBoundingClientRect(); const croix = m.querySelector('#g-lignes tr[data-i="2"] [data-sup]')?.getBoundingClientRect();
        const lib = m.querySelector('#g-lignes tr[data-i="2"] [data-k="libelle"]')?.getBoundingClientRect(); const cases = [...m.querySelectorAll('#g-lignes tr[data-i="2"] .check')];
        return { libelle: Math.round(lib?.width ?? 0), casesPresDuMot: cases.length === 3 && cases.every((c) => { const i = c.querySelector('input')?.getBoundingClientRect(); return !!i && i.width < 30; }), coupes: [...m.querySelectorAll('#g-lignes tr[data-i="2"] input:not([type=checkbox])')].filter(coupe).map((x) => (x as HTMLElement).dataset.k),
          croixDedans: !!croix && croix.right <= cadre.right && croix.left >= cadre.left, page: document.documentElement.scrollWidth <= document.documentElement.clientWidth };
      });
      await p.screenshot({ path: path.join(PHOTOS, `cabinet-guides-largeur-${largeur}.png`) });
      return vu;
    };
    const { libelle: grand, ...ecran } = await tient(1440);
    expect(ecran).toEqual({ casesPresDuMot: true, coupes: [], croixDedans: true, page: true });
    expect(grand).toBeGreaterThan(200);
    const { libelle: moyen, ...petit } = await tient(1100);
    expect(petit).toEqual({ casesPresDuMot: true, coupes: [], croixDedans: true, page: true });
    expect(moyen).toBeGreaterThan(120);
    // Au téléphone, une carte par ligne : le libellé y prend la largeur, chaque case reste contre son mot.
    const { libelle: telephone, ...carte } = await tient(390);
    expect(carte).toMatchObject({ casesPresDuMot: true, coupes: [], page: true });
    expect(telephone).toBeGreaterThan(250);
    await p.setViewportSize({ width: 1440, height: 900 });
    await ligneG(2).locator('[data-k="compte"]').fill('4366');
    await ligneG(2).locator('[data-k="montant"]').fill('');
    await ligneG(2).locator('[data-k="taux"]').fill('19');
    await ligneG(2).locator('[data-k="taux"]').dispatchEvent('change');
    await fenetre.locator('#ok').click();
    await expect.poll(toast).toBe('Guide créé.');
    await expect.poll(async () => (await guides()).map((g) => [g.nom, g.journal, g.lignes.map((l) => [l.compte, l.sens, l.montant, l.taux, l.base, l.solde])])).toEqual([
      ['Loyer du garage', 'OD', [['6132', 'debit', '', '', true, false], ['401', 'credit', '', '', false, true], ['4366', 'debit', '', '19', false, false]]]]);
    // Rouvert, il est là.
    await aller('#/reglages');
    await ouvrir('#set-tabs [data-tab="compta"]', '#sr-guides');
    await expect.poll(() => p.locator('#sr-guides').innerText()).toMatch(/Loyer du garage\s+OD\s+3\s+6132 · 401 · 4366/);

    // ── Dans la grille : le guide préremplit la pièce ; le serveur tient les mêmes lignes ───────────
    await aller(`#/dossier/${garage}/comptabilite/saisie/2026`);
    // (1.386.2, issue 11 constat 13) Le guide choisi AVANT le montant attend son montant : rien ne s'applique pour zéro,
    // le curseur va dans la case du montant, et Entrée l'applique (le montant tapé partait dans le libellé).
    await p.locator('#sa-guide').selectOption({ label: 'Loyer du garage' });
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sa-guide-montant');
    expect(await p.locator('#sa-guide-montant').getAttribute('placeholder')).toBe('Montant, puis Entrée');
    expect(await p.locator('#sa-lignes tr').count()).toBeLessThanOrEqual(2);
    await p.keyboard.type('1000,250');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#sa-lignes tr[data-i="0"] input[data-k="compte"]').inputValue()).toBe('6132');
    const lignesEcran = await p.locator('#sa-lignes tr[data-i]').evaluateAll((trs) => trs.map((tr) => ({
      compte: (tr.querySelector('input[data-k="compte"]') as HTMLInputElement).value,
      debit: (tr.querySelector('input[data-k="debit"]') as HTMLInputElement).value,
      credit: (tr.querySelector('input[data-k="credit"]') as HTMLInputElement).value,
    })).filter((l) => l.compte));
    expect(lignesEcran.map((l) => l.compte)).toEqual(['6132', '401', '4366']);
    expect(lignesEcran[0]?.debit.replace(/\s/g, '')).toBe('1000,250');
    await p.locator('#sa-date').fill('31/03/2026');
    await p.locator('#sa-piece').fill('LOY-3');
    await p.locator('#sa-libelle').fill('Loyer de mars');
    await p.locator('#sa-ok').click();
    const ecrituresDu = async () => ((await api('GET', `/entreprises/${garage}/compta/ecritures?limite=50`, associe)).corps.ecritures as { piece: string; journal: string; lignes: Ligne[] }[]);
    await expect.poll(async () => (await ecrituresDu()).length, { timeout: 10_000 }).toBe(1);
    const [e] = await ecrituresDu();
    expect([e?.piece, e?.journal]).toEqual(['LOY-3', 'OD']);
    const millimes = (s: string) => s ? s.replace(/\s/g, '').replace(',', '.') : '0.000';
    expect(e?.lignes.map((l) => [l.compte, l.debit, l.credit])).toEqual(lignesEcran.map((l) => [l.compte, millimes(l.debit), millimes(l.credit)]));
    expect(e?.lignes.find((l) => l.compte === '4366')?.debit).toMatch(/^190\.04[78]$/);

    // ── Le journal choisi dans la grille est retenu pour ce dossier ─────────────────────────────
    // (1.116.0) Attendu jusqu'à 15 s : une seconde (le délai par défaut) ne suffisait pas sur une machine lente.
    await p.locator('#sa-journal').selectOption('AC');
    const fiche = async () => ((await api('GET', `/cabinets/${cabinet}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: { dernierJournal?: string } }[]).find((f) => f.entreprise === garage)?.contenu;
    await expect.poll(async () => (await fiche())?.dernierJournal, { timeout: 15_000 }).toBe('AC');
    // Un second choix, sans recharger : il s'écrit sur la fiche que le premier a laissée.
    // (1.350.0, rouge GitHub de la 1.348.0, une machine sur quatre) Des choix qui se suivent sans attendre — les flèches
    // du clavier sur la liste — s'écrivent l'un après l'autre : le dernier partait sur la révision d'avant, était
    // refusé, et la fiche gardait un choix périmé. Trois de suite ici : sans la file, c'est le premier qui reste.
    // Dans le même instant, pour que le test ne dépende pas de la vitesse de la machine (ici, chaque choix avait le temps
    // de s'écrire avant le suivant, et le défaut remis ne faisait rien tomber).
    // (1.352.0, rouge GitHub de la 1.350.0) « Le dernier reste » ne suffit pas à le voir : partis ensemble sur la même
    // révision, les trois choix arrivent au serveur dans un ordre que la machine décide — quand le dernier arrive le
    // premier, c'est lui qui passe, et le défaut ne se voit pas. Ce qui ne dépend d'aucune machine, c'est le REFUS : sans
    // la file, deux des trois écritures de la fiche sont refusées. On les compte.
    const refusFiche: number[] = [];
    const surReponse = (r: import('playwright-core').Response) => { if (r.request().method() === 'PUT' && r.url().includes('/fiches/') && r.status() >= 400) refusFiche.push(r.status()); };
    p.on('response', surReponse);
    await p.locator('#sa-journal').evaluate((s) => {
      for (const v of ['VT', 'OD', 'BQ']) { (s as HTMLSelectElement).value = v; s.dispatchEvent(new Event('change', { bubbles: true })); }
    });
    await expect.poll(async () => (await fiche())?.dernierJournal, { timeout: 15_000 }).toBe('BQ');
    await p.waitForLoadState('networkidle');
    p.off('response', surReponse);
    expect(refusFiche).toEqual([]);
    await aller(`#/dossier/${garage}/comptabilite/saisie/2026`);
    // (rouge GitHub de 1.277.0, une machine sur quatre, jamais ici : « AC ») La page rouverte a le temps de lire sa fiche ;
    // si elle ne le fait pas, le test dit ce que la page montre et ce que le serveur garde.
    await expect.poll(() => p.locator('#sa-journal').inputValue(), { timeout: 10_000 }).toBe('BQ')
      .catch(async (e: unknown) => { throw new Error(`${String(e)} — le serveur garde « ${String((await fiche())?.dernierJournal)} »`); });

    // ── Le guide se modifie, puis se supprime après confirmation ─────────────────────────────────
    await aller('#/reglages');
    await ouvrir('#set-tabs [data-tab="compta"]', '#sr-guides');
    await expect.poll(async () => {
      if (!await p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).count()) await p.locator('[data-rowmenu^="G:"]').first().click({ timeout: 2_000 }).catch(() => {});
      return p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).count();
    }, { timeout: 30_000 }).toBe(1);
    await p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).click();
    await fenetre.locator('#g-nom').fill('Loyer du garage (mensuel)');
    await fenetre.locator('#ok').click();
    await expect.poll(toast).toBe('Guide modifié.');
    await expect.poll(async () => (await guides()).map((g) => g.nom)).toEqual(['Loyer du garage (mensuel)']);
    await expect.poll(async () => {
      if (!await p.locator('#g-sup').count()) {
        if (!await p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).count()) await p.locator('[data-rowmenu^="G:"]').first().click({ timeout: 2_000 }).catch(() => {});
        await p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).click({ timeout: 2_000 }).catch(() => {});
      }
      return p.locator('#g-sup').count();
    }, { timeout: 30_000 }).toBe(1);
    await p.locator('#g-sup').click();
    await p.locator('#modal-root .modal').last().getByRole('button', { name: 'Supprimer', exact: true }).click();
    await expect.poll(toast).toBe('Guide supprimé.');
    expect(await guides()).toEqual([]);

    // ── (1.390.285, essai B n° 100) Un Z de caisse : le total, puis la part carte ; le reste va en caisse ───────────
    const rg = await api('GET', `/cabinets/${cabinet}/reglages`, associe);
    const z = { id: 'g-z', nom: 'Z du soir 7 %', journal: 'VT', lignes: [
      { compte: '54', libelle: 'Espèces', sens: 'debit', montant: '', taux: '', base: false, solde: true },
      { compte: '531', libelle: 'Carte', sens: 'debit', montant: '', taux: '', base: false, solde: false, base2: true },
      { compte: '706', libelle: 'Ventes', sens: 'credit', montant: '', taux: '93.457944', base: false, solde: false },
      { compte: '4367', libelle: 'TVA 7 %', sens: 'credit', montant: '', taux: '6.542056', base: false, solde: false }] };
    expect((await api('PUT', `/cabinets/${cabinet}/reglages`, associe, { contenu: { ...(rg.corps.contenu as object), guides: [z] }, revision: rg.corps.revision })).statut).toBe(200);
    await p.reload();
    await aller(`#/dossier/${garage}/comptabilite/saisie/2026`);
    await p.locator('#sa-guide').selectOption({ label: 'Z du soir 7 %' });
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sa-guide-montant');
    await p.keyboard.type('107,000');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.evaluate(() => document.activeElement?.id)).toBe('sa-guide-montant2');
    expect(await p.locator('#sa-guide-montant2').getAttribute('placeholder')).toBe('Carte, puis Entrée');
    await p.keyboard.type('40,000');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('#sa-lignes tr[data-i="0"] input[data-k="compte"]').inputValue()).toBe('54');
    const lignesZ = await p.locator('#sa-lignes tr[data-i]').evaluateAll((trs) => trs.map((tr) => [
      (tr.querySelector('input[data-k="compte"]') as HTMLInputElement).value,
      (tr.querySelector('input[data-k="debit"]') as HTMLInputElement).value.replace(/\s/g, ''),
      (tr.querySelector('input[data-k="credit"]') as HTMLInputElement).value.replace(/\s/g, ''),
    ]).filter((l) => l[0]));
    expect(lignesZ).toEqual([['54', '67,000', ''], ['531', '40,000', ''], ['706', '', '100,000'], ['4367', '', '7,000']]);
    // Le guide repasse par les Réglages (« Modifier ce guide », Enregistrer) : son 2e montant reste au serveur.
    await aller('#/reglages');
    await ouvrir('#set-tabs [data-tab="compta"]', '#sr-guides');
    await expect.poll(async () => {
      if (!await p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).count()) await p.locator('[data-rowmenu^="G:"]').first().click({ timeout: 2_000 }).catch(() => {});
      return p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).count();
    }, { timeout: 30_000 }).toBe(1);
    await p.getByRole('menuitem').filter({ hasText: 'Modifier ce guide' }).click();
    expect(await fenetre.locator('tr[data-i="1"] input[data-k="base2"]').isChecked()).toBe(true);
    await fenetre.locator('#ok').click();
    await expect.poll(toast).toBe('Guide modifié.');
    expect((await guides())[0]?.lignes.map((l) => !!l.base2)).toEqual([false, true, false, false]);
    await p.screenshot({ path: path.join(PHOTOS, 'cabinet-guides.png') });
    expect(erreurs).toEqual([]);
  }, 240_000);
});
