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
    // La page l'apprend : elle montrait ce qu'elle avait envoyé, jusqu'au prochain rechargement.
    expect(r.corps.remis).toEqual([{ collection: 'serials', cle: 'PC-1', revision: 2, contenu: (await auServeur('PC-1'))?.contenu }]);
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
    await refus(['_racine', 'serials', [] as unknown as Unite, null]);
    // Un état du stock ne s'écrit pas non plus : l'unité reste comme le serveur l'a, et la page l'apprend.
    for (const x of [unite('PC-1', { status: 'hs' }), unite('PC-1', { status: 'retour' }), unite('PC-1', { status: 'vendu', clientId: 'c1' }), unite('PC-3', { status: 'vendu', outDocId: 'f1' }), unite('PC-3')]) {
      const r = await ecrire(k, ['serials', String(x.id), x, 1]);
      expect(r.statut, dit(r)).toBe(200);
      expect(r.corps.remis, dit(r)).toMatchObject([{ cle: x.id, revision: 1, contenu: { status: x.id === 'PC-3' ? 'hs' : 'stock' } }]);
      expect(dit(r)).toContain('n\'est plus en stock');
    }
    for (const [cle, etat] of [['PC-1', 'stock'], ['PC-3', 'hs']] as const) { const u = await auServeur(cle); expect(u?.contenu).toMatchObject({ serial: cle, status: etat }); expect(Number(u?.revision)).toBe(1); }
    expect(await auServeur('PC-9')).toBeUndefined();
    // Qui tient les livres sans vendre ni tenir le stock n'y touche pas ; qui tient le stock fait tout.
    expect((await ecrire(roles.comptabilite_interne as string, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(403);
    expect((await ecrire(roles.magasinier as string, ['serials', 'PC-1', unite('PC-1', { status: 'hs' }), 1])).statut).toBe(200);
  }, 60_000);

  it('une unité ne part qu\'avec une facture ou un bon qui la vend ; ce qui ne va plus reste au serveur, avec sa raison, et le reste s\'enregistre', async () => {
    const { ent, roles, ines, ecrire, auServeur } = await decor();
    const k = roles.commercial as string;
    const garde = async (raison: string, cle: string, contenu: Unite, revision: number) => {
      const client = `n${++n}`, r = await ecrire(k, ['serials', cle, contenu, revision], ['clients', client, { id: client, name: 'Client du même envoi' }, null]);
      expect(r.statut, dit(r)).toBe(200);
      expect(dit(r)).toContain(raison);
      expect(await auServeur(client, 'clients'), raison).toBeDefined();
      const u = await auServeur(cle);
      expect(Number(u?.revision), raison).toBe(revision);
      expect(r.corps.remis).toMatchObject([{ collection: 'serials', cle, revision, contenu: u?.contenu }]);
    };
    await admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, rang, contenu) values ($1, 'documents', 'bx', 0, $2::jsonb), ($1, 'documents', 'fs', 0, $3::jsonb)`,
      [ent, JSON.stringify(piece('bx', { type: 'livraison', status: 'annulé', number: 'BL-2026-009' })), JSON.stringify(piece('fs', { lines: [{ label: 'Sacoche', qty: 1, unitPrice: 60, vatRate: 19 }] }))]);
    for (const cle of ['d1', 'inconnue', 'bx']) await garde('n\'existe plus, ou est annulé', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: cle }), 1);
    await garde('son article n\'est pas sur cette pièce', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'fs' }), 1);

    // La facture émise (par le serveur, seul à le faire) garde son numéro : il ne revient ni en stock ni sur une autre pièce.
    expect((await ecrire(k, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(200);
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"number":"FAC-2026-001","status":"envoyée"}'::jsonb where entreprise = $1 and collection = 'documents' and cle = 'f1'`, [ent]);
    await garde('la facture FAC-2026-001 est émise', 'PC-1', unite('PC-1', { warrantyMonths: 12 }), 2);
    await garde('la facture FAC-2026-001 est émise', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'b1', warrantyMonths: 12 }), 2);
    // Elle a tous ses numéros : un de plus ne pourrait plus se retirer. La propriétaire, elle, corrige ; alors il manque, et il l'ajoute.
    await garde('a déjà tous ses numéros', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f1' }), 1);
    expect((await ecrire(ines, ['serials', 'PC-1', unite('PC-1'), 2])).statut).toBe(200);
    const ajout = await ecrire(k, ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f1' }), 1], ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 3]);
    expect(ajout.statut, dit(ajout)).toBe(200);
    expect([(await auServeur('PC-2'))?.contenu.outDocId, (await auServeur('PC-1'))?.contenu.outDocId]).toEqual(['f1', '']);

    // Les numéros du bon d'une facture émise sont les siens, que la facture le nomme seul ou parmi d'autres.
    for (const lien of [{ fromDocType: 'livraison', fromDocId: 'b1' }, { bonsLivraison: [{ id: 'b0' }, { id: 'b1' }] }]) {
      await admin.query(`update socle.dossier_v10 set contenu = $2::jsonb where entreprise = $1 and collection = 'serials' and cle = 'PC-1'`, [ent, JSON.stringify(unite('PC-1', { status: 'vendu', outDocId: 'b1', outDate: '2026-12-10', clientId: 'c1', warrantyMonths: 12 }))]);
      await admin.query(`delete from socle.dossier_v10 where entreprise = $1 and collection = 'documents' and cle = 'fb'`, [ent]);
      await admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, rang, contenu) values ($1, 'documents', 'fb', 0, $2::jsonb)`, [ent, JSON.stringify(piece('fb', { status: 'envoyée', number: 'FAC-2026-007', ...lien }))]);
      await garde('la facture FAC-2026-007 est émise', 'PC-1', unite('PC-1', { warrantyMonths: 12 }), Number((await auServeur('PC-1'))?.revision));
    }
  }, 60_000);

  it('deux vendeurs prennent la même unité : le second l\'apprend, rien ne s\'écrase ; un brouillon supprimé rend la sienne', async () => {
    const { roles, ines, ecrire, auServeur } = await decor();
    const k = roles.commercial as string;
    expect((await ecrire(k, ['documents', 'f2', piece('f2', { clientId: 'c2' }), null], ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f2' }), 1])).statut).toBe(200);
    expect((await ecrire(ines, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(409);
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ outDocId: 'f2', clientId: 'c2' });
    // Supprimer la pièce et lui donner une unité dans le même envoi : elle n'existe plus, l'unité reste en stock ; celle qu'elle tenait y revient.
    const r = await ecrire(k, ['documents', 'f2', null, 1], ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f2' }), 1]);
    expect(r.statut, dit(r)).toBe(200);
    for (const cle of ['PC-1', 'PC-2']) expect((await auServeur(cle))?.contenu).toMatchObject({ status: 'stock', outDocId: '', clientId: '' });
    expect(await auServeur('f2', 'documents')).toBeUndefined();
  }, 60_000);

  it('l\'unité suit sa pièce au serveur, quelle que soit la page qui la change : client, date, ligne retirée, pièce supprimée, bon facturé', async () => {
    const { ent, roles, ines, ecrire, auServeur } = await decor();
    const k = roles.commercial as string;
    const revisionDe = async (cle: string, c = 'serials') => Number((await auServeur(cle, c))?.revision);
    // Le commercial choisit PC-2 sur le brouillon ; la propriétaire, page ouverte avant, change ensuite le client et la date sans le savoir.
    expect((await ecrire(k, ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f1' }), 1])).statut).toBe(200);
    const r = await ecrire(ines, ['documents', 'f1', piece('f1', { clientId: 'c2', date: '2026-12-20' }), 1]);
    expect(r.corps.remis, dit(r)).toMatchObject([{ collection: 'serials', cle: 'PC-2', revision: 3, contenu: { clientId: 'c2', outDate: '2026-12-20' } }]);
    expect((await auServeur('PC-2'))?.contenu).toMatchObject({ status: 'vendu', outDocId: 'f1', clientId: 'c2', outDate: '2026-12-20', warrantyMonths: 12 });
    // Un objet changé seulement : rien ne bouge.
    expect((await ecrire(ines, ['documents', 'f1', piece('f1', { clientId: 'c2', date: '2026-12-20', subject: 'Salle 4' }), 2])).corps.remis).toBeUndefined();
    // Sa ligne retirée : l'unité n'est plus vendue.
    await ecrire(ines, ['documents', 'f1', piece('f1', { clientId: 'c2', date: '2026-12-20', lines: [{ label: 'Sacoche', qty: 1, unitPrice: 60, vatRate: 19 }] }), 3]);
    expect((await auServeur('PC-2'))?.contenu).toMatchObject({ status: 'stock', outDocId: '', outDate: '', clientId: '' });
    // Le brouillon supprimé depuis une page qui n'a pas vu le numéro : l'unité revient en stock.
    await ecrire(ines, ['documents', 'f1', piece('f1'), 4]);
    await ecrire(k, ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f1' }), await revisionDe('PC-2')]);
    expect((await ecrire(ines, ['documents', 'f1', null, 5])).statut).toBe(200);
    expect((await auServeur('PC-2'))?.contenu).toMatchObject({ status: 'stock', outDocId: '' });
    // Un bon déjà facturé qu'on supprime laisse son numéro à la facture, livré le jour du bon : la garantie court de la livraison.
    await ecrire(k, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'b1' }), 1]);
    await ecrire(ines, ['documents', 'f3', piece('f3', { clientId: 'c2', date: '2026-12-28', fromDocType: 'livraison', fromDocId: 'b1' }), null]);
    expect((await ecrire(ines, ['documents', 'b1', null, 1])).statut).toBe(200);
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ status: 'vendu', outDocId: 'f3', clientId: 'c2', outDate: '2026-12-10' });
    // Le même geste par le commercial, sur un bon à lui : la même date.
    await admin.query(`update socle.dossier_v10 set contenu = $2::jsonb where entreprise = $1 and collection = 'serials' and cle = 'PC-2'`, [ent, JSON.stringify(unite('PC-2'))]);
    const b2 = await ecrire(k, ['documents', 'b2', piece('b2', { type: 'livraison', status: 'émis', number: 'BL-2026-002', date: '2026-12-01' }), null], ['documents', 'f4', piece('f4', { date: '2026-12-22', bonsLivraison: [{ id: 'b2' }] }), null]);
    expect(b2.statut, dit(b2)).toBe(200);
    await ecrire(k, ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'b2' }), await revisionDe('PC-2')]);
    expect((await ecrire(k, ['documents', 'b2', null, 1], ['serials', 'PC-2', unite('PC-2', { status: 'vendu', outDocId: 'f4', outDate: '2026-12-01', clientId: 'c1', warrantyMonths: 12 }), await revisionDe('PC-2')])).corps.remis).toBeUndefined();
    expect((await auServeur('PC-2'))?.contenu).toMatchObject({ outDocId: 'f4', outDate: '2026-12-01' });
  }, 60_000);

  it('ce qu\'un vendeur retiré a remis se juge pareil quand la propriétaire l\'accepte : la facture émise garde son numéro', async () => {
    const { ent, roles, ines, ecrire, auServeur } = await decor();
    await ecrire(roles.commercial as string, ['serials', 'PC-1', unite('PC-1', { status: 'vendu', outDocId: 'f1' }), 1]);
    await admin.query(`update socle.dossier_v10 set contenu = contenu || '{"number":"FAC-2026-001","status":"envoyée"}'::jsonb where entreprise = $1 and collection = 'documents' and cle = 'f1'`, [ent]);
    const changements = [['PC-1', unite('PC-1', { warrantyMonths: 12 }), 2], ['PC-2', unite('PC-2', { status: 'vendu', outDocId: 'partie' }), 1], ['PC-3', unite('PC-3'), 1]].map(([cle, contenu, revision]) => ({ collection: 'serials', cle, rang: 0, revision, contenu }));
    const remise = (await admin.query(`insert into socle.quarantaine (entreprise, session, appareil, utilisateur, appareil_nom, recue_le, changements)
      select $1, gen_random_uuid(), id, utilisateur, 'Portable', now(), $2::jsonb from socle.appareil order by id desc limit 1 returning id`, [ent, JSON.stringify(changements)])).rows[0]?.id as string;
    const r = await appeler('POST', `/entreprises/${ent}/quarantaine/${remise}`, ines, { accepter: true });
    expect(r.statut, dit(r)).toBe(200);
    expect(r.corps, dit(r)).toMatchObject({ appliques: 1, misDeCote: [{ cle: 'PC-1' }, { cle: 'PC-2' }] });
    expect(dit(r)).toContain('la facture FAC-2026-001 est émise');
    expect((await auServeur('PC-1'))?.contenu).toMatchObject({ status: 'vendu', outDocId: 'f1' });
    expect((await auServeur('PC-2'))?.contenu).toMatchObject({ status: 'stock' });
    expect((await auServeur('PC-3'))?.contenu).toMatchObject({ status: 'stock' }); // le stock, lui, se corrige comme avant
  }, 60_000);
});
