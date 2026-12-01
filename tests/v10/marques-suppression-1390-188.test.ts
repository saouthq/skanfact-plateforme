// 1.390.188 — Une marque de suppression (`deleted`) suit les droits de la liste qu'elle vise (`kind`) : seul qui écrit
// cette liste en pose une. Une marque posée par un autre rôle faisait disparaître la pièce chez qui fusionnait ensuite.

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
const aujourdhui = new Date().toISOString().slice(0, 10);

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

describe('1.390.188 — une marque de suppression suit les droits de la liste qu\'elle vise', () => {
  it('liste et racine : le commercial ne marque pas un salarié supprimé ; le magasinier marque son mouvement', async () => {
    const e = await entreprise();
    const com = e.membres.commercial?.jeton ?? '', mag = e.membres.magasinier?.jeton ?? '';
    const marque = (cle: string, contenu: Record<string, unknown>) => ({ collection: 'deleted', cle, rang: 0, revision: null, contenu: { id: cle, at: aujourdhui, ...contenu } });
    // Le commercial : un salarié (la paie), refusé ; une pièce de vente, accepté.
    expect((await e.envoyer(com, [marque('e1', { kind: 'employees', label: 'Sami' })])).statut).toBe(403);
    expect((await e.envoyer(com, [marque('d1', { kind: 'documents', label: 'DEV-1' })])).statut).toBe(200);
    // Le magasinier : son mouvement de stock, accepté ; une marque sans liste nommée, refusée.
    expect((await e.envoyer(mag, [marque('m1', { kind: 'stockAdjustments' })])).statut).toBe(200);
    expect((await e.envoyer(mag, [marque('x1', {})])).statut).toBe(403);
    // Une marque posée par le propriétaire ne s'efface pas par qui n'écrit pas sa liste.
    expect((await e.envoyer(e.proprio.jeton, [marque('e2', { kind: 'employees' })])).statut).toBe(200);
    const rev = (await e.lire(com)).objets.find((o) => o.collection === 'deleted' && o.cle === 'e2')?.revision ?? null;
    expect((await e.envoyer(com, [{ collection: 'deleted', cle: 'e2', rang: 0, revision: rev, contenu: null }])).statut).toBe(403);
    // À la racine (la liste entière en un champ) : ce qu'on n'a pas le droit de marquer est écarté, ce qu'un autre a
    // marqué reste.
    expect((await e.envoyer(e.proprio.jeton, [{ collection: '_racine', cle: 'deleted', rang: null, revision: null, contenu: [{ id: 'p1', kind: 'employees' }] }])).statut).toBe(200);
    const r0 = (await e.lire(com)).objets.find((o) => o.collection === '_racine' && o.cle === 'deleted')?.revision ?? null;
    expect((await e.envoyer(com, [{ collection: '_racine', cle: 'deleted', rang: null, revision: r0, contenu: [{ id: 'd2', kind: 'documents' }, { id: 'e3', kind: 'employees' }] }])).statut).toBe(200);
    const racine = (await e.lire(e.proprio.jeton)).objets.find((o) => o.collection === '_racine' && o.cle === 'deleted')?.contenu as unknown as { id: string }[];
    expect(racine.map((t) => t.id).sort()).toEqual(['d2', 'p1']);
  });
});
