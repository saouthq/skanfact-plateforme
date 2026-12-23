// 1.390.399 — Un commercial choisit les numéros de série de ses pièces de vente (Skander, 23/12/2026) : le serveur le laisse dire
// quelle unité part avec quelle pièce, et rien d'autre de l'unité. Le client, la date et la garantie sont posés par le serveur ;
// une facture émise garde ses numéros ; une unité ne se crée, ne se renomme, ne se met hors service ni ne se supprime par lui.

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

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
beforeAll(async () => { await admin.connect(); app = creerApp(ctx, [...routesSocle(ctx), ...routesV10(ctx)]); await app.ready(); });
afterAll(async () => { await app.close(); await pool.end(); await admin.end(); });

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Unite = Record<string, unknown>;
let n = 0;
async function personne(prenom: string) {
  const email = `series-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}
const unite = (id: string, plus: Unite = {}): Unite => ({ id, itemId: 'pc', serial: id, inDate: '2026-12-01', status: 'stock', outDocId: '', outDate: '', clientId: '', warrantyMonths: 0, ...plus });
const piece = (id: string, plus: Unite = {}): Unite => ({ id, type: 'facture', status: 'brouillon', number: '', date: '2026-12-10', clientId: 'c1', payments: [], discountRate: 0, withholdingRate: 0, applyStamp: true,
  lines: [{ label: 'Ordinateur portable', itemId: 'pc', qty: 1, unitPrice: 2150, vatRate: 19 }], ...plus });

async function decor() {
  const inès = await personne('Ines');
  const ent = String((await appeler('POST', '/entreprises', inès.jeton, { raisonSociale: 'Informatique Ben Yedder' })).corps.id);
  await appeler('POST', '/moi/code', inès.jeton, { methode: 'application' });
  const roles: Record<string, string> = {};
  for (const role of ['commercial', 'comptabilite_interne', 'magasinier']) {
    const p = await personne(role);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, inès.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
    roles[role] = p.jeton;
  }
  const ecrire = (jeton: string, ...objets: [string, string, Unite | null, number | null][]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton,
    { changements: objets.map(([collection, cle, contenu, revision]) => ({ collection, cle, rang: contenu ? 0 : null, revision, contenu })) });
  const lire = async (jeton: string) => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps as { droits: Record<string, unknown> };
  await lire(inès.jeton);
  const r = await ecrire(inès.jeton, ['clients', 'c1', { id: 'c1', name: 'Lycée Ibn Rachiq' }, null], ['clients', 'c2', { id: 'c2', name: 'Clinique El Yosr' }, null],
    ['catalog', 'pc', { id: 'pc', label: 'Ordinateur portable', unitPrice: 2150, vatRate: 19, tracked: true, serialized: true, warrantyMonths: 12 }, null],
    ['serials', 'PC-1', unite('PC-1'), null], ['serials', 'PC-2', unite('PC-2'), null], ['serials', 'PC-3', unite('PC-3', { status: 'hs' }), null],
    ['documents', 'f1', piece('f1'), null], ['documents', 'd1', piece('d1', { type: 'devis' }), null], ['documents', 'b1', piece('b1', { type: 'livraison', status: 'livré', number: 'BL-2026-001' }), null]);
  expect(r.statut, JSON.stringify(r.corps)).toBe(200);
  const auServeur = async (cle: string, collection = 'serials') => (await admin.query<{ contenu: Unite; revision: string }>('select contenu, revision from socle.dossier_v10 where entreprise = $1 and collection = $2 and cle = $3', [ent, collection, cle])).rows[0];
  return { ent, ines: inès.jeton, roles, ecrire, lire, auServeur };
}
const dit = (r: Reponse) => JSON.stringify(r.corps);

describe('un commercial choisit les numéros de série de ses ventes', () => {
  it('il attribue une unité à sa facture ; le client, la date et la garantie viennent du serveur ; il la rend tant que rien n\'est émis', async () => {
    const { roles, ecrire, lire, auServeur } = await decor();
    const k = roles.commercial as string;
    const { droits } = await lire(k);
    expect(droits.choisirSeries).toBe(true);
    expect(droits.lectureSeule).toContain('serials');
    expect(droits.ecrivables).not.toContain('serials');
    // Une date et un client qui ne sont pas ceux de la pièce, une garantie inventée : le serveur pose les siens.
    const r = await ecrire(k, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1', outDate: '2020-01-01', clientId: 'c2', warrantyMonths: 120 }), 1]);
    expect(r.statut, dit(r)).toBe(200);
    expect((await auServeur('PC-1'))?.contenu).toEqual(unite('PC-1', { status: 'vendu', outDocId: 'f1', outDate: '2026-12-10', clientId: 'c1', warrantyMonths: 12 }));
    // La pièce change de client dans le même envoi : l'unité la suit.
    expect((await ecrire(k, ['documents', 'f1', piece('f1', { clientId: 'c2', date: '2026-12-15' }), 1], ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1', outDate: '2026-12-15', clientId: 'c2', warrantyMonths: 12 }), 2])).statut).toBe(200);
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ outDate: '2026-12-15', clientId: 'c2' });
    // Finalement une autre unité : la première revient en stock.
    expect((await ecrire(k, ['serials', 'PC-1', unite('PC-1', { warrantyMonths: 12 }), 3], ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f1', outDate: '2026-12-15', clientId: 'c2' }), 1])).statut).toBe(200);
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ status: 'stock', outDocId: '', outDate: '', clientId: '' });
    expect((await auServeur('PC-2'))?.contenu).toMatchObject({ status: 'vendu', outDocId: 'f1' });
    // Sur un bon de livraison aussi.
    expect((await ecrire(k, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'b1', outDate: '2026-12-10', clientId: 'c1', warrantyMonths: 12 }), 4])).statut).toBe(200);
  }, 60_000);

  it('l\'unité elle-même reste au stock : ni la créer, ni la renommer, ni la changer d\'article ou d\'état, ni la supprimer', async () => {
    const { roles, ecrire, auServeur } = await decor();
    const k = roles.commercial as string;
    const refus = async (...o: Parameters<typeof ecrire> extends [string, ...infer R] ? R : never) => { const r = await ecrire(k, ...o); expect(r.statut, dit(r)).toBe(403); expect(dit(r)).toContain('les numéros de série'); };
    await refus(['serials', 'PC-9', unite('PC-9'), null]);
    await refus(['serials', 'PC-9', unite('PC-9', { status: 'vendu', outDocId: 'f1' }), null]);
    await refus(['serials', 'PC-1', null, 1]);
    await refus(['serials', 'PC-1', unite('PC-1', { serial: 'AUTRE' }), 1]);
    await refus(['serials', 'PC-1', unite('PC-1', { itemId: 'autre', status: 'vendu', outDocId: 'f1' }), 1]);
    await refus(['serials', 'PC-1', unite('PC-1', { status: 'hs' }), 1]);
    await refus(['serials', 'PC-1', unite('PC-1', { status: 'vendu', clientId: 'c1' }), 1]);
    await refus(['serials', 'PC-3', unite('PC-3', { status: 'vendu', outDocId: 'f1' }), 1]);
    await refus(['_racine', 'serials', [] as unknown as Unite, null]);
    for (const [cle, etat] of [['PC-1', 'stock'], ['PC-3', 'hs']] as const) { const u = await auServeur(cle); expect(u?.contenu).toMatchObject({ serial: cle, status: etat }); expect(Number(u?.revision)).toBe(1); }
    expect(await auServeur('PC-9')).toBeUndefined();
    // Qui tient les livres sans vendre ni tenir le stock n'y touche pas ; qui tient le stock fait tout.
    expect((await ecrire(roles.comptabilite_interne as string, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(403);
    expect((await ecrire(roles.magasinier as string, ['serials', 'PC-1', unite('PC-1', { status: 'hs' }), 1])).statut).toBe(200);
  }, 60_000);

  it('une unité ne part qu\'avec une facture ou un bon qui existe ; une facture émise garde ses numéros, et reçoit celui qui manquait', async () => {
    const { ent, roles, ines, ecrire, auServeur } = await decor();
    const k = roles.commercial as string;
    for (const cle of ['d1', 'inconnue']) {
      const r = await ecrire(k, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: cle }), 1]);
      expect(r.statut, dit(r)).toBe(403);
      expect(dit(r)).toContain('sur une facture ou un bon de livraison');
    }
    expect((await ecrire(k, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(200);
    // La facture est émise (par le serveur, seul à le faire) : son numéro ne se retire plus, ni pour une autre pièce ni pour le stock.
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"number":"FAC-2026-001","status":"envoyée"}'::jsonb where entreprise = $1 and collection = 'documents' and cle = 'f1'`, [ent]);
    for (const apres of [unite('PC-1', { warrantyMonths: 12 }), unite('PC-1', { status: 'vendu', outDocId: 'b1', warrantyMonths: 12 })]) {
      const r = await ecrire(k, ['serials', 'PC-1', apres, 2]);
      expect(r.statut, dit(r)).toBe(403);
      expect(dit(r)).toContain('FAC-2026-001 est émise');
    }
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ status: 'vendu', outDocId: 'f1' });
    expect((await ecrire(k, ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(200);
    // La propriétaire, elle, corrige.
    expect((await ecrire(ines, ['serials', 'PC-1', unite('PC-1'), 2])).statut).toBe(200);
  }, 60_000);

  it('deux vendeurs prennent la même unité : le second l\'apprend, rien ne s\'écrase ; un brouillon supprimé rend la sienne', async () => {
    const { roles, ines, ecrire, auServeur } = await decor();
    const k = roles.commercial as string;
    expect((await ecrire(k, ['documents', 'f2', piece('f2', { clientId: 'c2' }), null], ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f2' }), 1])).statut).toBe(200);
    expect((await ecrire(ines, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(409);
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ outDocId: 'f2', clientId: 'c2' });
    // Supprimer la pièce et lui donner une unité dans le même envoi : elle n'existe plus, rien ne s'écrit.
    const perdue = await ecrire(k, ['documents', 'f2', null, 1], ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f2' }), 1]);
    expect(perdue.statut, dit(perdue)).toBe(403);
    expect(dit(perdue)).toContain('celle-ci n\'existe plus');
    expect(await auServeur('f2', 'documents')).toBeDefined();
    expect((await ecrire(k, ['documents', 'f2', null, 1], ['serials', 'PC-1', unite('PC-1', { warrantyMonths: 12 }), 2])).statut).toBe(200);
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ status: 'stock', outDocId: '' });
    expect(await auServeur('f2', 'documents')).toBeUndefined();
  }, 60_000);
});
