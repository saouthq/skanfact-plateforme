// 1.390.184 — Le magasinier enregistre ce qui SORT du stock sans pièce (la casse, la matière utilisée) et les transferts
// entre dépôts. Ce qui fait entrer ou corrige le stock sans pièce (un ajustement) passe par un inventaire, validé par le
// propriétaire, un administrateur ou la comptabilité interne — à l'écran comme par le dossier.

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

describe('1.390.184 — le stock ne s\'ajuste sans pièce que par qui valide les inventaires', () => {
  it('le magasinier : casse et matière utilisée oui, ajustement non (dans les deux sens), transfert équilibré seulement', async () => {
    const e = await entreprise();
    const mag = e.membres.magasinier?.jeton ?? '', ci = e.membres.comptabilite_interne?.jeton ?? '';
    const mv = (id: string, source: string, qty: number, plus: Record<string, unknown> = {}) =>
      ({ collection: 'stockAdjustments', cle: id, rang: 0, revision: null, contenu: { id, itemId: 'ciment', qty, date: aujourdhui, source, ...plus } });
    const motif = (r: Reponse) => String(r.corps.motif);
    // Ce qui sort sans pièce : accepté.
    expect((await e.envoyer(mag, [mv('c1', 'casse', -2)])).statut).toBe(200);
    expect((await e.envoyer(mag, [mv('m1', 'consommation', -1)])).statut).toBe(200);
    // Un ajustement, qu'il fasse entrer ou sortir : refusé, rien n'est écrit.
    const r1 = await e.envoyer(mag, [mv('a1', 'ajustement', 16)]);
    expect(r1.statut).toBe(403);
    expect(motif(r1)).toMatch(/inventaire/);
    expect((await e.envoyer(mag, [mv('a2', 'ajustement', -1)])).statut).toBe(403);
    // Une « casse » positive (le signe retourné par l'API) : refusée.
    expect((await e.envoyer(mag, [mv('c2', 'casse', 5)])).statut).toBe(403);
    // Une nature inconnue : refusée.
    expect((await e.envoyer(mag, [mv('x1', 'depart', 10)])).statut).toBe(403);
    // Un transfert : ses deux moitiés ensemble passent ; l'entrée seule, non.
    expect((await e.envoyer(mag, [mv('t1-sortie', 'transfert', -4, { transfertId: 't1', depotId: 'd1' }), mv('t1-entree', 'transfert', 4, { transfertId: 't1', depotId: 'd2' })])).statut).toBe(200);
    expect((await e.envoyer(mag, [mv('t2-entree', 'transfert', 4, { transfertId: 't2', depotId: 'd2' })])).statut).toBe(403);
    // Effacer une seule moitié d'un transfert ferait apparaître du stock : refusé ; les deux ensemble, accepté.
    const rev = async (cle: string) => (await e.lire(mag)).objets.find((o) => o.collection === 'stockAdjustments' && o.cle === cle)?.revision ?? null;
    const rs = await rev('t1-sortie'), re = await rev('t1-entree');
    expect((await e.envoyer(mag, [{ collection: 'stockAdjustments', cle: 't1-sortie', rang: 0, revision: rs, contenu: null }])).statut).toBe(403);
    expect((await e.envoyer(mag, [{ collection: 'stockAdjustments', cle: 't1-sortie', rang: 0, revision: rs, contenu: null }, { collection: 'stockAdjustments', cle: 't1-entree', rang: 0, revision: re, contenu: null }])).statut).toBe(200);
    // Rien de refusé n'a été écrit.
    const cles = (await e.lire(ci)).objets.filter((o) => o.collection === 'stockAdjustments').map((o) => o.cle).sort();
    expect(cles).toEqual(['c1', 'm1']);
    // Le propriétaire (qui valide les inventaires) ajuste, lui ; et le magasinier ne touche plus à son ajustement.
    expect((await e.envoyer(e.proprio.jeton, [mv('a3', 'ajustement', 3, { note: 'Recompté' })])).statut).toBe(200);
    expect((await e.envoyer(mag, [{ collection: 'stockAdjustments', cle: 'a3', rang: 0, revision: await rev('a3'), contenu: null }])).statut).toBe(403);
  });
});
