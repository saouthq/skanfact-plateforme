// (1.390.354, essai B n° 1 et n° 97) La comptabilité confiée au cabinet : les écritures que le serveur écrit pour
// l'entreprise prennent les comptes que le cabinet a choisis pour ce dossier (Clients 41100000…). Sans comptabilité
// confiée, rien ne change chez le client ; le mandat arrêté (par l'un ou l'autre), son brouillard reprend son plan.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { declarerGestesAchats } from '../../serveur/achats/gestes.ts';
import { routesAchats } from '../../serveur/achats/routes.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { declarerGestesCompta } from '../../serveur/compta/gestes.ts';
import { routesCompta } from '../../serveur/compta/routes.ts';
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
async function appeler(methode: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prefixe: string) {
  const email = `${prefixe}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prefixe, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  await appeler('POST', '/moi/code', jeton, { methode: 'application' });
  return { email, jeton };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };

// 2 × 450,500 à 19 %, sans timbre ni retenue : 411 1 072,190 | 706 901,000 | 4367 171,190.
const facture = (id: string, clientId: string) => ({
  id, type: 'facture', number: '', date: '2026-10-01', dueDate: '2026-10-31', clientId, subject: 'Mobilier', status: 'brouillon',
  lines: [{ label: 'Table en chêne massif', description: '', qty: 2, unit: '', unitPrice: { '~n': '450.5' }, vatRate: 19 }],
  discountRate: 0, applyStamp: false, withholdingRate: 0, currency: 'DT', exchangeRate: '', payments: [],
});

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesCompta();
  declarerGestesAchats();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesAchats(ctx), ...routesCompta(ctx), ...routesV10(ctx), ...routesCabinet(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('(1.390.354) les comptes du cabinet dans une comptabilité confiée', () => {
  it('Dar Jerba confie sa comptabilité : sa facture passe sur 41100000 et 43671000, puis revient à 411 quand le mandat perd la comptabilité ou s\'arrête', async () => {
    const gerante = await personne('gerante-354');
    const ent = String((await appeler('POST', '/entreprises-essai', gerante.jeton)).corps.id);
    const lire = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, gerante.jeton)).corps.objets as Objet[];
    await lire();
    const envoyer = async (collection: string, cle: string, contenu: unknown, rang: number | null = 0) => {
      const revision = (await lire()).find((o) => o.collection === collection && o.cle === cle)?.revision ?? null;
      return appeler('POST', `/entreprises/${ent}/dossier-v10`, gerante.jeton, { changements: [{ collection, cle, rang: contenu === null ? null : rang, revision, contenu }] });
    };
    const ventes = async () => (await admin.query(`select string_agg(l.compte || ' ' || l.debit || ' ' || l.credit, ' | ' order by l.rang) lignes
      from compta.ecriture e join compta.ligne l on l.ecriture = e.id where e.entreprise = $1 and e.origine_type = 'vente'
      group by e.id order by e.date_ecriture, e.rang`, [ent])).rows.map((r) => r.lignes as string);
    const c = (await lire()).find((o) => o.collection === 'clients' && String(o.contenu.name).startsWith('Menuiserie'));
    if (!c) throw new Error('client d\'exemple absent');
    await envoyer('documents', 'f1', facture('f1', c.cle));
    const emise = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, gerante.jeton, { document: facture('f1', c.cle), client: c.contenu, revision: 1, rang: 0, netAPayer: '1072.190' });
    expect(emise.statut, JSON.stringify(emise.corps)).toBe(200);
    const COURT = '411 1072190 0 | 706 0 901000 | 4367 0 171190';
    const CABINET = '41100000 1072190 0 | 706 0 901000 | 43671000 0 171190';
    expect(await ventes()).toEqual([COURT]);

    // Le cabinet, la comptabilité confiée (le périmètre par défaut la comprend), le mandat accepté.
    const associe = await personne('associe-354');
    const cab = await appeler('POST', '/cabinets', associe.jeton, { nom: 'Cabinet Hatem' });
    expect(cab.statut, JSON.stringify(cab.corps)).toBe(201);
    const cabinet = String(cab.corps.id);
    const m = await appeler('POST', `/entreprises/${ent}/mandat`, gerante.jeton, { codeCabinet: String(cab.corps.code) });
    expect(m.statut, JSON.stringify(m.corps)).toBe(201);
    expect((await appeler('POST', `/cabinets/${cabinet}/mandats/${String(m.corps.mandat)}/accepter`, associe.jeton)).statut).toBe(200);
    expect(await ventes()).toEqual([COURT]);

    // Le cabinet règle ses comptes (la reprise de Sage les propose) : le brouillard les prend aussitôt.
    const roles = { clients: '41100000', tvaCollectee: '43671000', inconnu: '99' };
    const f = await appeler('PUT', `/cabinets/${cabinet}/fiches/${ent}`, associe.jeton, { contenu: { rolesCabinet: roles }, revision: null });
    expect(f.statut, JSON.stringify(f.corps)).toBe(200);
    expect(await ventes()).toEqual([CABINET]);
    // Une nouvelle facture de la gérante aussi, sans rien régler chez elle.
    await envoyer('documents', 'f2', { ...facture('f2', c.cle), date: '2026-10-02' }, 1);
    const f2 = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, gerante.jeton, { document: { ...facture('f2', c.cle), date: '2026-10-02' }, client: c.contenu, revision: 1, rang: 1, netAPayer: '1072.190' });
    expect(f2.statut, JSON.stringify(f2.corps)).toBe(200);
    expect(await ventes()).toEqual([CABINET, CABINET]);

    // La gérante ne laisse que la paie au cabinet et reprend sa comptabilité : ses comptes reviennent.
    const sans = await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, gerante.jeton, { perimetre: ['paie'] });
    expect(sans.statut, JSON.stringify(sans.corps)).toBe(200);
    expect(await ventes()).toEqual([COURT, COURT]);
    expect((await appeler('PUT', `/entreprises/${ent}/mandat/perimetre`, gerante.jeton, { perimetre: ['comptabilite', 'declarations'] })).statut).toBe(200);
    expect(await ventes()).toEqual([CABINET, CABINET]);

    // Le cabinet arrête le mandat : le brouillard reprend le plan de l'entreprise, même si le cabinet n'y voit plus rien.
    const arret = await appeler('POST', `/cabinets/${cabinet}/mandats/${String(m.corps.mandat)}/arreter`, associe.jeton, {});
    expect(arret.statut, JSON.stringify(arret.corps)).toBe(200);
    expect(await ventes()).toEqual([COURT, COURT]);

    // Elle revient au même cabinet : le mandat accepté, la fiche du cabinet a gardé ses comptes, ils s'appliquent.
    const m2 = await appeler('POST', `/entreprises/${ent}/mandat`, gerante.jeton, { codeCabinet: String(cab.corps.code) });
    expect(m2.statut, JSON.stringify(m2.corps)).toBe(201);
    expect((await appeler('POST', `/cabinets/${cabinet}/mandats/${String(m2.corps.mandat)}/accepter`, associe.jeton)).statut).toBe(200);
    expect(await ventes()).toEqual([CABINET, CABINET]);
    // Et c'est elle qui l'arrête cette fois : ses comptes reviennent.
    expect((await appeler('DELETE', `/entreprises/${ent}/mandat`, gerante.jeton)).statut).toBe(200);
    expect(await ventes()).toEqual([COURT, COURT]);
  });
});
