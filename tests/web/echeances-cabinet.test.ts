// Les Échéances du Cabinet (maquette « Échéances », docs/maquettes/cabinet/echeances.html ; 1.168.0), à la souris. Ce que
// le parcours vérifie, le 29/10/2026 (la déclaration de septembre devait partir le 28) :
//   - la liste : la déclaration en retard d'abord, ouverte à droite avec chaque dossier, ce qui lui manque et son geste ;
//   - « Relancer » : le message prêt, les pièces attendues cochées, une date ; il part dans la conversation du client, et
//     chaque pièce attendue y devient une demande datée ;
//   - « Marquer déposée… » d'un dossier qui n'a rien de prêt : néant ou pièces reçues ailleurs, le choix d'abord ; la ligne
//     passe aux déposées, « Annuler « déposée » » la remet ;
//   - la vue Mois : le calendrier du mois ;
//   - des clients sans aucune écriture : la page quitte son squelette (« Aucune échéance à suivre ») ;
//   - au téléphone : la liste, puis la déclaration ouverte.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const LE_29 = new Date('2026-10-29T10:00:00+01:00');
// Le navigateur vit au 29/10 (les déclarations s'y lisent), le serveur au vrai jour : une pièce demandée « pour le » se date
// d'un jour à venir pour le serveur (il refuse une date passée), choisie dans le champ comme le ferait le comptable.
const AVENIR = new Date(Date.now() + 5 * 86400000).toISOString().slice(0, 10);

describe('les Échéances du Cabinet, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-echeances-'));
  beforeAll(async () => {
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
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
    const email = `${(nom.split(' ')[0] ?? '').normalize('NFD').replace(/[^a-z]/gi, '')}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    await api('POST', '/moi/code', jeton, { methode: 'application' });
    return jeton;
  };
  // Un cabinet, deux clients sur SkanFact, une écriture chacun.
  async function unCabinet(ecritures = true) {
    const associe = await personne('Leïla Jlassi');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Jlassi Conseil' })).corps as { id: string; code: string };
    const client = async (nom: string, gerant: string, jour: string) => {
      const j = await personne(gerant);
      const ent = String((await api('POST', '/entreprises', j, { raisonSociale: nom })).corps.id);
      const mandat = String((await api('POST', `/entreprises/${ent}/mandat`, j, { codeCabinet: cab.code })).corps.mandat);
      expect((await api('POST', `/cabinets/${cab.id}/mandats/${mandat}/accepter`, associe)).statut).toBe(200);
      // Une écriture : les livres ont commencé, les déclarations des mois suivants sont à suivre.
      if (ecritures) expect((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date: jour, journal: 'OD', piece: 'OD-1', libelle: 'Honoraires',
        lignes: [{ compte: '6226', debit: '100,000' }, { compte: '401', credit: '100,000' }] })).statut).toBe(201);
      return { j, ent };
    };
    // La librairie a commencé en août et n'a rien envoyé pour septembre ; la menuiserie a son septembre à réviser.
    return { associe, cab, librairie: await client('Librairie Ennour', 'Hela Ben Salah', '2026-08-14'), menuiserie: await client('Menuiserie Ben Ali', 'Karim Ben Ali', '2026-09-15') };
  }
  async function ouvrir(p: Page, cabinet: string) {
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cabinet}#/echeances`);
    await p.locator('#page-ech .ec-i').first().waitFor({ timeout: 25_000 });
    for (let i = 0; i < 3 && await p.getByRole('button', { name: 'Plus tard', exact: true }).count(); i++) await p.getByRole('button', { name: 'Plus tard', exact: true }).first().click();
  }

  it('au bureau : la déclaration en retard, relancer un client, marquer déposée sans rien de prêt, l\'annuler, la vue Mois', async () => {
    const { associe, cab, librairie, menuiserie } = await unCabinet();
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_29);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id);
    // La déclaration de septembre, en retard d'un jour, en tête et ouverte, avec ses deux dossiers et leur geste.
    const sept = p.locator('#page-ech .ec-i').filter({ hasText: 'Déclaration de septembre' });
    expect(await sept.innerText()).toMatch(/en retard de 1 jour/);
    expect(await p.locator('#page-ech .ec-i').first().innerText()).toMatch(/Déclaration de septembre/);
    const det = p.locator('#page-ech .ec-det');
    expect(await det.locator('h2').first().innerText()).toBe('Déclaration de septembre 2026');
    const ligne = (nom: string) => det.locator('.ec-r').filter({ hasText: nom });
    await expect.poll(() => det.locator('.ec-r').count()).toBe(2);
    expect(await ligne('Librairie Ennour').getByRole('button', { name: 'Relancer' }).count()).toBe(1);
    // (1.175.1) La pastille de la barre compte les DÉCLARATIONS en retard, comme la page : septembre et la CNSS (deux
    // dossiers chacune) et août (la librairie) font 3, pas 5 (un dossier × une déclaration, ce qu'elle comptait).
    const enRetard = await p.locator('#page-ech .ec-i').filter({ hasText: /en retard de/ }).count();
    expect(enRetard).toBe(3);
    expect(await p.locator('#nav-echeances').innerText()).toBe(String(enRetard));

    // Relancer : le message, les pièces attendues, une date. (1.184.0) La messagerie SkanFact d'abord. (1.193.0) « Écrire
    // plutôt dans la conversation » : elle s'ouvre, le message posé et ses pièces en demandes datées ; il part d'elle, et
    // l'on revient aux Échéances.
    await ligne('Librairie Ennour').getByRole('button', { name: 'Relancer' }).click();
    const fen = p.locator('#modal-root');
    await expect.poll(() => fen.locator('h2').innerText()).toBe('Relancer Librairie Ennour');
    expect(await fen.locator('#ec-msg').inputValue()).toMatch(/septembre/);
    expect(await fen.locator('[data-ec-att]:checked').count()).toBeGreaterThan(0);
    expect(await fen.locator('[data-ec-par]').allInnerTexts()).toEqual([expect.stringMatching(/^Messagerie SkanFact/), expect.stringMatching(/^WhatsApp/), expect.stringMatching(/^E-mail/), expect.stringMatching(/^Copier le texte/)]);
    expect(await fen.locator('#ok').innerText()).toBe('Envoyer dans sa conversation');
    await fen.getByRole('button', { name: 'Écrire plutôt dans la conversation' }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/messages/${librairie.ent}`);
    await expect.poll(() => p.locator('[data-msg-texte]').first().inputValue()).toMatch(/septembre/);
    const demandees = (await p.locator('[data-msg-demande-txt]').evaluateAll((l) => l.map((x) => (x as HTMLInputElement).value))).filter(Boolean);
    // Le client les lit : « Vos ventes… », jamais « Ses ventes… » (la phrase du cabinet sur son client).
    expect(demandees.length).toBeGreaterThan(0);
    for (const x of demandees) expect(x).toMatch(/^Vos /);
    for (const champ of await p.locator('[data-msg-demande-pour]').all()) if (await champ.isVisible()) await champ.fill(AVENIR);
    await p.locator('[data-msg-envoyer]').first().click();
    await expect.poll(async () => ((await api('GET', `/entreprises/${librairie.ent}/messages?cote=entreprise`, librairie.j)).corps as { attente: { demandes: number } }).attente.demandes).toBeGreaterThan(0);
    await p.getByRole('button', { name: /Revenir aux Échéances/ }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toMatch(/^#\/echeances/);

    // « Marquer déposée… » sans rien de prêt : le geste attend le choix (néant, ou des pièces reçues ailleurs).
    await ligne('Menuiserie Ben Ali').getByRole('button', { name: /Les autres gestes/ }).click();
    await p.getByRole('menuitem', { name: /Marquer déposée…/ }).click();
    await expect.poll(() => fen.locator('h2').innerText()).toBe('Menuiserie Ben Ali n\'a rien de prêt pour septembre');
    expect(await fen.locator('#ok').isDisabled()).toBe(true);
    await fen.locator('[data-ec-choix="neant"]').click();
    expect(await fen.locator('#ok').isDisabled()).toBe(false);
    await fen.locator('#ok').click();
    await expect.poll(() => p.locator('#toast').innerText()).toMatch(/Menuiserie Ben Ali : marquée déposée \(néant\)/);
    await expect.poll(() => ligne('Menuiserie Ben Ali').innerText()).toMatch(/Déposée/);
    // (1.390.399) « Néant » dit zéro partout, la TVA comprise : ce n'est pas un mois dont on ignore les chiffres.
    const neant = ((await api('GET', `/entreprises/${menuiserie.ent}/compta/declarations?annee=2026`, associe)).corps.declarations as { periode: string; cases: Record<string, string> }[]).find((d) => d.periode === '2026-09');
    expect(neant?.cases).toMatchObject({ tvaCollectee: '0.000', tvaDeductible: '0.000', irpp: '0.000', aDecaisser: '0.000' });
    // Elle se défait : « Annuler « déposée » » dans son menu.
    await ligne('Menuiserie Ben Ali').getByRole('button', { name: /Les autres gestes/ }).click();
    await p.getByRole('menuitem', { name: /Annuler « déposée »/ }).click();
    await expect.poll(() => ligne('Menuiserie Ben Ali').innerText()).not.toMatch(/Déposée/);

    // La vue Mois : octobre, le 28 marqué.
    await p.getByRole('button', { name: /Mois/ }).first().click();
    await expect.poll(() => p.locator('#page-ech').innerText()).toMatch(/octobre 2026/i);
    expect(erreurs).toEqual([]);
  });

  it('(1.175.0) une personne physique à son jour, le portail, la relance notée sur la fiche, les gestes du menu', async () => {
    const { associe, cab, librairie } = await unCabinet();
    // La librairie est une personne physique (sa fiche le dit) : elle dépose le 15, à part des sociétés.
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${librairie.ent}`, associe, { contenu: { forme: 'Personne physique', contact: 'Hela Ben Salah' }, revision: null })).statut).toBe(200);
    // Qui paie ses déclarations : « client », ou rien ; le serveur refuse le reste.
    const fiche = async () => ((await api('GET', `/cabinets/${cab.id}/fiches`, associe)).corps.fiches as { entreprise: string; contenu: Record<string, unknown>; revision: number }[]).find((f) => f.entreprise === librairie.ent);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${librairie.ent}`, associe, { contenu: { ...(await fiche())?.contenu, paieDecl: 'autre' }, revision: (await fiche())?.revision })).statut).toBe(400);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_29);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id);
    const carte = p.locator('#page-ech .ec-i').filter({ hasText: 'personnes physiques' }).filter({ hasText: 'septembre' });
    expect(await carte.innerText()).toMatch(/^15\s*oct\./);
    expect(await carte.innerText()).toMatch(/en retard de 14 jours/);
    await carte.click();
    const det = p.locator('#page-ech .ec-det');
    await expect.poll(() => det.locator('h2').first().innerText()).toBe('Déclaration de septembre 2026 · personnes physiques');
    expect(await det.innerText()).toMatch(/Les personnes physiques déposent le 15 \(À VÉRIFIER\)/);
    expect(await det.locator('.ec-r').allInnerTexts()).toEqual([expect.stringMatching(/Librairie Ennour[\s\S]*personne physique/)]);
    // Le portail s'ouvre dans le navigateur : une adresse, rien ne part de SkanFact.
    expect(await det.locator('#ec-portail').getAttribute('href')).toBe('https://www.jibaya.tn/');
    expect(await det.locator('#ec-portail').getAttribute('target')).toBe('_blank');
    // La déclaration des sociétés (le 28) n'a plus que la menuiserie.
    await p.locator('#page-ech .ec-i').filter({ hasText: 'Déclaration de septembre' }).filter({ hasNotText: 'personnes physiques' }).click();
    await expect.poll(() => det.locator('.ec-r').allInnerTexts()).toEqual([expect.stringMatching(/Menuiserie Ben Ali/)]);

    // La relance part dans la conversation ET se note sur la fiche : la ligne dit la dernière relance. (1.193.0) Elle part
    // de la fenêtre : on reste sur les Échéances.
    await carte.click();
    const ligne = det.locator('.ec-r').filter({ hasText: 'Librairie Ennour' });
    expect(await ligne.innerText()).toMatch(/jamais relancé/);
    await ligne.getByRole('button', { name: 'Relancer' }).click();
    const fen = p.locator('#modal-root');
    expect(await fen.getByRole('button', { name: 'Noter un appel comme relance' }).count()).toBe(1);
    await fen.locator('#ec-pour').fill(AVENIR);
    await fen.getByRole('button', { name: 'Envoyer dans sa conversation' }).click();
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 15_000 }).toMatch(/^Relance partie à Librairie Ennour : \d+ demandes? pour le /);
    // Elle est partie : le client la lit dans sa conversation, ses pièces en demandes.
    await expect.poll(async () => ((await api('GET', `/entreprises/${librairie.ent}/messages?cote=entreprise`, librairie.j)).corps as { attente: { demandes: number } }).attente.demandes, { timeout: 15_000 }).toBeGreaterThan(0);
    expect(await p.evaluate(() => location.hash)).toMatch(/^#\/echeances/);
    if (!(await ligne.count())) await carte.click();
    // (1.334.0) Relancée le jour même (le navigateur vit au 29/10) : « aujourd'hui », par où elle est partie.
    await expect.poll(() => ligne.innerText()).toMatch(/relancé aujourd'hui, dans la conversation/);
    expect(((await fiche())?.contenu.relances as unknown[]).length).toBe(1);
    // Un fichier à joindre : « Écrire plutôt dans la conversation » l'ouvre, le message posé ; la relance se note quand il
    // part de la conversation (l'instrument ne passait que par la fenêtre : rien ne vérifiait la note faite de là-bas).
    await ligne.getByRole('button', { name: 'Relancer' }).click();
    await fen.locator('#ec-pour').fill(AVENIR);
    await fen.getByRole('button', { name: 'Écrire plutôt dans la conversation', exact: true }).click();
    await expect.poll(() => p.evaluate(() => location.hash)).toMatch(/^#\/messages\//);
    const envoyer = p.locator('[data-msg-envoyer]');
    // Le message se pose dans la zone d'écriture : « Envoyer » quitte son état vide.
    await expect.poll(() => envoyer.getAttribute('class'), { timeout: 15_000 }).not.toMatch(/\bvide\b/);
    await envoyer.click();
    // (1.334.0) Ses relevés sont déjà demandés (la relance d'avant) et pas encore reçus : ils ne se redemandent pas, et
    // l'écran le dit (elle avait deux demandes ouvertes pour la même pièce).
    await expect.poll(() => p.locator('#toast').innerText(), { timeout: 15_000 }).toMatch(/^« Vos relevés bancaires de septembre » est déjà demandée et pas encore reçue : elle n'est pas demandée deux fois\.$/);
    await expect.poll(async () => ((await fiche())?.contenu.relances as unknown[]).length, { timeout: 15_000 }).toBe(2);
    await p.evaluate(() => { location.hash = '#/echeances'; });
    await carte.waitFor({ timeout: 15_000 });
    if (!(await ligne.count())) await carte.click();

    // Le menu ⋯ : écrire au contact par son prénom ; « Ce dossier ne la dépose pas » ouvre sa fiche, sur la périodicité.
    await ligne.getByRole('button', { name: /Les autres gestes/ }).click();
    expect(await p.getByRole('menuitem', { name: /Écrire à Hela/ }).count()).toBe(1);
    await p.getByRole('menuitem', { name: /Ce dossier ne la dépose pas/ }).click();
    await expect.poll(() => p.evaluate(() => document.activeElement && document.activeElement.id)).toBe('f-tva');
    expect(erreurs).toEqual([]);
  });

  it('(issue 12, CABPORTEFEUILLE-16) Échéances : la plus proche en tête, l\'IS de l\'exercice en cours à venir, et chaque phrase dit ce qu\'elle pointe', async () => {
    const { associe, cab, librairie, menuiserie } = await unCabinet();
    const net = (t: string) => t.replace(/\s+/g, ' ').trim();
    expect((await api('PUT', `/cabinets/${cab.id}/reglages`, associe, { contenu: { regimes: [{ id: 'is', label: 'Société à l\'IS', tva: '', cnss: true,
      annuelles: [{ id: 'is', label: 'Déclaration de l\'IS', mois: 3, jour: 25 }] }] }, revision: null })).statut).toBeLessThan(300);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${librairie.ent}`, associe, { contenu: { forme: 'Personne physique', contact: 'Hela Ben Salah', regime: 'is' }, revision: null })).statut).toBe(200);
    expect((await api('PUT', `/cabinets/${cab.id}/fiches/${menuiserie.ent}`, associe, { contenu: { regime: 'is' }, revision: null })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(new Date('2026-11-03T09:00:00+01:00'));
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id);
    const groupe = (g: string) => p.locator('#page-ech .ec-g').filter({ has: p.locator(`.ec-gt.${g}`) });
    // « À déposer » : la plus proche en tête (le 15 avant le 28), et l'IS de l'exercice en cours n'y est pas.
    const bientot = (await groupe('bientot').locator('.ec-i').allInnerTexts()).map(net);
    expect(bientot).toEqual([expect.stringMatching(/^15 nov\..*personnes physiques/), expect.stringMatching(/^28 nov\. Déclaration d'octobre/)]);
    expect(bientot.join(' ')).not.toMatch(/Déclaration de l'IS/);
    // Elle est « à venir » : rien n'est réclamé avant la fin de l'exercice, aucune relance.
    if (await p.locator('#ec-plus-tard').count()) await p.locator('#ec-plus-tard').click();
    const is = groupe('avenir').locator('.ec-i').filter({ hasText: /Déclaration de l'IS/ });
    await expect.poll(() => is.count()).toBe(1);
    await is.click();
    const det = p.locator('#page-ech .ec-det');
    await expect.poll(async () => net(await det.innerText().catch(() => ''))).toMatch(/L'exercice 2026 n'est pas terminé : rien n'est réclamé avant sa fin\./);
    expect(await det.getByRole('button', { name: 'Relancer' }).count()).toBe(0);
    // La synthèse de septembre (les sociétés : la menuiserie, à réviser) dit ce qu'elle compte : un dossier pas prêt.
    await groupe('retard').locator('.ec-i').filter({ hasText: /Déclaration de septembre/ }).filter({ hasNotText: 'personnes physiques' }).click();
    await expect.poll(async () => net(await det.locator('.ec-som-l').innerText().catch(() => ''))).toMatch(/1 dossier pas prêt : ce qui manque est sur sa ligne/);
    expect(await det.locator('.ec-som-l').innerText()).not.toMatch(/retenue/);
    // La CNSS se pointe d'un coup, et la fenêtre le dit ; puis « Tout est déposé pour le 3ᵉ trimestre ».
    await groupe('retard').locator('.ec-i').filter({ hasText: 'CNSS' }).click();
    await p.locator('[data-ec-menu="@tete"]').click();
    await p.locator('#ec-pointer').click();
    await expect.poll(async () => net(await p.locator('#modal-root .pc-note').innerText().catch(() => ''))).toMatch(/se pointe d'un coup/);
    await p.locator('#ec-toute-oui').click();
    await expect.poll(async () => net(await p.locator('#page-ech .ec-det .ec-ban.vert').innerText().catch(() => ''))).toBe('Tout est déposé pour le 3ᵉ trimestre.');
    await expect.poll(() => p.locator('#toast .toast-undo').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.385, essai du cabinet) N10 : « 4 déclarations en retard » comptait des dates limites, et aurait dit 4 avec vingt
  // dossiers. N9 : « septembre validé : la déclaration peut se préparer » au-dessus d'une écriture encore au brouillard.
  it('trois dossiers, cinq dates passées : les déclarations se comptent par dossier, et un mois au brouillard n\'est pas prêt', async () => {
    const associe = await personne('Nejla Ayari');
    const cab = (await api('POST', '/cabinets', associe, { nom: 'Cabinet Ennour' })).corps as { id: string };
    const tenu = async (nom: string, forme: string) => {
      const ent = String((await api('POST', `/cabinets/${cab.id}/dossiers`, associe, { raisonSociale: nom })).corps.entreprise);
      const lues = (await api('GET', `/cabinets/${cab.id}/fiches`, associe)).corps.fiches as { entreprise: string; revision: number }[];
      expect((await api('PUT', `/cabinets/${cab.id}/fiches/${ent}`, associe, { contenu: { from: '2026-08', forme }, revision: lues.find((f) => f.entreprise === ent)?.revision ?? null })).statut).toBeLessThan(300);
      return ent;
    };
    const garage = await tenu('Garage Triki', 'SARL'), pneus = await tenu('Pneus Express', 'SARL');
    await tenu('Dr Mansar', 'Personne physique');
    const ecrire = async (ent: string, date: string, piece: string, valide: boolean) => {
      const id = String((await api('POST', `/entreprises/${ent}/compta/ecritures`, associe, { date, journal: 'OD', piece, libelle: 'Honoraires', lignes: [{ compte: '6226', debit: '100,000' }, { compte: '401', credit: '100,000' }] })).corps.id);
      if (valide) expect((await api('POST', `/entreprises/${ent}/compta/ecritures/valider`, associe, { ids: [id] })).statut).toBe(200);
    };
    // Septembre : validé au garage ; chez Pneus Express, une écriture validée et une encore au brouillard.
    await ecrire(garage, '2026-09-10', 'OD-1', true);
    await ecrire(pneus, '2026-09-10', 'OD-1', true);
    await ecrire(pneus, '2026-09-20', 'OD-2', false);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_29);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id);
    // Cinq dates : la TVA d'août et de septembre, chacune à deux jours (les sociétés, la personne physique), et la CNSS.
    expect(await p.locator('#page-ech .ec-i').filter({ hasText: /en retard de/ }).count()).toBe(5);
    expect(await p.locator('#nav-echeances').innerText()).toBe('5');
    // Septembre : le garage peut se préparer ; Pneus Express a d'abord une écriture à valider.
    await p.locator('#page-ech .ec-i').filter({ hasText: 'Déclaration de septembre' }).filter({ hasNotText: 'physique' }).first().click();
    const ligne = (nom: string) => p.locator('#page-ech .ec-det .ec-r').filter({ hasText: nom }).innerText().then((t) => t.replace(/\s+/g, ' '));
    await expect.poll(() => ligne('Garage Triki').catch(() => ''), { timeout: 10_000 }).toMatch(/septembre validé : la déclaration peut se préparer/);
    expect(await ligne('Pneus Express')).toMatch(/1 écriture de septembre au brouillard/);
    expect(await ligne('Pneus Express')).not.toMatch(/peut se préparer/);
    // Le Tableau de bord : neuf déclarations à faire, sur cinq dates.
    await p.evaluate(() => { location.hash = '#/production'; });
    await expect.poll(() => p.locator('#tb-afaire').innerText().then((t) => t.replace(/\s+/g, ' ')).catch(() => ''), { timeout: 20_000 }).toMatch(/9 déclarations en retard Dr Mansar, Garage Triki, Pneus Express · 5 dates passées : /);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 120_000);

  // (1.390.425, constat 150) La cliente dépose sa CNSS et la note chez elle : les Échéances du cabinet disaient « pointée
  // déposée dans les Échéances », comme si quelqu'un du cabinet l'avait cochée.
  it('(1.390.425) la CNSS que la cliente a déposée se dit déposée par elle, à son jour ; celle du cabinet reste la sienne', async () => {
    const { associe, cab, librairie } = await unCabinet();
    expect((await api('GET', `/entreprises/${librairie.ent}/dossier-v10`, librairie.j)).statut).toBe(200);
    expect((await api('POST', `/entreprises/${librairie.ent}/dossier-v10`, librairie.j, { changements: [{ collection: 'socialFilings', cle: 'cnss-2026-T3', rang: 0, revision: null,
      contenu: { id: 'cnss-2026-T3', filedAt: '2026-10-12', label: 'CNSS du 3e trimestre 2026' } }] })).statut).toBe(200);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_29);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id);
    await p.locator('#page-ech .ec-i').filter({ hasText: /CNSS du 3/ }).first().click();
    const det = p.locator('#page-ech .ec-det');
    await expect.poll(() => det.locator('h2').first().innerText()).toMatch(/CNSS du 3/);
    const ligne = async (nom: string) => (await det.locator('.ec-r').filter({ hasText: nom }).innerText()).replace(/\s+/g, ' ');
    await expect.poll(() => ligne('Librairie Ennour'), { timeout: 10_000 }).toMatch(/déposée par le client le 12\/10/);
    expect(await ligne('Librairie Ennour')).not.toMatch(/pointée|prudence/);
    expect(await ligne('Menuiserie Ben Ali')).not.toMatch(/déposée par le client/);
    fs.mkdirSync(PHOTOS, { recursive: true });
    await p.screenshot({ path: path.join(PHOTOS, 'echeances-cnss-client.png') });
    // Celle que le cabinet pointe lui-même garde son mot.
    await det.locator('.ec-r').filter({ hasText: 'Menuiserie Ben Ali' }).getByRole('button', { name: /Les autres gestes/ }).click();
    await p.getByRole('menuitem', { name: /^Marquer toute la CNSS du 3. trimestre déposée/ }).click();
    await p.locator('#modal-root .modal').getByRole('button', { name: /^Marquer déposée/ }).click();
    await expect.poll(() => ligne('Menuiserie Ben Ali'), { timeout: 10_000 }).toMatch(/pointée déposée dans les Échéances/);
    expect(await ligne('Librairie Ennour')).toMatch(/déposée par le client le 12\/10/);
    expect(erreurs).toEqual([]);
    await cx.close();
  }, 180_000);

  // (1.390.402) Le cabinet donnait la déclaration annuelle d'employeur pour le 28 février, l'entreprise pour le 30 avril. La date
  // et l'année qu'elle vise se changent ensemble : sinon celle de 2026 disparaissait le 1er mars, deux mois avant son jour.
  it('la déclaration annuelle d\'employeur attend le 30 avril, et ne disparaît pas avant', async () => {
    const { associe, cab, librairie } = await unCabinet();
    // La librairie a une paie de septembre : ses comptes disent qu'elle emploie.
    expect((await api('POST', `/entreprises/${librairie.ent}/compta/ecritures`, associe, { date: '2026-09-30', journal: 'OD', piece: 'PAIE-09', libelle: 'Paie de septembre',
      lignes: [{ compte: '6400', debit: '900,000' }, { compte: '425', credit: '900,000' }] })).statut).toBe(201);
    const annuelle = async (jour: string) => {
      const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
      await cx.clock.setFixedTime(new Date(`${jour}T10:00:00+01:00`));
      const p = await cx.newPage();
      await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
      await ouvrir(p, cab.id);
      if (await p.locator('#ec-plus-tard').count()) await p.locator('#ec-plus-tard').click();
      const l = p.locator('#page-ech .ec-i').filter({ hasText: /Déclaration d'employeur/ });
      await expect.poll(() => l.count(), { timeout: 10_000 }).toBe(1);
      const dit = (await l.innerText()).replace(/\s+/g, ' ');
      await cx.close();
      return dit;
    };
    expect(await annuelle('2026-11-10')).toMatch(/^30 avr\..*Déclaration d'employeur 2026/);
    expect(await annuelle('2027-03-01')).toMatch(/^30 avr\..*Déclaration d'employeur 2026/);
    expect(await annuelle('2027-04-30')).toMatch(/^30 avr\..*Déclaration d'employeur 2026.*aujourd'hui/);
    expect(await annuelle('2027-05-01')).toMatch(/^30 avr\..*Déclaration d'employeur 2027/);
  }, 180_000);

  it('des clients sans aucune écriture : la page quitte son squelette et dit pourquoi elle est vide', async () => {
    // La première lecture ne change rien à ce que la page savait (rien) : elle redessine quand même (1.168.0).
    const { associe, cab } = await unCabinet(false);
    const cx = await navigateur.newContext({ viewport: { width: 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis' });
    await cx.clock.setFixedTime(LE_29);
    const p = await cx.newPage();
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await p.goto(`${serveur.adresse}/v10/cabinet/?c=${cab.id}#/echeances`);
    await expect.poll(() => p.locator('#view').innerText().catch(() => ''), { timeout: 15_000 }).toMatch(/Aucune échéance à suivre pour l'instant/);
    expect(await p.locator('#view .ec-sq').count()).toBe(0);
  });

  it('au téléphone : la liste, puis la déclaration ouverte et son retour', async () => {
    const { associe, cab } = await unCabinet();
    const cx = await navigateur.newContext({ viewport: { width: 390, height: 844 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', isMobile: true, hasTouch: true });
    await cx.clock.setFixedTime(LE_29);
    const p = await cx.newPage();
    const erreurs: string[] = [];
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.addInitScript((j) => { if (location.protocol.startsWith('http') && !sessionStorage.getItem('skanfact.jeton')) sessionStorage.setItem('skanfact.jeton', j); }, associe);
    await ouvrir(p, cab.id);
    const largeur = await p.evaluate(() => document.documentElement.scrollWidth);
    expect(largeur).toBeLessThanOrEqual(390);
    await p.locator('#page-ech .ec-i').filter({ hasText: 'Déclaration de septembre' }).click();
    await expect.poll(() => p.locator('#page-ech .ec-det .ec-r').count()).toBe(2);
    expect(await p.locator('#page-ech .ec-det').isVisible()).toBe(true);
    expect(erreurs).toEqual([]);
  });
});
