// « Abonnements », par le serveur (1.390.519 ; base 0340 ; serveur/console/echeances.ts, routes.ts ; serveur/abonnement/{message,relances}.ts ; docs/console.md) :
//   - chaque onglet ouvre la liste qu'il compte, et les titres de cette liste en refont le total ;
//   - une ligne dit d'un client ce que la liste des clients en dit, menu compris ;
//   - qui vient de choisir son offre se lit ainsi pour la direction comme pour le support, avec son prix ; où en est sa facture, à la direction seule ;
//   - le message montré est, mot pour mot, celui que le client a reçu ;
//   - qui a dit qu'il s'en allait n'est plus relancé ; s'il reste, ça repart ;
//   - la page sait que les relances sont en pause, ou que ce serveur n'envoie pas d'e-mails.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { plusJours } from '../../serveur/abonnement/etat.ts';
import { relancerLesAbonnements } from '../../serveur/abonnement/relances.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { CATEGORIES } from '../../serveur/console/decider.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { aujourdhuiATunis } from '../../serveur/reglements.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { toutesLesPages } from '../toutes-les-pages.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date(), AUJ = aujourdhuiATunis(horloge);
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
// Le relais d'e-mails des relances, à part : branché sur l'application, il demanderait un code à chaque inscription.
type Parti = { a: string; objet: string; texte: string; bouton?: string };
const partis: Parti[] = [];
const LIEN = 'https://app.exemple.tn';
const avecRelais: Contexte = { ...ctx, courriel: { envoi: { envoyer: async (c) => { partis.push(c as Parti); } }, adresse: () => LIEN } };
let app: FastifyInstance, appRelais: FastifyInstance;
const k = Date.now().toString(36);
let n = 0;
type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown, a = app): Promise<Reponse> {
  const r = await a.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prenom: string) {
  const email = `abonnements-519-${prenom.toLowerCase()}-${k}-${++n}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom), qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'essai des abonnements');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Bureau', type: 'navigateur' } });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(c.corps.etat, JSON.stringify(c.corps)).toBe('connecte');
  return { ...p, console: String(c.corps.jeton) };
}
// Un client : sa propriétaire, son entreprise, et la fin de son essai ou de sa période payée, dans `jours`.
async function client(nom: string, jours: number, paye = false) {
  const p = await personne('Cliente'), ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `${nom} ${k}` })).corps.id), le = plusJours(AUJ, jours);
  await admin.query(paye ? `update plateforme.abonnement set essai_jusqu_au = $2::date - 40, paye_jusqu_au = $2, offre = 'essentiel', periodicite = 'mensuel' where entreprise = $1`
    : 'update plateforme.abonnement set essai_jusqu_au = $2 where entreprise = $1', [ent, le]);
  return { ...p, ent, nom: `${nom} ${k}`, le };
}
type Ligne = {
  entreprise: { id: string; nom: string }; montantHt: string | null; relances: { rang: string; etat: string; partieLe: string | null }[]; choisie: { offre: string; periodicite: string } | null;
  facture: { offre: string; periodicite: string } | null; groupe: string; sa: string | null; part: boolean; client: { id: string; gestes: string[] } | null; chez: unknown;
};
type Page = { total: number; cartes: Record<string, { n: number }>; groupes: { cle: string; n: number }[]; lignes: Ligne[]; suite: number | null; envois: { pause: string | null; relais: boolean } };
const page = async (vue: string, jeton: string, a = app) => { const r = await appeler('GET', `/console/abonnements?vue=${vue}&limite=1`, jeton, undefined, a); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps as unknown as Page; };
const lignes = (vue: string, jeton: string) => toutesLesPages<Ligne>((c) => appeler('GET', c, jeton), `/console/abonnements?vue=${vue}`);
const saLigne = async (ent: string, vue: string, jeton: string) => { const l = (await lignes(vue, jeton)).find((x) => x.entreprise.id === ent); if (!l) throw new Error(`pas dans « ${vue} »`); return l; };
type Message = { rang: string; nature: string; partieLe: string | null; prevueLe: string | null; message: { objet: string; texte: string; bouton: string } };
const message = (q: string, jeton: string) => appeler('GET', `/console/abonnements/message?${q}`, jeton);
const relancer = async () => { partis.length = 0; await relancerLesAbonnements(avecRelais); return partis; };

let direction: Awaited<ReturnType<typeof membre>>, support: Awaited<ReturnType<typeof membre>>, technique: Awaited<ReturnType<typeof membre>>;
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  appRelais = creerApp(avecRelais, [...routesConsole(avecRelais, { veille: null })]);
  await Promise.all([app.ready(), appRelais.ready()]);
  direction = await membre('Amira', 'direction'); support = await membre('Karim', 'support'); technique = await membre('Sami', 'technique');
  // Une entreprise SkanFact, pour que les factures à préparer se disent une par une.
  await admin.query('delete from plateforme.facture_abonnement'); await admin.query('delete from plateforme.facture_cabinet'); await admin.query('delete from plateforme.editeur');
  const editeur = String((await appeler('POST', '/entreprises', direction.jeton, { raisonSociale: `SkanFact Essais ${k}` })).corps.id);
  expect((await appeler('POST', '/console/reglages/factures/editeur', direction.console, { entreprise: editeur, motif: 'nos factures naissent ici' })).statut).toBe(200);
});
afterAll(async () => { await app.close(); await appRelais.close(); await admin.end(); await pool.end(); });

describe('« Abonnements » : ce que la page compte et montre (1.390.519)', () => {
  it('chaque onglet ouvre la liste qu\'il compte, et les titres de sa liste en refont le total', async () => {
    await client('Cette semaine', 1); await client('Loin', 24, true); await client('En grâce', -2);
    for (const v of ['avenir', ...CATEGORIES]) {
      const p = await page(v, direction.console), l = await lignes(v, direction.console);
      expect([l.length, p.total, p.groupes.reduce((s, g) => s + g.n, 0)], v).toEqual([p.cartes[v]?.n, p.cartes[v]?.n, p.cartes[v]?.n]);
      const parGroupe = new Map<string, number>();
      for (const x of l) parGroupe.set(x.groupe, (parGroupe.get(x.groupe) ?? 0) + 1);
      // Dans l'ordre de la liste : un titre ne revient pas deux fois.
      expect([...parGroupe].map(([cle, combien]) => ({ cle, n: combien })), v).toEqual(p.groupes.map(({ cle, n: combien }) => ({ cle, n: combien })));
    }
  });

  it('une ligne dit d\'un client ce que la liste des clients en dit, menu compris', async () => {
    const c = await client('Pareil', 5, true);
    const liste = (await appeler('GET', `/console/entreprises?q=${encodeURIComponent(c.nom)}`, direction.console)).corps as unknown as { lignes: { societes: { id: string; gestes: string[] }[] }[] };
    const dansLaListe = liste.lignes.flatMap((o) => o.societes).find((s) => s.id === c.ent);
    expect(dansLaListe?.gestes).toContain('resilier');
    expect((await saLigne(c.ent, 'avenir', direction.console)).client).toEqual(dansLaListe);
    // Le menu suit le rôle : le support ne suspend ni ne résilie.
    expect((await saLigne(c.ent, 'avenir', support.console)).client?.gestes).not.toContain('resilier');
    expect((await appeler('GET', '/console/abonnements', technique.console)).statut).toBe(403);
    expect((await message('rang=j7', technique.console)).statut).toBe(403);
  });

  it('un client qui vient de choisir son offre se lit ainsi pour la direction et pour le support, avec son prix ; où en est sa facture, à la direction seule', async () => {
    const c = await client('A choisi', 3), sans = await client('N\'a pas choisi', 3);
    await admin.query(`insert into plateforme.offre_choisie (entreprise, offre, periodicite, par) values ($1, 'complet', 'annuel', $2)`, [c.ent, c.id]);
    const prix = String((await admin.query(`select to_char(plateforme.prix_de('complet', 'annuel', $1::date + 1) / 1000.0, 'FM999990.000') p`, [c.le])).rows[0].p);
    const lu = async (ent: string, jeton: string) => { const { choisie, facture, montantHt, sa } = await saLigne(ent, 'essai', jeton); return { choisie, facture, montantHt, sa }; };
    const attendu = { choisie: { offre: 'complet', periodicite: 'annuel' }, facture: { offre: 'complet', periodicite: 'annuel' }, montantHt: prix };
    expect(await lu(c.ent, direction.console)).toEqual({ ...attendu, sa: 'a_preparer' });
    expect(await lu(c.ent, support.console)).toEqual({ ...attendu, sa: null });
    expect(await lu(sans.ent, direction.console)).toEqual({ choisie: null, facture: null, montantHt: null, sa: null });
    // « À encaisser » dit la même chose de lui.
    const agenda = ((await appeler('GET', '/console/a-encaisser', direction.console)).corps as unknown as { agenda: { total: number; lignes: Ligne[] } }).agenda;
    const la = agenda.lignes.find((x) => x.entreprise.id === c.ent);
    if (la) expect([la.sa, la.montantHt]).toEqual(['a_preparer', prix]); else expect(agenda.total).toBeGreaterThan(agenda.lignes.length);
    // Sa facture préparée, il n'a plus rien à choisir : elle porte son montant, et reste à émettre.
    expect((await appeler('POST', `/console/entreprises/${c.ent}/factures`, direction.console, { offre: 'complet', periodicite: 'annuel', motif: 'il a choisi le Complet' })).statut).toBe(201);
    expect(await lu(c.ent, direction.console)).toEqual({ choisie: null, facture: null, montantHt: prix, sa: 'preparee' });
  });
});

describe('les relances : ce qui part, et ce que la console en montre (1.390.519)', () => {
  it('le message montré est, mot pour mot, celui que le client a reçu ; celui qui viendra dit son jour', async () => {
    const e = await client('Essai relancé', 7), p = await client('Abonné relancé', 1, true), envoyes = await relancer();
    for (const [c, rang, nature] of [[e, 'j7', 'essai'], [p, 'j1', 'abonnement']] as const) {
      const recu = envoyes.filter((x) => x.a === c.email);
      expect(recu, c.nom).toHaveLength(1);
      // Le support le lit aussi : c'est à lui qu'un client en parle.
      const r = await message(`rang=${rang}&client=${c.ent}`, support.console), m = r.corps as unknown as Message;
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
      expect(m).toMatchObject({ rang, nature, prevueLe: AUJ });
      expect(aujourdhuiATunis(new Date(m.partieLe ?? 0))).toBe(AUJ);
      expect([m.message.objet, m.message.texte.trim(), m.message.bouton]).toEqual([recu[0]?.objet, recu[0]?.texte.replace(`${LIEN}/`, '').trim(), recu[0]?.bouton]);
      expect(m.message.texte).not.toContain(c.nom);
    }
    // Le suivant, pas encore parti : prévu, avec les jours qui resteront ce jour-là.
    const veille = (await message(`rang=j1&client=${e.ent}`, direction.console)).corps as unknown as Message;
    expect([veille.partieLe, veille.prevueLe, veille.message.objet]).toEqual([null, plusJours(AUJ, 6), 'Ton essai de SkanFact se termine demain']);
  });

  it('sans client, celui de la règle ; un rang, un client ou un message qui n\'existe pas ne se devine pas', async () => {
    const m = (await message('rang=j15&nature=abonnement', support.console)).corps as unknown as Message;
    expect(m).toMatchObject({ rang: 'j15', nature: 'abonnement', partieLe: null, prevueLe: null });
    expect(m.message.objet).toBe('Ton abonnement à SkanFact se termine dans 15 jours');
    expect((await message('rang=j15', support.console)).corps).toMatchObject({ nature: 'essai' });
    const c = await client('Sans ce message', 20);
    for (const q of ['rang=demain', '', `rang=lecture_seule&client=${c.ent}`, 'rang=j7&client=00000000-0000-4000-8000-000000000000', 'rang=j7&client=pas-un-client']) {
      expect((await message(q, direction.console)).statut, q).toBeGreaterThanOrEqual(400);
      expect((await message(q, direction.console)).statut, q).toBeLessThan(500);
    }
  });

  it('un client qui a dit qu\'il s\'en allait ne reçoit plus de relance ; s\'il reste, elles repartent', async () => {
    const part = await client('S\'en va', 7), reste = await client('Reste', 7);
    const sortie = await appeler('POST', `/console/entreprises/${part.ent}/sorties`, direction.console, { cause: 'prix', dit: 'trop cher pour ce que j\'en fais' });
    expect(sortie.statut, JSON.stringify(sortie.corps)).toBe(201);
    const envoyes = await relancer();
    expect([part, reste].map((c) => envoyes.filter((x) => x.a === c.email).length)).toEqual([0, 1]);
    // La page le dit : rien ne part plus, et il n'est pas à relancer.
    expect(await saLigne(part.ent, 'essai', support.console)).toMatchObject({ part: true, relances: [] });
    expect((await saLigne(reste.ent, 'essai', support.console)).part).toBe(false);
    expect((await message(`rang=j1&client=${part.ent}`, direction.console)).statut).toBe(404);
    expect((await appeler('POST', `/console/sorties/${String(sortie.corps.id)}/clore`, direction.console, { issue: 'reste', motif: 'il garde son essai' })).statut).toBe(200);
    expect((await relancer()).filter((x) => x.a === part.email)).toHaveLength(1);
    expect(await saLigne(part.ent, 'essai', support.console)).toMatchObject({ part: false });
  });

  it('la page sait si ce serveur envoie des e-mails, et si les relances sont en pause', async () => {
    expect((await page('avenir', support.console)).envois).toEqual({ pause: null, relais: false });
    expect((await page('avenir', support.console, appRelais)).envois).toEqual({ pause: null, relais: true });
    const r = await appeler('POST', '/console/service/travaux/pauses', technique.console, { partenaire: 'relances', heures: 1, motif: 'le relais est en panne' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    try {
      expect((await page('avenir', support.console, appRelais)).envois.pause).toBe(new Date(horloge.getTime() + 3_600_000).toISOString());
      expect(await relancer()).toEqual([]);
    } finally { expect((await appeler('POST', `/console/service/travaux/pauses/${String(r.corps.id)}/reprendre`, technique.console, { motif: 'le relais répond' })).statut).toBeLessThan(300); }
    expect((await page('avenir', support.console, appRelais)).envois.pause).toBeNull();
  });
});
