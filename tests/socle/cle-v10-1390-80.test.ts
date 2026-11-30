// 1.390.80 — La route d'émission de l'interface (le dossier v10) sert l'interface, pas un logiciel branché : une clé de l'API
// n'y entre pas, même avec le geste d'émettre (elle passe par les routes des ventes). Et l'émission prend la fiche du client
// telle que le dossier la garde, jamais celle que la demande apporte.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';
import { routesVentes } from '../../serveur/ventes/routes.ts';

const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string) {
  const email = `v10cle-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
const dansUnAn = () => new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
const facture = (id: string, clientId: string) => ({ id, type: 'facture', number: '', status: 'brouillon', date: aujourdhui, clientId, createdAt: 1,
  lines: [{ label: 'Table en chêne', qty: 2, unit: 'u', unitPrice: { '~n': '100.000' }, vatRate: 19 }], discountRate: 0, withholdingRate: 0, applyStamp: false, currency: 'DT', payments: [] });

beforeAll(async () => {
  declarerGestesVentes();
  app = await creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
});
afterAll(async () => { await app?.close(); await pool.end(); });

describe('1.390.80 — l\'émission de l\'interface', () => {
  it('une clé de l\'API, même avec le geste d\'émettre, n\'entre pas dans la route du dossier ; la fiche du client reste celle du dossier', async () => {
    const p = await personne('Rania');
    const ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: 'Quincaillerie Essai V10' })).corps.id);
    await appeler('GET', `/entreprises/${ent}/dossier-v10`, p.jeton);
    const fiche = { id: 'cli-a', name: 'Client Alpha Essai', matricule: '1234567A/A/M/000' };
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, p.jeton, { changements: [{ collection: 'clients', cle: 'cli-a', rang: 0, revision: null, contenu: fiche }] })).statut).toBe(200);

    const c = await appeler('POST', `/entreprises/${ent}/cles-api`, p.jeton, { nom: 'Essai ventes', gestes: ['ventes.facture.emettre', 'ventes.pieces.voir', 'ventes.brouillon.modifier', 'ventes.avoir.emettre'], expireLe: dansUnAn() });
    expect(c.statut, JSON.stringify(c.corps)).toBe(201);
    const cle = String(c.corps.cle);
    const parCle = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, cle, { document: facture('f-cle', 'cli-a'),
      client: { id: 'cli-a', name: 'Autre nom', matricule: '' }, revision: null, rang: 0, netAPayer: '238.000' });
    expect(parCle.statut).toBe(403);

    // La personne émet, la demande portant une AUTRE fiche : c'est celle du dossier qui va sur la pièce et chez les tiers.
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, p.jeton, { document: facture('f-1', 'cli-a'),
      client: { id: 'cli-a', name: 'Autre nom', matricule: '' }, revision: null, rang: 0, netAPayer: '238.000' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const clients = (await appeler('GET', `/entreprises/${ent}/clients`, p.jeton)).corps;
    const liste = (Array.isArray(clients) ? clients : (clients.clients ?? clients.elements ?? [])) as Record<string, unknown>[];
    const lui = liste.find((x) => String(x.raison_sociale ?? x.raisonSociale ?? '').includes('Alpha') || String(x.raison_sociale ?? x.raisonSociale ?? '').includes('Autre'));
    expect(String(lui?.raison_sociale ?? lui?.raisonSociale)).toBe('Client Alpha Essai');
    expect(String(lui?.identifiant ?? '')).toBe('1234567A/A/M/000');
  });
});
