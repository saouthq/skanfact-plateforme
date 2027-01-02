// La fiche d'un client en une page (1.390.475 ; docs/console.md) :
//   - d'un coup d'œil, sans quitter la page : ce qui attend, de quoi noter, son histoire ; de chaque côté, ce qu'on cherche des yeux pendant qu'il parle ;
//   - on tape ce qui vient de se passer, on choisit ensuite : une note, un appel, un rappel, sans rien retaper ;
//   - un rappel vient à son jour, sur la fiche et à l'accueil, et part de l'un comme de l'autre avec « C'est fait » ;
//   - un mot pour toute l'équipe se pose, se change et se retire sur place ;
//   - qui attend de pouvoir entrer se voit, avec ce qui la laisse entrer ; seule la direction lève l'attente ;
//   - l'histoire se filtre et se lit jusqu'au bout ; ce qu'on y a lu reste quand on ajoute une note ;
//   - les adresses d'avant mènent encore ;
//   - au téléphone, trois chiffres d'abord, puis huit faits, et toute l'histoire sur demande ;
//   - en clair, en sombre et en langue factice, l'instrument ne trouve rien.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import pg from 'pg';
import { chromium, type Browser, type Page } from 'playwright-core';
import { build } from 'vite';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { demarrer, lireConfiguration } from '../../serveur/principal.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { heureDe, jourProche, plusJours } from '../../web/console/src/temps.ts';
import '../../web/console/src/textes.ts';
import { cliquer } from '../cliquer.ts';
import { mesurerLaConsole, type EcranConsole } from './instrument-console.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const PHOTOS = path.join(RACINE, 'dist/photos');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();

describe('la fiche d\'un client, en une page', () => {
  let navigateur: Browser;
  let serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-fiche-'));
  const erreurs: string[] = [];
  const k = Date.now().toString(36), nom = `Clinique de la Page ${k}`, freinee = `page-sami-${k}@exemple.tn`;
  let jD = '', jS = '', nour = '', client = '', proprietaire = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, { method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000) });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const inscrire = async (email: string, nomComplet: string) => {
    await api('POST', '/inscription', undefined, { email, nom: nomComplet, motDePasse: MDP });
    const jeton = String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    return { jeton, id: String((await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0]?.id) };
  };
  const membre = async (nomComplet: string, role: 'direction' | 'support') => {
    const email = `page-${role}-${k}@exemple.tn`, qui = await inscrire(email, nomComplet);
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', qui.jeton, { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai de la fiche à la souris');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return { id: qui.id, jeton: String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton) };
  };
  const ouvrir = async (jeton: string, o: { largeur?: number; hash?: string; theme?: 'clair' | 'sombre'; factice?: boolean } = {}) => {
    const largeur = o.largeur ?? 1440;
    const cx = await navigateur.newContext({ viewport: { width: largeur, height: largeur < 600 ? 844 : 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', ...(largeur < 600 ? { hasTouch: true } : {}) });
    await cx.addInitScript(([j, t]) => { sessionStorage.setItem('skanfact.console.jeton', j); if (t) localStorage.setItem('skanfact.console.theme', t); }, [jeton, o.theme ?? null] as const);
    const p = await cx.newPage();
    p.on('pageerror', (e) => erreurs.push(e.message));
    await p.goto(`${serveur.adresse}/console/${o.factice ? '?langue=factice' : ''}${o.hash ?? `#/clients/${client}`}`);
    return p;
  };
  const fermer = (p: Page) => p.context().close();
  const faits = (p: Page) => p.locator('.c-hi-fait');
  const premierFait = (p: Page) => faits(p).first().innerText().then(net).catch(() => '');
  const barre = (p: Page) => p.locator('.c-hi-barre input');
  const toast = (p: Page) => p.locator('#c-toast').innerText().then(net).catch(() => '');
  const lue = (p: Page) => expect.poll(() => faits(p).count(), { timeout: 20_000 }).toBeGreaterThan(0);
  const total = async () => Number((((await api('GET', `/console/entreprises/${client}/histoire`, jS)).corps.comptes ?? {}) as Record<string, number>).tout);

  beforeAll(async () => {
    await admin.connect();
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: dossier, emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test' }), port: 0, web: dossier, livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = (await membre('Amira Matin', 'direction')).jeton;
    const n = await membre('Nour Ayari', 'support');
    jS = n.jeton; nour = n.id;
    // La cliente, son téléphone vérifié ; un commercial, qui n'arrive plus à entrer.
    const ines = await inscrire(`page-ines-${k}@exemple.tn`, 'Dr Ines Hamdi'), sami = await inscrire(freinee, 'Sami Brik');
    proprietaire = ines.id;
    client = String((await api('POST', '/entreprises', ines.jeton, { raisonSociale: nom, ville: 'La Marsa' })).corps.id);
    await admin.query('insert into socle.membre (utilisateur, entreprise, roles) values ($1, $2, \'{commercial}\')', [sami.id, client]);
    await admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = now() where id = $1', [ines.id, `+216${10_000_000 + (Date.now() % 80_000_000)}`]);
    // Quatre mois d'histoire : des appels, une demande close et une qui attend, une relance, un paiement reçu hors de la plateforme.
    await admin.query('update socle.entreprise set cree_le = cree_le - interval \'120 days\' where id = $1', [client]);
    await admin.query('insert into plateforme.note_appel (entreprise, resultat, resume, qui, le) select $1, \'sans_reponse\', null, $2, now() - interval \'20 days\' - n * interval \'1 day\' from generate_series(1, 34) n', [client, nour]);
    await admin.query('insert into plateforme.note_appel (entreprise, resultat, resume, qui, le) values ($1, \'parle\', \'Demande si la paie marche pour deux salariés.\', $2, now() - interval \'5 days\')', [client, nour]);
    const poser = async (sujet: string, il_y_a: string, close: boolean) => (await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le, priorite, close_le, close_cote, close_par)
      select $1, $2, 'application', $3, now() - $4::interval, 'normale', $5::timestamptz, $6, $7 returning id`, [client, proprietaire, sujet, il_y_a, close ? new Date() : null, close ? 'equipe' : null, close ? nour : null])).rows[0] as { id: string };
    for (const d of [await poser(`Le logo est flou ${k}`, '12 days', true), await poser(`Le virement est parti ${k}`, '2 days', false)]) {
      await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) select id, \'client\', demandeur, \'Bonjour, vous pouvez vérifier ?\', ouverte_le from plateforme.demande_support where id = $1', [d.id]);
    }
    await admin.query('insert into plateforme.relance_abonnement (entreprise, echeance, rang, partie_le) values ($1, $2, \'j7\', now() - interval \'3 days\')', [client, plusJours(aujourdhuiATunis(), 4)]);
    await admin.query('insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, avant, apres, le) values ($1, \'paye\', \'exploitation\', \'reçu au bureau\', null, $2, now() - interval \'60 days\')',
      [client, JSON.stringify({ facture: 'F-2026-12', montant: '690000', moyen: 'virement', le: plusJours(aujourdhuiATunis(), -60) })]);
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });

  it('d\'un seul coup d\'œil : ce qui attend et son histoire au milieu, l\'essentiel de chaque côté ; plus étroit, les colonnes passent dessous, et rien ne déborde', async () => {
    const p = await ouvrir(jS);
    await lue(p);
    // En tête : qui, où, depuis quand, dans quel état ; et son numéro, qui s'appelle d'un clic.
    expect(net(await p.locator('.c-fc-tete').innerText())).toMatch(new RegExp(`${nom} Essai Jusqu'au [\\d/]{10} \\(dans 30 jours\\) E-\\d{4,} La Marsa Matricule fiscal non renseigné Entreprise seule Inscrite le [\\d/]{10} \\d\\d \\d{3} \\d{3} Écrire… Gestes$`));
    expect(await p.locator('.c-fc-tel').getAttribute('href')).toMatch(/^tel:\+216\d{8}$/);
    // Ce qui attend, avec un seul bouton en avant sur toute la page ; puis de quoi noter ; puis l'histoire, la plus récente d'abord.
    expect(net(await p.locator('.c-fiche-attend').innerText())).toContain('Le virement est parti');
    expect(await p.locator('main .c-btn-principal').count()).toBe(1);
    expect(await premierFait(p)).toMatch(/^\d\d:\d\d Nour Ayari a clos la demande S-\d{4}/);
    // Les mots de la cliente se lisent sur sa ligne ; la demande s'ouvre dans le Support.
    const demande = faits(p).filter({ hasText: `Le virement est parti ${k}` });
    expect(net(await demande.innerText())).toMatch(/Dr Ines Hamdi a écrit, demande S-\d{4} Le virement est parti \S+ Bonjour, vous pouvez vérifier \?$/);
    expect(await demande.locator('a').getAttribute('href')).toMatch(/^#\/support\?demande=[0-9a-f-]{36}$/);
    // De chaque côté, ce qu'on cherche des yeux : chaque bloc a son nom.
    const blocs = (ou: string) => p.locator(`.c-fc-${ou} h2`).allInnerTexts().then((x) => x.map(net));
    expect(await blocs('gauche')).toEqual(['Son abonnement', 'Qui entre chez elle', 'Son dossier, avec son accord']);
    expect(await blocs('droite')).toEqual(['Son arrivée', 'Son argent', 'Pièces émises', 'Ce qu\'elle utilise']);
    // Trois colonnes, deux, puis une : jamais l'une sur l'autre, et la page ne déborde pas.
    const poses = () => p.evaluate(() => {
      const r = (s: string) => { const b = document.querySelector(s)?.getBoundingClientRect(); return b ? { g: Math.round(b.left), d: Math.round(b.right), h: Math.round(b.top), b: Math.round(b.bottom) } : { g: 0, d: 0, h: 0, b: 0 }; };
      const f = r('.c-fc-fil'), a = r('.c-fc-bloc-abonnement'), z = r('.c-fc-bloc-argent');
      return { abonnement: a.d <= f.g ? 'à gauche' : a.h >= f.b ? 'dessous' : 'sur l\'histoire', argent: z.g >= f.d ? 'à droite' : z.d <= f.g && z.h >= a.b ? 'à gauche, sous l\'abonnement' : z.h >= f.b && z.h >= a.b ? 'dessous, sous l\'abonnement' : 'sur l\'histoire',
        deborde: document.documentElement.scrollWidth > document.documentElement.clientWidth };
    });
    const attendues: [number, Awaited<ReturnType<typeof poses>>][] = [
      [1440, { abonnement: 'à gauche', argent: 'à droite', deborde: false }], [1280, { abonnement: 'à gauche', argent: 'à gauche, sous l\'abonnement', deborde: false }],
      [820, { abonnement: 'dessous', argent: 'dessous, sous l\'abonnement', deborde: false }],
    ];
    for (const [largeur, attendu] of attendues) {
      await p.setViewportSize({ width: largeur, height: 900 });
      await expect.poll(poses, { message: `à ${largeur}` }).toEqual(attendu);
    }
    await fermer(p);
  }, 60_000);

  it('ce qui vient de se passer se tape d\'abord : Entrée le garde en note, « Appel… » et « Rappeler… » le reprennent sans le retaper', async () => {
    const p = await ouvrir(jS);
    await lue(p);
    // Trop court : refusé sous le champ, qui garde le curseur et ce qu'on a tapé ; le refus part dès qu'on reprend.
    await barre(p).fill('ok');
    await p.keyboard.press('Enter');
    await expect.poll(() => p.locator('.c-hi-refus').innerText().then(net).catch(() => '')).toBe('Écris d\'abord ce qui s\'est passé, en trois lettres au moins.');
    expect([await barre(p).inputValue(), await barre(p).getAttribute('aria-invalid')]).toEqual(['ok', 'true']);
    await barre(p).fill(`Elle passera au salon ${k}`);
    expect(await p.locator('.c-hi-refus').count()).toBe(0);
    await p.keyboard.press('Enter');
    await expect.poll(() => toast(p), { timeout: 10_000 }).toBe('C\'est noté dans son histoire.');
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(new RegExp(`^\\d\\d:\\d\\d Nour Ayari a laissé une note à l'équipe Elle passera au salon ${k}$`));
    expect(await barre(p).inputValue()).toBe('');

    // Un appel : ce qu'on avait tapé est déjà dans la fenêtre, et la ligne du haut se vide une fois l'appel noté.
    await barre(p).fill(`Elle prend la paie en janvier ${k}`);
    await cliquer(p.getByRole('button', { name: 'Appel…', exact: true }));
    const f = p.getByRole('dialog');
    await expect.poll(() => f.locator('textarea').inputValue().catch(() => '')).toBe(`Elle prend la paie en janvier ${k}`);
    await cliquer(f.getByRole('button', { name: 'Ranger la note', exact: true }));
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(new RegExp(`Nour Ayari a appelé, on s'est parlé Elle prend la paie en janvier ${k}$`));
    expect(await barre(p).inputValue()).toBe('');

    // Un rappel : demain d'office, une semaine d'un clic ; il s'annonce sous la ligne, et part avec « C'est fait ».
    await barre(p).fill(`Le contrat est-il signé ? ${k}`);
    await cliquer(p.getByRole('button', { name: 'Rappeler…', exact: true }));
    await expect.poll(() => f.locator('textarea').inputValue().catch(() => '')).toBe(`Le contrat est-il signé ? ${k}`);
    expect(await f.getByLabel('Le jour', { exact: true }).inputValue()).toBe(plusJours(aujourdhuiATunis(), 1));
    await cliquer(f.getByRole('radio', { name: 'Dans une semaine', exact: true }));
    const jour = plusJours(aujourdhuiATunis(), 7);
    expect(await f.getByLabel('Le jour', { exact: true }).inputValue()).toBe(jour);
    await cliquer(f.getByRole('button', { name: 'Poser le rappel', exact: true }));
    const prevu = p.locator('.c-fc-rappels li').filter({ hasText: `Le contrat est-il signé ? ${k}` });
    await expect.poll(() => prevu.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toBe(net(`Rappel prévu ${jourProche(jour, aujourdhuiATunis())} Le contrat est-il signé ? ${k} C'est fait Retirer`));
    // Il n'attend pas encore : « Ce qui attend » ne le dit pas avant son jour.
    expect(net(await p.locator('.c-fiche-attend').innerText())).not.toContain('Le contrat est-il signé');
    await cliquer(prevu.getByRole('button', { name: 'Retirer', exact: true }));
    await expect.poll(() => prevu.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toContain('Nour Ayari a retiré le rappel prévu');
    await fermer(p);
  }, 90_000);

  it('un rappel vient à son jour, sur la fiche et dans « Aujourd\'hui » ; « C\'est fait » le termine, d\'un écran comme de l\'autre', async () => {
    for (const t of ['Le chèque est-il passé ?', 'Lui montrer la caisse.']) {
      await admin.query('insert into plateforme.rappel_client (entreprise, le, texte, pose_par, pose_le) values ($1, $2, $3, $4, now() - interval \'3 days\')', [client, aujourdhuiATunis(), `${t} ${k}`, nour]);
    }
    const p = await ouvrir(jS), attend = p.locator('.c-fiche-attend li');
    await lue(p);
    const sien = attend.filter({ hasText: `Le chèque est-il passé ? ${k}` });
    await expect.poll(() => sien.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Rappel prévu aujourd'hui, posé par Nour Ayari Le chèque est-il passé \? \S+ C'est fait$/);
    await cliquer(sien.getByRole('button', { name: 'C\'est fait', exact: true }));
    await expect.poll(() => sien.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toMatch(/Nour Ayari a fait le rappel prévu aujourd'hui/);
    // L'autre, depuis l'accueil : ce qu'il disait s'y lit, et le même mot le termine.
    await p.goto(`${serveur.adresse}/console/#/`);
    const ligne = p.locator('main li').filter({ hasText: `Lui montrer la caisse. ${k}` });
    await expect.poll(() => ligne.count(), { timeout: 15_000 }).toBe(1);
    expect(net(await ligne.innerText())).toContain(nom);
    await cliquer(ligne.getByRole('button', { name: 'C\'est fait', exact: true }));
    await expect.poll(() => ligne.count(), { timeout: 10_000 }).toBe(0);
    expect(Number((await admin.query('select count(*) n from plateforme.rappel_client where entreprise = $1 and fait_le is null and le <= $2', [client, aujourdhuiATunis()])).rows[0].n)).toBe(0);
    await fermer(p);
  }, 60_000);

  it('le mot pour toute l\'équipe se pose, se change et se retire en haut de la fiche ; Échap ne garde rien', async () => {
    const p = await ouvrir(jS), mot = p.locator('.c-fc-epingle'), zone = mot.locator('textarea');
    await lue(p);
    await cliquer(p.getByRole('button', { name: 'Épingler un mot pour l\'équipe', exact: true }));
    await expect.poll(() => p.evaluate(() => document.activeElement?.tagName)).toBe('TEXTAREA');
    await zone.fill('Un brouillon');
    await p.keyboard.press('Escape');
    await expect.poll(() => zone.count()).toBe(0);
    await cliquer(p.getByRole('button', { name: 'Épingler un mot pour l\'équipe', exact: true }));
    expect(await zone.inputValue()).toBe('');
    await zone.fill('Appeler après 14 h, le matin est pris.');
    await cliquer(mot.getByRole('button', { name: 'Épingler', exact: true }));
    await expect.poll(() => mot.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Appeler après 14 h, le matin est pris\. Épinglé par Nour, \d+(er)? \S+ ?Changer$/);
    // La direction lit le même mot, le change, puis le retire.
    const d = await ouvrir(jD), leMot = d.locator('.c-fc-epingle');
    await expect.poll(() => leMot.innerText().then(net).catch(() => ''), { timeout: 20_000 }).toContain('Appeler après 14 h');
    await cliquer(leMot.getByRole('button', { name: 'Changer', exact: true }));
    expect(await leMot.locator('textarea').inputValue()).toBe('Appeler après 14 h, le matin est pris.');
    await leMot.locator('textarea').fill('Appeler après 16 h.');
    await cliquer(leMot.getByRole('button', { name: 'Épingler', exact: true }));
    await expect.poll(() => leMot.innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Appeler après 16 h\. Épinglé par Amira, \d+(er)? \S+ ?Changer$/);
    await cliquer(leMot.getByRole('button', { name: 'Changer', exact: true }));
    await cliquer(leMot.getByRole('button', { name: 'Retirer', exact: true }));
    await expect.poll(() => d.getByRole('button', { name: 'Épingler un mot pour l\'équipe', exact: true }).count(), { timeout: 10_000 }).toBe(1);
    await fermer(d); await fermer(p);
  }, 60_000);

  it('« Je n\'arrive plus à entrer » : qui attend se voit, jusqu\'à quelle heure, et ce qui la laisse entrer ; la direction lève l\'attente, le support non', async () => {
    const jusqu = new Date(Date.now() + 14 * 60_000);
    await admin.query('insert into socle.tentative (cle, erreurs, attente_jusqu_au, derniere) values ($1, 5, $2, now()) on conflict (cle) do update set erreurs = 5, attente_jusqu_au = excluded.attente_jusqu_au, derniere = now()', [freinee, jusqu]);
    const p = await ouvrir(jS), entre = (q: Page) => q.locator('section[aria-labelledby="fiche-entre"]'), sami = (q: Page) => entre(q).locator('li').filter({ hasText: 'Sami Brik' });
    await expect.poll(() => sami(p).innerText().then(net).catch(() => ''), { timeout: 20_000 })
      .toBe(net(`SB Sami Brik Commercial Attend jusqu'à ${heureDe(jusqu.toISOString())} 5 mots de passe faux. « Mot de passe oublié », sur l'écran de connexion, laisse entrer tout de suite.`));
    // Sa propriétaire d'abord, avec son adresse ; personne d'autre n'attend ; et le support n'a pas de geste qu'il ne peut pas faire.
    expect((await entre(p).locator('li b').allInnerTexts()).map(net)).toEqual(['Dr Ines Hamdi', 'Sami Brik']);
    expect(await entre(p).getByRole('button').count()).toBe(0);
    await fermer(p);
    const d = await ouvrir(jD);
    await expect.poll(() => sami(d).count(), { timeout: 20_000 }).toBe(1);
    await cliquer(sami(d).getByRole('button', { name: 'Lever l\'attente…', exact: true }));
    const f = d.getByRole('dialog');
    await f.locator('textarea').fill('Elle a rappelé, c\'est bien elle');
    await cliquer(f.locator('.c-dialogue-pied .c-btn-principal'));
    await expect.poll(() => f.count(), { timeout: 10_000 }).toBe(0);
    await expect.poll(() => sami(d).innerText().then(net).catch(() => ''), { timeout: 10_000 }).not.toContain('Attend jusqu\'à');
    expect((await admin.query('select 1 from socle.tentative where cle = $1 and attente_jusqu_au > now()', [freinee])).rowCount).toBe(0);
    await fermer(d);
  }, 60_000);

  it('l\'histoire se filtre par famille et se lit jusqu\'au bout ; ce qu\'on a déjà lu reste quand une note s\'ajoute', async () => {
    const p = await ouvrir(jS), pilule = (n: string) => p.locator('.c-hi .c-pilule').filter({ hasText: n }), suite = p.getByRole('button', { name: 'Voir la suite', exact: true });
    await lue(p);
    const tout = await total();
    expect([await faits(p).count(), await pilule('Tout').getAttribute('aria-pressed')]).toEqual([30, 'true']);
    await cliquer(suite);
    await expect.poll(() => faits(p).count(), { timeout: 10_000 }).toBe(tout);
    await expect.poll(() => suite.count()).toBe(0);
    // Tout est lu : une note de plus passe devant, et rien de ce qu'on lisait ne se referme.
    await barre(p).fill(`Une note de plus ${k}`);
    await p.keyboard.press('Enter');
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toContain(`Une note de plus ${k}`);
    expect(await faits(p).count()).toBe(tout + 1);
    // Une famille seule : le nombre du filtre est celui de ses lignes.
    await cliquer(pilule('Abonnement'));
    await expect.poll(() => pilule('Abonnement').getAttribute('aria-pressed')).toBe('true');
    const n = Number(net(await pilule('Abonnement').locator('.c-pilule-n').innerText()));
    await expect.poll(() => faits(p).count(), { timeout: 10_000 }).toBe(n);
    expect(await faits(p).evaluateAll((l) => [...new Set(l.map((x) => x.getAttribute('data-sorte')))])).toEqual(['abonnement']);
    // Et la suite d'un filtre ne garde que sa famille.
    await cliquer(pilule('Échanges'));
    const echanges = Number(net(await pilule('Échanges').locator('.c-pilule-n').innerText()));
    await cliquer(suite);
    await expect.poll(() => faits(p).count(), { timeout: 10_000 }).toBe(echanges);
    expect((await faits(p).evaluateAll((l) => l.map((x) => x.getAttribute('data-sorte')))).filter((x) => x === 'abonnement' || x === 'geste')).toEqual([]);
    await cliquer(pilule('Tout'));
    await expect.poll(() => premierFait(p), { timeout: 10_000 }).toContain(`Une note de plus ${k}`);
    await fermer(p);
  }, 60_000);

  it('les adresses d\'avant mènent encore : chaque onglet garde les colonnes à côté, et « précédent » revient à l\'histoire', async () => {
    const p = await ouvrir(jD), courant = () => p.locator('.c-fc-onglets [aria-current="page"]').innerText().then(net).catch(() => '');
    await lue(p);
    expect(await courant()).toBe('Histoire');
    for (const [onglet, texte, section] of [['factures', 'Factures', 'fiche-factures'], ['support', 'Demandes 2', 'fiche-support'], ['membres', 'Membres 2', 'fiche-membres'], ['abonnement', 'Abonnement', 'fiche-abo']] as const) {
      await cliquer(p.locator('.c-fc-onglets a').filter({ hasText: texte.split(' ')[0] ?? '' }));
      await expect.poll(courant, { message: onglet }).toBe(texte);
      expect(await p.evaluate(() => location.hash)).toBe(`#/clients/${client}?onglet=${onglet}`);
      expect([await p.locator(`section[aria-labelledby="${section}"]`).isVisible(), await p.locator('.c-hi').count(), await p.locator('section[aria-labelledby="fiche-argent"]').isVisible()], onglet).toEqual([true, 0, true]);
      await p.goBack();
      await expect.poll(courant, { message: `${onglet}, puis précédent` }).toBe('Histoire');
    }
    // Un paiement reçu hors de la plateforme se lit dans « Factures », et compte dans ce qu'elle a déjà payé.
    await p.goto(`${serveur.adresse}/console/#/clients/${client}?onglet=factures`);
    await expect.poll(() => p.locator('section[aria-labelledby="fiche-factures"] .c-fa-liste li').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Reçu le \d\d\/\d\d\/\d{4} F-2026-12 690,000 DT Virement$/i);
    expect(net(await p.locator('section[aria-labelledby="fiche-argent"]').innerText())).toMatch(/^Son argent Rien à régler Déjà payé 690,000 DT$/);
    // « Journal », l'onglet d'avant : l'histoire, sur ce qui touche à l'abonnement.
    await p.goto(`${serveur.adresse}/console/#/clients/${client}?onglet=journal`);
    await expect.poll(() => p.locator('.c-hi .c-pilule[aria-pressed="true"]').innerText().then(net).catch(() => ''), { timeout: 10_000 }).toMatch(/^Abonnement \d+$/);
    expect(await courant()).toBe('Histoire');
    // Le journal de la console, pour ce client, reste à un clic.
    await expect.poll(() => p.locator('.c-hi-pied a').getAttribute('href').catch(() => '')).toBe(`#/journal?entreprise=${client}`);
    await fermer(p);
  }, 60_000);

  // (1.390.501, base 0336) Deux propriétaires : la procédure de reprise les prévient et les remplace tous les deux ; la page le dit avant chaque geste.
  it('une entreprise à deux propriétaires : la reprise les nomme tous les deux, avant de s\'ouvrir et avant de se confirmer', async () => {
    const un = await inscrire(`reprise-un-${k}@exemple.tn`, 'Amine Reprise'), deux = await inscrire(`reprise-deux-${k}@exemple.tn`, 'Salma Reprise'), acheteur = `reprise-acheteur-${k}@exemple.tn`;
    await inscrire(acheteur, 'Un Acheteur');
    const ent = String((await api('POST', '/entreprises', un.jeton, { raisonSociale: `Atelier Des Deux ${k}` })).corps.id);
    await admin.query(`insert into socle.membre (utilisateur, entreprise, roles, depuis, proprietaire_depuis) values ($1, $2, '{proprietaire}', now(), now())`, [deux.id, ent]);
    const p = await ouvrir(jD, { hash: `#/clients/${ent}` });
    await p.locator('.c-fc-rares summary').waitFor({ timeout: 20_000 });
    if (!await p.getByRole('button', { name: 'Ouvrir une procédure…' }).isVisible()) await cliquer(p.locator('.c-fc-rares summary'));
    await cliquer(p.getByRole('button', { name: 'Ouvrir une procédure…' }));
    const f = p.getByRole('dialog');
    const avant = net(await f.innerText());
    expect(avant).toContain('Amine Reprise et Salma Reprise sont propriétaires : prévenus dans leur application, ils ont 15 jours pour s\'y opposer, et le repreneur les remplace.');
    expect(avant).toContain('L\'un d\'eux garde l\'entreprise ? Mets-le comme repreneur : il reste seul propriétaire, puis nomme qui il veut.');
    await p.screenshot({ path: path.join(PHOTOS, 'console-reprise-a-deux-1.png') });
    await cliquer(f.getByRole('radio', { name: 'Cession' }).or(f.getByText('Cession', { exact: true })).first());
    await f.locator('input').nth(await f.locator('input[type="radio"]').count()).fill('Un Acheteur');
    await f.locator('input[type="email"]').fill(acheteur);
    await f.locator('textarea').fill('L\'entreprise est vendue, acte reçu');
    await cliquer(f.getByRole('button', { name: 'Ouvrir la procédure' }));
    const carte = p.locator('.c-reprise').first();
    await expect.poll(async () => net(await carte.innerText().catch(() => '')), { timeout: 15_000 }).toMatch(/Propriétaires actuels, prévenus dans leur application Amine Reprise et Salma Reprise · /);
    // Les trois pièces vues, le délai passé, un autre l'a ouverte : on peut confirmer, et on lit qui s'en va.
    await admin.query(`update plateforme.reprise set opposition_jusqu_au = $2::date - 1, ouverte_par = (select id from socle.utilisateur where email = $3),
      pieces = (select jsonb_object_agg(x, jsonb_build_object('par', $4::uuid, 'le', now())) from unnest(array['acte', 'registre', 'identite']) x) where entreprise = $1`, [ent, aujourdhuiATunis(new Date()), `page-support-${k}@exemple.tn`, un.id]);
    await p.reload();
    await cliquer(p.getByRole('button', { name: 'Confirmer la reprise…' }));
    expect(net(await p.getByRole('dialog').innerText())).toContain('Amine Reprise et Salma Reprise quittent son équipe et ne voient plus le dossier.');
    await p.screenshot({ path: path.join(PHOTOS, 'console-reprise-a-deux-2.png') });
    await fermer(p);
    expect(erreurs).toEqual([]);
  }, 90_000);

  it('au téléphone : trois chiffres d\'abord, puis ce qui attend, huit faits, et toute l\'histoire sur demande ; les colonnes suivent dans l\'ordre', async () => {
    const p = await ouvrir(jS, { largeur: 390 }), trois = p.locator('.c-fc-trois');
    await lue(p);
    expect((await trois.locator(':scope > *').allInnerTexts()).map(net)).toEqual(['Reste à régler Rien', 'Demandes 1 ouverte', expect.stringMatching(/^Pièces, .+ 0$/)]);
    expect(await faits(p).count()).toBe(8);
    const haut = (s: string) => p.locator(s).first().evaluate((x) => Math.round(x.getBoundingClientRect().top + scrollY));
    const ordre = [await haut('.c-fc-tete'), await haut('.c-fc-trois'), await haut('.c-fiche-attend'), await haut('.c-hi-barre'), await haut('.c-hi'), await haut('.c-fc-bloc-abonnement'), await haut('.c-fc-bloc-argent'), await haut('.c-fc-bloc-entre'), await haut('.c-fc-bloc-pieces')];
    expect(ordre).toEqual([...ordre].sort((a, b) => a - b));
    expect(await p.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true);
    // Un chiffre descend à son bloc ; les demandes ouvrent leur onglet.
    await cliquer(trois.locator('button').first());
    await expect.poll(() => p.locator('#fiche-argent').evaluate((x) => { const b = x.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; }), { timeout: 5_000 }).toBe(true);
    await cliquer(p.getByRole('button', { name: 'Voir toute son histoire', exact: true }));
    await expect.poll(() => faits(p).count()).toBe(30);
    await cliquer(trois.locator('a'));
    await expect.poll(() => p.evaluate(() => location.hash)).toBe(`#/clients/${client}?onglet=support`);
    await fermer(p);
  }, 60_000);

  it('au téléphone, « Noter », « Appel… » et « Rappeler… » se partagent la ligne du champ, et chaque mot tient entier dans son bouton, même sur le plus petit écran', async () => {
    for (const largeur of [390, 320]) {
      const p = await ouvrir(jS, { largeur });
      await lue(p);
      const { champ, boutons } = await p.locator('.c-hi-barre').evaluate((f) => {
        const r = (x: Element | null) => { const b = x?.getBoundingClientRect(); return { debut: b?.left ?? 0, fin: b?.right ?? 0, haut: b?.top ?? 0 }; };
        // Ce que le mot et son icône demandent, contre ce que le bouton leur laisse entre ses marges.
        const points = (v: string) => Number(v.replace('px', ''));
        const serre = (b: Element) => { const c = getComputedStyle(b), d = document.createRange(); d.selectNodeContents(b); return d.getBoundingClientRect().width - (b.clientWidth - points(c.paddingLeft) - points(c.paddingRight)); };
        return { champ: r(f.querySelector('.c-champ')), boutons: [...f.querySelectorAll('.c-btn')].map((b) => ({ mot: (b.textContent ?? '').trim(), ...r(b), serre: serre(b) })) };
      });
      expect(boutons.map((b) => b.mot)).toEqual(['Noter', 'Appel…', 'Rappeler…']);
      expect(boutons.filter((b) => b.serre > 1).map((b) => `${b.mot} à ${largeur} : ${b.serre}`)).toEqual([]);
      expect(new Set(boutons.map((b) => Math.round(b.haut))).size).toBe(1);
      expect(Math.abs((boutons[0]?.debut ?? 0) - champ.debut)).toBeLessThan(1);
      expect(Math.abs((boutons.at(-1)?.fin ?? 0) - champ.fin)).toBeLessThan(1);
      await fermer(p);
    }
  }, 60_000);

  it('en clair et en sombre, à l\'ordinateur et au téléphone, l\'instrument ne trouve rien sur la fiche ; en langue factice, tout vient du catalogue', async () => {
    await admin.query('insert into socle.tentative (cle, erreurs, attente_jusqu_au, derniere) values ($1, 5, now() + interval \'14 minutes\', now()) on conflict (cle) do update set erreurs = 5, attente_jusqu_au = excluded.attente_jusqu_au, derniere = now()', [freinee]);
    await admin.query('insert into plateforme.note_epinglee (entreprise, texte, par, le) values ($1, \'Appeler après 14 h.\', $2, now()) on conflict (entreprise) do update set texte = excluded.texte', [client, nour]);
    await admin.query('insert into plateforme.rappel_client (entreprise, le, texte, pose_par, pose_le) values ($1, $2, \'Le chèque est-il passé ?\', $3, now()), ($1, $4, \'La paie de janvier\', $3, now())', [client, aujourdhuiATunis(), nour, plusJours(aujourdhuiATunis(), 7)]);
    const fiche = `#/clients/${client}`, pret = async (p: Page) => { await p.locator('.c-hi-fait').first().waitFor({ timeout: 20_000 }); };
    const ECRANS: EcranConsole[] = [
      { nom: 'fiche-page', hash: fiche, geste: pret },
      { nom: 'fiche-page-trop-court', hash: fiche, geste: async (p) => { await pret(p); await barre(p).fill('ok'); await p.keyboard.press('Enter'); await p.locator('.c-hi-refus').waitFor(); } },
      { nom: 'fiche-page-mot', hash: fiche, geste: async (p) => { await pret(p); await cliquer(p.locator('.c-fc-epingle .c-fc-lien')); await p.locator('.c-fc-epingle textarea').waitFor(); } },
      { nom: 'fiche-page-rappel', hash: fiche, geste: async (p) => { await pret(p); await cliquer(p.locator('.c-hi-barre button').last()); await p.getByRole('dialog').waitFor(); } },
      { nom: 'fiche-page-membres', hash: `${fiche}?onglet=membres`, geste: async (p) => { await p.locator('.c-personnes li').first().waitFor({ timeout: 20_000 }); } },
      { nom: 'fiche-page-factures', hash: `${fiche}?onglet=factures`, geste: async (p) => { await p.locator('.c-fa-liste li').first().waitFor({ timeout: 20_000 }); } },
      { nom: 'fiche-page-demandes', hash: `${fiche}?onglet=support`, geste: async (p) => { await p.locator('.c-fiche-demandes li').first().waitFor({ timeout: 20_000 }); } },
      { nom: 'fiche-page-abonnement', hash: `${fiche}?onglet=abonnement`, geste: async (p) => { await p.locator('.c-faits').first().waitFor({ timeout: 20_000 }); } },
    ];
    const { faux, vus } = await mesurerLaConsole({ ecrans: ECRANS, ouvrir: (e, o) => ouvrir(jD, { hash: e.hash, ...o }), photos: PHOTOS });
    expect(faux).toEqual([]);
    expect(vus).toBe(ECRANS.length * 4);
    expect(erreurs).toEqual([]);
  }, 240_000);
});
