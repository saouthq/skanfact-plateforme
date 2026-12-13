// 1.390.241 (essai A du 26/10/2028) — Qui voit le stock sans lire les ventes ni les achats (le magasinier, le caissier ; le
// commercial pour les achats) lisait un stock qui ne les retranchait pas : Chauffe-eau 5 chez le magasinier, 1 chez la
// gérante, et son comptage devenait un faux écart. Il reçoit de ces pièces ce que le stock en lit (date, numéro, état,
// article, quantité), sans client, fournisseur, prix ni total ; et le même moteur lui donne le même stock.
import vm from 'node:vm';
import { lireEcran } from '../../commun/assemblage.ts';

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

type Core = { stockOf: (data: unknown, itemId: string, date?: string) => { qty: number; cmp: number } };
const moduleCore = { exports: {} as unknown };
(vm.runInThisContext(`(function (module, exports, require) {${lireEcran('v10/core.js')}\n})`, { filename: 'core.js' }) as (m: unknown, e: unknown, r: unknown) => void)(moduleCore, moduleCore.exports, () => ({}));
const C = moduleCore.exports as Core;
// Le dossier tel que l'écran le reconstruit : une liste par collection, les champs de la racine à la racine.
const dossierDe = (objets: Objet[]) => {
  const d: Record<string, unknown> = {};
  for (const o of objets) {
    if (o.collection === '_racine') d[o.cle] = o.contenu;
    else ((d[o.collection] ??= []) as unknown[]).push(o.contenu);
  }
  return d;
};

describe('1.390.241 — le stock de qui ne lit pas les pièces', () => {
  it('le magasinier et le commercial lisent le même stock que la gérante ; des pièces, rien que ce que le stock en lit', async () => {
    const e = await entreprise();
    const mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const rev = (await e.lire(e.proprio.jeton)).objets.find((o) => o.collection === 'catalog' && o.cle === 'ciment')?.revision ?? null;
    const r0 = await e.envoyer(e.proprio.jeton, [
      { collection: 'catalog', cle: 'ciment', rang: 0, revision: rev, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21, tracked: true, initialQty: 40, initialCost: 13, initialDate: '2026-01-02' } },
      { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', kind: 'facture', supplierId: 's1', supplierName: 'Ciments de Bizerte', number: 'FF-0917', date: '2026-02-03', status: 'payée',
        lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 13, unitPrice: 14, vatRate: 19, destination: 'stock' }], payments: [{ id: 'r1', date: '2026-02-05', amount: { '~n': '216.580' }, method: 'virement' }] } },
      { collection: 'documents', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', type: 'livraison', status: 'livré', number: 'BL-2026-0042', date: '2026-02-10', clientId: 'c1', clientName: 'Quincaillerie Ennour',
        lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 17, unitPrice: 21, vatRate: 19, discount: 5 }], notes: 'Livraison à Sfax', payments: [{ id: 'r2', date: '2026-02-12', amount: 400, method: 'especes' }] } },
    ]);
    expect(r0.statut).toBe(200);

    const attendu = C.stockOf(dossierDe((await e.lire(e.proprio.jeton)).objets), 'ciment').qty;
    expect(attendu).toBe(36);
    for (const [qui, jeton] of [['magasinier', mag], ['commercial', com]] as const) {
      const l = await e.lire(jeton);
      expect([qui, C.stockOf(dossierDe(l.objets), 'ciment').qty]).toEqual([qui, attendu]);
    }
    const m = await e.lire(mag);
    const facture = m.objets.find((o) => o.collection === 'documents' && o.cle === 'f1')?.contenu ?? {};
    expect(facture).toEqual({ id: 'f1', type: 'livraison', status: 'livré', date: '2026-02-10', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 17 }] });
    const achat = m.objets.find((o) => o.collection === 'purchases' && o.cle === 'a1')?.contenu ?? {};
    expect(achat).toEqual({ id: 'a1', kind: 'facture', date: '2026-02-03', lines: [{ itemId: 'ciment', label: 'Ciment gris 50 kg', qty: 13, destination: 'stock' }] });
    // Les pièces restent cachées à son écran : il ne les montre pas et ne les renvoie pas.
    expect(m.droits.cachees).toEqual(expect.arrayContaining(['documents', 'purchases', 'receptions']));
    // Le commercial voit les coûts : l'achat lui arrive avec son prix (le coût moyen du stock), jamais avec le fournisseur.
    const ac = (await e.lire(com)).objets.find((o) => o.collection === 'purchases' && o.cle === 'a1')?.contenu ?? {};
    expect(ac).toMatchObject({ lines: [{ qty: 13, unitPrice: 14, vatRate: 19 }] });
    expect(ac).not.toHaveProperty('supplierName');
    expect(ac).not.toHaveProperty('payments');
    // Ce qu'il renvoie d'une pièce qu'il ne lit pas est refusé, comme avant.
    expect((await e.envoyer(mag, [{ collection: 'documents', cle: 'f1', rang: 0, revision: m.objets.find((o) => o.cle === 'f1')?.revision ?? null, contenu: { ...facture, status: 'annulée' } }])).statut).not.toBe(200);
  });
});
