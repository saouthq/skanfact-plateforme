// La fidélité à la caisse (1.390.378 ; docs/caisse.md, « La fidélité » ; règle de Skander, 22/12/2026). Ce que le serveur
// garantit : un point par dinar payé à un client nommé, 100 points valent 5 DT ; la récompense est vérifiée, points et montant,
// et ne demande pas le code d'un responsable ; un retour reprend ses points ; éteinte, elle ne fait rien.

import { randomUUID } from 'node:crypto';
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
  const email = `fid-${prenom}${++n}-${Date.now()}@exemple.tn`;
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

const code = (o: unknown): unknown => JSON.parse(JSON.stringify(o), (_, x) => (typeof x === 'number' && !Number.isInteger(x) ? { '~n': String(x) } : x));
async function boutique(fidelite: Record<string, unknown> | null) {
  const nadia = await personne('Nadia', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Boutique Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  const dossier = async () => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, nadia.jeton)).corps.objets as { collection: string; cle: string; rang: number | null; revision: number; contenu: Record<string, unknown> }[];
  const regler = async (f: Record<string, unknown>) => {
    const c = (await dossier()).find((o) => o.collection === '_racine' && o.cle === 'company');
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [{ collection: '_racine', cle: 'company', rang: c?.rang ?? null, revision: c?.revision ?? null, contenu: { name: 'Boutique Essai', currency: 'DT', ...c?.contenu, ...f } }] })).statut).toBe(200);
  };
  expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'clients', cle: 'hedi', rang: 0, revision: null, contenu: { id: 'hedi', name: 'Hédi', phone: '+216 98 765 432' } },
  ] })).statut).toBe(200);
  if (fidelite) await regler(fidelite);
  const sami = await personne('Sami', 'Comptoir');
  const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: sami.email, roles: ['caissier'] })).corps.jeton);
  expect((await appeler('POST', '/invitations/accepter', sami.jeton, { jeton: inv })).statut).toBe(200);
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia.jeton, { code: '1357' })).statut).toBe(200);
  expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, sami.jeton, { fond: '0' })).statut).toBe(200);
  const vendre = (id: string, prix: number, net: string, o: { client?: string; taux?: number; fidelite?: unknown } = {}) => appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, sami.jeton, { rang: 0, netAPayer: net, document: code({
    id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: o.client ?? 'hedi', subject: '', reference: '',
    lines: [{ itemId: '', label: 'Article', unit: '', qty: 1, unitPrice: prix, vatRate: 0 }], discountRate: o.taux ?? 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0,
    lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), caisse: { mode: 'especes', recu: null, rendu: null, ...(o.fidelite ? { fidelite: o.fidelite } : {}) },
    payments: [{ id: `p-${id}`, date: aujourdhui, amount: Number(net), method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] }) as Record<string, unknown> });
  const solde = async () => (await appeler('GET', `/entreprises/${ent}/caisse/fidelite/hedi`, sami.jeton)).corps;
  return { nadia, sami, ent, vendre, solde, dossier, regler };
}
const ALLUMEE = { fideliteActive: true };
const points = (r: Reponse) => ((r.corps.contenu as { caisse: { fidelite?: unknown } }).caisse.fidelite);

describe('la fidélité, au serveur', () => {
  it('éteinte au départ : rien ne se compte ; allumée, un point par dinar entier payé, à un client nommé', async () => {
    const { vendre, solde, regler } = await boutique(null);
    expect(points(await vendre('t0', 50, '50.000'))).toBeUndefined();
    expect(await solde()).toMatchObject({ actif: false, solde: 0 });
    await regler(ALLUMEE);
    expect(points(await vendre('t1', 60.9, '60.900'))).toEqual({ gagnes: 60, utilises: 0, solde: 60 });
    expect(points(await vendre('t2', 50, '50.000', { client: '' }))).toBeUndefined();
    expect(await solde()).toEqual({ actif: true, parDinar: 1, seuil: 100, valeur: 5, solde: 60 });
  });

  it('100 points font 5 DT de moins, sans le code d\'un responsable ; ni plus de points qu\'il n\'en a, ni une remise plus grande', async () => {
    const { vendre, solde } = await boutique(ALLUMEE);
    expect((await vendre('t1', 120, '120.000')).statut).toBe(200);
    const recompense = { points: 100, valeur: 5, remise: 0 };
    // 40 DT moins 5 : 12,5 %. Une remise de 20 % sous le même prétexte, 200 points, ou 50 points : refusé, rien n'est dépensé.
    expect((await vendre('t2', 40, '32.000', { taux: 20, fidelite: recompense })).corps.motif).toContain('ne correspond pas');
    expect((await vendre('t3', 40, '30.000', { taux: 25, fidelite: { ...recompense, points: 200 } })).corps.motif).toContain('120 points');
    expect((await vendre('t4', 40, '37.500', { taux: 6.25, fidelite: { ...recompense, points: 50 } })).corps.motif).toContain('ne correspond pas');
    expect((await vendre('t5', 40, '35.000', { taux: 12.5, client: '', fidelite: recompense })).corps.motif).toContain('client nommé');
    expect(await solde()).toMatchObject({ solde: 120 });
    // Sans récompense, 12,5 % de remise demandent le code ; avec, non. Les points se gagnent sur ce qui est payé.
    expect((await vendre('t6', 40, '35.000', { taux: 12.5 })).corps.motif).toContain('12.5 %');
    const v = await vendre('t7', 40, '35.000', { taux: 12.5, fidelite: recompense });
    expect(v.statut).toBe(200);
    expect(points(v)).toMatchObject({ points: 100, gagnes: 35, utilises: 100, solde: 55 });
    // La remise du caissier garde son plafond, récompense ou pas : 10 % puis 5 DT, il lui faut le code.
    expect((await vendre('t8', 200, '176.000', { taux: 12, fidelite: { points: 100, valeur: 5, remise: 10 } })).statut).not.toBe(200);
  });

  it('un retour reprend les points gagnés et rend les points dépensés, en proportion', async () => {
    const { nadia, sami, ent, vendre, solde } = await boutique(ALLUMEE);
    expect((await vendre('t1', 80, '80.000')).statut).toBe(200);
    expect((await vendre('t2', 30, '30.000')).statut).toBe(200);
    const rendre = (ticket: string, avoir: string, prix: number, net: string, taux = 0) => appeler('POST', `/entreprises/${ent}/dossier-v10/rendre`, sami.jeton, { ticket, rang: 0, netAPayer: net, responsable: { utilisateur: nadia.id, code: '1357' },
      paiement: { id: `r-${avoir}`, date: aujourdhui, amount: -Number(net), method: 'especes', accountId: 'k-caisse' }, avoir: code({
        id: avoir, type: 'avoir', number: '', status: 'émis', date: aujourdhui, dueDate: '', clientId: 'hedi', subject: '', reference: '', creditOf: ticket, creditReason: '',
        lines: [{ itemId: '', label: 'Article', unit: '', qty: 1, unitPrice: prix, vatRate: 0, ligneTicket: 0 }], discountRate: taux, applyStamp: false, stampFee: 0, notes: '', withholdingRate: 0,
        lang: 'fr', currency: 'DT', exchangeRate: '', payments: [], createdAt: 1, issuedTs: Date.now() }) });
    const r = await rendre('t1', 'av1', 80, '80.000');
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    expect(await solde()).toMatchObject({ solde: 30 });
    // 200 points, 100 dépensés sur un ticket de 40 DT payé 35 : tout rendu, le client retrouve ses points d'avant.
    expect((await vendre('t3', 170, '170.000')).statut).toBe(200);
    expect(points(await vendre('t4', 40, '35.000', { taux: 12.5, fidelite: { points: 100, valeur: 5, remise: 0 } }))).toMatchObject({ solde: 135 });
    const r4 = await rendre('t4', 'av4', 40, '35.000', 12.5);
    expect(r4.statut, JSON.stringify(r4.corps)).toBe(200);
    expect(await solde()).toMatchObject({ solde: 200 });
  });

  it('un client créé au comptoir ; le même téléphone rend celui qui l\'a déjà', async () => {
    const { sami, ent, dossier } = await boutique(ALLUMEE);
    const creer = (nom: string, telephone?: string) => appeler('POST', `/entreprises/${ent}/caisse/clients`, sami.jeton, { id: randomUUID(), nom, ...(telephone ? { telephone } : {}) });
    expect((await creer('Hedi T.', '98765432')).corps).toEqual({ id: 'hedi', nom: 'Hédi', existe: true });
    expect((await creer('Mouna', '123')).corps.motif).toContain('huit chiffres');
    const m = await creer('Mouna', '22 333 444');
    expect(m.statut).toBe(201);
    expect((await dossier()).find((o) => o.cle === m.corps.id)).toMatchObject({ collection: 'clients', contenu: { name: 'Mouna', phone: '22 333 444' } });
  });
});
