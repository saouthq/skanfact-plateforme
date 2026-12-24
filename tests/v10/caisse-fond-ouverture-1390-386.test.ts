// Le fond d'une ouverture entre dans la Trésorerie (1.390.386, S2 ; docs/caisse.md, « Le fond de l'ouverture entre dans la
// Trésorerie »). Ce que le serveur garantit : après l'ouverture, ce que SkanFact garde pour un tiroir est son fond, quel que
// soit le rôle ; ce que qui ouvre ne sait pas dire reste « à préciser », et le responsable complète CE mouvement ; après le Z,
// la Trésorerie est le tiroir compté, et aucune somme ne sort ou n'entre deux fois.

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
type Json = Record<string, unknown>;
type Reponse = { statut: number; corps: Json };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `fond-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton) };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

type Fond = { session: string; caisse: string; qui: string; entree: boolean; montant: string; compte: string; deja: { cle: string; nature: string; autre: string }[] };
type Etat = { garde?: string; fonds?: Fond[]; caisses: { id: string; nom: string; compte: string; garde?: string }[] };
// La boutique de Salma : le rez-de-chaussée (Ines) et l'étage (Rania), deux caissières ; aucun mouvement dans la Trésorerie.
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Yasmine' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  const envoyer = async (changements: unknown[]) => { const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
  await envoyer([
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
  ]);
  const caissiere = async (prenom: string, poste: string) => {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p.jeton;
  };
  // L'état de la caisse, et ce que SkanFact garde pour les tiroirs fermés (une demande à part depuis la 1.390.391), comme l'écran.
  const etat = async (jeton: string) => {
    const e = (await appeler('GET', `/entreprises/${ent}/caisse`, jeton)).corps as unknown as Etat, g = (await appeler('GET', `/entreprises/${ent}/caisse/garde`, jeton)).corps as unknown as Etat;
    return { ...e, ...(g.garde === undefined ? {} : { garde: g.garde }), caisses: e.caisses.map((k) => ({ ...k, ...g.caisses.find((x) => x.id === k.id) })) };
  };
  const ouvrir = async (jeton: string, fond: string, origine?: string, caisse?: string) => {
    const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, ...(origine ? { origine } : {}), ...(caisse ? { caisse } : {}) });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return r.corps;
  };
  const fermer = async (jeton: string, compte: string) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte })).corps.z as Json;
  const dire = (jeton: string, session: string, origine: string) => appeler('PUT', `/entreprises/${ent}/caisse/fond/${session}`, jeton, { origine });
  const mouvements = async () => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as { collection: string; cle: string; contenu: Json }[]).filter((o) => o.collection === 'movements');
  return { ent, salma: salma.jeton, ines: await caissiere('Ines', 'Comptoir du bas'), rania: await caissiere('Rania', 'Comptoir du haut'), envoyer, etat, ouvrir, fermer, dire, mouvements };
}

describe('le fond d\'une ouverture, dans la Trésorerie', () => {
  it('Rania ouvre l\'étage avec cent dinars : la Trésorerie les a, Salma dit qu\'ils viennent du rez-de-chaussée, et les deux Z tombent juste', async () => {
    const { ent, salma, ines, rania, etat, ouvrir, fermer, dire, mouvements } = await boutique();
    // La première caisse n'est pas née : ce que SkanFact garde pour elle se dit quand même.
    expect(await etat(ines)).toMatchObject({ caisses: [], garde: '0.000' });
    const etage = String((await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).corps.id);
    await ouvrir(ines, '150', 'a_preciser');
    const r = await ouvrir(rania, '100', 'a_preciser', etage);
    // Rania ne lit pas les mouvements : elle sait seulement que c'est noté, et qu'il reste à dire d'où ils viennent.
    expect(r.aPreciser).toBe(true);
    expect(r).not.toHaveProperty('mouvement');
    const compte = `caisse-${etage}`;
    expect((await mouvements()).find((m) => m.cle === `fond-${String(r.id)}`)?.contenu).toMatchObject({ kind: 'autre-entree', amount: 100, accountId: compte, compte: '', ouverture: true, ouvertureDe: compte, date: aujourdhui });
    const [f, bas] = (await etat(salma)).fonds ?? [];
    expect(f).toMatchObject({ caisse: 'Étage', qui: 'Rania', entree: true, montant: '100.000', compte, deja: [] });
    expect(bas).toMatchObject({ caisse: 'Rez-de-chaussée', qui: 'Ines', montant: '150.000' });
    expect(await etat(rania)).not.toHaveProperty('fonds');
    expect((await dire(rania, String(r.id), 'apport')).statut).toBe(403);

    // Une origine qui ne va pas avec le sens, ou un compte qui n'existe pas : refusée, rien n'a changé.
    for (const faux of ['retrait', 'manque', 'compte:disparu', `compte:${compte}`, 'deja:rien', 'a_preciser']) expect((await dire(salma, String(r.id), faux)).statut, faux).toBeGreaterThanOrEqual(400);
    expect((await dire(salma, String(r.id), 'compte:k-caisse')).corps.mouvements).toMatchObject([{ cle: `fond-${String(r.id)}`, contenu: { kind: 'virement', accountId: 'k-caisse', versAccountId: compte, amount: 100, ouverture: true } }]);
    expect((await dire(salma, String(r.id), 'apport')).corps.motif).toContain('déjà précisée');
    expect((await dire(salma, String(bas?.session), 'apport')).statut).toBe(200);
    expect(await etat(salma)).not.toHaveProperty('fonds');
    expect((await mouvements()).length).toBe(2);

    // Le tiroir d'Ines, ouvert avant, a donné cent dinars ; celui de Rania les a reçus dans son fond, une seule fois.
    expect(await fermer(ines, '50')).toMatchObject({ fond: '150.000', autresSorties: '100.000', attendu: '50.000', ecart: '0.000' });
    expect(await fermer(rania, '100')).toMatchObject({ fond: '100.000', attendu: '100.000', ecart: '0.000' });
    expect((await etat(rania)).caisses.map((k) => k.garde)).toEqual(['50.000', '100.000']);
  });

  it('la recette portée à la banque le soir, tapée le lendemain : un seul versement, et le tiroir garde son fond', async () => {
    const { ent, salma, ines, envoyer, etat, ouvrir, fermer, dire, mouvements } = await boutique();
    const o = await ouvrir(salma, '743.220', 'apport');
    expect(o.mouvement).toMatchObject({ contenu: { kind: 'apport', amount: { '~n': '743.22' }, accountId: 'k-caisse' } });
    expect((await fermer(salma, '743.220')).ecart).toBe('0.000');
    // Ines ouvre avec les 100 DT que Salma a laissés : 643,220 sont sortis, elle ne sait pas où.
    const s = await ouvrir(ines, '100', 'a_preciser');
    expect(s.aPreciser).toBe(true);
    expect((await etat(salma)).fonds).toMatchObject([{ entree: false, montant: '643.220', deja: [] }]);
    // Salma note son versement dans la Trésorerie, comme d'habitude : la même somme est sortie deux fois.
    await envoyer([{ collection: 'movements', cle: 'v1', rang: 9, revision: null, contenu: { id: 'v1', date: aujourdhui, kind: 'virement', amount: { '~n': '643.22' }, accountId: 'k-caisse', versAccountId: 'k-biat', method: 'especes', label: 'Versement', reference: '' } }]);
    const [f] = (await etat(salma)).fonds ?? [];
    expect(f?.deja).toMatchObject([{ cle: 'v1', nature: 'virement', autre: 'k-biat' }]);
    const x = async () => ((await appeler('GET', `/entreprises/${ent}/caisse/x`, salma)).corps.x as Json).attendu;
    expect(await x()).toBe('-543.220');
    // « C'est celui-là » : son versement reste, celui de l'ouverture s'en va, et le Z du jour ne le retire pas du tiroir.
    expect((await dire(salma, String(f?.session), 'deja:v1')).corps.mouvements).toMatchObject([{ cle: 'v1' }, { cle: `fond-${String(s.id)}`, contenu: null }]);
    expect((await mouvements()).map((m) => m.cle).sort()).toEqual([`fond-${String(o.id)}`, 'v1'].sort());
    expect(await x()).toBe('100.000');
    expect((await fermer(ines, '100')).ecart).toBe('0.000');
    expect((await etat(salma)).caisses.map((k) => k.garde)).toEqual(['100.000']);
  });

  it('un apport noté AVANT l\'ouverture est déjà compté : il n\'explique pas l\'écart, et ne se propose pas ; noté après, si', async () => {
    const { salma, ines, envoyer, etat, ouvrir, fermer, dire, mouvements } = await boutique();
    const apport = (id: string, rang: number) => ({ collection: 'movements', cle: id, rang, revision: null, contenu: { id, date: aujourdhui, kind: 'apport', amount: 100, accountId: 'k-caisse', method: 'especes', label: 'Monnaie' } });
    // Lundi, caisse fermée, Salma note les cent dinars de monnaie ; Ines ouvre avec : aucun écart.
    await envoyer([apport('lundi', 5)]);
    expect(await ouvrir(ines, '100', 'a_preciser')).not.toHaveProperty('aPreciser');
    expect((await fermer(ines, '100')).ecart).toBe('0.000');
    // Mardi, elle redonne cent dinars sans les noter : ceux de lundi ne sont pas ceux-là, même si leur ligne a été retouchée depuis.
    const s = await ouvrir(ines, '200', 'a_preciser');
    const lundi = (await mouvements()).find((m) => m.cle === 'lundi') as unknown as { revision: number; contenu: Json };
    await envoyer([{ ...apport('lundi', 5), revision: lundi.revision, contenu: { ...lundi.contenu, label: 'Monnaie de lundi' } }]);
    expect((await etat(salma)).fonds).toMatchObject([{ entree: true, montant: '100.000', deja: [] }]);
    expect((await dire(salma, String(s.id), 'deja:lundi')).statut).toBeGreaterThanOrEqual(400);
    // Elle les note maintenant : c'est cet argent-là, et lui seul se propose. La Trésorerie est le tiroir.
    await envoyer([apport('mardi', 9)]);
    expect((await etat(salma)).fonds?.[0]?.deja.map((d) => d.cle)).toEqual(['mardi']);
    expect((await dire(salma, String(s.id), 'deja:mardi')).statut).toBe(200);
    expect((await mouvements()).map((m) => m.cle).sort()).toEqual(['lundi', 'mardi']);
    expect((await fermer(ines, '200')).ecart).toBe('0.000');
    expect((await etat(salma)).caisses.map((k) => k.garde)).toEqual(['200.000']);
  });

  it('un tiroir se compte pareil quel que soit l\'ordre des comptes dans la base', async () => {
    const { ent, salma, envoyer, etat } = await boutique();
    // Aucun compte par défaut, et un achat payé en espèces sans compte nommé : le moteur le range sur le PREMIER compte de la liste, dans
    // l'ordre de l'écran (la caisse, rang 0). Dans la base, la banque passe devant : par sa clé, et la caisse vient d'être réécrite.
    const comptes = ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma)).corps.objets as { collection: string; cle: string; revision: number; contenu: Json }[]).filter((o) => o.collection === 'accounts');
    const changer = (cle: string, rang: number) => { const o = comptes.find((x) => x.cle === cle); return { collection: 'accounts', cle, rang, revision: o?.revision ?? null, contenu: { ...o?.contenu, isDefault: false } }; };
    await envoyer([changer('k-biat', 1), { collection: 'purchases', cle: 'a1', rang: 0, revision: null, contenu: { id: 'a1', kind: 'depense', number: 'F-1', date: aujourdhui, supplierId: '', lines: [{ label: 'Sacs', qty: 1, unitPrice: 30, vatRate: 0 }], payments: [{ id: 'p1', date: aujourdhui, amount: 30, method: 'especes' }] } }]);
    await envoyer([changer('k-caisse', 0)]);
    expect((await etat(salma)).garde).toBe('-30.000');
  });

  it('quarante dinars passés de l\'étage au rez-de-chaussée, deux ouvertures : un seul virement, et chaque fond compté une fois', async () => {
    const { ent, salma, ines, rania, etat, ouvrir, fermer, dire, mouvements } = await boutique();
    const etage = String((await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).corps.id);
    await ouvrir(rania, '100', 'a_preciser', etage);
    await fermer(rania, '100');
    const haut = (await etat(salma)).fonds?.[0];
    expect((await dire(salma, String(haut?.session), 'compte:k-biat')).statut).toBe(200);
    await ouvrir(rania, '60', 'a_preciser', etage);
    const bas = await ouvrir(ines, '40', 'a_preciser');
    expect((await etat(salma)).fonds?.map((f) => [f.caisse, f.entree, f.montant])).toEqual([['Rez-de-chaussée', true, '40.000'], ['Étage', false, '40.000']]);
    expect((await dire(salma, String(bas.id), `compte:caisse-${etage}`)).statut).toBe(200);
    expect(await etat(salma)).not.toHaveProperty('fonds');
    expect((await mouvements()).map((m) => m.contenu.kind)).toEqual(['virement', 'virement']);
    // L'étage a compté 60 après le départ des quarante : son Z ne les retire pas une seconde fois.
    expect((await fermer(rania, '60')).ecart).toBe('0.000');
    expect((await fermer(ines, '40')).ecart).toBe('0.000');
    expect((await etat(ines)).caisses.map((k) => k.garde)).toEqual(['40.000', '60.000']);
  });

  it('le rez-de-chaussée ouvert APRÈS l\'étage a compté son fond sans les cent dinars : précisés dans la journée, son Z ne les retire pas', async () => {
    const { ent, salma, ines, rania, ouvrir, fermer, dire } = await boutique();
    const etage = String((await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).corps.id);
    const haut = await ouvrir(rania, '100', 'a_preciser', etage);
    await ouvrir(ines, '50');
    expect((await dire(salma, String(haut.id), 'compte:k-caisse')).statut).toBe(200);
    expect(await fermer(ines, '50')).toMatchObject({ attendu: '50.000', ecart: '0.000' });
    // (1.390.391) Dits avant que le rez-de-chaussée n'ouvre : un virement, que Salma corrige ensuite (90, pas 100). Ce tiroir-là a compté
    // son fond après : son Z ne les retire toujours pas.
    const deux = await boutique();
    const second = String((await appeler('POST', `/entreprises/${deux.ent}/caisse/caisses`, deux.salma, { nom: 'Étage' })).corps.id);
    const h = await deux.ouvrir(deux.rania, '100', 'a_preciser', second);
    expect((await deux.dire(deux.salma, String(h.id), 'compte:k-caisse')).statut).toBe(200);
    await deux.ouvrir(deux.ines, '50');
    const v = (await deux.mouvements()).find((m) => m.cle === `fond-${String(h.id)}`) as unknown as { cle: string; revision: number; contenu: Json };
    await deux.envoyer([{ collection: 'movements', cle: v.cle, rang: 0, revision: v.revision, contenu: { ...v.contenu, amount: 90 } }]);
    expect(await deux.fermer(deux.ines, '50')).toMatchObject({ attendu: '50.000', ecart: '0.000' });
    // Dits « apportés par le gérant », puis corrigés une fois le rez-de-chaussée ouvert : ils venaient de lui. Rien ne le marque, seule
    // l'heure des deux ouvertures dit que ce tiroir s'est compté sans eux.
    const trois = await boutique();
    const troisieme = String((await appeler('POST', `/entreprises/${trois.ent}/caisse/caisses`, trois.salma, { nom: 'Étage' })).corps.id);
    const g = await trois.ouvrir(trois.rania, '100', 'apport', troisieme);
    await trois.ouvrir(trois.ines, '50');
    const w = (await trois.mouvements()).find((m) => m.cle === `fond-${String(g.id)}`) as unknown as { cle: string; revision: number; contenu: Json };
    expect(w.contenu).toMatchObject({ kind: 'apport', ouvertureDe: `caisse-${troisieme}` });
    await trois.envoyer([{ collection: 'movements', cle: w.cle, rang: 0, revision: w.revision, contenu: { ...w.contenu, kind: 'virement', accountId: 'k-caisse', versAccountId: `caisse-${troisieme}` } }]);
    expect(await trois.fermer(trois.ines, '50')).toMatchObject({ attendu: '50.000', ecart: '0.000' });
  });

  it('un écran d\'avant n\'envoie pas d\'origine : rien ne s\'écrit deux fois ; un manque dit à l\'ouverture sort contre le 658', async () => {
    const { salma, ouvrir, fermer, etat, mouvements } = await boutique();
    expect(await ouvrir(salma, '20')).not.toHaveProperty('aPreciser');
    await fermer(salma, '20');
    expect(await mouvements()).toEqual([]);
    expect((await ouvrir(salma, '50', 'apport')).mouvement).toMatchObject({ contenu: { kind: 'apport', amount: 50 } });
    await fermer(salma, '50');
    expect((await ouvrir(salma, '45', 'manque')).mouvement).toMatchObject({ contenu: { kind: 'autre-sortie', compte: '658', amount: 5 } });
    await fermer(salma, '45');
    // Le fond est ce que SkanFact garde : rien à noter. Un « retrait » qui n'en est pas un (il y a PLUS d'argent) reste à préciser.
    expect(await ouvrir(salma, '45', 'retrait')).not.toHaveProperty('mouvement');
    await fermer(salma, '45');
    expect(await ouvrir(salma, '46', 'retrait')).toMatchObject({ aPreciser: true, mouvement: { contenu: { kind: 'autre-entree', compte: '' } } });
    expect((await etat(salma)).fonds).toHaveLength(1);
  });
});
