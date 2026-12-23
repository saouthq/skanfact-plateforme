// L'argent passé d'une caisse à l'autre (1.390.398, essai de Salma, S39 ; docs/caisse.md, « D'une caisse à l'autre »). Le rez-de-chaussée
// donne trente dinars de monnaie à l'étage : il n'y avait aucun geste pour le dire, et les deux Z se trompaient de trente dinars, l'un en
// moins, l'autre en plus. Ce que le serveur garantit :
//   - un seul geste, d'un côté ou de l'autre, et les deux Z tombent juste, chacun nommant l'autre caisse et qui a passé l'argent ;
//   - l'argent sort toujours d'un tiroir : le code d'un responsable présent, dans les deux sens ;
//   - la même somme notée des deux côtés se dit avant de compter deux fois, que l'autre caisse ait été ouverte ou fermée à ce moment-là.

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
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `passage-${prenom}${++n}-${Date.now()}@exemple.tn`;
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

// La boutique de Salma : le rez-de-chaussée de Sami, ouvert avec 50 DT, et l'étage de Mouna, encore fermé.
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Essai' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements: [
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
  ] })).statut).toBe(200);
  const caissier = async (prenom: string) => {
    const p = await personne(prenom, `Poste de ${prenom}`);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p;
  };
  const sami = await caissier('Sami'), mouna = await caissier('Mouna');
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma.jeton, { code: '1357' })).statut).toBe(200);
  const ouvrir = async (jeton: string, fond: string, caisse?: string) => { const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, ...(caisse ? { caisse } : {}) }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
  await ouvrir(sami.jeton, '50');
  const etage = await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma.jeton, { nom: 'Étage' });
  const enHaut = String(etage.corps.id), compteEnHaut = (etage.corps.compte as { cle: string }).cle;
  const enBas = ((await appeler('GET', `/entreprises/${ent}/caisse`, sami.jeton)).corps.session as { caisse: string }).caisse;
  const accord = { utilisateur: salma.id, code: '1357' };
  const passer = (jeton: string, nature: 'vers_caisse' | 'de_caisse', montant: string, plus: Obj = {}) =>
    appeler('POST', `/entreprises/${ent}/caisse/tiroir`, jeton, { id: randomUUID(), nature, montant, caisse: jeton === sami.jeton ? enHaut : enBas, responsable: accord, ...plus });
  const fermer = async (jeton: string, compte: string) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte })).corps.z as Obj;
  const gestes = (z: Obj) => (z.tiroir as Obj[]).map((g) => [g.nature, g.caisse, g.montant, g.qui, g.approuvePar]);
  const passages = async () => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as { collection: string; cle: string; rang: number; revision: number; contenu: Obj }[]).filter((o) => o.collection === 'movements' && o.cle.startsWith('tiroir-'));
  return { salma, sami, mouna, ent, enBas, enHaut, compteEnHaut, ouvrir, passer, fermer, gestes, passages };
}

describe('l\'argent passé d\'une caisse à l\'autre', () => {
  it('un seul geste, et les deux Z tombent juste ; noté des deux côtés, il se dit avant de compter deux fois', async () => {
    const { sami, mouna, enHaut, compteEnHaut, ouvrir, passer, fermer, gestes, passages } = await boutique();
    await ouvrir(mouna.jeton, '10', enHaut);
    // Sami passe 30 DT à l'étage : l'accord de Salma, et un seul virement entre les deux tiroirs, même renvoyé.
    expect((await passer(sami.jeton, 'vers_caisse', '30', { responsable: undefined })).statut).toBe(403);
    const id = randomUUID();
    expect((await passer(sami.jeton, 'vers_caisse', '30', { id, motif: 'Monnaie' })).corps.mouvement).toMatchObject({ contenu: {
      kind: 'virement', accountId: 'k-caisse', versAccountId: compteEnHaut, amount: 30, label: 'Espèces passées à la caisse « Étage » : Monnaie' } });
    expect((await passer(sami.jeton, 'vers_caisse', '30', { id, motif: 'Monnaie' })).corps).toEqual({ ok: true });
    expect((await passages()).length).toBe(1);
    // Mouna, qui les a reçus, les note aussi : dit, avec qui et à quelle heure, avant de regarder ce que le tiroir d'en bas contient encore.
    const deja = await passer(mouna.jeton, 'de_caisse', '30');
    expect(deja.corps).toMatchObject({ bouton: 'caisse.tiroir.encore' });
    expect(JSON.stringify(deja.corps)).toMatch(/Sami a déjà noté 30,000 avec la caisse « Rez-de-chaussée » à \d\d:\d\d/);
    // Un vrai second passage de la même somme : le tiroir d'en bas n'a plus que 20 DT.
    expect(JSON.stringify((await passer(mouna.jeton, 'de_caisse', '30', { encore: true })).corps)).toContain('La caisse « Rez-de-chaussée » ne contient pas 30,000');
    // Une autre somme, prise en bas par Mouna : l'argent sort d'un tiroir, il y faut l'accord.
    expect((await passer(mouna.jeton, 'de_caisse', '12', { responsable: undefined })).statut).toBe(403);
    expect((await passer(mouna.jeton, 'de_caisse', '12')).statut).toBe(200);
    expect((await passages()).map((m) => [m.contenu.accountId, m.contenu.versAccountId])).toEqual([['k-caisse', compteEnHaut], ['k-caisse', compteEnHaut]]);

    // 50 − 30 − 12, et 10 + 30 + 12. Chaque Z nomme l'autre caisse, et la personne qui a tapé, où qu'elle ait tapé.
    const bas = await fermer(sami.jeton, '8'), haut = await fermer(mouna.jeton, '52');
    expect(bas).toMatchObject({ attendu: '8.000', ecart: '0.000', autresSorties: '42.000' });
    expect(gestes(bas)).toEqual([['vers_caisse', 'Étage', '30.000', 'Sami', 'Salma'], ['vers_caisse', 'Étage', '12.000', 'Mouna', 'Salma']]);
    expect(haut).toMatchObject({ attendu: '52.000', ecart: '0.000', autresEntrees: '42.000' });
    expect(gestes(haut)).toEqual([['de_caisse', 'Rez-de-chaussée', '30.000', 'Sami', 'Salma'], ['de_caisse', 'Rez-de-chaussée', '12.000', 'Mouna', 'Salma']]);
  });

  it('l\'autre caisse fermée : son ouverture trouve l\'argent, et ne le note pas une seconde fois', async () => {
    const { salma, sami, mouna, ent, enHaut, ouvrir, passer, fermer, passages } = await boutique();
    expect((await passer(sami.jeton, 'vers_caisse', '8')).statut).toBe(200);
    const garde = async () => ((await appeler('GET', `/entreprises/${ent}/caisse/garde`, mouna.jeton)).corps.caisses as { id: string; garde?: string }[]).find((k) => k.id === enHaut)?.garde;
    expect(await garde()).toBe('8.000');
    await ouvrir(mouna.jeton, '8', enHaut);
    expect((await passer(mouna.jeton, 'de_caisse', '8')).corps).toMatchObject({ bouton: 'caisse.tiroir.encore' });
    // Un autre montant, ou un vrai second passage, si.
    expect((await passer(mouna.jeton, 'de_caisse', '4,500')).statut).toBe(200);
    expect((await passer(mouna.jeton, 'de_caisse', '8', { encore: true })).statut).toBe(200);
    expect(await fermer(mouna.jeton, '20,500')).toMatchObject({ attendu: '20.500', ecart: '0.000' });
    // Le lendemain, la même somme n'est pas celle d'hier.
    await ouvrir(mouna.jeton, '20,500', enHaut);
    expect((await passer(mouna.jeton, 'de_caisse', '8')).statut).toBe(200);
    expect((await passer(sami.jeton, 'de_caisse', '8')).statut).toBe(200);
    // Retiré de la Trésorerie par Salma, un passage n'est plus noté : celui d'en face se note.
    const dernier = (await passages()).at(-1);
    expect((await passer(mouna.jeton, 'vers_caisse', '8')).corps).toMatchObject({ bouton: 'caisse.tiroir.encore' });
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements: [{ collection: 'movements', cle: dernier?.cle, rang: dernier?.rang, revision: dernier?.revision, contenu: null }] })).statut).toBe(200);
    expect((await passer(mouna.jeton, 'vers_caisse', '8')).statut).toBe(200);
    // En haut, 20,500 + 8 − 8 ; en bas, 50 − 8 − 4,500 − 8 − 8 + 8.
    expect(await fermer(mouna.jeton, '20,500')).toMatchObject({ attendu: '20.500', ecart: '0.000' });
    expect(await fermer(sami.jeton, '29,500')).toMatchObject({ attendu: '29.500', ecart: '0.000' });
  });

  it('ce qui ne se peut pas se refuse en le disant : plus que le tiroir, sa propre caisse, une caisse inconnue ou retirée', async () => {
    const { salma, sami, ent, enBas, enHaut, passer, passages } = await boutique();
    const motif = async (nature: 'vers_caisse' | 'de_caisse', montant: string, plus: Obj = {}) => JSON.stringify((await passer(sami.jeton, nature, montant, plus)).corps);
    expect(await motif('vers_caisse', '50,001')).toContain('Le tiroir ne contient pas 50,001');
    // L'étage n'a encore rien reçu : le tiroir de Sami, lui, en contient assez, et ce n'est pas de lui que l'argent sort.
    expect(await motif('de_caisse', '7')).toContain('La caisse « Étage » ne contient pas 7,000');
    for (const caisse of [enBas, randomUUID(), undefined]) expect(await motif('vers_caisse', '5', { caisse })).toContain('Choisis l\'autre caisse');
    expect((await appeler('PUT', `/entreprises/${ent}/caisse/caisses/${enHaut}`, salma.jeton, { retirer: true })).statut).toBe(200);
    expect(await motif('vers_caisse', '5')).toContain('Choisis l\'autre caisse');
    expect(await passages()).toEqual([]);
  });
});
