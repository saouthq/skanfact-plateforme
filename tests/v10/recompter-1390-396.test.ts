// Un gros écart se recompte avant de fermer (1.390.396, revue UE2 ; docs/caisse.md, « Un gros écart se recompte »). Ines compte 1 030 dans un
// tiroir de 1 050 :
//   - la fermeture demande de recompter, une fois, sans montant ni sens ; le second envoi ferme, juste ou non ;
//   - le premier compte se garde, et seul un responsable le lit sur le Z : la question ne sert pas à chercher ce qu'il devait contenir ;
//   - l'écart qui reste s'explique d'un mot, à côté d'un Z qui ne change pas ;
//   - un écran d'avant, qui ne sait pas poser la question, ferme comme avant.

import path from 'node:path';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { declarerGestesCaisse } from '../../serveur/caisse/gestes.ts';
import { routesCaisse } from '../../serveur/caisse/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';

const pool = creerPool(inject('pgApp'));
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Json = Record<string, unknown>;
type Reponse = { statut: number; corps: Json };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `recompter-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

// Salma possède la boutique, Ines tient la caisse.
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Yasmine' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  const membre = async (prenom: string, role: string) => {
    const p = await personne(prenom, `Poste de ${prenom}`);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: [role] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p.jeton;
  };
  const ouvrir = async (jeton: string, fond = '1050') => { const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return String(r.corps.id); };
  const fermer = async (jeton: string, compte: string, recompte?: string) => { const r = await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte, ...(recompte ? { recompte } : {}) }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); return r.corps as { aRecompter?: boolean; motifAttendu?: boolean; z?: Json }; };
  const lesZ = async (jeton: string) => (await appeler('GET', `/entreprises/${ent}/caisse/z`, jeton)).corps.z as Json[];
  const motif = (jeton: string, session: string, mot: string) => appeler('POST', `/entreprises/${ent}/caisse/motif-ecart`, jeton, { session, motif: mot });
  const regler = async (jeton: string, valeur: unknown) => {
    const c = ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; revision: number; contenu: Json }[]).find((o) => o.collection === '_racine' && o.cle === 'company');
    return appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: c?.revision ?? null, contenu: { ...c?.contenu, caisseRecompterDes: valeur } }] });
  };
  return { ent, salma: salma.jeton, ines: await membre('Ines', 'caissier'), membre, ouvrir, fermer, lesZ, motif, regler };
}

describe('un gros écart se recompte avant de fermer', () => {
  it('demandé une fois, sans montant ni sens ; recompté juste, la caisse se ferme, et seule la direction lit le premier compte', async () => {
    const { ent, salma, ines, ouvrir, fermer, lesZ } = await boutique();
    const s = await ouvrir(ines);
    // En moins comme en trop, la même réponse, et rien d'autre dedans.
    expect(await fermer(ines, '1030', 'demander')).toEqual({ aRecompter: true });
    expect((await appeler('GET', `/entreprises/${ent}/caisse`, ines)).corps.session).toMatchObject({ id: s });
    // La réponse s'est perdue : le même envoi reçoit la même.
    expect(await fermer(ines, '1030', 'demander')).toEqual({ aRecompter: true });
    const r = await fermer(ines, '1050', 'fait');
    expect(r.z).toMatchObject({ compte: '1050.000', ecart: '0.000' });
    expect(r).not.toHaveProperty('motifAttendu');
    expect(r.z).not.toHaveProperty('premierCompte');
    expect((await lesZ(ines))[0]).not.toHaveProperty('premierCompte');
    expect((await lesZ(salma))[0]).toMatchObject({ session: s, compte: '1050.000', premierCompte: { compte: '1030.000', par: 'Ines' } });
    expect(((await lesZ(salma))[0] as { premierCompte: Json }).premierCompte).toHaveProperty('le');
    // Le Z figé, lui, n'a pas bougé d'un mot.
    expect((await admin.query('select z from caisse.session where id = $1', [s])).rows[0].z).not.toHaveProperty('premierCompte');
  });

  it('la question ne revient pas : un autre compte ferme, même faux, et l\'écart qui reste demande un mot', async () => {
    const { salma, ines, membre, ouvrir, fermer, lesZ, motif } = await boutique();
    const s = await ouvrir(ines);
    expect(await fermer(ines, '1070', 'demander')).toEqual({ aRecompter: true });
    const r = await fermer(ines, '1071', 'demander');
    expect(r).toMatchObject({ motifAttendu: true, z: { compte: '1071.000', ecart: '21.000' } });
    // Le mot : à qui a fermé, une fois ; pas à un autre caissier.
    expect((await motif(await membre('Rania', 'caissier'), s, 'Moi non plus')).corps.motif).toContain('par qui a fermé la caisse');
    expect((await motif(ines, s, '  Un client a oublié sa monnaie. ')).statut).toBe(200);
    expect((await motif(ines, s, 'Autre chose')).corps.motif).toContain('a déjà son mot');
    for (const jeton of [ines, salma]) expect((await lesZ(jeton))[0]).toMatchObject({ motifEcart: { par: 'Ines', motif: 'Un client a oublié sa monnaie.' } });
  });

  it('« Fermer quand même » ferme avec le même compte ; un petit écart et un écran d\'avant ne demandent rien', async () => {
    const { ines, ouvrir, fermer, motif } = await boutique();
    await ouvrir(ines);
    expect(await fermer(ines, '1030', 'demander')).toEqual({ aRecompter: true });
    expect(await fermer(ines, '1030', 'fait')).toMatchObject({ motifAttendu: true, z: { ecart: '-20.000' } });
    // 4,999 d'écart : la monnaie d'une journée. 5,000 : une coupure.
    await ouvrir(ines);
    const petit = await fermer(ines, '1045.001', 'demander');
    expect(petit.z).toMatchObject({ ecart: '-4.999' });
    expect(petit).not.toHaveProperty('motifAttendu');
    const s = await ouvrir(ines);
    expect(await fermer(ines, '1045', 'demander')).toEqual({ aRecompter: true });
    expect((await motif(ines, s, 'Trop tôt')).statut).toBe(403);
    expect((await fermer(ines, '1050', 'fait')).z).toMatchObject({ ecart: '0.000' });
    expect((await motif(ines, s, 'Rien à dire')).statut).toBe(403);
    await ouvrir(ines);
    expect((await fermer(ines, '1000')).z).toMatchObject({ ecart: '-50.000' });
  });

  it('le fond tapé 90 de trop, et 90 de moins au Z : recompter n\'y changerait rien, le Z le dit (S40)', async () => {
    const { ent, salma, ines, fermer } = await boutique();
    const compte = { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 1000, openingDate: new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' }) };
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma, { changements: [{ collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: compte }] })).statut).toBe(200);
    expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, ines, { fond: '1090', origine: 'a_preciser' })).statut).toBe(200);
    const r = await fermer(ines, '1000', 'demander');
    expect(r.z).toMatchObject({ ecart: '-90.000', fondEcart: '90.000' });
    expect(r).not.toHaveProperty('motifAttendu');
  });

  it('l\'écart se règle par le propriétaire ou un administrateur ; zéro : jamais', async () => {
    const { ent, salma, ines, ouvrir, fermer, regler } = await boutique();
    expect((await regler(ines, 500)).corps.motif).toContain('Ton rôle ne permet pas');
    // Jusque dans la base.
    const moi = String((await appeler('GET', '/moi', ines)).corps.id);
    await expect(enTantQue(pool, moi, (tx) => tx.query(`update socle.dossier_v10 set contenu = contenu || '{"caisseRecompterDes": 500}'::jsonb where entreprise = $1 and collection = '_racine' and cle = 'company'`, [ent])))
      .rejects.toMatchObject({ code: '42501', message: 'L\'écart qui fait recompter la caisse se règle par le propriétaire ou un administrateur.' });
    expect((await regler(salma, 20)).statut).toBe(200);
    await ouvrir(ines);
    expect((await fermer(ines, '1031', 'demander')).z).toMatchObject({ ecart: '-19.000' });
    await ouvrir(ines);
    expect(await fermer(ines, '1030', 'demander')).toEqual({ aRecompter: true });
    await fermer(ines, '1030', 'fait');
    expect((await regler(salma, 0)).statut).toBe(200);
    await ouvrir(ines);
    const r = await fermer(ines, '0', 'demander');
    expect(r.z).toMatchObject({ ecart: '-1050.000' });
    expect(r).not.toHaveProperty('motifAttendu');
  });
});
