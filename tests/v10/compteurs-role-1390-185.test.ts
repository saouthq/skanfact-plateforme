// 1.390.185 — Les compteurs de numéros du dossier (devis, bons, contrats, tickets, OD, commandes et réceptions
// fournisseur) suivent le geste qui écrit leurs pièces : un rôle qui n'en crée aucune ne déplace pas leur numéro.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
async function personne(prenom: string) {
  const email = `droits-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}

// Une entreprise avec un peu de tout, et une personne par rôle.
async function entreprise() {
  const proprio = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
  await appeler('POST', '/moi/code', proprio.jeton, { methode: 'application' });
  const membres: Record<string, { jeton: string }> = {};
  for (const role of ['magasinier', 'comptabilite_interne', 'commercial']) {
    const p = await personne(role);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, proprio.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
    // La paie demande le code du téléphone.
    if (role === 'paie') await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    membres[role] = p;
  }
  const lire = async (jeton: string, depuis = '') => (await appeler('GET', `/entreprises/${ent}/dossier-v10${depuis}`, jeton)).corps as { objets: Objet[]; droits: { cachees: string[]; lectureSeule: string[]; ecrivables: string[]; tout: boolean; responsable: boolean }; marque: string; profil: string; partiel?: boolean };
  const envoyer = (jeton: string, changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  await lire(proprio.jeton);
  expect((await envoyer(proprio.jeton, [
    { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21 } },
    { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Sami Trabelsi', cin: '01234567' } },
    { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
    { collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { smig: 528 } },
    { collection: '_racine', cle: 'counters', rang: null, revision: null, contenu: {} },
  ])).statut).toBe(200);
  return { ent, proprio, membres, lire, envoyer };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('1.390.185 — un compteur de numéros ne bouge que par qui écrit ses pièces', () => {
  it('le magasinier ne déplace ni les devis, ni les OD, ni les commandes fournisseur ; le commercial, ses devis seulement', async () => {
    const e = await entreprise();
    const mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const compteurs = async () => (await e.lire(e.proprio.jeton)).objets.find((o) => o.collection === '_racine' && o.cle === 'counters');
    const poser = async (jeton: string, contenu: Record<string, unknown>) => {
      const c = await compteurs();
      return e.envoyer(jeton, [{ collection: '_racine', cle: 'counters', rang: null, revision: c?.revision ?? null, contenu }]);
    };
    // Le magasinier : aucun compteur.
    const r1 = await poser(mag, { 'devis-2026': 41 });
    expect(r1.statut).toBe(403);
    expect(String(r1.corps.motif)).toMatch(/DEV-2026/);
    expect((await poser(mag, { 'od-2026': 9 })).statut).toBe(403);
    expect((await poser(mag, { 'BCF-2026': 9 })).statut).toBe(403);
    expect((await poser(mag, { 'autre-2026': 9 })).statut).toBe(403);
    expect((await compteurs())?.contenu).toEqual({});
    // Le commercial : la suite de ses devis, oui ; celle des OD, non.
    expect((await poser(com, { 'devis-2026': 3 })).statut).toBe(200);
    expect((await poser(com, { 'devis-2026': 3, 'od-2026': 9 })).statut).toBe(403);
    // (1.390.422) Qui saisit les achats numérote ses commandes ET ses demandes de prix (DP-…) ; le commercial, ni l'un ni l'autre.
    const achats = e.membres.comptabilite_interne?.jeton ?? '';
    expect((await poser(com, { 'devis-2026': 3, 'DP-2026': 1 })).statut).toBe(403);
    expect((await poser(achats, { 'devis-2026': 3, 'BCF-2026': 1, 'DP-2026': 1 })).statut).toBe(200);
    // Un compteur inchangé ne gêne personne : le magasinier enregistre le dossier tel qu'il l'a lu.
    expect((await poser(mag, { 'devis-2026': 3, 'BCF-2026': 1, 'DP-2026': 1 })).statut).toBe(200);
    expect((await compteurs())?.contenu).toEqual({ 'devis-2026': 3, 'BCF-2026': 1, 'DP-2026': 1 });
  });
});
