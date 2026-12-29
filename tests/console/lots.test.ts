// Un même geste sur plusieurs clients (1.390.478 ; serveur/console/lots.ts, lots-routes.ts ; 0325 ; docs/console.md).
//   - pur : qui reçoit quoi, qui on laisse de côté et pourquoi ; un message libre va une fois à chaque personne ; l'empreinte change avec la situation ;
//   - par l'API : la direction seule ; l'aperçu ne fait rien partir ; un refus au milieu n'arrête pas les autres et ne laisse aucune trace ; renvoyé avec la même
//     clé, rien ne repart ; ce qui a changé depuis l'aperçu ne reçoit rien ; prolonger, confier ; le journal garde une ligne par client et une pour l'ensemble.
import fs from 'node:fs';
import { randomUUID } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { calculerGeste } from '../../serveur/abonnement/gestes.ts';
import { plusJours, type Etat, type Faits } from '../../serveur/abonnement/etat.ts';
import { routesAbonnement } from '../../serveur/abonnement/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import type { LigneRangee } from '../../serveur/console/accueil.ts';
import type { Entreprise } from '../../serveur/console/decider.ts';
import type { AQui, LigneDue } from '../../serveur/console/encaisser.ts';
import { LOT_MAX, preparerLot, suivisDe, type GesteDeLot, type Lecture } from '../../serveur/console/lots.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import type { LigneDemande } from '../../serveur/console/support.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { declarerGestesSupport } from '../../serveur/support/gestes.ts';
import { routesSupport } from '../../serveur/support/routes.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

// ── Pur ─────────────────────────────────────────────────────────────────────────────────�
const J = '2026-12-20';
const faits = (o: Partial<Faits> = {}): Faits => ({ connu: true, essaiJusquAu: '2026-12-25', payeJusquAu: null, offre: null, periodicite: null, resilieLe: null, suspenduLe: null, offert: false, bacASable: false, tenuParCabinet: false,
  regles: [], ...o }) as unknown as Faits;
const ent = (id: string, etat: Etat, o: Partial<Entreprise> = {}): Entreprise => ({ id, raisonSociale: `Client ${id}`, matricule: null, active: true, creeLe: '2026-11-25', organisation: { id: `o${id}`, type: 'independant', nom: '' },
  tenuePar: null, proprietaire: null, membres: 1, derniereActivite: null, pieces: 0, faits: faits(), etat, ...o }) as Entreprise;
const essai = (jours: number): Etat => ({ etat: 'essai', jusquAu: plusJours(J, jours), jours });
const grace = (apresEssai: boolean, attend = false): Etat => ({ etat: 'en_retard', echeance: '2026-12-18', lectureSeuleLe: '2026-12-26', jours: 6, apresEssai, ...(attend ? { attend: true as const } : {}) });
const lecture = (raison: 'essai_termine' | 'non_renouvele' | 'resilie' | 'suspendu'): Etat => ({ etat: 'lecture_seule', depuis: '2026-12-19', raison });
const actif: Etat = { etat: 'actif', offre: 'essentiel', periodicite: 'annuel', jusquAu: '2027-08-01', jours: 224, resilie: false };
const due = (id: string, echeance: string, numero = `FAC-${id}`, reste = '47.410') => ({ entreprise: { id, nom: `Client ${id}` }, numero, reste, devise: 'TND', echeance, debut: '2026-12-01', etapes: [] }) as unknown as LigneDue;
const mot = (le: string, sorte: 'appel' | 'message', resultat: 'parle' | 'sans_reponse' | null = null): AQui => ({ contact: { le: `${le}T10:00:00.000Z`, sorte, resultat, qui: 'Nour' }, personne: null, telephone: null });
const tache = (id: string, sorte: string, a: { id: string; nom: string } | null = null) => ({ sorte, repere: `${sorte}:${id}:2026-12-18`, entreprise: { id, nom: `Client ${id}` }, roles: ['direction', 'support'], a }) as unknown as LigneRangee;
const lu = (liste: Entreprise[], o: Partial<Lecture> = {}): Lecture => ({ liste: new Map(liste.map((e) => [e.id, e])), jour: J, partants: new Set(), contacts: new Map(), dues: [], accueil: [],
  destinataires: new Map(liste.map((e) => [e.id, { id: `p${e.id}`, nom: `Proprio ${e.id}` }])), prolongeable: (e) => e.etat.etat === 'essai', ...o });
const dit = (geste: GesteDeLot, liste: Entreprise[], o: Partial<Lecture> = {}) => {
  const r = preparerLot(geste, liste.map((e) => e.id), lu(liste, o));
  return { gardes: r.gardes.map((g) => `${g.id} ${g.contexte ?? ''}`.trim()), ecartes: r.ecartes.map((e) => `${e.id} ${e.raison}${Object.keys(e.valeurs).length ? ` ${Object.values(e.valeurs).join(' ')}` : ''}`) };
};

describe('un lot, client par client', () => {
  it('relancer : une facture à régler, un essai ou un abonnement qui finit ; le reste est laissé de côté, chacun avec sa raison', () => {
    const liste = [ent('a', grace(false)), ent('b', essai(5)), ent('c', grace(true)), ent('d', lecture('non_renouvele')), ent('e', actif), ent('f', essai(12)), ent('g', lecture('suspendu')), ent('h', lecture('resilie')),
      ent('i', { etat: 'hors', raison: 'tenu_par_cabinet' }, { tenuePar: 'Expertise Carthage' }), ent('j', grace(false)), ent('l', grace(false, true)), ent('m', actif)];
    expect(dit('relancer', liste, { dues: [due('a', '2026-12-18'), due('m', '2027-01-15')], partants: new Set(['j']) })).toEqual({
      gardes: ['a facture_due', 'b essai', 'c essai_fini', 'd lecture_seule'],
      ecartes: ['e a_jour', 'f pas_encore 2027-01-01', 'g suspendu', 'h resilie', 'i tenu Expertise Carthage', 'j part', 'l a_emettre', 'm pas_encore 2027-01-15'],
    });
  });
  it('sa facture d\'abord : la plus ancienne, et combien d\'autres ; à régler dans la semaine, elle se rappelle déjà', () => {
    const r = preparerLot('relancer', ['a', 'b'], lu([ent('a', grace(false)), ent('b', actif)], { dues: [due('a', '2026-12-18', 'FAC-2'), due('a', '2026-11-18', 'FAC-1', '20.000'), due('b', '2026-12-27')] }));
    expect(r.gardes.map((g) => [g.id, g.facture?.numero, g.facture?.reste, g.facture?.autres])).toEqual([['a', 'FAC-1', '20.000', 1], ['b', 'FAC-b', '47.410', 0]]);
    expect(dit('relancer', [ent('b', actif)], { dues: [due('b', '2026-12-28')] }).ecartes).toEqual(['b pas_encore 2026-12-28']);
  });
  it('une offre choisie dont la facture n\'est pas partie attend un geste de nous : on ne lui réclame rien', () => {
    const attend = { piecesMois: 0, essaiJours: null, prolonge: 0, prolongeUneFois: false, attend: { offre: 'essentiel', periodicite: 'mensuel', etat: 'a_emettre', reste: null, devise: null, echeance: null } } as Entreprise['enPlus'];
    expect(dit('relancer', [ent('a', essai(2), { enPlus: attend as NonNullable<Entreprise['enPlus']> }), ent('b', essai(2))], { accueil: [tache('b', 'offre_choisie')] })).toEqual({ gardes: [], ecartes: ['a a_emettre', 'b a_emettre'] });
  });
  it('on ne relance pas deux fois le même jour, quel que soit le membre ; un appel sans réponse n\'empêche pas d\'écrire, ni un mot d\'hier', () => {
    const liste = ['a', 'b', 'c', 'd'].map((id) => ent(id, essai(3)));
    expect(dit('relancer', liste, { contacts: new Map([['a', mot(J, 'message')], ['b', mot(J, 'appel', 'sans_reponse')], ['c', mot('2026-12-19', 'message')], ['d', mot(J, 'appel', 'parle')]]) }))
      .toEqual({ gardes: ['b essai', 'c essai'], ecartes: ['a aujourdhui Nour', 'd aujourdhui Nour'] });
    expect(dit('relancer', liste.slice(0, 1), { destinataires: new Map() }).ecartes).toEqual(['a personne']);
  });
  it('écrire : la même personne ne reçoit pas deux fois le même message ; qui part, ou qu\'on a vu ce matin, le reçoit quand même, et l\'aperçu le dit', () => {
    const amira = { id: 'p1', nom: 'Amira' }, liste = [ent('a', actif), ent('b', actif), ent('c', essai(20))];
    const l = lu(liste, { destinataires: new Map([['a', amira], ['b', amira], ['c', { id: 'p2', nom: 'Karim' }]]), partants: new Set(['c']), contacts: new Map([['c', mot(J, 'message')]]) });
    const r = preparerLot('ecrire', ['a', 'b', 'c'], l);
    expect(r.gardes.map((g) => [g.id, g.a?.nom, g.part, g.contact?.qui ?? null])).toEqual([['a', 'Amira', false, null], ['c', 'Karim', true, 'Nour']]);
    expect(r.ecartes).toEqual([{ id: 'b', nom: 'Client b', raison: 'meme', valeurs: { avec: 'Client a', a: 'Amira' } }]);
  });
  it('prolonger : un essai seulement, depuis sa fin ou depuis aujourd\'hui ; le jour annoncé est celui que le geste pose', () => {
    const fini = ent('b', grace(true), { faits: faits({ essaiJusquAu: '2026-12-15' }) }), court = ent('a', essai(5));
    const r = preparerLot('prolonger', ['a', 'b', 'c', 'd'], lu([court, fini, ent('c', actif), ent('d', essai(3))], { prolongeable: (e) => e.id !== 'c', partants: new Set(['d']) }));
    expect(r.gardes.map((g) => [g.id, g.finEssai, g.aPartirDu])).toEqual([['a', '2026-12-25', '2026-12-25'], ['b', '2026-12-15', J]]);
    expect(r.ecartes.map((e) => `${e.id} ${e.raison}`)).toEqual(['c pas_un_essai', 'd part']);
    for (const g of r.gardes) {
      const ligne = { essai_jusqu_au: g.finEssai ?? '', paye_jusqu_au: null, offre: null, periodicite: null, resilie_le: null, suspendu_le: null, offert: false, modules: [] };
      expect(calculerGeste(ligne, faits(), { geste: 'prolonger', motif: 'x', jours: 7 }, J).apres.essai_jusqu_au).toBe(plusJours(g.aPartirDu ?? '', 7));
    }
  });
  it('confier : ce qui attend dans « Aujourd\'hui », un dossier tenu compris ; rien n\'attend, on le dit', () => {
    const liste = [ent('a', essai(2)), ent('b', actif), ent('c', { etat: 'hors', raison: 'tenu_par_cabinet' })];
    const r = preparerLot('confier', ['a', 'b', 'c'], lu(liste, { accueil: [tache('a', 'essai_sans_usage'), tache('a', 'rappel'), tache('c', 'support')] }));
    expect(r.gardes.map((g) => [g.id, g.lignes.map((l) => l.sorte)])).toEqual([['a', ['essai_sans_usage', 'rappel']], ['c', ['support']]]);
    expect(r.ecartes.map((e) => `${e.id} ${e.raison}`)).toEqual(['b rien']);
  });
  it('dans l\'ordre choisi, chacun une fois ; un client rangé avec les tests depuis est introuvable ; l\'empreinte suit la situation', () => {
    const l = lu([ent('a', grace(false)), ent('b', essai(2))], { dues: [due('a', '2026-12-18')] });
    const r = preparerLot('relancer', ['b', 'a', 'b', 'z'], l);
    expect([r.gardes.map((g) => g.id), r.ecartes]).toEqual([['b', 'a'], [{ id: 'z', nom: null, raison: 'introuvable', valeurs: {} }]]);
    const de = (o: Partial<Lecture>) => preparerLot('relancer', ['a'], { ...l, ...o }).gardes[0]?.empreinte;
    expect(de({})).toBe(r.gardes[1]?.empreinte);
    expect(de({ dues: [due('a', '2026-12-18', 'FAC-a', '27.410')] })).not.toBe(de({}));
    expect(de({ destinataires: new Map([['a', { id: 'autre', nom: 'Autre' }]]) })).not.toBe(de({}));
    // Un départ ouvert depuis l'aperçu n'empêche pas d'écrire, mais on relit d'abord : l'empreinte n'est plus la même.
    const ecrire = (partants: string[]) => preparerLot('ecrire', ['a'], { ...l, partants: new Set(partants) }).gardes[0]?.empreinte;
    expect(ecrire([])).toBeTruthy();
    expect(ecrire(['a'])).not.toBe(ecrire([]));
  });
  it('qui suit chaque client : ce qui lui est confié, et les demandes ouvertes qu\'il suit ; chacun une fois', () => {
    const nour = { id: 'n', nom: 'Nour' }, demande = (client: string, close: unknown, par: string | null) => ({ entreprise: { id: client, nom: client }, close, suivieParId: par, suiviePar: par ? 'Skander' : null }) as unknown as LigneDemande;
    expect(suivisDe([tache('a', 'en_retard', nour), tache('a', 'rappel', nour), tache('b', 'en_retard')], [demande('a', null, 's'), demande('b', null, null), demande('c', { le: J }, 's')]))
      .toEqual([{ client: 'a', par: [nour, { id: 's', nom: 'Skander' }] }]);
  });
});

// ── Par l'API, sur une vraie base ─────────────────────────────────────────────────────────────────────────�
const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
const veille = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lots-')), 'veille.json');
const jour = aujourdhuiATunis(horloge), k = Math.random().toString(36).slice(2, 7), appareil = { nom: 'Poste', type: 'navigateur' };
let app: FastifyInstance, n = 0;
type Corps = Record<string, unknown>;
async function appeler(method: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const email = `lots-${prenom.toLowerCase()}${++n}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Lots ${k}`, motDePasse: MDP });
  const appli = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  const qui = await quiEst(ctx, appli);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(c.corps.etat).toBe('connecte');
  return { id: qui.utilisateur, nom: `${prenom} Lots ${k}`, appli, console: String(c.corps.jeton) };
}
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction;
// Une entreprise à l'essai, dont l'essai finit dans tant de jours. `chez` : la même personne en a déjà une.
async function client(nom: string, finDans: number, chez?: string): Promise<{ id: string; nom: string; jeton: string; personne: string }> {
  let jeton = chez;
  if (!jeton) {
    const email = `lots-client${++n}-${k}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: `Proprio ${nom}`, motDePasse: MDP });
    jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  }
  const id = String((await appeler('POST', '/entreprises', jeton, { raisonSociale: `${nom} ${k}` })).corps.id);
  await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + $3::int where entreprise = $1', [id, jour, finDans]);
  const personne = String((await admin.query('select utilisateur from socle.membre where entreprise = $1', [id])).rows[0]?.utilisateur);
  return { id, nom: `${nom} ${k}`, jeton, personne };
}
type Apercu = { gardes: { id: string; nom: string; empreinte: string; a: { id: string; nom: string } | null; contexte: string | null; aPartirDu: string | null; lignes: { repere: string; sorte: string }[] }[]; ecartes: { id: string; raison: string }[] };
type Envoi = { deja: boolean; resultats: { client: string; fait: boolean; raison?: string; motif?: unknown }[] };
const apercu = async (geste: GesteDeLot, ids: string[]) => { const r = await appeler('POST', '/console/lots/apercu', direction.console, { geste, clients: ids }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps as unknown as Apercu; };
const envoyer = async (geste: GesteDeLot, a: Apercu, o: Corps = {}, texte: (id: string) => Corps = () => ({ sujet: 'Ton essai de SkanFact', texte: 'Bonjour, ton essai finit bientôt.' })) => {
  const corps = { cle: randomUUID(), geste, motif: 'Fin d\'année', clients: a.gardes.map((g) => ({ id: g.id, empreinte: g.empreinte, ...(geste === 'relancer' || geste === 'ecrire' ? texte(g.id) : {}) })), ...o };
  const r = await appeler('POST', '/console/lots', direction.console, corps);
  return { statut: r.statut, corps: r.corps as unknown as Envoi & Corps, demande: corps };
};
const messages = async (id: string) => (await admin.query('select s.sujet, m.texte, s.demandeur from plateforme.demande_support s join plateforme.message_support m on m.demande = s.id where s.entreprise = $1 order by m.ecrit_le, s.numero', [id])).rows;
const auJournal = async (geste: string) => (await admin.query('select geste, entreprise, motif, apres from plateforme.geste_console where geste = $1 and qui = $2 order by le desc', [geste, direction.id])).rows;

beforeAll(async () => {
  await admin.connect();
  fs.writeFileSync(veille, JSON.stringify({ problemes: {} }));
  declarerGestesVentes();
  declarerGestesSupport();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx), ...routesConsole(ctx, { veille }), ...routesAbonnement(ctx), ...routesSupport(ctx)]);
  await app.ready();
  direction = await membre('Amira', 'direction'); support = await membre('Karim', 'support'); technique = await membre('Walid', 'technique');
}, 120_000);
afterAll(async () => {
  await admin.query('delete from plateforme.console_tache where confiee_a = any($1) or reportee_par = any($1)', [[direction.id, support.id, technique.id]]);
  await app.close(); await admin.end(); await pool.end(); fs.rmSync(path.dirname(veille), { recursive: true, force: true });
});

describe('un même geste sur plusieurs clients, par l\'API', () => {
  it('la direction seule, cent clients au plus, avec son motif et de quoi écrire', async () => {
    const a = await client('Atelier Seul', 3), corps = { geste: 'relancer', clients: [a.id] };
    for (const m of [support, technique]) {
      expect((await appeler('POST', '/console/lots/apercu', m.console, corps)).statut).toBe(403);
      expect((await appeler('POST', '/console/lots', m.console, { cle: randomUUID(), geste: 'relancer', motif: 'Fin d\'année', clients: [{ id: a.id, empreinte: 'x', sujet: 'Bonjour', texte: 'Bonjour' }] })).statut).toBe(403);
    }
    expect((await appeler('POST', '/console/lots/apercu', direction.console, { geste: 'suspendre', clients: [a.id] })).statut).toBe(400);
    expect((await appeler('POST', '/console/lots/apercu', direction.console, { geste: 'relancer', clients: Array.from({ length: LOT_MAX + 1 }, () => randomUUID()) })).statut).toBe(400);
    const p = await apercu('relancer', [a.id]);
    for (const [o, champ] of [[{ motif: 'x' }, 'motif'], [{ clients: [{ id: a.id, empreinte: p.gardes[0]?.empreinte, texte: 'Bonjour' }] }, 'sujet'], [{ clients: [{ id: a.id, empreinte: p.gardes[0]?.empreinte, sujet: 'Bonjour', texte: ' ' }] }, 'texte']] as const) {
      const r = await envoyer('relancer', p, o);
      expect([r.statut, r.corps.champ], JSON.stringify(r.corps)).toEqual([400, champ]);
    }
    expect((await envoyer('prolonger', p)).corps.champ).toBe('jours');
    expect((await envoyer('confier', p)).corps.champ).toBe('membre');
    expect(await messages(a.id)).toEqual([]);
  });

  it('relancer : l\'aperçu ne fait rien partir ; l\'envoi écrit à chacun son message ; renvoyé avec la même clé, rien ne repart', async () => {
    const a = await client('Boutique Une', 2), b = await client('Boutique Deux', 6), loin = await client('Boutique Loin', 25);
    const p = await apercu('relancer', [a.id, loin.id, b.id]);
    expect(p.gardes.map((g) => [g.id, g.contexte, g.a?.id])).toEqual([[a.id, 'essai', a.personne], [b.id, 'essai', b.personne]]);
    expect(p.ecartes.map((e) => [e.id, e.raison])).toEqual([[loin.id, 'pas_encore']]);
    expect([await messages(a.id), await messages(b.id)]).toEqual([[], []]);
    const r = await envoyer('relancer', p, {}, (id) => ({ sujet: 'Ton essai de SkanFact', texte: `Bonjour ${id === a.id ? 'Une' : 'Deux'}` }));
    expect([r.statut, r.corps]).toEqual([201, { deja: false, resultats: [{ client: a.id, fait: true }, { client: b.id, fait: true }] }]);
    expect(await messages(a.id)).toEqual([{ sujet: 'Ton essai de SkanFact', texte: 'Bonjour Une', demandeur: a.personne }]);
    // La même demande arrive une seconde fois (un double clic, une réponse perdue) : elle redit ce qui est fait, et n'écrit à personne.
    const encore = await appeler('POST', '/console/lots', direction.console, r.demande);
    expect([encore.statut, encore.corps]).toEqual([200, { deja: true, resultats: r.corps.resultats }]);
    expect((await messages(a.id)).length).toBe(1);
    // Un autre lot, le même jour : on lui a déjà écrit.
    expect((await apercu('relancer', [a.id, b.id])).ecartes.map((e) => e.raison)).toEqual(['aujourdhui', 'aujourdhui']);
    // Le journal : une ligne chez chacun, et le geste d'ensemble avec son motif, sans la liste.
    expect((await auJournal('clients.ecrit')).map((x) => x.entreprise).sort()).toEqual([a.id, b.id].sort());
    expect(await auJournal('lot.relancer')).toEqual([{ geste: 'lot.relancer', entreprise: null, motif: 'Fin d\'année', apres: { lot: expect.any(String), clients: 2, faits: 2 } }]);
    const j = (await appeler('GET', '/console/journal?sorte=clients', direction.console)).corps;
    expect(JSON.stringify(j)).toContain('lot.relancer');
  });

  it('un refus au milieu : les autres partent, lui ne garde aucune trace, et sa raison est dite', async () => {
    const liste = [await client('Trois A', 2), await client('Trois B', 2), await client('Trois C', 2)], p = await apercu('ecrire', liste.map((c) => c.id));
    const r = await envoyer('ecrire', p, {}, (id) => ({ sujet: id === liste[1]?.id ? 'Bonjour <b>' : 'Bonne année', texte: 'SkanFact te souhaite une bonne année.' }));
    expect(r.statut).toBe(201);
    expect(r.corps.resultats.map((x) => [x.client, x.fait])).toEqual([[liste[0]?.id, true], [liste[1]?.id, false], [liste[2]?.id, true]]);
    expect(String(r.corps.resultats[1]?.motif)).toMatch(/s'écrit sans balise/);
    expect(await Promise.all(liste.map(async (c) => (await messages(c.id)).length))).toEqual([1, 0, 1]);
    expect((await auJournal('lot.ecrire'))[0]?.apres).toMatchObject({ clients: 3, faits: 2 });
    // Relu avec sa clé, le refus se redit avec les mêmes mots.
    expect((await appeler('POST', '/console/lots', direction.console, r.demande)).corps).toEqual({ deja: true, resultats: r.corps.resultats });
  });

  it('ce qui a changé depuis l\'aperçu ne reçoit rien ; un client nommé deux fois ne reçoit qu\'une fois ; deux sociétés, un seul message', async () => {
    const a = await client('Change A', 3), b = await client('Change B', 3), c = await client('Change C', 3), p = await apercu('relancer', [a.id, b.id, c.id]);
    // Entre-temps : le support a parlé au premier, l'essai du deuxième est prolongé.
    expect((await appeler('POST', `/console/entreprises/${a.id}/appels`, support.console, { resultat: 'parle', resume: 'Il choisit son offre demain' })).statut).toBe(201);
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 30 where entreprise = $1', [b.id, jour]);
    const deux = { clients: [...p.gardes, p.gardes[2]].map((g) => ({ id: g?.id, empreinte: g?.empreinte, sujet: 'Ton essai', texte: 'Bonjour' })) };
    const r = await envoyer('relancer', p, deux);
    expect(r.corps.resultats).toEqual([{ client: a.id, fait: false, raison: 'aujourdhui' }, { client: b.id, fait: false, raison: 'pas_encore' }, { client: c.id, fait: true }]);
    expect((await messages(c.id)).length).toBe(1);
    // Une autre personne a pris la main sur l'entreprise : le message ne part pas à l'ancienne.
    const d = await client('Change D', 3), q = await apercu('ecrire', [d.id]);
    await admin.query('update socle.membre set actif = false where entreprise = $1', [d.id]);
    expect((await envoyer('ecrire', q)).corps.resultats).toEqual([{ client: d.id, fait: false, raison: 'personne' }]);
    const e = await client('Change E', 3), f = await client('Change F', 3, e.jeton), s = await apercu('ecrire', [e.id, f.id]);
    expect([s.gardes.map((g) => g.id), s.ecartes.map((x) => [x.id, x.raison])]).toEqual([[e.id], [[f.id, 'meme']]]);
  });

  it('une empreinte qui n\'est plus la bonne se refuse, même quand le geste resterait permis', async () => {
    const a = await client('Empreinte', 3), p = await apercu('prolonger', [a.id]);
    await admin.query('update plateforme.abonnement set essai_jusqu_au = $2::date + 9 where entreprise = $1', [a.id, jour]);
    expect((await envoyer('prolonger', p, { jours: 7 })).corps.resultats).toEqual([{ client: a.id, fait: false, raison: 'change' }]);
    expect(String((await admin.query('select essai_jusqu_au::text j from plateforme.abonnement where entreprise = $1', [a.id])).rows[0]?.j)).toBe(plusJours(jour, 9));
  });

  it('prolonger : chaque essai compte depuis sa fin, un essai fini depuis aujourd\'hui ; le motif est sur la fiche de chacun', async () => {
    const a = await client('Prolonge A', 4), b = await client('Prolonge B', -2), p = await apercu('prolonger', [a.id, b.id]);
    expect(p.gardes.map((g) => [g.id, g.aPartirDu])).toEqual([[a.id, plusJours(jour, 4)], [b.id, jour]]);
    expect((await envoyer('prolonger', p, { jours: 7 })).corps.resultats.every((x) => x.fait)).toBe(true);
    const fin = async (id: string) => String((await admin.query('select essai_jusqu_au::text j from plateforme.abonnement where entreprise = $1', [id])).rows[0]?.j);
    expect([await fin(a.id), await fin(b.id)]).toEqual([plusJours(jour, 11), plusJours(jour, 7)]);
    expect((await admin.query('select motif from plateforme.evenement_abonnement where entreprise = $1 order by le desc limit 1', [a.id])).rows[0]?.motif).toBe('Fin d\'année');
  });

  it('confier : ce qui attend chez chacun porte le nom de la personne choisie ; à qui ne lit pas la ligne, c\'est refusé ; la liste dit qui suit', async () => {
    const a = await client('Confie A', 2), b = await client('Confie B', 25), p = await apercu('confier', [a.id, b.id]);
    expect([p.gardes.map((g) => [g.id, g.lignes.map((l) => l.sorte)]), p.ecartes.map((e) => [e.id, e.raison])]).toEqual([[[a.id, ['essai_sans_usage']]], [[b.id, 'rien']]]);
    const refusee = await envoyer('confier', p, { membre: randomUUID(), motif: 'Pour quelqu\'un parti depuis' });
    expect(refusee.corps.champ).toBe('membre');
    const refus = (await envoyer('confier', p, { membre: technique.id })).corps.resultats[0];
    expect([refus?.fait, JSON.stringify(refus?.motif)]).toEqual([false, expect.stringContaining('ne lit pas cette ligne')]);
    // La même fenêtre, corrigée : le geste se fait, et le journal garde les mots de la demande qui a abouti, pas ceux de la refusée.
    expect((await appeler('POST', '/console/lots', direction.console, { ...refusee.demande, membre: support.id, motif: 'Karim le connaît' })).corps).toEqual({ deja: false, resultats: [{ client: a.id, fait: true }] });
    expect((await auJournal('lot.confier')).map((x) => [x.motif, (x.apres as { faits: number }).faits]).sort()).toEqual([['Fin d\'année', 0], ['Karim le connaît', 1]]);
    const suivis = (await appeler('GET', '/console/suivis', support.console)).corps.suivis as { client: string; par: { id: string }[] }[];
    expect(suivis.find((s) => s.client === a.id)?.par.map((x) => x.id)).toEqual([support.id]);
    expect((await appeler('GET', '/console/suivis', technique.console)).statut).toBe(403);
    // Rendu à l'équipe : plus personne.
    expect((await envoyer('confier', await apercu('confier', [a.id]), { membre: null })).corps.resultats).toEqual([{ client: a.id, fait: true }]);
    expect(((await appeler('GET', '/console/suivis', direction.console)).corps.suivis as { client: string }[]).some((s) => s.client === a.id)).toBe(false);
  });
});
