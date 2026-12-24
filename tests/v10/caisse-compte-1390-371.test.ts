// La vente sur le compte du client (1.390.371 ; docs/caisse.md, « Sur le compte du client »). L'épicier note, le client paie à
// la fin du mois. Ce que le serveur garantit :
//   - ce qui n'est pas payé au comptoir reste dû par un client nommé, et l'écran l'a dit ; sinon rien n'est vendu ;
//   - dans l'encours autorisé de sa fiche, le caissier vend ; au-delà, ou sans encours, le code d'un responsable présent ;
//   - ce que le client règle un autre jour entre dans le tiroir de CE jour, sur ses pièces les plus anciennes ; le Z tombe juste ;
//   - un article rendu sur un ticket encore dû diminue la dette, et ne rend que ce qui a été payé.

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
  const email = `credit-${prenom}${++n}-${Date.now()}@exemple.tn`;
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

// L'épicerie : Nadia la patronne, Sami le caissier ; Hédi, à qui l'on fait crédit jusqu'à 30 DT ; Mouna, sans encours fixé.
async function epicerie() {
  const nadia = await personne('Nadia', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Épicerie Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
    { collection: 'clients', cle: 'hedi', rang: 0, revision: null, contenu: { id: 'hedi', name: 'Hédi', creditLimit: 30 } },
    { collection: 'clients', cle: 'mouna', rang: 1, revision: null, contenu: { id: 'mouna', name: 'Mouna' } },
  ] })).statut).toBe(200);
  const sami = await personne('Sami', 'Caisse du comptoir');
  const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: sami.email, roles: ['caissier'] })).corps.jeton);
  expect((await appeler('POST', '/invitations/accepter', sami.jeton, { jeton: inv })).statut).toBe(200);
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia.jeton, { code: '1357' })).statut).toBe(200);
  const ouvrir = async (fond: string) => expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, sami.jeton, { fond })).statut).toBe(200);
  const fermer = async (compte: string) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, sami.jeton, { compte })).corps.z as Record<string, unknown>;
  // Des articles à 10 DT TTC l'un (TVA à 0), `especes` payés au comptoir, le reste sur le compte.
  const vendre = (id: string, client: string, qty: number, especes: number, plus: Record<string, unknown> = {}, caisse: Record<string, unknown> = {}) => {
    const credit = qty * 10 - especes;
    return appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, sami.jeton, { rang: 0, netAPayer: `${qty * 10}.000`, ...plus, document: {
      id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: client, subject: '', reference: '',
      lines: [{ itemId: '', label: 'Huile', unit: '', qty, unitPrice: 10, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0,
      lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), caisse: { mode: especes ? 'mixte' : 'compte', recu: null, rendu: null, ...(credit ? { surCompte: credit, comptant: especes } : {}), ...caisse },
      payments: especes ? [{ id: `p-${id}`, date: aujourdhui, amount: especes, method: 'especes', accountId: 'k-caisse', reference: '', note: 'Encaissé en caisse' }] : [] } });
  };
  const compte = async (client: string) => (await appeler('GET', `/entreprises/${ent}/caisse/compte/${client}`, sami.jeton)).corps as { du: string; plafond: string | null; pieces: { numero: string; reste: string }[] };
  const regler = (client: string, montant: string, mode = 'especes', id = randomUUID()) => appeler('POST', `/entreprises/${ent}/caisse/compte/${client}/regler`, sami.jeton, { id, montant, mode });
  return { nadia, sami, ent, ouvrir, fermer, vendre, compte, regler, accord: { utilisateur: nadia.id, code: '1357' } };
}
const mots = (r: Reponse) => JSON.stringify(r.corps);

describe('la vente sur le compte du client', () => {
  it('Hédi prend à crédit, dépasse, puis paie un autre jour : chaque Z tombe juste', async () => {
    const { nadia, sami, ent, ouvrir, fermer, vendre, compte, regler, accord } = await epicerie();
    // Le caissier choisit un client sans lire sa fiche : son nom, son téléphone, sa liste de prix, son délai, la langue de son reçu ; rien d'autre.
    expect((await appeler('GET', `/entreprises/${ent}/dossier-v10`, sami.jeton)).corps.objets).not.toContainEqual(expect.objectContaining({ collection: 'clients' }));
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [{ collection: 'clients', cle: 'salma', rang: 2, revision: null, contenu: { id: 'salma', name: 'Salma', phone: '20 000 000', lang: 'en', email: 'salma@exemple.tn', notes: 'Mauvaise payeuse', creditLimit: 5 } }] })).statut).toBe(200);
    expect(((await appeler('GET', `/entreprises/${ent}/caisse/clients`, sami.jeton)).corps.clients as unknown[])[2]).toEqual({ id: 'salma', name: 'Salma', phone: '20 000 000', lang: 'en' });
    await ouvrir('50');
    // 20 DT : 5 en espèces, 15 sur son compte. Dans son encours : le caissier vend seul.
    const v1 = await vendre('t1', 'hedi', 2, 5);
    expect(v1.statut, mots(v1)).toBe(200);
    const annee = aujourdhui.slice(0, 4);
    expect(await compte('hedi')).toEqual({ nom: 'Hédi', du: '15.000', encours: '15.000', plafond: '30.000', pieces: [{ numero: `TIC-${annee}-001`, date: aujourdhui, reste: '15.000' }] });
    // 20 de plus : 35, au-delà de 30. Le code de Nadia le permet.
    const trop = await vendre('t2', 'hedi', 2, 0);
    expect([trop.statut, mots(trop)]).toEqual([403, expect.stringContaining('Hédi en est déjà à 15,000 (ce qu\'il doit, ses chèques et traites à venir, ses commandes) ; avec 20,000 de plus, il dépasse son encours autorisé (30,000)')]);
    expect((await vendre('t2', 'hedi', 2, 0, { responsable: { ...accord, code: '2468' } })).statut).toBe(403);
    const v2 = await vendre('t2', 'hedi', 2, 0, { responsable: accord });
    expect(v2.statut, mots(v2)).toBe(200);
    expect((v2.corps.contenu as Record<string, unknown>).creditCaisse).toEqual({ approuvePar: 'Nadia' });
    // Mouna n'a pas d'encours fixé : le code aussi.
    expect(mots(await vendre('t3', 'mouna', 1, 0))).toContain('Mouna n\'a pas d\'encours autorisé sur sa fiche');

    // Hédi règle 3 DT dans la même journée (le plus ancien d'abord) : les espèces du Z les comptent, une seule fois.
    expect((await regler('hedi', '3')).corps).toMatchObject({ du: '32.000' });
    // Le Z : 40 DT vendus, 5 encaissés, 35 sur le compte ; le tiroir : 50 + 5 + 3 = 58.
    const z = await fermer('58');
    expect(z).toMatchObject({ total: '40.000', surCompte: '35.000', attendu: '58.000', ecart: '0.000' });
    expect(z.tiroir).toMatchObject([{ nature: 'reglement', montant: '3.000', motif: 'Hédi', mode: 'especes', qui: 'Sami' }]);

    // La session suivante : 12 DT soldent le premier ticket ; 5 par carte entament le second, sans toucher au tiroir.
    await ouvrir('50');
    const id = randomUUID();
    const r = await regler('hedi', '12', 'especes', id);
    expect(r.statut, mots(r)).toBe(200);
    expect((r.corps.documents as { numero: string }[]).map((d) => d.numero)).toEqual([`TIC-${annee}-001`]);
    // Renvoyé (la réponse perdue) : il ne compte pas deux fois.
    expect((await regler('hedi', '12', 'especes', id)).corps).toEqual({ du: '20.000', documents: [] });
    expect((await regler('hedi', '5', 'carte')).corps).toMatchObject({ du: '15.000' });
    expect(mots(await regler('hedi', '16'))).toContain('Hédi doit 15,000, pas 16,000');
    expect(await fermer('62')).toMatchObject({ total: '0.000', autresEntrees: '12.000', attendu: '62.000', ecart: '0.000' });
    expect(mots(await regler('hedi', '1'))).toContain('La caisse est fermée');
  });

  // (1.390.404) Ce qu'il doit et ce qui pèse chez lui sont deux chiffres : on ne règle à la caisse que le premier.
  it('une facture d\'avant SkanFact et une commande pèsent sur son encours ; la caisse n\'encaisse que ses pièces', async () => {
    const { nadia, ent, ouvrir, vendre, compte, regler } = await epicerie();
    const ligne = (qty: number) => [{ label: 'Huile', description: '', qty, unit: '', unitPrice: 1, vatRate: 0 }];
    const piece = (id: string, clientId: string, plus: Record<string, unknown>) => ({ id, clientId, date: aujourdhui, createdAt: 1, discountRate: 0, withholdingRate: 0, currency: 'DT', payments: [], ...plus });
    const poser = async (collection: string, contenu: Record<string, unknown>) => expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [{ collection, cle: contenu.id, rang: 3, revision: null, contenu }] })).statut).toBe(200);
    await poser('ventesAvant', { id: 'a1', clientId: 'hedi', number: 'F-9', date: '2025-11-05', ttc: 20, reste: 12 });
    await poser('documents', piece('bc1', 'hedi', { type: 'commande', status: 'reçue', number: 'BC-1', lines: ligne(9) }));
    await poser('documents', piece('bc2', 'mouna', { type: 'commande', status: 'reçue', number: 'BC-2', lines: ligne(500) }));
    await ouvrir('0');
    expect(await compte('hedi')).toMatchObject({ du: '0.000', encours: '21.000', plafond: '30.000', pieces: [] });
    const trop = await vendre('t1', 'hedi', 1, 0);
    expect([trop.statut, mots(trop)]).toEqual([403, expect.stringContaining('Hédi en est déjà à 21,000')]);
    expect(mots(await regler('hedi', '5'))).toContain('Hédi doit 0,000, pas 5,000');
    // Un bon à son nom : livré, il pèse chez lui ; facturé à Mouna, c'est elle qui le doit, et la caisse ne le réclame pas à Hédi.
    await poser('documents', piece('b1', 'hedi', { type: 'livraison', status: 'émis', number: 'BL-1', lines: ligne(4) }));
    expect(await compte('hedi')).toMatchObject({ du: '0.000', encours: '25.000' });
    const facture = piece('f1', 'mouna', { type: 'facture', status: 'brouillon', number: '', applyStamp: false, fromDocId: 'b1', fromDocType: 'livraison', bonsLivraison: [{ id: 'b1', number: 'BL-1' }], lines: ligne(4) });
    const r = await appeler('POST', `/entreprises/${ent}/dossier-v10/emettre`, nadia.jeton, { document: facture, client: { id: 'mouna', name: 'Mouna' }, revision: null, rang: 4, netAPayer: '4.000' });
    expect(r.statut, mots(r)).toBe(200);
    expect(await compte('hedi')).toMatchObject({ du: '0.000', encours: '21.000', pieces: [] });
    expect(await compte('mouna')).toMatchObject({ du: '4.000', encours: '504.000' });
  });

  it('un paiement oublié n\'est jamais pris pour un crédit ; sans client, sans réseau ou faux, rien n\'est vendu', async () => {
    const { ouvrir, vendre } = await epicerie();
    await ouvrir('0');
    expect(mots(await vendre('a', 'hedi', 2, 5, {}, { surCompte: null }))).toContain('n\'est pas son total');
    expect(mots(await vendre('b', '', 2, 5))).toContain('au nom d\'un client du dossier');
    expect(mots(await vendre('c', 'hedi', 2, 5, {}, { surCompte: 12 }))).toContain('n\'est pas le total moins ce qu\'il a payé');
    expect(mots(await vendre('d', 'hedi', 2, 5, { poste: { session: randomUUID(), numero: 'TIC-1', precedente: '0'.repeat(64), empreinte: '0'.repeat(64), encaisseLe: new Date().toISOString(), horsLigne: true } }))).toContain('ans réseau, une vente ne se met pas sur le compte');
  });

  it('un article rendu sur un ticket encore dû diminue la dette ; seul ce qui a été payé se rend', async () => {
    const { nadia, ent, ouvrir, fermer, vendre, compte } = await epicerie();
    await ouvrir('50');
    expect((await vendre('t1', 'hedi', 3, 15)).statut).toBe(200);
    await fermer('65');
    expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, nadia.jeton, { fond: '50' })).statut).toBe(200);
    // 30 DT vendus, 15 payés, 15 dus. Une huile rendue (10) : la dette passe à 5, rien ne sort du tiroir.
    const rendre = (id: string, qty: number, argent: number) => appeler('POST', `/entreprises/${ent}/dossier-v10/rendre`, nadia.jeton, { ticket: 't1', rang: 1, netAPayer: `${qty * 10}.000`,
      avoir: { id, type: 'avoir', number: '', status: 'émis', date: aujourdhui, dueDate: '', clientId: 'hedi', subject: 'Retour', reference: '', creditOf: 't1', creditOfNumber: '', creditReason: '',
        lines: [{ itemId: '', label: 'Huile', unit: '', qty, unitPrice: 10, vatRate: 0, ligneTicket: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, notes: '', withholdingRate: 0, lang: 'fr', currency: 'DT', exchangeRate: '', payments: [], createdAt: 1, issuedTs: Date.now() },
      ...(argent ? { paiement: { id: `r-${id}`, date: aujourdhui, amount: -argent, method: 'especes', accountId: 'k-caisse', reference: '', note: 'Rendu' } } : {}) });
    expect(mots(await rendre('av1', 1, 10))).toContain('argent rendu doit être');
    const r1 = await rendre('av1', 1, 0);
    expect(r1.statut, mots(r1)).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/caisse/compte/hedi`, nadia.jeton)).corps).toMatchObject({ du: '5.000' });
    // Une deuxième : 5 effacent la dette, 5 se rendent.
    const r2 = await rendre('av2', 1, 5);
    expect(r2.statut, mots(r2)).toBe(200);
    expect(await compte('hedi')).toMatchObject({ du: '0.000', pieces: [] });
    const z = (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, nadia.jeton, { compte: '45' })).corps.z;
    expect(z).toMatchObject({ rendu: { especes: '5.000' }, retours: 2, retoursTtc: '20.000', attendu: '45.000', ecart: '0.000' });
  });
});
