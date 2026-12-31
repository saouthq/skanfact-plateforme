// « Travaux et envois » (docs/console.md C25, C69 et § 1.390.523 ; web/console/src/ecrans/Travaux.tsx), dans tous ses états :
//  - ce qui arrête tout se lit d'abord, par ce que ça empêche ; un seul bouton principal, celui de la première chose à faire ;
//  - ce que l'entreprise seule peut corriger, puis, à part, ce qui repart tout seul : lui n'attend personne et ne se compte pas ;
//  - chez qui ça part : une ligne par partenaire que le serveur emploie, ses refus en rouge ; les autres se nomment ensemble ;
//  - les treize tâches du serveur se comptent en une phrase et se lisent d'un geste ;
//  - la technique débloque sans jamais savoir de quel client il s'agit ;
//  - du grand écran au petit téléphone, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et ce qui se touche se touche ;
//  - « Tout part » quand c'est vrai, « La TTN est en pause » quand on l'a voulu, « Non mesuré » quand rien n'a laissé de trace.
// La page est la vraie ; la réponse du serveur se retouche pour choisir l'état, sauf pour les deux métiers, lus tels que le serveur les répond.
// (Les mots, seuls, dans tests/console/travaux-en-mots-1390-523.test.ts ; les gestes, dans console-travaux.test.ts et console-travaux-pause.test.ts.)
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
import type { ARegarder, Partenaire, Pause, Travaux } from '../../web/console/src/travaux.ts';
import { cliquer } from '../cliquer.ts';

const RACINE = path.join(import.meta.dirname, '../..');
const MDP = 'Un-bon-mot-de-passe';
const net = (t: string) => t.replace(/[\s\u202f\u00a0]+/g, ' ').trim();
const MIN = 60_000, HEURE = 60 * MIN;
// Un nom et un motif où un mot est plus long que l'écran d'un téléphone : ils se coupent, ils ne poussent pas la page.
const CLIENT = 'Société DistributionAlimentaireInternationaleDuSahel', RAISON = 'maintenance_de_la_plateforme_annoncee_de_22h_a_minuit';

describe('les travaux et les envois de la console (1.390.523)', () => {
  let navigateur: Browser, serveur: Awaited<ReturnType<typeof demarrer>>;
  const admin = new pg.Client({ connectionString: inject('pgAdmin') });
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), 'web-console-523-')), veille = path.join(dossier, 'veille.json');
  const erreurs: string[] = [];
  let jD = '', jT = '', client = '';

  const api = async (methode: string, chemin: string, jeton?: string, corps?: unknown) => {
    const r = await fetch(`${serveur.adresse}/v1${chemin}`, {
      method: methode, headers: { ...(jeton ? { authorization: `Bearer ${jeton}` } : {}), ...(corps === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(corps === undefined ? {} : { body: JSON.stringify(corps) }), signal: AbortSignal.timeout(20_000),
    });
    const texte = await r.text();
    return { statut: r.status, corps: (texte ? JSON.parse(texte) : {}) as Record<string, unknown> };
  };
  const connexion = async (email: string) => String((await api('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  // Quelqu'un de l'équipe, et sa session de console.
  const equipier = async (role: 'direction' | 'technique', nom: string) => {
    const email = `t523-${role}-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
    const secret = /secret=([A-Z2-7]+)/.exec(String((await api('POST', '/moi/code', await connexion(email), { methode: 'application' })).corps.adresseApplication))?.[1] ?? '';
    await ajouterALEquipe(admin, email, role, 'essai des travaux');
    const r = await api('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Essai', type: 'navigateur' } });
    return String((await api('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret), Date.now()) })).corps.jeton);
  };
  type Retouche = (d: Travaux) => Travaux;
  const ouvrir = async (o: { jeton?: string; largeur?: number; doigt?: boolean; retouche?: Retouche } = {}) => {
    const cx = await navigateur.newContext({ viewport: { width: o.largeur ?? 1440, height: 900 }, locale: 'fr-FR', timezoneId: 'Africa/Tunis', serviceWorkers: 'block', ...(o.doigt ? { hasTouch: true, isMobile: true } : {}) });
    await cx.addInitScript((j) => { sessionStorage.setItem('skanfact.console.jeton', j); }, o.jeton ?? jD);
    const p = await cx.newPage(), { retouche } = o;
    p.on('pageerror', (e) => erreurs.push(e.message));
    if (retouche) await p.route(/\/v1\/console\/service\/travaux$/, async (r) => { const reponse = await r.fetch(); await r.fulfill({ response: reponse, json: retouche(await reponse.json() as Travaux) }); });
    await p.goto(`${serveur.adresse}/console/#/service/travaux`);
    await p.locator('.c-tr-seul').waitFor({ timeout: 20_000 });
    return p;
  };
  // La page se relit toute seule : une réponse qu'on retouchait quand elle se ferme n'est pas une erreur.
  const fermer = async (p: Page) => { await p.unrouteAll({ behavior: 'ignoreErrors' }); await p.context().close(); };
  const etat = (p: Page) => p.locator('.c-vs-etat').innerText().then(net);
  const groupe = (p: Page, g: 'entreprise' | 'seuls') => p.locator(`.c-tr-groupe[data-groupe="${g}"]`);
  const deplier = async (p: Page) => { const autres = p.locator('.c-tr-groupe .c-vs-suite button[aria-expanded="false"]'); while (await autres.count()) await cliquer(autres.first()); };

  // ── Les états, retouchés sur la vraie réponse : tout branché, tout passé, quatorze jours d'envois. Aujourd'hui : quatre factures dont une refusée, une
  // signature, quarante e-mails dont trois relances, et un que le relais a refusé. ──
  const COMPTES: Record<string, Record<string, number>> = {
    facteur: { avancees: 2 }, contrats: { contrats: 4, emises: 3, refusees: 1 }, facturier: { emises: 1, refusees: 0 }, postier: { alertes: 1 },
    chaines: { chaines: 12, maillons: 14_860, cassees: 0, contenus: 3, pieces: 61, contenusCasses: 0 },
  };
  const DU_JOUR: Record<Partenaire, [number, number]> = { ttn: [4, 1], signature: [1, 0], sms: [0, 0], paiements: [0, 0], relances: [3, 0], courriel: [40, 1] };
  const calme: Retouche = (d) => ({
    ...d, branches: { ttn: true, courriel: true, signature: true, sms: true, paiements: true, lecture: true, facture: true }, aRegarder: [], pauses: [], enPanne: { n: 0, depuis: null, heures: 4 },
    tours: d.tours.map((t) => ({ ...t, etat: t.nom === 'contrats' ? 'refus' : 'bon', tour: { le: d.maintenant, dureeMs: 20, ok: true, compte: COMPTES[t.nom] ?? {}, echecLe: null, echec: null } })),
    partenaires: d.partenaires.map((p) => ({
      nom: p.nom,
      jours: p.jours.map((j, k) => { const [n, refus] = k === 13 ? DU_JOUR[p.nom] : [p.nom === 'sms' ? 0 : (k * 7) % 11, 0]; return { jour: j.jour, n, bons: n - refus, refus }; }),
      heures: p.heures.map((h, k) => ({ heure: h.heure, n: k % 3, bons: k % 3, refus: 0 })),
    })),
    ttn: { enFile: 2, medianeS: 38 },
  });
  const envoi = (d: Travaux, k: number, x: Partial<ARegarder>): ARegarder => ({
    sorte: 'ttn', cle: (0xC0000000 + k).toString(16).toUpperCase(), entreprise: { id: client, nom: k % 2 ? CLIENT : `Atelier ${k}` }, statut: 'refusee', essais: 1, prochain: null, deposeLe: null,
    depuis: new Date(Date.parse(d.maintenant) - (k + 1) * HEURE).toISOString(), pieces: null, attente: 'entreprise', motifCle: 'ttn.refusee', motifTexte: null, ...x,
  });
  const seul = (d: Travaux, k: number) => envoi(d, k, { statut: 'a_envoyer', essais: 2, prochain: new Date(Date.parse(d.maintenant) + 5 * MIN).toISOString(), attente: 'seul', motifCle: 'ttn.injoignable' });
  const suite = (n: number, debut = 0) => Array.from({ length: n }, (_, k) => debut + k);
  const pause = (d: Travaux): Pause => ({ id: 'p1', partenaire: 'ttn', le: d.maintenant, jusquAu: new Date(Date.parse(d.maintenant) + 4 * HEURE).toISOString(), motif: `panne chez elle, ${RAISON}`, par: 'Abderrahmane Ben Mustapha', leveeLe: null, enCours: true });
  // Tout va mal : le facteur arrêté depuis deux heures, une chaîne cassée, la TTN qui ne prend plus rien, onze envois chez l'entreprise, neuf qui repartent tout seuls.
  const mal: Retouche = (d) => {
    const c = calme(d), avant = new Date(Date.parse(d.maintenant) - 2 * HEURE).toISOString();
    return { ...c, enPanne: { n: 9, depuis: new Date(Date.parse(d.maintenant) - 6 * HEURE).toISOString(), heures: 4 }, aRegarder: [...suite(11).map((k) => envoi(d, k, {})), ...suite(9, 20).map((k) => seul(d, k))],
      tours: c.tours.map((t) => (t.nom === 'facteur' && t.tour ? { ...t, etat: 'arrete', tour: { ...t.tour, le: avant } } : t.nom === 'chaines' && t.tour ? { ...t, etat: 'casse', tour: { ...t.tour, compte: { ...t.tour.compte, cassees: 1 } } } : t)) };
  };

  beforeAll(async () => {
    await admin.connect();
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
    await build({ configFile: path.join(RACINE, 'web/vite.config.ts'), logLevel: 'silent', build: { outDir: path.join(dossier, 'web'), emptyOutDir: true } });
    serveur = await demarrer({ ...lireConfiguration({ SKANFACT_BASE: inject('pgApp'), SKANFACT_ENVIRONNEMENT: 'test', SKANFACT_VEILLE_FICHIER: veille,
      SKANFACT_TTN: 'http://127.0.0.1:9', SKANFACT_TTN_MS: '3600000' }), port: 0, web: path.join(dossier, 'web'), livreurMs: 60_000 });
    navigateur = await chromium.launch();
    jD = await equipier('direction', 'Amira Essai');
    jT = await equipier('technique', 'Abderrahmane Ben Mustapha');
    const email = `t523-client-${Date.now()}@exemple.tn`;
    await api('POST', '/inscription', undefined, { email, nom: 'Sonia Essai', motDePasse: MDP });
    client = String((await api('POST', '/entreprises', await connexion(email), { raisonSociale: CLIENT })).corps.id);
    // Ses envois, sans leur pièce : la TTN ne répondait pas, et une facture refusée.
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into ventes.envoi_ttn (piece, entreprise, statut, essais, prochain_essai, motif, cree_le, cree_par)
      select gen_random_uuid(), $1, s, 2, now() + interval '40 minutes', m::jsonb, now() - interval '20 minutes', (select id from socle.utilisateur where email = $2)
        from (values ('a_envoyer', '{"cle":"ttn.injoignable","valeurs":{}}'), ('refusee', '{"cle":"ttn.refusee","valeurs":{}}')) v(s, m)`, [client, email]);
    await admin.query('commit');
  }, 180_000);
  afterAll(async () => {
    await navigateur?.close(); await serveur?.arreter(); await admin.end();
    fs.rmSync(dossier, { recursive: true, force: true });
  });
  beforeEach(() => { fs.utimesSync(veille, new Date(), new Date()); });

  it('ce qui arrête tout se lit d\'abord, par ce que ça empêche ; un seul bouton principal, celui de la première chose à faire', async () => {
    const p = await ouvrir({ retouche: mal }), arrets = p.locator('.c-tr-bloque .c-vs-sujet');
    expect(await etat(p)).toBe('14 choses à débloquer 2 tâches du serveur ne vont pas, des factures n\'arrivent plus à la TTN, 11 envois attendent l\'entreprise.');
    expect((await arrets.allInnerTexts()).map(net)).toEqual([
      expect.stringMatching(/^Les factures signées ne partent plus vers la TTN Arrêt Porter les factures à la TTN Arrêtée : vue pour la dernière fois (?:aujourd'hui|hier), \d\d:\d\d Ouvrir un incident$/),
      expect.stringMatching(/^Une pièce ne correspond plus à son empreinte : elle a pu changer après coup Grave Relire les empreintes des factures Passée (?:aujourd'hui|hier), \d\d:\d\d : une chaîne cassée, 14 860 empreintes relues, 61 pièces recomparées Ouvrir un incident$/),
      expect.stringMatching(/^9 envois n'arrivent pas à la TTN depuis plus de 4 heures Le plus ancien attend depuis (?:aujourd'hui|hier), \d\d:\d\d\. .+ Ouvrir un incident$/)]);
    expect(await arrets.locator('a').evaluateAll((l) => l.map((e) => (e.getAttribute('href') ?? '').replace('#/service/incidents?ouvrir=', '')))).toEqual(['service', 'empreinte', 'partenaire']);
    // Le premier seul est principal ; et la page n'en a pas d'autre.
    expect(await p.locator('main .c-btn-principal').evaluateAll((l) => l.map((e) => e.closest('[data-arret]')?.getAttribute('data-arret') ?? '?'))).toEqual(['facteur']);
    // La ligne de la TTN dit la même panne, au même compte.
    const ttn = p.locator('.c-tr-par[data-partenaire="ttn"]');
    expect([await ttn.getAttribute('data-ton'), net(await ttn.locator('.c-au-ou').innerText())]).toEqual(['mal', '9 envois en panne']);
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('ce que l\'entreprise seule peut corriger, puis, à part, ce qui repart tout seul : lui n\'attend personne', async () => {
    const p = await ouvrir({ retouche: (d) => ({ ...mal(d), tours: calme(d).tours, enPanne: { n: 0, depuis: null, heures: 4 } }) });
    expect(await etat(p)).toBe('11 choses à débloquer 11 envois attendent l\'entreprise ; 9 envois repartent tout seuls.');
    // Huit d'abord, et les trois autres d'un geste ; neuf se montrent toutes, plutôt qu'un bouton pour une seule.
    expect([await groupe(p, 'entreprise').locator('.c-tr-envoi').count(), await groupe(p, 'seuls').locator('.c-tr-envoi').count(), await groupe(p, 'seuls').locator('.c-vs-suite').count()]).toEqual([8, 9, 0]);
    await cliquer(groupe(p, 'entreprise').getByRole('button', { name: 'Voir les 3 autres', exact: true }));
    await expect.poll(() => groupe(p, 'entreprise').locator('.c-tr-envoi').count()).toBe(11);
    await cliquer(groupe(p, 'entreprise').getByRole('button', { name: 'En montrer moins', exact: true }));
    await expect.poll(() => groupe(p, 'entreprise').locator('.c-tr-envoi').count()).toBe(8);
    // La première à prévenir porte le bouton principal ; presser ce qui repart tout seul n'est jamais la chose à faire.
    expect(await p.locator('main .c-btn-principal').allInnerTexts().then((l) => l.map(net))).toEqual(['Prévenir l\'entreprise…']);
    expect(await groupe(p, 'seuls').getByRole('button', { name: 'Reprendre maintenant…' }).count()).toBe(9);
    expect(net(await groupe(p, 'seuls').locator('> p').first().innerText())).toBe('Le serveur réessaie jusqu\'à ce que ça passe ; tu peux le faire essayer tout de suite.');
    // Un envoi, en entier : de qui, quoi, où il en est, et la suite.
    expect(net(await groupe(p, 'seuls').locator('.c-tr-envoi').nth(1).innerText())).toMatch(new RegExp(`^${CLIENT} Une facture vers la TTN C0000015 En attente La TTN ne répondait pas au dernier essai\\. Prochain essai (?:aujourd'hui|demain), \\d\\d:\\d\\d\\. 2 essais faits\\. Reprendre maintenant…$`));
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('chez qui ça part : aujourd\'hui, quatorze jours ou vingt-quatre heures, les refus en rouge ; ce que rien ne branche se nomme', async () => {
    const p = await ouvrir({ retouche: (d) => { const c = calme(d); return { ...c, branches: { ...c.branches, sms: false }, aRegarder: [envoi(d, 1, {})] }; } });
    const ligne = (id: Partenaire) => p.locator(`.c-tr-par[data-partenaire="${id}"]`);
    expect(await p.locator('.c-tr-par').evaluateAll((l) => l.map((e) => [e.getAttribute('data-partenaire'), e.getAttribute('data-ton')]))).toEqual([['ttn', 'attend'], ['signature', 'bon'], ['paiements', 'bon'], ['relances', 'bon'], ['courriel', 'bon']]);
    expect(net(await ligne('ttn').innerText())).toBe('La TTN Les factures électroniques 4 factures aujourd\'hui 66 en 14 jours un refusé Un à débloquer Elle répond en 38 s, le plus souvent Mettre en pause…');
    expect([await ligne('ttn').locator('.c-tr-barre').count(), await ligne('ttn').locator('.c-tr-barre-refus').count(), await ligne('signature').locator('.c-tr-barre-refus').count()]).toEqual([14, 1, 0]);
    // Un refus sur quarante se voit encore, et l'état dit toujours « rien à signaler » : un e-mail refusé ne se débloque pas d'ici.
    expect(await ligne('courriel').locator('.c-tr-barre-refus').evaluate((e) => e.getBoundingClientRect().height)).toBeGreaterThanOrEqual(2.5);
    // Celui de la TTN : un quart de la barre du jour, en rouge.
    expect(await ligne('ttn').locator('.c-tr-barre').last().evaluate((e) => {
      const h = (c: string) => e.querySelector(c)?.getBoundingClientRect().height ?? 0, r = e.querySelector('.c-tr-barre-refus');
      return [h('.c-tr-barre-refus') > 1.5, h('.c-tr-barre-bon') > 2 * h('.c-tr-barre-refus'), r ? getComputedStyle(r).backgroundColor !== getComputedStyle(e.querySelector('.c-tr-barre-bon') ?? r).backgroundColor : false];
    })).toEqual([true, true, true]);
    // Seul ce que le serveur envoie de lui-même se met en pause.
    expect(await p.locator('.c-tr-par').evaluateAll((l) => l.filter((e) => e.querySelector('button')).map((e) => e.getAttribute('data-partenaire')))).toEqual(['ttn', 'relances']);
    await cliquer(p.getByRole('button', { name: '24 heures', exact: true }));
    await expect.poll(() => ligne('ttn').locator('.c-tr-barre').count()).toBe(24);
    expect([net(await ligne('ttn').locator('.c-tr-par-barres > p').innerText()), net(await ligne('ttn').locator('.c-tr-par-n').innerText())]).toEqual(['24 en 24 heures', '4 factures aujourd\'hui']);
    expect(net(await p.locator('.c-tr-chez .c-tr-note').innerText())).toBe('Pas branchés sur ce serveur, rien ne part chez eux : les SMS.');
    // Depuis minuit : les trois relances sont trois des quarante e-mails, elles ne se comptent pas deux fois.
    expect(net(await p.locator('.c-tr-minuit dl').innerText())).toBe('Envois 45 Refusés 2 À porter maintenant à la TTN 2');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  it('les treize tâches du serveur se comptent en une phrase, celle qui a refusé quelque chose se montre, et toutes se lisent d\'un geste', async () => {
    const p = await ouvrir({ retouche: calme }), seules = p.locator('.c-tr-seul'), taches = seules.locator('.c-tr-tache');
    expect(net(await seules.locator('.c-en-tete').innerText())).toBe('Ce que le serveur fait tout seul 12 tâches tournent sur 13');
    expect((await taches.allInnerTexts()).map(net)).toEqual([expect.stringMatching(/^Préparer les factures des contrats Passée aujourd'hui, \d\d:\d\d : 3 factures émises, une refusée Chaque heure$/)]);
    await cliquer(seules.getByRole('button', { name: 'Voir les 13 tâches', exact: true }));
    await expect.poll(() => taches.count()).toBe(13);
    // Le geste ne déplace rien au-dessus de lui, et se défait au même endroit.
    expect(await seules.locator('.c-vs-suite button').getAttribute('aria-expanded')).toBe('true');
    expect(new Set(await taches.evaluateAll((l) => l.map((e) => e.getAttribute('data-tache')))).size).toBe(13);
    expect((await taches.allInnerTexts()).map(net).filter((t) => !/^.+ Passée aujourd'hui, \d\d:\d\d.* Chaque (?:minute|heure)$/.test(t))).toEqual([]);
    await cliquer(seules.getByRole('button', { name: 'Cacher les tâches', exact: true }));
    await expect.poll(() => taches.count()).toBe(1);
    expect(await seules.getByRole('link', { name: 'Les sauvegardes de la nuit' }).getAttribute('href')).toBe('#/service/sauvegardes');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);

  // Sans retouche : ce que le serveur répond à chacun.
  it('la technique débloque sans jamais savoir de quel client il s\'agit ; la direction le nomme et peut le prévenir', async () => {
    const d = await ouvrir();
    await deplier(d);
    const siens = (p: Page, g: 'entreprise' | 'seuls') => groupe(p, g).locator('.c-tr-envoi').filter({ hasText: CLIENT });
    expect([await siens(d, 'entreprise').count(), await siens(d, 'seuls').count()]).toEqual([1, 1]);
    expect(await siens(d, 'seuls').getByRole('link', { name: CLIENT }).getAttribute('href')).toBe(`#/clients/${client}`);
    expect([await siens(d, 'entreprise').getByRole('button').allInnerTexts(), await siens(d, 'seuls').getByRole('button').allInnerTexts()].map((l) => l.map(net))).toEqual([['Prévenir l\'entreprise…'], ['Reprendre maintenant…']]);
    const cle = net(await siens(d, 'seuls').locator('.c-mono').innerText()), refusee = net(await siens(d, 'entreprise').locator('.c-mono').innerText());
    await fermer(d);

    const t = await ouvrir({ jeton: jT });
    await deplier(t);
    const envoiDe = (c: string) => t.locator(`.c-tr-envoi[data-envoi="${c}"]`);
    expect(net(await envoiDe(refusee).innerText())).toMatch(new RegExp(`^Un client Une facture vers la TTN ${refusee} Refusée La TTN a refusé la pièce\\. .+ 2 essais faits\\.$`));
    expect(net(await t.locator('body').innerText())).not.toContain('DistributionAlimentaire');
    expect(await t.getByRole('button', { name: 'Prévenir l\'entreprise…' }).count()).toBe(0);
    // Et la page ne lui dit pas de prévenir quelqu'un qu'elle ne peut pas nommer.
    expect(net(await groupe(t, 'entreprise').locator('> p').first().innerText())).toBe('Elle seule peut corriger : la direction sait de qui il s\'agit, et la prévient.');
    // Elle reprend une panne d'elle-même, avec son motif.
    await cliquer(envoiDe(cle).getByRole('button', { name: 'Reprendre maintenant…' }));
    const f = t.getByRole('dialog');
    await f.locator('textarea').fill('la TTN répond de nouveau');
    await cliquer(f.getByRole('button', { name: 'Reprendre l\'envoi', exact: true }));
    await expect.poll(() => f.count(), { timeout: 15_000 }).toBe(0);
    await expect.poll(() => envoiDe(cle).getByRole('button').count(), { timeout: 15_000 }).toBe(0);
    expect(erreurs).toEqual([]);
    await fermer(t);
  }, 60_000);

  it('les travaux et les envois en entier, de 1 440 à 320 points, tout déplié : rien ne déborde, ne se coupe ni ne se recouvre, et chaque bouton se touche', async () => {
    const mauvais: string[] = [];
    // Tout à la fois : arrêts, vingt envois, une pause au motif long, un partenaire débranché.
    const tout: Retouche = (d) => { const m = mal(d); return { ...m, branches: { ...m.branches, sms: false }, pauses: [{ ...pause(d), partenaire: 'relances' }] }; };
    for (const largeur of [1440, 1366, 1280, 1200, 1181, 1024, 861, 768, 701, 600, 390, 360, 320]) {
      const p = await ouvrir({ largeur, doigt: largeur <= 1024, retouche: tout });
      await deplier(p);
      await cliquer(p.locator('.c-tr-seul .c-vs-suite button'));
      await cliquer(p.locator('.c-tr-chez .c-segments .c-pilule').nth(largeur % 2));
      await expect.poll(async () => [await p.locator('.c-tr-envoi').count(), await p.locator('.c-tr-tache').count(), await p.locator('.c-vs-sujet').count()]).toEqual([20, 13, 3]);
      const fautes = await p.evaluate((tactile) => {
        const page = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth), f: string[] = page > 1 ? [`la page dépasse de ${page}`] : [];
        const dit = (e: Element) => (e.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 44);
        for (const e of document.querySelectorAll<HTMLElement>('.c-au *')) {
          if (e.closest('svg, .c-tr-barres, .c-cache') || !e.offsetParent) continue;
          const c = getComputedStyle(e);
          // La rangée des onglets défile : elle seule a le droit d'être plus large qu'elle-même.
          if (c.display !== 'inline' && c.overflowX !== 'auto' && e.scrollWidth > e.clientWidth + 1 && e.clientWidth > 1) f.push(`coupé : ${e.className || e.tagName} « ${dit(e)} »`);
        }
        const mots = (e: Element) => {
          const w = document.createTreeWalker(e, NodeFilter.SHOW_TEXT), l: DOMRect[] = [];
          for (let n = w.nextNode(); n; n = w.nextNode()) { if (n.parentElement?.closest('.c-cache')) continue; const r = document.createRange(); r.selectNodeContents(n); l.push(...[...r.getClientRects()].filter((z) => z.width > 0)); }
          return l;
        };
        for (const l of document.querySelectorAll('.c-tr .c-sv-entete-titre, .c-tr .c-en-tete, .c-vs-etat, .c-vs-sujet, .c-vs-sujet-sous, .c-tr-envoi, .c-tr-envoi > p, .c-tr-par, .c-tr-par > *, .c-tr-tache, .c-tr .c-vs-suite, .c-tr .c-au-carte, .c-tr-minuit dl > div')) {
          const b = [...l.children].filter((c) => (c as HTMLElement).offsetParent && !c.classList.contains('c-cache')).map((c) => ({ c, r: mots(c) }));
          b.forEach((u, i) => b.slice(i + 1).forEach((v) => {
            if (u.r.some((x) => v.r.some((y) => Math.min(x.right, y.right) - Math.max(x.left, y.left) > 1 && Math.min(x.bottom, y.bottom) - Math.max(x.top, y.top) > 3))) f.push(`recouvert : « ${dit(u.c)} » et « ${dit(v.c)} »`);
          }));
        }
        // Les barres gardent de quoi se lire, et l'état d'un partenaire n'est jamais une colonne de trois mots.
        for (const n of document.querySelectorAll('.c-tr-barres')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 200) f.push(`des barres à l'étroit (${l})`); }
        for (const n of document.querySelectorAll('.c-tr-par-etat')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 175) f.push(`un état à l'étroit (${l}) : « ${dit(n)} »`); }
        // Où en est un envoi se lit au large.
        for (const n of document.querySelectorAll('.c-tr-envoi-dit')) { const l = Math.round(n.getBoundingClientRect().width); if (l < 240) f.push(`un envoi à l'étroit (${l}) : « ${dit(n)} »`); }
        // Au doigt, chaque chose à toucher fait 44 points de haut.
        if (tactile) for (const e of document.querySelectorAll<HTMLElement>('.c-tr main :is(a, button), .c-tr .c-btn, .c-tr .c-lien-bouton, .c-tr .c-pilule, .c-tr .c-vs-suite :is(a, button), .c-tr-envoi a')) {
          if (e.offsetParent && e.getBoundingClientRect().height < 43.5) f.push(`petit à toucher (${Math.round(e.getBoundingClientRect().height)}) : « ${dit(e)} »`);
        }
        return f;
      }, largeur <= 860);
      mauvais.push(...fautes.map((x) => `à ${largeur} : ${x}`));
      await fermer(p);
    }
    expect(mauvais).toEqual([]);
    expect(erreurs).toEqual([]);
  }, 240_000);

  it('« Tout part » quand c\'est vrai, « Rien à débloquer » quand ça repart tout seul, « La TTN est en pause » quand on l\'a voulu, « Non mesuré » sans aucune trace', async () => {
    let choisie: Retouche = calme;
    const p = await ouvrir({ retouche: (d) => choisie(d) });
    const relire = async (r: Retouche, attendu: RegExp) => { choisie = r; await p.reload(); await expect.poll(() => etat(p).catch(() => ''), { timeout: 15_000 }).toMatch(attendu); };
    expect(await etat(p)).toBe('Tout part 45 envois depuis minuit, 2 refusés.');
    expect([await p.locator('.c-tr-bloque').count(), await p.locator('.c-tr-groupe').count(), await p.locator('main .c-btn-principal').count()]).toEqual([0, 0, 0]);
    await relire((d) => ({ ...calme(d), aRegarder: [seul(d, 1)] }), /^Rien à débloquer Un envoi n'a pas encore abouti : il repart tout seul\.$/);
    expect([await p.locator('.c-tr-bloque').count(), await groupe(p, 'seuls').locator('.c-tr-envoi').count(), net(await p.locator('.c-tr-par[data-partenaire="ttn"] .c-au-ou').innerText())]).toEqual([0, 1, 'Un envoi repart tout seul']);
    // En pause : l'envoi attend, rien ne se reprend, et la phrase du groupe ne promet plus qu'il réessaie.
    await relire((d) => ({ ...calme(d), aRegarder: [seul(d, 1)], pauses: [pause(d)] }), /^La TTN est en pause Jusqu'(?:à \d\d:\d\d|au .+) ; ce qui attend repart tout seul après\.$/);
    expect(net(await groupe(p, 'seuls').locator('> p').first().innerText())).toMatch(/^La TTN est en pause jusqu'.+ : ils repartiront tout seuls après\.$/);
    expect(await groupe(p, 'seuls').getByRole('button').count()).toBe(0);
    expect(net(await p.locator('.c-tr-minuit dl').innerText())).toMatch(/À porter à la TTN après la pause 2$/);
    await relire((d) => ({ ...calme(d), tours: d.tours.map((t) => ({ ...t, etat: 'jamais', tour: null })) }), /^Non mesuré Aucune tâche de ce serveur n'a encore laissé de trace : on ne peut pas dire que tout part\.$/);
    expect(net(await p.locator('.c-tr-seul .c-en-tete').innerText())).toBe('Ce que le serveur fait tout seul Aucune ne tourne');
    expect(erreurs).toEqual([]);
    await fermer(p);
  }, 60_000);
});
