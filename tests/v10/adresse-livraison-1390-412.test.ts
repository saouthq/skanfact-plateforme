// L'adresse de livraison d'une pièce émise, au serveur (1.390.412 ; docs/livraisons.md) : elle s'imprime, elle est donc scellée avec le
// numéro. Une facture d'avant n'en a pas, et rien de ce qu'on y note ensuite n'est refusé pour autant.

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

type Obj = Record<string, unknown>;
type Objet = { collection: string; cle: string; rang: number | null; contenu: Obj; revision: number };
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() as Obj };
}
beforeAll(async () => {
  await admin.connect();
  await admin.query(`insert into socle.regle_fiscale (code, valeur, debut, source)
    select 'timbre.facture', '1000', '2000-01-01', 'Règle d''essai des tests' where not exists (select 1 from socle.regle_fiscale where code = 'timbre.facture')`);
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

const CLIENT: Obj = { id: 'c-dar', name: 'Hôtel Dar El Marsa', matricule: '7654321B/A/M/000', address: '3 rue de Marseille', city: '1000 Tunis', adresses: [{ id: 'a1', nom: 'Chantier La Marsa', ville: 'La Marsa' }] };
const CHANTIER = { adresseId: 'a1', nom: 'Chantier La Marsa', ville: 'La Marsa' };
const piece = (id: string, plus: Obj = {}): Obj => ({ id, type: 'facture', number: '', status: 'brouillon', date: '2026-10-01', dueDate: '2026-10-31', clientId: 'c-dar', subject: 'Portes',
  lines: [{ label: 'Porte en hêtre', description: '', qty: 1, unit: '', unitPrice: 1000, vatRate: 19 }], discountRate: 0, applyStamp: true, withholdingRate: 0, currency: 'DT', exchangeRate: '', regimeTva: 'reel', calcul: 2, payments: [], ...plus });

describe('l\'adresse de livraison d\'une facture émise', () => {
  it('elle part avec l\'émission et ne se change, ne s\'ajoute ni ne se retire plus ; un règlement passe', async () => {
    const email = `livraison-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Youssef', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await appeler('POST', '/entreprises-essai', jeton)).corps.id);
    await appeler('POST', '/moi/code', jeton, { methode: 'application' });
    const objet = async (collection: string, cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as Objet[]).find((o) => o.collection === collection && o.cle === cle);
    const ecrire = async (collection: string, cle: string, faire: (contenu: Obj) => Obj) => {
      const o = await objet(collection, cle);
      return appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection, cle, rang: o?.rang ?? null, revision: o?.revision ?? null, contenu: faire(o?.contenu ?? {}) }] });
    };
    const emettre = async (cle: string) => {
      const d = await objet('documents', cle);
      return appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, jeton, { document: d?.contenu, client: CLIENT, revision: d?.revision ?? null, rang: d?.rang ?? 0, netAPayer: '1191.000' });
    };
    expect((await ecrire('clients', 'c-dar', () => CLIENT)).statut).toBe(200);
    // Un brouillon se change librement.
    expect((await ecrire('documents', 'f1', () => piece('f1', { livraisonA: { ...CHANTIER, nom: 'Ailleurs' } }))).statut).toBe(200);
    expect((await ecrire('documents', 'f1', (d) => ({ ...d, livraisonA: CHANTIER }))).statut).toBe(200);
    expect((await ecrire('documents', 'f2', () => piece('f2'))).statut).toBe(200);
    for (const cle of ['f1', 'f2']) { const r = await emettre(cle); expect(r.statut, JSON.stringify(r.corps)).toBe(200); }
    expect((await objet('documents', 'f1'))?.contenu.livraisonA).toEqual(CHANTIER);

    // Changée, retirée, ou ajoutée après coup : refusé, et le numéro est dit.
    const sans = (d: Obj) => { const r = { ...d }; delete r.livraisonA; return r; };
    for (const [cle, faire] of [['f1', (d: Obj) => ({ ...d, livraisonA: { ...CHANTIER, ville: 'Gammarth' } })], ['f1', sans], ['f2', (d: Obj) => ({ ...d, livraisonA: CHANTIER })]] as const) {
      const r = await ecrire('documents', cle, faire);
      expect(r.statut).toBeGreaterThanOrEqual(400);
      expect(String(r.corps.motif)).toContain('ne se modifie plus');
    }
    // La fiche change d'adresse, un règlement se note : les deux factures restent ce qu'elles sont.
    expect((await ecrire('clients', 'c-dar', (c) => ({ ...c, adresses: [] }))).statut).toBe(200);
    for (const cle of ['f1', 'f2']) expect((await ecrire('documents', cle, (d) => ({ ...d, payments: [{ id: `p-${cle}`, date: '2026-10-05', amount: 100, method: 'especes', reference: '' }] }))).statut).toBe(200);
    expect((await objet('documents', 'f1'))?.contenu.livraisonA).toEqual(CHANTIER);
    expect((await objet('documents', 'f2'))?.contenu).not.toHaveProperty('livraisonA');
  });
});
