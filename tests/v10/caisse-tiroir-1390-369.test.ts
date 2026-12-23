// Le tiroir, au comptoir (1.390.369 ; docs/caisse.md, « Le tiroir »). Le caissier note le café payé du tiroir, avec le code
// de la patronne présente ; le Z le compte, le nomme, et tombe juste. Ce que le serveur garantit :
//   - ce qui sort, et le tiroir ouvert sans vente, demandent le code d'un responsable présent ; ce qui entre, non ;
//   - une sortie plus grande que ce que le tiroir contient se refuse ; un geste renvoyé ne compte pas deux fois ;
//   - le relevé en cours de journée (X) dit les chiffres sans rien fermer, et l'attendu à un responsable seulement.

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
  const email = `tiroir-${prenom}${++n}-${Date.now()}@exemple.tn`;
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

// L'épicerie : Nadia la patronne (son code de responsable posé), Sami le caissier, qui ouvre la caisse avec 50 DT.
async function epicerie(comptes = true) {
  const nadia = await personne('Nadia', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Épicerie Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  if (comptes) {
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [
      { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
      { collection: 'accounts', cle: 'k-atb', rang: 1, revision: null, contenu: { id: 'k-atb', name: 'ATB', kind: 'banque', opening: 0, openingDate: aujourdhui } },
      { collection: 'accounts', cle: 'k-biat', rang: 2, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
    ] })).statut).toBe(200);
  }
  const sami = await personne('Sami', 'Caisse du comptoir');
  const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: sami.email, roles: ['caissier'] })).corps.jeton);
  expect((await appeler('POST', '/invitations/accepter', sami.jeton, { jeton: inv })).statut).toBe(200);
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, nadia.jeton, { code: '1357' })).statut).toBe(200);
  expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, sami.jeton, { fond: '50' })).statut).toBe(200);
  const accord = { utilisateur: nadia.id, code: '1357' };
  const tiroir = (corps: Record<string, unknown>, jeton = sami.jeton) => appeler('POST', `/entreprises/${ent}/caisse/tiroir`, jeton, { id: randomUUID(), ...corps });
  const mouvements = async () => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, nadia.jeton)).corps.objets as { collection: string; contenu: Record<string, unknown> }[])
    .filter((o) => o.collection === 'movements').map((o) => o.contenu);
  return { nadia, sami, ent, accord, tiroir, mouvements };
}

describe('le tiroir de la caisse', () => {
  it('le café, le versement à la banque, la monnaie, une ouverture : le Z les nomme et tombe juste', async () => {
    const { nadia, sami, ent, accord, tiroir, mouvements } = await epicerie();
    // Ce qui entre ne demande pas de code : 20 DT de monnaie, de la BIAT (le compte par défaut).
    expect((await tiroir({ nature: 'monnaie', montant: '20' })).statut).toBe(200);
    // Le café, 4,500 : sans code rien ne sort ; un code faux non plus ; le bon, oui.
    const cafe = { nature: 'depense', montant: '4,500', motif: 'Café et sucre' };
    const sans = await tiroir(cafe);
    expect([sans.statut, JSON.stringify(sans.corps)]).toEqual([403, expect.stringContaining('demande le code d\'un responsable présent')]);
    const faux = await tiroir({ ...cafe, responsable: { ...accord, code: '2468' } });
    expect([faux.statut, JSON.stringify(faux.corps)]).toEqual([403, expect.stringContaining('Ce code de responsable ne correspond pas')]);
    expect((await mouvements()).length).toBe(1);
    // Le bon, envoyé deux fois (la réponse s'est perdue) : un seul mouvement.
    const id = randomUUID();
    expect((await tiroir({ ...cafe, id, responsable: accord })).corps.mouvement).toMatchObject({ contenu: { kind: 'autre-sortie', accountId: 'k-caisse', label: 'Dépense payée du tiroir : Café et sucre', amount: { '~n': '4.5' } } });
    expect((await tiroir({ ...cafe, id, responsable: accord })).corps).toEqual({ ok: true });
    // 30 DT versés à l'ATB, choisie ; le tiroir ouvert pour changer un billet.
    expect((await tiroir({ nature: 'banque', montant: '30', banque: 'k-atb', responsable: accord })).statut).toBe(200);
    expect((await tiroir({ nature: 'ouverture', motif: 'Changer un billet de 50', responsable: accord })).statut).toBe(200);
    expect((await mouvements()).map((m) => [m.kind, m.accountId, m.versAccountId ?? null])).toEqual([
      ['virement', 'k-biat', 'k-caisse'], ['autre-sortie', 'k-caisse', null], ['virement', 'k-caisse', 'k-atb']]);

    // Le relevé de 15 h : tout y est, la caisse reste ouverte. Sami n'y lit pas ce que le tiroir doit contenir ; Nadia, oui.
    const x = (await appeler('GET', `/entreprises/${ent}/caisse/x`, sami.jeton)).corps.x as Record<string, unknown>;
    expect(x).toMatchObject({ enCours: true, nombre: 0, fond: '50.000' });
    // (1.390.386, S6) Ni aucun des chiffres qui le donnent en les additionnant : ses gestes, un par un, sans total.
    expect((x.tiroir as unknown[]).length).toBe(4);
    for (const total of ['attendu', 'total', 'tva', 'parMode', 'rendu', 'sorties', 'autresSorties', 'autresEntrees', 'net', 'surCompte', 'bons']) expect(x, total).not.toHaveProperty(total);
    expect((await appeler('GET', `/entreprises/${ent}/caisse/x`, nadia.jeton)).corps.x).toMatchObject({ attendu: '35.500', autresSorties: '34.500', autresEntrees: '20.000', total: '0.000' });

    // Le Z : 50 + 20 − 4,500 − 30 = 35,500, compté juste ; chaque geste avec qui l'a fait et qui l'a permis.
    const z = (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, sami.jeton, { compte: '35,500' })).corps.z as Record<string, unknown>;
    expect(z).toMatchObject({ attendu: '35.500', ecart: '0.000' });
    expect((z.tiroir as Record<string, unknown>[]).map((g) => [g.nature, g.montant ?? null, g.motif, g.qui, g.approuvePar ?? null])).toEqual([
      ['monnaie', '20.000', '', 'Sami', null], ['depense', '4.500', 'Café et sucre', 'Sami', 'Nadia'],
      ['banque', '30.000', '', 'Sami', 'Nadia'], ['ouverture', null, 'Changer un billet de 50', 'Sami', 'Nadia']]);
    // Caisse fermée : ni geste, ni relevé.
    expect((await tiroir({ nature: 'apport', montant: '5' })).corps).toMatchObject({ bouton: 'caisse.session.ouvrir' });
    expect(JSON.stringify((await appeler('GET', `/entreprises/${ent}/caisse/x`, sami.jeton)).corps)).toContain('La caisse est fermée');
  });

  it('ce qui ne se peut pas se refuse en le disant : trop, zéro, sans raison, ailleurs, sans banque', async () => {
    const { nadia, accord, tiroir, mouvements } = await epicerie();
    const motif = async (corps: Record<string, unknown>, jeton?: string) => JSON.stringify((await tiroir({ responsable: accord, ...corps }, jeton)).corps);
    // 4500 pour 4,500 : le tiroir n'a que 50 DT. Tout prendre, si.
    expect(await motif({ nature: 'depense', montant: '4500', motif: 'Café' })).toContain('Le tiroir ne contient pas 4500,000');
    expect(await motif({ nature: 'retrait', montant: '0' })).toContain('plus grand que zéro');
    expect(await motif({ nature: 'depense', montant: '3' })).toContain('Dis ce que cette dépense a payé');
    expect(await motif({ nature: 'ouverture' })).toContain('Dis pourquoi le tiroir');
    // Nadia, à son bureau : le tiroir n'est pas là.
    expect(await motif({ nature: 'apport', montant: '5' }, nadia.jeton)).toContain('ouverte sur un autre appareil');
    expect(await mouvements()).toEqual([]);
    expect(JSON.parse(await motif({ nature: 'retrait', montant: '50' }))).toMatchObject({ ok: true, mouvement: { contenu: { kind: 'retrait' } } });

    const nue = await epicerie(false);
    expect(JSON.stringify((await nue.tiroir({ nature: 'apport', montant: '5' })).corps)).toContain('Aucun compte de caisse');
  });

  it('la patronne qui tient la caisse n\'a pas de code à taper', async () => {
    const { nadia, sami, ent } = await epicerie();
    await appeler('POST', `/entreprises/${ent}/caisse/fermer`, sami.jeton, { compte: '50' });
    expect((await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, nadia.jeton, { fond: '50' })).statut).toBe(200);
    const r = await appeler('POST', `/entreprises/${ent}/caisse/tiroir`, nadia.jeton, { id: randomUUID(), nature: 'retrait', montant: '10' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    const x = (await appeler('GET', `/entreprises/${ent}/caisse/x`, nadia.jeton)).corps.x as { tiroir: Record<string, unknown>[] };
    expect(x.tiroir).toMatchObject([{ nature: 'retrait', montant: '10.000', qui: 'Nadia' }]);
    expect(x.tiroir[0]).not.toHaveProperty('approuvePar');
  });
});
