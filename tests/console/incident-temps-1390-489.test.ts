// Un incident ouvert suivi temps par temps (1.390.489 ; base 0330 ; docs/console.md) : chaque temps de sa fiche se coche par un point de son histoire, se rouvre,
// et la fiche se choisit après coup. Ce que la base tient :
//   - sans fiche, rien ne se coche, et le refus dit de quoi il manque ; clos, rien ne bouge plus ;
//   - deux clics (à deux devant la même page) n'écrivent qu'un point ;
//   - changer de fiche ne coche pas les temps de l'autre ; y revenir les retrouve ;
//   - la direction et la technique seulement ; chaque geste laisse sa ligne au journal.
// Et ce que la page dit à côté : ce qui attend la TTN (des nombres, jamais un nom), la pause posée sur ses envois, et les trente jours de la vue d'ensemble.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string) {
  const email = `temps-${prenom}${++n}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: MDP });
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  const jeton = String(c.corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id), nom: `${prenom} ${n}` };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom);
  const qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(c.corps.etat, JSON.stringify(c.corps)).toBe('connecte');
  return { ...p, console: String(c.corps.jeton) };
}

let direction: Awaited<ReturnType<typeof membre>>, technique: typeof direction, support: typeof direction;
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'temps-')), 'veille.json') })]);
  await app.ready();
  direction = await membre('dir', 'direction'); technique = await membre('tec', 'technique'); support = await membre('sup', 'support');
}, 120_000);
afterAll(async () => { await app.close(); await pool.end(); await admin.end(); });

type Vu = { id: string; fiche: string | null; temps: ({ par: string | null; le: string } | null)[]; points: { texte: string; fiche: string | null; temps: number | null; fait: boolean | null }[] };
const vu = async (id: string) => ((await appeler('GET', '/console/service/incidents', direction.console)).corps.ouverts as Vu[]).find((i) => i.id === id) as Vu;
const ouvrir = async (fiche: string | null) => String((await appeler('POST', '/console/service/incidents', technique.console, { titre: `Les envois attendent ${++n}`, gravite: 'mineur', fiche, public: null, motif: 'la file grossit' })).corps.id);
const cocher = (id: string, temps: number, fait: boolean, qui = technique) => appeler('POST', `/console/service/incidents/${id}/temps`, qui.console, { temps, fait });
const suivre = (id: string, fiche: string, qui = technique) => appeler('POST', `/console/service/incidents/${id}/fiche`, qui.console, { fiche });

describe('un incident, temps par temps (0330)', () => {
  it('cocher « contenir » dit qui et quand, une seule fois ; le rouvrir l\'efface ; le journal garde chaque geste', async () => {
    const id = await ouvrir('partenaire');
    expect((await vu(id)).temps).toEqual([null, null, null, null]);
    expect((await cocher(id, 1, true)).statut).toBe(201);
    expect((await cocher(id, 1, true, direction)).statut).toBe(201);
    const un = await vu(id);
    expect(un.temps).toEqual([{ par: technique.nom, le: expect.any(String) }, null, null, null]);
    expect(un.points.map((p) => [p.texte, p.fiche, p.temps, p.fait])).toEqual([['« contenir », c\'est fait', 'partenaire', 1, true]]);
    expect((await cocher(id, 1, false, direction)).statut).toBe(201);
    expect((await vu(id)).temps[0]).toBeNull();
    const journal = await admin.query("select motif, apres->>'temps' as temps, apres->>'fait' as fait from plateforme.geste_console where geste = 'service.incident_point' and apres->>'incident' = $1 order by le, id", [id]);
    expect(journal.rows).toEqual([{ motif: '« contenir », c\'est fait', temps: '1', fait: 'true' }, { motif: '« contenir », pas encore : on y revient', temps: '1', fait: 'false' }]);
  });

  it('sans fiche, rien ne se coche ; la fiche choisie après coup se suit ; une autre a ses temps à elle, et y revenir retrouve les premiers', async () => {
    const id = await ouvrir(null), refus = await cocher(id, 1, true);
    expect([refus.statut, refus.corps.motif]).toEqual([403, 'Cet incident ne suit aucune fiche : choisis-en une d\'abord.']);
    expect((await suivre(id, 'service')).statut).toBe(201);
    expect((await suivre(id, 'service')).statut).toBe(201);
    await cocher(id, 1, true); await cocher(id, 3, true);
    expect((await vu(id)).temps.map(Boolean)).toEqual([true, false, true, false]);
    await suivre(id, 'base', direction);
    const autre = await vu(id);
    expect([autre.fiche, autre.temps]).toEqual(['base', [null, null, null, null]]);
    await suivre(id, 'service');
    expect((await vu(id)).temps.map(Boolean)).toEqual([true, false, true, false]);
    // La fiche redemandée telle quelle n'écrit rien : trois changements, deux temps cochés.
    expect((await vu(id)).points.map((p) => [p.fiche, p.temps])).toEqual([['service', null], ['service', 1], ['service', 3], ['base', null], ['service', null]]);
  });

  it('publier fait « dire » ; un temps qui n\'existe pas, un incident clos ou inconnu, le support : refusés', async () => {
    const id = await ouvrir('partenaire');
    await appeler('POST', `/console/service/incidents/${id}/points`, direction.console, { texte: 'Les envois attendent et partiront seuls.', public: true, gravite: null });
    expect((await vu(id)).temps[1]).toEqual({ par: direction.nom, le: expect.any(String) });
    expect((await cocher(id, 4, true)).statut).toBe(400);
    expect((await suivre(id, 'inventee')).statut).toBe(400);
    expect((await cocher(id, 1, true, support)).statut).toBe(403);
    expect((await suivre(id, 'base', support)).statut).toBe(403);
    expect((await cocher('01900000-0000-7000-8000-000000000001', 1, true)).corps.motif).toBe('Cet incident n\'existe pas.');
    const clos = await appeler('POST', `/console/service/incidents/${id}/clore`, direction.console, { fin: horloge.toISOString(), effet: 'Des envois en retard d\'une heure.', cause: 'Le partenaire en maintenance.', change: 'Une alerte avant l\'échéance.', motif: 'compte rendu écrit', suites: [] });
    expect(clos.statut, JSON.stringify(clos.corps)).toBe(200);
    for (const r of [await cocher(id, 1, true), await suivre(id, 'base')]) expect([r.statut, r.corps.motif]).toEqual([403, 'Cet incident est clos : son compte rendu est écrit.']);
  });
});

describe('qui est touché quand la TTN ne répond plus (0330)', () => {
  type Attente = { n: number; entreprises: number; depuis: string | null; pause: { id: string; jusquAu: string; motif: string; par: string } | null; durees: number[] } | null;
  let branchee: FastifyInstance;
  const lire = async (a: FastifyInstance, jeton = technique.console) => (await a.inject({ method: 'GET', url: `${VERSION}/console/service/incidents`, headers: { authorization: `Bearer ${jeton}` } })).json<{ ttn: Attente }>().ttn;
  beforeAll(async () => {
    const avecTtn: Contexte = { ...ctx, ttn: { adresse: 'http://127.0.0.1:9', coffre: Buffer.alloc(32) } };
    branchee = creerApp(avecTtn, routesConsole(avecTtn, { veille: null }));
    await branchee.ready();
    await admin.query('delete from plateforme.pause_partenaire');
  });
  afterAll(async () => { await admin.query('delete from plateforme.pause_partenaire'); await branchee.close(); });

  it('ce qui attend se compte, de combien d\'entreprises et depuis quand ; ni ce qui est réglé, ni une entreprise d\'essai, ni un nom', async () => {
    // Un serveur où la TTN n'est pas branchée n'en dit rien.
    expect(await lire(app)).toBeNull();
    const avant = await lire(branchee);
    const gerant = await personne('gerant');
    const societe = async (raisonSociale: string) => String((await appeler('POST', '/entreprises', gerant.jeton, { raisonSociale })).corps.id);
    const [a, b] = [await societe('Menuiserie Qui Attend'), await societe('Imprimerie Qui Attend')];
    const essai = String((await appeler('POST', '/entreprises-essai', gerant.jeton, {})).corps.id);
    expect(essai).toMatch(/^[0-9a-f-]{36}$/);
    // Des envois sans leur pièce : seuls leur état, leur entreprise et leur date se lisent ici.
    await admin.query('begin'); await admin.query('set local session_replication_role = replica');
    for (const [ent, statut, le] of [[a, 'a_envoyer', '2019-05-02T10:00:00Z'], [a, 'deposee', '2020-01-01T10:00:00Z'], [b, 'a_envoyer', '2020-01-02T10:00:00Z'], [b, 'refusee', '2018-01-01T10:00:00Z'], [essai, 'a_envoyer', '2017-01-01T10:00:00Z']]) {
      await admin.query('insert into ventes.envoi_ttn (piece, entreprise, statut, prochain_essai, cree_le, cree_par) values (gen_random_uuid(), $1, $2, now(), $3, $4)', [ent, statut, le, gerant.id]);
    }
    await admin.query('commit');
    const apres = await lire(branchee);
    expect([(apres?.n ?? 0) - (avant?.n ?? 0), (apres?.entreprises ?? 0) - (avant?.entreprises ?? 0)]).toEqual([3, 2]);
    expect(Date.parse(apres?.depuis ?? '')).toBe(Date.parse('2019-05-02T10:00:00Z'));
    expect(JSON.stringify(apres)).not.toContain('Qui Attend');
  });

  it('la pause posée sur ses envois se lit avec sa fin, son motif et qui l\'a posée ; reprise, elle ne s\'y lit plus ; finie toute seule non plus', async () => {
    expect([(await lire(branchee))?.pause, (await lire(branchee))?.durees]).toEqual([null, [1, 4, 24]]);
    const poser = async () => (await appeler('POST', '/console/service/travaux/pauses', technique.console, { partenaire: 'ttn', heures: 4, motif: 'INC-2026-001 : la TTN ne répond plus' })).corps as { id: string; jusquAu: string };
    // Une pause des relances ne parle pas de la TTN.
    expect((await appeler('POST', '/console/service/travaux/pauses', technique.console, { partenaire: 'relances', heures: 1, motif: 'le relais est en panne' })).statut).toBe(201);
    expect((await lire(branchee))?.pause).toBeNull();
    const { id, jusquAu } = await poser();
    const pause = (await lire(branchee))?.pause;
    expect([pause?.id, Date.parse(pause?.jusquAu ?? ''), pause?.motif, pause?.par]).toEqual([id, Date.parse(jusquAu), 'INC-2026-001 : la TTN ne répond plus', technique.nom]);
    expect((await appeler('POST', `/console/service/travaux/pauses/${id}/reprendre`, technique.console, { motif: 'la TTN répond' })).statut).toBe(200);
    expect((await lire(branchee))?.pause).toBeNull();
    // Quatre heures plus tard, sans que personne la lève : la base la lit finie, à l'heure qu'on lui donne.
    const { jusquAu: fin } = await poser();
    const session = String((await admin.query('select id from plateforme.session_console where utilisateur = $1 and fermee_le is null order by ouverte_le desc limit 1', [technique.id])).rows[0]?.id);
    const a = async (instant: number) => {
      const c = await pool.connect();
      try {
        await c.query('begin');
        await c.query("select set_config('app.utilisateur', $1, true), set_config('app.session_console', $2, true)", [technique.id, session]);
        return (await c.query<{ v: { pause: unknown } }>('select plateforme.console_attente_ttn($1) v', [new Date(instant)])).rows[0]?.v.pause !== null;
      } finally { await c.query('rollback'); c.release(); }
    };
    expect([await a(Date.parse(fin) - 1000), await a(Date.parse(fin) + 1000)]).toEqual([true, false]);
  });

  it('à côté des alertes, les trente derniers jours et leur disponibilité : les mêmes que la vue d\'ensemble', async () => {
    const alertes = (await appeler('GET', '/console/service/alertes', technique.console)).corps as { jours: unknown[]; taux: number | null };
    const vue = (await appeler('GET', '/console/service', technique.console)).corps as { jours: unknown[]; disponibilite: { taux: number | null } };
    expect(alertes.jours).toHaveLength(30);
    expect(alertes.jours).toEqual(vue.jours);
    expect(alertes.taux).toBe(vue.disponibilite.taux);
  });
});
