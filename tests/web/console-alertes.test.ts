// Les alertes du service, à la souris, sur de vraies alertes (Console 3c ; docs/console.md C13 et § 1.390.489 ; serveur/console/
// alertes.ts ; web/console/src/ecrans/IncidentsEtAlertes.tsx et Alertes.tsx). Les alertes passent par la VRAIE porte de la veille
// (plateforme.noter_veille), relevé après relevé, dans l'ordre du temps. Ce que le parcours vérifie, chacun trouvé à la
// souris avant d'être écrit ici :
//   - l'ancienne adresse des alertes mène à la page commune, sur la plus urgente ;
//   - un seul bouton principal à l'écran : « Prendre en charge » de l'alerte ouverte ; une fois prise, il passe à la suivante ;
//   - un motif vide se refuse dans la fenêtre, et le refus reste jusqu'au clic suivant ;
//   - la fin d'une sourdine se dit la même dans le message, sur la ligne de sa règle et sur l'alerte ;
//   - le menu d'une règle reste dans l'écran, même sur la dernière ligne du tableau ; le tableau des règles tient sans
//     défiler de côté ;
//   - « Voir ses alertes passées » filtre l'histoire sur la règle, sans redire son nom sous chaque alerte, et sans celle qui
//     dure encore ; un filtre qui raccourcit la liste au bas de la page ne fait pas glisser ses pilules sous la souris ;
//   - l'essai demandé attend la veille, et son bouton s'éteint ;
//   - au téléphone : rien ne déborde, et une commande défile dans sa carte au lieu de se casser au milieu d'un chemin.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, beforeEach, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const MIN = 60_000;

type Membre = { email: string; secret: string };

describe('les alertes du service, à la souris', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-alertes-'));
  const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-alertes-veille-')), 'veille.json');
  const erreurs: string[] = [];
  let direction: Membre;

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const jetonConsole = async (m: Membre) => {
    const r = await api('POST', '/console/connexion', undefined, { email: m.email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    const c = await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(m.secret), Date.now()) });
    return String(c.corps.jeton);
  };
  const ouvrir = async (jeton: string, adresse = '#/service/alertes', largeur = 1440) => {
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR' });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, jeton);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${adresse}`);
    await expect.poll(() => p.locator('.c-pn-sujets a, .c-pn-passes, .c-pn-preparer').count(), { timeout: 20_000 }).toBeGreaterThan(0);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const fenetre = (p: Page) => p.locator('[role="dialog"]');
  const toast = async (p: Page) => { await expect.poll(() => p.locator('#c-toast.c-montre').count()).toBe(1); return net(await p.locator('#c-toast').innerText()); };
  // Le menu d'une règle, par la ligne qui porte son nom.
  const lesRegles = async (p: Page) => { await cliquer(p.locator('.c-pn-regles > summary').last()); await p.locator('.c-al-regles tbody tr').first().waitFor(); };
  const menuDe = (p: Page, nom: string) => p.locator('.c-al-regles tbody tr', { has: p.locator('b', { hasText: new RegExp(`^${nom}$`) }) }).locator('.c-menu-btn');

  const maintenant = Math.floor(Date.now() / MIN) * MIN;
  const t = (min: number) => new Date(maintenant - min * MIN).toISOString();

  beforeAll(async () => {
    await admin.connect();
    // Les tests passent l'un après l'autre et partagent la base : celui-ci part de tables du service vides.
    await admin.query('update plateforme.demande_support set incident = null where incident is not null');
    await admin.query('delete from plateforme.service_suite; delete from plateforme.service_incident_point; delete from plateforme.service_incident');
    await admin.query('truncate plateforme.service_releve, plateforme.service_alerte, plateforme.service_envoi, plateforme.service_sourdine, plateforme.service_demande, plateforme.service_minute');
    const releve = (min: number) => ({ minute: t(min), repond: true, charge: 0.4, memoire: 40, processeurs: 2, disques: [{ point: '/var', pourcent: 80 }], version: 'aaaaaaa', certificat: null, archiveLe: null,
      destinataires: { courriel: { a: 'e•••@•••.tn', pret: true }, sms: { a: '+216 •• ••• 456', pret: true } },
      regles: { pannes: { etat: 'calme', part: 0, n: 252 }, temps: { etat: 'calme', p95: 120, lectures: 400 } } });
    const hors = (depuis: number, grave: boolean, minutes: number) => ({ 'hors-machine': { titre: `la copie hors de la machine est en retard de ${minutes} minutes`, grave, regle: 'hors-machine',
      faire: 'f', depuis: t(depuis), etapes: [{ texte: 'Sur le serveur, l\'état de la copie :', code: 'sudo systemctl status skanfact-hors-machine' },
        { texte: 'Le détail de chaque envoi :', code: '/var/lib/skanfact/hors-machine/hors-machine.json' }] } });
    const disque = { 'disque:/var': { titre: 'le disque /var est plein à 80 %', grave: false, regle: 'disques', faire: 'f', depuis: t(180),
      etapes: [{ texte: 'Libère de la place, ou agrandis le disque chez l\'hébergeur. Ce qui le remplit :', code: 'sudo du -xhd1 /var | sort -h | tail -n 8' }] } };
    const envoi = (min: number, cle: string, sorte: string, grave: boolean, depuis: number) => ({ le: t(min), sorte, cle, titre: cle, depuis: t(depuis), grave, courriel: true, sms: true });
    const noter = (min: number, problemes: unknown, envois: unknown[] = []) =>
      admin.query('select plateforme.noter_veille($1::jsonb, $2::jsonb, $3::jsonb, $4::jsonb)', [JSON.stringify(releve(min)), JSON.stringify(problemes), '[]', JSON.stringify(envois)]);
    // Le disque s'est rempli une heure par jour, quatorze jours de suite : de quoi remplir l'histoire.
    for (let j = 18; j >= 5; j--) {
      const plein = { 'disque:/var': { ...disque['disque:/var'], depuis: t(j * 1440) } };
      await noter(j * 1440, plein, [envoi(j * 1440, 'disque:/var', 'nouveau', false, j * 1440)]);
      await noter(j * 1440 - 60, {}, [envoi(j * 1440 - 60, 'disque:/var', 'regle', false, j * 1440)]);
    }
    // Il y a trois jours, la copie hors de la machine a pris une heure de retard, puis s'est rattrapée toute seule.
    await noter(3 * 1440, hors(3 * 1440, true, 75), [envoi(3 * 1440, 'hors-machine', 'nouveau', true, 3 * 1440)]);
    await noter(3 * 1440 - 60, {}, [envoi(3 * 1440 - 60, 'hors-machine', 'regle', true, 3 * 1440)]);
    // Aujourd'hui : le disque depuis trois heures, puis la copie depuis une heure et demie, devenue grave.
    await noter(180, disque, [envoi(180, 'disque:/var', 'nouveau', false, 180)]);
    await noter(90, { ...disque, ...hors(90, false, 15) }, [envoi(90, 'hors-machine', 'nouveau', false, 90)]);
    await noter(1, { ...disque, ...hors(90, true, 90) }, [envoi(30, 'hors-machine', 'rappel', true, 90)]);
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    const email = `console-alertes-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Amira Essai', motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, 'direction', 'essai des alertes à la souris');
    direction = { email, secret };
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true }); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
  }, 60_000); // le serveur qui s'arrête attend ses travaux en cours : 10 s ne suffisaient pas sur GitHub (1.288.0)
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('un seul bouton principal, qui passe à la suivante ; un motif vide se refuse, et le refus reste jusqu\'au clic suivant', async () => {
    const p = await ouvrir(await jetonConsole(direction));
    // L'ancienne adresse des alertes : la page commune, sur la plus grave d'abord, la copie, puis le disque.
    expect(net(await p.locator('main h1').innerText())).toBe('Incidents et alertes');
    const rangee = p.locator('.c-pn-sujets a');
    expect((await rangee.locator('b').allInnerTexts()).map(net)).toEqual(['La copie hors de la machine est en retard de 90 minutes', 'Le disque /var est plein à 80 %']);
    const bandeau = p.locator('.c-pn-bandeau');
    expect(net(await bandeau.locator('h2').innerText())).toBe('La copie hors de la machine est en retard de 90 minutes');
    expect(net(await bandeau.locator('p').innerText())).toMatch(/^Grave Depuis .*, il y a 1 h 3\d Personne ne s'en occupe encore$/);
    const principaux = p.locator('main .c-btn-principal');
    expect(await principaux.count()).toBe(1);
    // Déjà arrivée une fois en trente jours : ce qui revient se sait avant d'ouvrir son histoire.
    expect(net(await p.locator('.c-pn-lisent .c-fc-bloc-tete a').innerText())).toBe('Déjà une fois en 30 jours');
    // Le prochain rappel nomme les moyens réglés : ici, l'e-mail et le SMS, pour une alerte grave.
    expect(net(await p.locator('.c-pn-futur').innerText())).toContain('par e-mail et par SMS.');

    await cliquer(bandeau.getByRole('button', { name: 'Prendre en charge…' }));
    const f = fenetre(p);
    await cliquer(f.getByRole('button', { name: 'Prendre en charge', exact: true }));
    await expect.poll(() => f.locator('.c-alerte-danger').count()).toBe(1);
    // Le refus reste jusqu'au clic suivant : effacé à la frappe, il ferait remonter le bouton sous le curseur.
    const bouton = f.getByRole('button', { name: 'Prendre en charge', exact: true });
    const avant = await bouton.boundingBox();
    await f.locator('textarea').pressSequentially('je relance l\'envoi');
    expect(await f.locator('.c-alerte-danger').count()).toBe(1);
    expect((await bouton.boundingBox())?.y).toBe(avant?.y);
    await cliquer(bouton);
    expect(await toast(p)).toMatch(/^Alerte prise en charge/);
    await expect.poll(() => bandeau.locator('p').innerText().then(net)).toContain('Tu t\'en occupes');
    expect(net(await p.locator('.c-pn-fil').innerText())).toContain('Amira Essai s\'en occupe je relance l\'envoi');
    expect(await principaux.count()).toBe(0);
    // Le bouton principal passe à la suivante, que personne n'a prise ; l'adresse la nomme.
    await cliquer(rangee.nth(1));
    await expect.poll(() => bandeau.locator('h2').innerText().then(net)).toBe('Le disque /var est plein à 80 %');
    expect(await rangee.nth(1).getAttribute('aria-current')).toBe('true');
    expect(net(await principaux.innerText())).toBe('Prendre en charge…');
    // « À regarder » : le rappel ne promet que l'e-mail.
    expect(net(await p.locator('.c-pn-futur').innerText())).toMatch(/par e-mail\.$/);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('la sourdine d\'une règle, depuis son menu : la même fin dans le message et sur la ligne ; le menu reste dans l\'écran', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service/incidents?vue=preparer');
    await lesRegles(p);
    // Le tableau des règles tient sans défiler de côté.
    expect(await p.locator('.c-al-regles .c-defile').evaluate((e) => e.scrollWidth - e.clientWidth)).toBeLessThanOrEqual(1);
    // La dernière ligne du tableau, amenée au bas de l'écran : son menu s'ouvre vers le haut plutôt que de sortir.
    // (Les règles prévues n'ont pas de menu : la dernière qui en a un.)
    const derniere = p.locator('.c-al-regles tbody tr .c-menu-btn').last();
    await derniere.evaluate((e) => { const r = e.getBoundingClientRect(); window.scrollBy(0, r.bottom - window.innerHeight + 8); });
    const avant = await p.evaluate(() => window.scrollY);
    await cliquer(derniere);
    const liste = p.locator('.c-menu-liste');
    await expect.poll(() => liste.count()).toBe(1);
    await p.waitForTimeout(150);
    // La page ne saute pas sous la souris (le premier choix prenait le clavier en la faisant défiler de 440 points), et
    // le menu s'ouvre dans l'écran.
    expect(await p.evaluate(() => window.scrollY)).toBe(avant);
    const b = await liste.boundingBox();
    expect((b?.y ?? 0) + (b?.height ?? 0)).toBeLessThanOrEqual(900);
    expect(b?.y ?? -1).toBeGreaterThanOrEqual(0);
    await p.keyboard.press('Escape');
    await expect.poll(() => liste.count()).toBe(0);
    await cliquer(menuDe(p, 'Les disques'));
    await cliquer(p.locator('.c-menu-liste').getByRole('button', { name: /la mettre en sourdine/i }));
    const f = fenetre(p);
    // Vingt-quatre heures : la fin tombe toujours un autre jour, et se dit avec son jour, quelle que soit l'heure de l'essai.
    await cliquer(f.getByRole('button', { name: '24 heures', exact: true }));
    await f.locator('textarea').fill('nettoyage de /var en cours');
    await cliquer(f.getByRole('button', { name: 'Mettre en sourdine', exact: true }));
    const message = await toast(p);
    // La fin se dit comme sur la ligne : l'heure, et son jour quand ce n'est pas aujourd'hui (passé minuit à Tunis, le
    // message disait « 01:12 » pendant que la ligne disait « 14/10 01:12 » : vu sur GitHub, le 13/10/2026 à 23:12).
    const heure = /jusqu'au (\d{1,2}(?:er)? \S+ à \d{2}:\d{2})/.exec(message)?.[1] ?? '';
    expect(heure, message).not.toBe('');
    const ligne = p.locator('.c-al-regles tbody tr', { has: p.locator('b', { hasText: /^Les disques$/ }) });
    await expect.poll(() => ligne.innerText().then(net)).toContain(`en sourdine jusqu'au ${heure}`);
    // Sur l'alerte du disque, les rappels se taisent jusqu'à la même heure, et le bouton lève la sourdine.
    await cliquer(p.locator('.c-pn-vues a').first());
    await cliquer(p.locator('.c-pn-sujets a').nth(1));
    const bandeau = p.locator('.c-pn-bandeau');
    await expect.poll(() => bandeau.innerText().then(net)).toContain('Le disque /var est plein à 80 %');
    expect(net(await bandeau.innerText())).toContain(`En sourdine jusqu'au ${heure}`);
    expect(await bandeau.getByRole('button', { name: 'Lever la sourdine…' }).count()).toBe(1);
    expect(net(await p.locator('.c-pn-futur').innerText())).toContain('Fin de la sourdine');
    // Au journal, le geste porte un nom, sa règle et la fin prévue — la même heure.
    await p.evaluate(() => { location.hash = '#/journal'; });
    const auJournal = p.locator('main tbody tr', { hasText: /nettoyage de \/var en cours/ }).first();
    await expect.poll(() => auJournal.innerText().then(net)).toContain('Règle mise en sourdine');
    const texteJournal = net(await auJournal.innerText());
    expect(texteJournal).toContain('La règle « les disques »');
    expect(texteJournal).toContain(`jusqu'au ${heure}`);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('« Voir ses alertes passées » : l\'histoire de la règle, sans redire son nom ; un filtre ne fait pas glisser ses pilules', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service/incidents?vue=preparer');
    await lesRegles(p);
    await cliquer(menuDe(p, 'La copie hors de la machine'));
    await cliquer(p.locator('.c-menu-liste').getByRole('button', { name: /voir ses alertes passées/i }));
    const passees = p.locator('.c-pn-passes');
    const puce = passees.locator('.c-al-filtre-regle');
    await expect.poll(() => puce.count()).toBe(1);
    expect(net(await puce.innerText())).toBe('Règle « la copie hors de la machine »');
    const lignes = passees.locator('.c-pn-liste li');
    // Celle qui dure encore n'est pas passée : elle se lit dans « En ce moment ».
    expect(await lignes.count()).toBe(1);
    expect(net(await lignes.innerText())).toMatch(/^Le \d{1,2}(?:er)? \S+, \d\d:\d\d La copie hors de la machine est en retard de 75 minutes Grave 1 h Réglée seule$/);
    // Retirer la règle rend toutes les règles, chacune nommée sous son alerte.
    await cliquer(puce);
    await expect.poll(() => puce.count()).toBe(0);
    await expect.poll(() => lignes.count()).toBe(12);
    expect(net(await lignes.nth(1).innerText())).toContain('Règle « les disques »');
    await cliquer(passees.getByRole('button', { name: 'Voir les 3 suivantes' }));
    await expect.poll(() => lignes.count()).toBe(15);
    // Au bas de la page, un filtre qui garde une seule ligne : la page ne remonte pas sous la souris.
    const graves = passees.locator('.c-pilule', { hasText: /^Graves/ });
    await graves.evaluate((e) => { window.scrollTo(0, e.getBoundingClientRect().top + window.scrollY - 200); });
    const avant = await graves.boundingBox();
    expect(avant?.y ?? 0).toBeLessThan(260);
    await cliquer(graves);
    await expect.poll(() => lignes.count()).toBe(1);
    const apres = await graves.boundingBox();
    expect(Math.abs((apres?.y ?? 0) - (avant?.y ?? 0))).toBeLessThan(1);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 90_000);

  it('l\'essai demandé attend la veille, et son bouton s\'éteint', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service/incidents?vue=preparer');
    const bouton = p.getByRole('button', { name: 'Envoyer une alerte d\'essai…' });
    await cliquer(bouton);
    const f = fenetre(p);
    await f.locator('textarea').fill('nouveau téléphone de garde');
    await cliquer(f.getByRole('button', { name: 'Demander l\'essai', exact: true }));
    expect(await toast(p)).toMatch(/^Essai demandé/);
    await expect.poll(() => p.locator('.c-al-essai').innerText().then(net)).toMatch(/Un essai attend la veille, demandé .* par Amira Essai/);
    expect(await bouton.isDisabled()).toBe(true);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('au téléphone : rien ne déborde, chaque cible se touche du doigt, une commande défile dans sa carte', async () => {
    const p = await ouvrir(await jetonConsole(direction), '#/service/incidents', 390);
    expect(await p.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(0);
    const petites = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('main button, main a')]
      .filter((e) => e.offsetParent !== null && e.getBoundingClientRect().height < 44 && !e.closest('.c-defile'))
      .map((e) => `${e.className} « ${e.innerText.trim().slice(0, 30)} » ${Math.round(e.getBoundingClientRect().height)}`));
    expect(petites).toEqual([]);
    // Le bouton qui copie reste à côté de sa commande, sur la même ligne.
    const boites = await p.evaluate(() => [...document.querySelectorAll<HTMLElement>('.c-al-commande')].map((c) => {
      const code = c.querySelector('code')?.getBoundingClientRect(), b = c.querySelector('button')?.getBoundingClientRect(), r = c.getBoundingClientRect();
      return !!code && !!b && b.left >= code.right - 1 && b.top < code.bottom && r.right <= document.documentElement.clientWidth;
    }));
    expect(boites).toEqual([true, true]);
    // Le chemin entier se lit sur une ligne, et se copie d'un geste.
    expect(await p.locator('.c-al-commande code', { hasText: '/var/lib/skanfact/hors-machine/hors-machine.json' }).evaluate((e) => getComputedStyle(e).whiteSpace)).toBe('pre');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);
});
