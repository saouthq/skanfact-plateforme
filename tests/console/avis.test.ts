// La cloche de la console et l'e-mail qui prévient l'équipe (1.390.479 ; serveur/console/avis.ts, postier.ts ; 0326 ; docs/console.md).
//   - pur : le plus récent en tête, ce qui est nouveau depuis qu'on l'a ouverte ; une demande ne se dit qu'une fois ; un geste sur dix clients fait un avis ;
//   - par l'API : un client écrit, qui répond le sait, et lui seul quand il la suit ; réglé, l'avis disparaît ; un e-mail par attente, qui ne dit rien du client.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { routesAbonnement } from '../../serveur/abonnement/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { AVIS_MONTRES, compterPourCourriel, lireAEnvoyer, lireAvis, rangerAvis, type Avis, type AvisLu } from '../../serveur/console/avis.ts';
import { prevenirLEquipe } from '../../serveur/console/postier.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { blocsDuTexte, type Courriel } from '../../serveur/courriel.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { declarerGestesSupport } from '../../serveur/support/gestes.ts';
import { routesSupport } from '../../serveur/support/routes.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

// ── Pur ──────────────────────────────────────────────────────────────
const A = (heure: string) => `2026-12-20T${heure}:00.000Z`;
const fait = (o: Partial<AvisLu> & Pick<AvisLu, 'cle' | 'sorte' | 'le'>): AvisLu => ({ demande: null, numero: null, urgente: false, client: 'e1', cabinet: false, nom: 'Café Le Patio', par: 'Yosra', sujet: null, repere: null, ...o });
const attend = (d: string, le: string, o: Partial<AvisLu> = {}) => fait({ cle: `client:${d}`, sorte: 'client', le, demande: d, numero: 12, sujet: 'La caisse n\'imprime plus', ...o });
const confiee = (d: string, le: string, o: Partial<AvisLu> = {}) => fait({ cle: `confie:${d}`, sorte: 'confie', le, demande: d, numero: 12, par: 'Nour', sujet: 'La caisse n\'imprime plus', ...o });
const ligne = (repere: string, le: string, o: Partial<AvisLu> = {}) => fait({ cle: `tache:${repere}`, sorte: 'confie', le, repere, par: 'Nour', ...o });
const VUS = A('09:00');

describe('la cloche, rangée', () => {
  it('le plus récent en tête ; ce qui est arrivé depuis qu\'on l\'a ouverte est nouveau, et se compte', () => {
    const r = rangerAvis({ vusLe: VUS, avis: [attend('a', A('08:00')), attend('b', A('09:00')), fait({ cle: 'inscrit:x', sorte: 'inscrit', le: A('10:00'), par: null })] }, null, null);
    expect([r.avis.map((a) => [a.cle, a.neuf]), r.neufs, r.jusqua]).toEqual([[['inscrit:x', true], ['client:b', false], ['client:a', false]], 1, A('10:00')]);
    expect(rangerAvis({ vusLe: VUS, avis: [] }, null, null)).toEqual({ neufs: 0, avis: [], jusqua: null });
    // La liste s'arrête à trente ; le compte, lui, dit tout.
    const beaucoup = Array.from({ length: AVIS_MONTRES + 4 }, (_, i) => attend(`d${i}`, `2026-12-20T10:${String(i).padStart(2, '0')}:00.000Z`));
    expect([rangerAvis({ vusLe: VUS, avis: beaucoup }, null, null).avis.length, rangerAvis({ vusLe: VUS, avis: beaucoup }, null, null).neufs]).toEqual([AVIS_MONTRES, AVIS_MONTRES + 4]);
  });
  it('un client qui attend, sur une demande qu\'on vient de me confier : un seul avis, à l\'instant où elle est devenue la mienne', () => {
    const r = rangerAvis({ vusLe: VUS, avis: [attend('a', A('08:00')), confiee('a', A('09:30')), confiee('b', A('08:30'))] }, null, null);
    expect(r.avis.map((a) => [a.sorte, a.le, a.neuf, a.sorte === 'client' ? a.confiePar : null])).toEqual([['client', A('09:30'), true, 'Nour'], ['confie', A('08:30'), false, null]]);
    // Il a réécrit après : c'est son dernier mot qui compte.
    expect(rangerAvis({ vusLe: VUS, avis: [attend('a', A('10:15')), confiee('a', A('09:30'))] }, null, null).avis.map((a) => a.le)).toEqual([A('10:15')]);
  });
  it('un geste sur plusieurs clients fait un seul avis, avec leurs noms ; une ligne réglée depuis n\'en fait plus', () => {
    const avis = [ligne('essai_sans_usage:e1:2026-12-25', A('10:00')), ligne('en_retard:e2:2026-12-18', A('10:00'), { client: 'e2', nom: 'Studio Lumen' }), ligne('rappel:e2:r1', A('10:00'), { client: 'e2', nom: 'Studio Lumen' }),
      ligne('sortie:e3:2026-12-30', A('10:00'), { client: 'e3', nom: 'Spa Jasmin', par: 'Skander' }), ligne('service:disques', A('11:00'), { client: null, nom: null })];
    const dit = (encore: ReadonlySet<string> | null) => rangerAvis({ vusLe: VUS, avis }, null, encore).avis.map((a) => (a.sorte === 'confie' ? `${a.par} ${a.n} ${a.clients.map((c) => c.nom).join('+')}` : a.sorte));
    expect(dit(null)).toEqual(['Nour 1 ', 'Nour 3 Café Le Patio+Studio Lumen', 'Skander 1 Spa Jasmin']);
    expect(dit(new Set(['en_retard:e2:2026-12-18']))).toEqual(['Nour 1 Studio Lumen']);
  });
  it('une alerte grave du service s\'y lit, une alerte à regarder non ; sans veille, rien n\'est inventé', () => {
    const problemes = [{ cle: 'pannes', titre: 'Des factures attendent leur dépôt à la TTN', grave: true, depuis: A('09:40') }, { cle: 'disques', titre: 'Le disque est plein à 82 %', grave: false, depuis: A('09:50') }];
    const avec = (veille: unknown) => rangerAvis({ vusLe: VUS, avis: [] }, veille as Parameters<typeof rangerAvis>[1], null).avis;
    expect(avec({ etat: 'ok', derniere: A('10:00'), problemes })).toEqual([{ cle: `service:pannes:${A('09:40')}`, sorte: 'service', le: A('09:40'), neuf: true, titre: 'Des factures attendent leur dépôt à la TTN' }]);
    expect([avec({ etat: 'absente' }), avec({ etat: 'silencieuse', derniere: A('08:00') }), avec(null)]).toEqual([[], [], []]);
  });
  it('l\'e-mail compte : une demande qui attend et qu\'on vient de confier n\'en est qu\'une ; ce que la base rend se relit prudemment', () => {
    const a = (sorte: string, demande: string | null, cle = `${sorte}:${demande ?? 'x'}`) => ({ cle, sorte, demande });
    const [p] = lireAEnvoyer([{ qui: 'u1', email: 'nour@exemple.tn', langue: 'fr', avis: [a('client', 'd1'), a('confie', 'd1'), a('confie', 'd2'), a('confie', null, 't1'), a('inscrit', null), a('offre', null), a('autre', null), { sorte: 'client' }] }, { qui: 'u2', email: 'x@exemple.tn', avis: [] }, null]);
    expect(p?.avis.length).toBe(6);
    expect(compterPourCourriel(p?.avis ?? [])).toEqual({ clients: 1, confies: 2, nouveaux: 2 });
    expect(lireAEnvoyer(null)).toEqual([]);
    expect(lireAvis({ vusLe: VUS, reglage: { client: true }, avis: [{ cle: 'x', sorte: 'inconnue', le: VUS }, null] })).toEqual({ vusLe: VUS, reglage: { client: true, confie: false, nouveau: false, adresse: '', verifiee: false }, avis: [] });
  });
});

// ── Par l'API, sur une vraie base ─────────────────────────────────────────────────────────────────────────
const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const envoyes: Courriel[] = [];
let relaisEnPanne = false;
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => new Date() };
// Le relais n'est branché que pour le postier : sinon, chaque connexion demanderait d'abord le code reçu par e-mail.
const ctxPostier: Contexte = { ...ctx, courriel: { envoi: { envoyer: async (c) => { if (relaisEnPanne) throw new Error('relais en panne'); envoyes.push(c); } }, adresse: () => 'https://app.exemple.tn', console: () => 'https://console.exemple.tn/console' } };
const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'avis-')), 'veille.json');
const k = Math.random().toString(36).slice(2, 7), appareil = { nom: 'Poste', type: 'navigateur' };
let app: FastifyInstance, n = 0;
type Corps = Record<string, unknown>;
async function appeler(method: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown, sur = app): Promise<{ statut: number; corps: Corps }> {
  const r = await sur.inject({ method, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Quelquun = { id: string; nom: string; email: string; console: string };
async function membre(prenom: string, role: 'direction' | 'support' | 'technique', verifiee = true): Promise<Quelquun> {
  const email = `avis-${prenom.toLowerCase()}${++n}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Avis ${k}`, motDePasse: MDP });
  const appli = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton), qui = await quiEst(ctx, appli);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await admin.query('update socle.utilisateur set adresse_verifiee_le = $2 where id = $1', [qui.utilisateur, verifiee ? new Date() : null]);
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) });
  expect(c.corps.etat).toBe('connecte');
  return { id: qui.utilisateur, nom: `${prenom} Avis ${k}`, email, console: String(c.corps.jeton) };
}
async function client(nom: string): Promise<{ id: string; nom: string; jeton: string }> {
  const email = `avis-client${++n}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `Proprio ${nom}`, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  return { id: String((await appeler('POST', '/entreprises', jeton, { raisonSociale: `${nom} ${k}` })).corps.id), nom: `${nom} ${k}`, jeton };
}
let direction: Quelquun, support: Quelquun, technique: Quelquun;
type Lu = { vusLe?: string; neufs: number; jusqua: string | null; avis: Avis[]; reglage: { client: boolean; confie: boolean; nouveau: boolean; adresse: string; verifiee: boolean; relais: boolean } };
const cloche = async (m: Quelquun) => { const r = await appeler('GET', '/console/avis', m.console); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps as unknown as Lu; };
// Ce que la cloche de quelqu'un dit d'UN client (d'autres fichiers partagent la base) : « sorte », et « ! » quand c'est nouveau.
const diteDe = async (m: Quelquun, nom: string) => (await cloche(m)).avis.filter((a) => ('client' in a && a.client.nom === nom) || ('clients' in a && a.clients.some((c) => c.nom === nom))).map((a) => a.sorte + (a.neuf ? ' !' : ''));
const ouvrirLa = async (m: Quelquun) => { const jusqua = (await cloche(m)).jusqua; if (jusqua) expect((await appeler('POST', '/console/avis/vus', m.console, { jusqua })).statut).toBe(200); };
const ecrit = async (c: { id: string; jeton: string }, sujet: string) => {
  const r = await appeler('POST', `/entreprises/${c.id}/support`, c.jeton, { sujet, texte: 'Bonjour, voilà ce qui m\'arrive.' });
  expect(r.statut, JSON.stringify(r.corps)).toBeLessThan(300);
  return String((await admin.query('select id from plateforme.demande_support where entreprise = $1 and sujet = $2', [c.id, sujet])).rows[0]?.id);
};
const reecrit = async (c: { id: string; jeton: string }, d: string) => expect((await appeler('POST', `/entreprises/${c.id}/support/${d}/messages`, c.jeton, { texte: 'Et encore ceci.' })).statut).toBeLessThan(300);
const repond = async (m: Quelquun, d: string) => expect((await appeler('POST', `/console/support/demandes/${d}/repondre`, m.console, { texte: 'Bonjour, je regarde.', article: null })).statut).toBeLessThan(300);
// Un tour du postier, tant de minutes plus tard : ce qui part à UNE adresse.
const tour = async (dans: number) => { envoyes.length = 0; await prevenirLEquipe(ctxPostier, new Date(Date.now() + dans * 60_000)); return [...envoyes]; };
const partisA = async (m: Quelquun, dans = 3) => (await tour(dans)).filter((c) => c.a === m.email);

beforeAll(async () => {
  await admin.connect();
  fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
  declarerGestesVentes();
  declarerGestesSupport();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCabinet(ctx), ...routesVentes(ctx), ...routesV10(ctx), ...routesConsole(ctx, { veille }), ...routesAbonnement(ctx), ...routesSupport(ctx)]);
  await app.ready();
  direction = await membre('Amira', 'direction'); support = await membre('Karim', 'support'); technique = await membre('Walid', 'technique');
}, 120_000);
afterAll(async () => {
  const equipe = [direction.id, support.id, technique.id];
  await admin.query('delete from plateforme.console_tache where confiee_a = any($1) or confiee_par = any($1)', [equipe]);
  // Les membres de cet essai ne reçoivent plus rien des autres fichiers.
  await admin.query('update plateforme.equipe set actif = false, retire_le = now() where utilisateur = any($1)', [equipe]);
  await app.close(); await admin.end(); await pool.end(); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
});

describe('la cloche et l\'e-mail, par l\'API', () => {
  it('un client écrit : qui répond au support le sait, la technique non ; ouverte, la cloche se tait ; il réécrit, c\'est nouveau ; on lui répond, il n\'y est plus', async () => {
    const c = await client('Boulangerie Avis'), d = await ecrit(c, 'La caisse n\'imprime plus');
    expect([await diteDe(direction, c.nom), await diteDe(support, c.nom), await diteDe(technique, c.nom)]).toEqual([['client !', 'inscrit !'], ['client !'], []]);
    const dit = (await cloche(support)).avis.find((a) => a.sorte === 'client' && a.demande === d);
    expect(dit).toMatchObject({ sorte: 'client', client: { id: c.id, nom: c.nom, cabinet: false }, par: 'Proprio Boulangerie Avis', sujet: 'La caisse n\'imprime plus', urgente: false, confiePar: null, numero: expect.any(Number) });
    await ouvrirLa(support);
    expect([await diteDe(support, c.nom), await diteDe(direction, c.nom)]).toEqual([['client'], ['client !', 'inscrit !']]);
    await reecrit(c, d);
    expect(await diteDe(support, c.nom)).toEqual(['client !']);
    // Répondre, c'est la suivre : l'autre n'en entend plus parler, même quand le client réécrit.
    await repond(support, d);
    expect([await diteDe(support, c.nom), await diteDe(direction, c.nom)]).toEqual([[], ['inscrit !']]);
    await reecrit(c, d);
    expect([await diteDe(support, c.nom), await diteDe(direction, c.nom)]).toEqual([['client !'], ['inscrit !']]);
  });

  it('un e-mail part au bout de deux minutes, une fois par attente ; il dit combien, jamais qui ni quoi ; vu dans la cloche, il ne part pas', async () => {
    await ouvrirLa(direction); await ouvrirLa(support);
    const c = await client('Garage Avis'), d = await ecrit(c, 'Je ne peux plus facturer');
    expect((await tour(1)).filter((m) => m.a === direction.email || m.a === support.email)).toEqual([]);
    const partis = await tour(2.5), [m] = partis.filter((x) => x.a === support.email);
    expect([direction, support, technique].map((x) => partis.filter((y) => y.a === x.email).length)).toEqual([1, 1, 0]);
    expect([m?.objet, m?.bouton]).toEqual(['Console SkanFact : un client attend ta réponse', 'Ouvrir la console']);
    // Le lien est seul sur sa ligne : l'e-mail habillé en fait son bouton.
    expect(blocsDuTexte(m?.texte ?? '').map((b) => [b.genre, b.genre === 'lien' ? b.texte : ''])).toEqual([['texte', ''], ['texte', ''], ['lien', 'https://console.exemple.tn/console/'], ['texte', ''], ['signature', '']]);
    expect(m?.texte).toContain('\n\nUn client attend ta réponse.\n\n');
    for (const secret of [c.nom, 'Proprio', 'facturer', 'S-']) expect(`${m?.objet} ${m?.texte}`).not.toContain(secret);
    // Déjà parti, ou il réécrit sans avoir eu de réponse : pas un second.
    expect(await partisA(support)).toEqual([]);
    await reecrit(c, d);
    expect(await partisA(support)).toEqual([]);
    // On lui répond, il réécrit : il attend de nouveau.
    await repond(support, d);
    await reecrit(c, d);
    expect((await partisA(support)).map((x) => x.objet)).toEqual(['Console SkanFact : un client attend ta réponse']);
    // Deux clients : un seul e-mail, qui compte. Vu dans la cloche, il ne part pas.
    await ecrit(await client('Pressing Avis'), 'Une question sur le stock');
    await ecrit(await client('Bijouterie Avis'), 'Une question sur la paie');
    await ouvrirLa(direction);
    expect([(await tour(3)).filter((x) => x.a === direction.email || x.a === support.email).map((x) => [x.a === support.email, x.objet])]).toEqual([[[true, 'Console SkanFact : 2 clients attendent ta réponse']]]);
  });

  it('un relais en panne : rien n\'est noté, l\'e-mail part au tour suivant', async () => {
    await ouvrirLa(support);
    await ecrit(await client('Fleuriste Avis'), 'Mon imprimante');
    relaisEnPanne = true;
    expect(await partisA(support)).toEqual([]);
    relaisEnPanne = false;
    expect(await partisA(support)).toHaveLength(1);
  });

  it('une demande confiée prévient la personne, avec le nom de qui la confie ; reportée, elle se tait jusqu\'à son jour', async () => {
    const c = await client('Librairie Avis'), d = await ecrit(c, 'Changer mon logo');
    await ouvrirLa(support);
    expect((await appeler('POST', `/console/support/demandes/${d}/suivre`, direction.console, { membre: support.id, motif: 'Karim connaît ce client' })).statut).toBe(200);
    const mien = (await cloche(support)).avis.find((a) => a.sorte === 'client' && a.demande === d);
    expect([mien?.neuf, mien?.sorte === 'client' ? mien.confiePar : null]).toEqual([true, direction.nom]);
    expect(await diteDe(direction, c.nom)).toEqual(['inscrit !']);
    // Confiée à soi-même : on le sait déjà.
    const e = await client('Papeterie Avis'), sienne = await ecrit(e, 'Un devis');
    await repond(direction, sienne);
    expect((await appeler('POST', `/console/support/demandes/${sienne}/suivre`, support.console, { membre: support.id, motif: 'Je la prends' })).statut).toBe(200);
    expect(await diteDe(support, e.nom)).toEqual([]);
    // La direction la lui confie à nouveau, après l'avoir reprise : c'est un avis, jusqu'à ce qu'il réponde.
    expect((await appeler('POST', `/console/support/demandes/${sienne}/suivre`, direction.console, { membre: direction.id, motif: 'Je la reprends' })).statut).toBe(200);
    expect((await appeler('POST', `/console/support/demandes/${sienne}/suivre`, direction.console, { membre: support.id, motif: 'Finalement à toi' })).statut).toBe(200);
    expect(await diteDe(support, e.nom)).toEqual(['confie !']);
    // Le client de la librairie, il l'avait déjà vu attendre : c'est qu'on la lui confie qui est nouveau.
    expect((await partisA(support)).map((x) => x.objet)).toEqual(['Console SkanFact : 2 choses te sont confiées']);
    await repond(support, sienne);
    expect(await diteDe(support, e.nom)).toEqual([]);
    // Reportée à demain : rien d'ici là.
    const demain = plusJours(aujourdhuiATunis(new Date()), 1);
    expect((await appeler('POST', `/console/support/demandes/${d}/reporter`, support.console, { au: demain, motif: 'Je le rappelle demain' })).statut).toBe(200);
    expect(await diteDe(support, c.nom)).toEqual([]);
    await admin.query('update plateforme.demande_support set reportee_au = (now() at time zone \'Africa/Tunis\')::date where id = $1', [d]);
    expect((await diteDe(support, c.nom)).length).toBe(1);
  });

  it('une ligne d\'« Aujourd\'hui » confiée s\'y lit, tant qu\'elle attend', async () => {
    const c = await client('Atelier Avis');
    await admin.query('update plateforme.abonnement set essai_jusqu_au = ((now() at time zone \'Africa/Tunis\')::date + 2) where entreprise = $1', [c.id]);
    const accueil = (await appeler('GET', '/console/accueil?frais=1', direction.console)).corps.decider as { repere: string; entreprise?: { id: string } }[];
    const repere = String(accueil.find((l) => l.entreprise?.id === c.id)?.repere);
    expect(repere).toMatch(/^essai_sans_usage:/);
    expect((await appeler('POST', '/console/taches/confier', direction.console, { repere, membre: support.id, motif: 'Karim le connaît' })).statut).toBe(200);
    const mien = (await cloche(support)).avis.find((a) => a.sorte === 'confie' && a.clients.some((x) => x.id === c.id));
    expect(mien).toMatchObject({ sorte: 'confie', n: 1, par: direction.nom, demande: null, neuf: true });
    expect(await diteDe(direction, c.nom)).toEqual(['inscrit !']);
    // Son essai a été prolongé : la ligne n'attend plus personne, l'avis non plus.
    await admin.query('update plateforme.abonnement set essai_jusqu_au = ((now() at time zone \'Africa/Tunis\')::date + 25) where entreprise = $1', [c.id]);
    await appeler('GET', '/console/entreprises?frais=1', direction.console);
    expect(await diteDe(support, c.nom)).toEqual([]);
  });

  it('une inscription, une offre choisie : la direction seule, sans e-mail tant qu\'elle ne l\'a pas demandé ; ni un dossier de cabinet, ni une organisation de test', async () => {
    await ouvrirLa(direction);
    const c = await client('Opticien Avis');
    expect([await diteDe(direction, c.nom), await diteDe(support, c.nom)]).toEqual([['inscrit !'], []]);
    await admin.query('insert into plateforme.offre_choisie (entreprise, offre, periodicite, par, le) select $1, \'essentiel\', \'annuel\', utilisateur, now() from socle.membre where entreprise = $1 limit 1', [c.id]);
    expect((await diteDe(direction, c.nom)).sort()).toEqual(['inscrit !', 'offre !']);
    expect(await partisA(direction)).toEqual([]);
    expect((await appeler('POST', '/console/avis/reglage', direction.console, { sorte: 'nouveau', courriel: true })).statut).toBe(200);
    expect((await partisA(direction)).map((x) => x.objet)).toEqual(['Console SkanFact : 2 clients s\'inscrivent, ou choisissent leur offre']);
    // Lue dans la cloche, une inscription ne part plus par e-mail : l'instant se garde tel que la base l'a rendu, à la microseconde.
    const vue = await client('Horloger Avis');
    expect(await diteDe(direction, vue.nom)).toEqual(['inscrit !']);
    await ouvrirLa(direction);
    expect(await partisA(direction)).toEqual([]);
    expect((await appeler('POST', '/console/avis/reglage', direction.console, { sorte: 'nouveau', courriel: false })).statut).toBe(200);
    const pose = await appeler('POST', '/cabinets', c.jeton, { nom: `Cabinet Avis ${k}` }), cab = String(pose.corps.id);
    expect(pose.statut, JSON.stringify(pose.corps)).toBeLessThan(300);
    expect(await diteDe(direction, `Cabinet Avis ${k}`)).toEqual(['inscrit !']);
    expect((await appeler('POST', `/cabinets/${cab}/dossiers`, c.jeton, { raisonSociale: `Tenu Avis ${k}` })).statut).toBeLessThan(300);
    expect(await diteDe(direction, `Tenu Avis ${k}`)).toEqual([]);
    await admin.query('insert into plateforme.organisation_test (entreprise, motif, le, par) values ($1, \'un essai\', now(), $2)', [c.id, direction.id]);
    await admin.query('insert into plateforme.cabinet_test (cabinet, motif, le, par) values ($1, \'un essai\', now(), $2)', [cab, direction.id]);
    expect([await diteDe(direction, c.nom), await diteDe(direction, `Cabinet Avis ${k}`)]).toEqual([[], []]);
    await admin.query('delete from plateforme.organisation_test where entreprise = $1', [c.id]);
  });

  it('chacun choisit ce qui le prévient ; la cloche, elle, dit toujours tout ; une adresse qu\'on n\'a pas vérifiée ne reçoit rien, et on le dit', async () => {
    expect((await cloche(support)).reglage).toEqual({ client: true, confie: true, nouveau: false, adresse: support.email, verifiee: true, relais: false });
    expect((await appeler('POST', '/console/avis/reglage', support.console, { sorte: 'client', courriel: false })).statut).toBe(200);
    expect((await cloche(support)).reglage).toMatchObject({ client: false, confie: true, nouveau: false });
    await ouvrirLa(support);
    const c = await client('Traiteur Avis');
    await ecrit(c, 'Une facture en double');
    expect([await partisA(support), await diteDe(support, c.nom)]).toEqual([[], ['client !']]);
    expect((await appeler('POST', '/console/avis/reglage', support.console, { sorte: 'autre', courriel: true })).statut).toBe(400);
    expect((await appeler('POST', '/console/avis/reglage', support.console, { sorte: 'client', courriel: true })).statut).toBe(200);
    expect((await partisA(support)).length).toBe(1);
    const neuve = await membre('Lina', 'support', false);
    expect((await cloche(neuve)).reglage).toEqual({ client: true, confie: true, nouveau: false, adresse: neuve.email, verifiee: false, relais: false });
    await ecrit(c, 'Encore une question');
    expect([await partisA(neuve), (await diteDe(neuve, c.nom)).length > 0]).toEqual([[], true]);
    await admin.query('update plateforme.equipe set actif = false, retire_le = now() where utilisateur = $1', [neuve.id]);
  });

  it('une alerte grave du service : la direction et la technique, pas le support, à qui elle ne dit rien', async () => {
    const depuis = new Date(Date.now() - 1000).toISOString();
    fs.writeFileSync(veille, JSON.stringify({ problemes: { sauvegarde: { titre: `la sauvegarde ${k} manque`, grave: true, faire: 'Relance-la.', depuis, vus: 3, ditLe: null } } }));
    fs.utimesSync(veille, new Date(), new Date()); // relevé à l'instant, même quand les essais vivent à une autre date
    const dites = async (m: Quelquun) => (await cloche(m)).avis.filter((a) => a.sorte === 'service').map((a) => (a.sorte === 'service' ? a.titre : ''));
    expect([await dites(direction), await dites(technique), await dites(support)]).toEqual([[`la sauvegarde ${k} manque`], [`la sauvegarde ${k} manque`], []]);
    fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
  });

  it('son adresse se vérifie d\'ici : un code y part, il se tape, et ce qu\'on coche part enfin ; un serveur sans relais le dit', async () => {
    const neuve = await membre('Sirine', 'support', false), relais = creerApp(ctxPostier, routesConsole(ctxPostier, { veille }));
    await relais.ready();
    const demander = (m: Quelquun, sur = relais) => appeler('POST', '/console/moi/adresse/verifier', m.console, undefined, sur);
    const confirmer = (m: Quelquun, demande: string, code: string) => appeler('POST', '/console/moi/adresse/verifier/confirmer', m.console, { demande, code }, relais);
    expect(await demander(neuve, app)).toEqual({ statut: 400, corps: { motif: 'L\'envoi des e-mails n\'est pas encore en service sur ce serveur.', champ: null } });
    expect((await appeler('GET', '/console/avis', neuve.console, undefined, relais)).corps.reglage).toMatchObject({ verifiee: false, relais: true });
    envoyes.length = 0;
    const r = await demander(neuve), demande = String(r.corps.demande), code = /\b\d{6}\b/.exec(envoyes.find((x) => x.a === neuve.email)?.texte ?? '')?.[0] ?? '';
    expect([r.statut, envoyes.length, code.length]).toEqual([200, 1, 6]);
    // Un code faux se compte, et ne prouve rien ; le code d'un autre non plus.
    expect(await confirmer(neuve, demande, code === '000000' ? '000001' : '000000')).toMatchObject({ statut: 400, corps: { champ: 'code' } });
    expect((await admin.query('select erreurs from socle.changement_adresse where id = $1', [demande])).rows).toEqual([{ erreurs: 1 }]);
    expect((await confirmer(support, demande, code)).statut).toBe(403);
    expect((await cloche(neuve)).reglage.verifiee).toBe(false);
    expect((await confirmer(neuve, demande, code)).statut).toBe(200);
    expect((await cloche(neuve)).reglage.verifiee).toBe(true);
    await ecrit(await client('Cordonnier Avis'), 'Une question de cuir');
    expect(await partisA(neuve)).toHaveLength(1);
    expect((await demander(neuve)).statut).toBe(403);
    await admin.query('update plateforme.equipe set actif = false, retire_le = now() where utilisateur = $1', [neuve.id]);
    await relais.close();
  }, 60_000);

  it('une cloche sans session de la console se refuse ; un instant à venir n\'éteint pas ce qui arrivera', async () => {
    expect([(await appeler('GET', '/console/avis')).statut, (await appeler('POST', '/console/avis/vus', undefined, { jusqua: new Date().toISOString() })).statut]).toEqual([401, 401]);
    expect((await appeler('POST', '/console/avis/vus', support.console, { jusqua: 'hier' })).statut).toBe(400);
    expect((await appeler('POST', '/console/avis/vus', support.console, { jusqua: new Date(Date.now() + 86_400_000).toISOString() })).statut).toBe(200);
    // Au plus une minute d'avance (l'horloge de la base et celle du serveur) : un mot écrit après se lit nouveau.
    const c = await client('Hôtel Avis'), d = await ecrit(c, 'Une question de fin');
    await admin.query('update plateforme.message_support set ecrit_le = ecrit_le where demande = $1', [d]).catch(() => undefined);
    const vus = (await admin.query('select vus_le <= now() + interval \'61 seconds\' juste from plateforme.avis_reglage where qui = $1', [support.id])).rows[0]?.juste as boolean;
    expect(vus).toBe(true);
  });
});
