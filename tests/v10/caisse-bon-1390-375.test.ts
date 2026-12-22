// Le bon d'achat (1.390.375 ; docs/caisse.md, « Le bon d'achat »). Ce que le serveur garantit : un bon vaut l'argent que
// l'avoir devait, ni plus ni deux fois ; s'en servir sort l'argent de l'ancien ticket et l'entre dans le nouveau, au compte de
// caisse ; et un argent déjà rendu autrement ne se rend pas une seconde fois.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { declarerGestesCaisse } from '../../serveur/caisse/gestes.ts';
import { routesCaisse } from '../../serveur/caisse/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';

const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `bon-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

// La boutique : Nadia la patronne tient la caisse ; une chemise à 25 DT vendue et reprise, contre un bon.
async function boutique() {
  const nadia = await personne('Nadia', 'Comptoir');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Boutique Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
  ] })).statut).toBe(200);
  expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, nadia.jeton, { fond: '0' })).statut).toBe(200);
  type Paiement = { amount: number; method: string; bon?: string; accountId?: string };
  const vendre = (id: string, prix: number, paiements: Paiement[]) => appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, nadia.jeton, { rang: 0, netAPayer: `${prix}.000`, document: {
    id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: '', subject: '', reference: '',
    lines: [{ itemId: '', label: 'Article', unit: '', qty: 1, unitPrice: prix, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0,
    lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), caisse: { mode: 'especes', recu: null, rendu: null },
    payments: paiements.map((p, i) => ({ id: `p-${id}-${i}`, date: aujourdhui, accountId: 'k-caisse', reference: '', note: '', ...p })) } });
  const rendre = (ticket: string, prix: number, plus: Record<string, unknown>) => appeler('POST', `/entreprises/${ent}/dossier-v10/rendre`, nadia.jeton, { ticket, rang: 0, netAPayer: `${prix}.000`, ...plus, avoir: {
    id: `av-${ticket}`, type: 'avoir', number: '', status: 'émis', date: aujourdhui, dueDate: '', clientId: '', subject: '', reference: '', creditOf: ticket, creditReason: '',
    lines: [{ itemId: '', label: 'Article', unit: '', qty: 1, unitPrice: prix, vatRate: 0, ligneTicket: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, notes: '', withholdingRate: 0,
    lang: 'fr', currency: 'DT', exchangeRate: '', payments: [], createdAt: 1, issuedTs: Date.now() } });
  expect((await vendre('t1', 25, [{ amount: 25, method: 'especes' }])).statut).toBe(200);
  const r = await rendre('t1', 25, { bon: true });
  expect(r.corps).toMatchObject({ bon: { montant: '25.000' } });
  const code = String((r.corps.bon as { code: string }).code);
  const reste = async () => (await appeler('GET', `/entreprises/${ent}/caisse/bon/${code}`, nadia.jeton)).corps;
  return { nadia, ent, vendre, rendre, code, reste };
}

describe('le bon d\'achat, au serveur', () => {
  it('entamé puis dépensé, jamais plus qu\'il n\'en reste, jamais deux fois sur un ticket ; un refus n\'entame rien', async () => {
    const { vendre, code, reste } = await boutique();
    const bon = (amount: number) => ({ amount, method: 'bon', bon: code, accountId: 'k-biat' });
    expect((await vendre('t2', 30, [bon(30)])).corps.motif).toContain('Il ne reste que 25,000');
    expect((await vendre('t3', 20, [bon(10), bon(10)])).statut).not.toBe(200);
    expect((await vendre('t4', 20, [{ amount: 20, method: 'bon' }])).corps.motif).toMatch(/aucun bon d'achat/i);
    expect(await reste()).toMatchObject({ reste: '25.000' });
    const v = await vendre('t5', 18, [bon(18)]);
    expect(v.statut).toBe(200);
    // Le bon passe par la caisse, quoi que l'écran ait envoyé ; l'argent sort du ticket d'origine le même jour.
    expect((v.corps.contenu as { payments: { accountId: string }[] }).payments.map((p) => p.accountId)).toEqual(['k-caisse']);
    const [origine] = v.corps.autres as { cle: string; contenu: { payments: { amount: unknown; method: string; accountId: string }[] } }[];
    expect(origine?.cle).toBe('t1');
    expect(origine?.contenu.payments.at(-1)).toMatchObject({ amount: -18, method: 'bon', accountId: 'k-caisse' });
    expect(await reste()).toMatchObject({ montant: '25.000', reste: '7.000' });
    expect((await vendre('t6', 7, [bon(7)])).statut).toBe(200);
    expect((await reste()).motif).toMatch(/déjà dépensé en entier/);
  });

  it('l\'argent rendu autrement entre-temps : le bon ne le rend pas une seconde fois', async () => {
    const { nadia, ent, vendre, code } = await boutique();
    const dossier = (await appeler('GET', `/entreprises/${ent}/dossier-v10`, nadia.jeton)).corps;
    const t1 = (dossier.objets as { collection: string; cle: string; rang: number; revision: number; contenu: Record<string, unknown> }[]).find((o) => o.cle === 't1');
    if (!t1) throw new Error('le ticket t1 est dans le dossier');
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [{ collection: 'documents', cle: 't1', rang: t1.rang, revision: t1.revision,
      contenu: { ...t1.contenu, payments: [...t1.contenu.payments as unknown[], { id: 'rembourse', date: aujourdhui, amount: -25, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] } }] })).statut).toBe(200);
    expect((await vendre('t2', 18, [{ amount: 18, method: 'bon', bon: code }])).corps.motif).toContain('a été rendu autrement');
  });

  it('sans argent à rendre, pas de bon ; et sans bon demandé, un retour sans paiement se refuse', async () => {
    const { vendre, rendre } = await boutique();
    expect((await vendre('t2', 10, [{ amount: 10, method: 'especes' }])).statut).toBe(200);
    expect((await rendre('t2', 10, {})).statut).not.toBe(200);
    expect((await rendre('t2', 10, { bon: true, paiement: { id: 'x', date: aujourdhui, amount: -10, method: 'especes', accountId: 'k-caisse' } })).corps.motif).toMatch(/aucun bon d'achat n'est donné/);
  });
});
