// Un fond de caisse mal tapé (1.390.396, essai S40 ; docs/caisse.md, « Un fond mal tapé se corrige »). Ines ouvre en tapant 1 210 pour
// 1 120 : le Z annonçait 90 dinars manquants, sortis au 658, et 90 de trop attendaient au 471. Il ne manquait rien.
//   - la caisse ouverte, le fond se corrige : qui, quand, avant, après, et la Trésorerie suit ;
//   - après le Z, « le fond était mal tapé » annule les deux, sans réécrire le Z ;
//   - jamais pour cacher un vrai manque : s'éloigner de ce que SkanFact gardait demande un responsable, et l'argent trouvé reste compté.

import path from 'node:path';
import pg from 'pg';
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
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Json = Record<string, unknown>;
type Reponse = { statut: number; corps: Json };
async function appeler(methode: 'GET' | 'POST' | 'PUT', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Json }) });
  return { statut: r.statusCode, corps: r.json() };
}
const aujourdhui = new Date().toLocaleDateString('sv-SE', { timeZone: 'Africa/Tunis' });
let n = 0;
async function personne(prenom: string, appareil: string) {
  const email = `mal-tape-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: appareil, type: 'navigateur' } })).corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

// La boutique de Salma, hier soir : le dernier Z a compté 1 120 dinars. Ines tient le comptoir, Rania l'étage.
async function boutique() {
  const salma = await personne('Salma', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Yasmine' })).corps.id);
  await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
  const envoyer = async (changements: unknown[]) => { const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
  await envoyer([
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Rez-de-chaussée', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
  ]);
  const caissiere = async (prenom: string, poste: string, role = 'caissier') => {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: p.email, roles: [role] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p.jeton;
  };
  const ouvrir = async (jeton: string, fond: string, origine = 'a_preciser', caisse?: string) => {
    const r = await appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, origine, ...(caisse ? { caisse } : {}) });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    return String(r.corps.id);
  };
  const fermer = async (jeton: string, compte: string) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte })).corps.z as Json;
  const etat = async (jeton = salma.jeton) => (await appeler('GET', `/entreprises/${ent}/caisse`, jeton)).corps as { fonds?: Json[]; dernierZ: Json };
  const garde = async () => ((await appeler('GET', `/entreprises/${ent}/caisse/garde`, salma.jeton)).corps as { caisses: { garde: string }[] }).caisses[0]?.garde;
  const corriger = (jeton: string, fond: string, code?: string) => appeler('POST', `/entreprises/${ent}/caisse/corriger-fond`, jeton, { fond, ...(code ? { responsable: { utilisateur: salma.id, code } } : {}) });
  const dire = (session: string, origine: string, jeton = salma.jeton) => appeler('PUT', `/entreprises/${ent}/caisse/fond/${session}`, jeton, { origine });
  const mouvement = async (cle: string) => ((await appeler('GET', `/entreprises/${ent}/dossier-v10`, salma.jeton)).corps.objets as { collection: string; cle: string; contenu: Json }[]).find((o) => o.collection === 'movements' && o.cle === cle)?.contenu;
  // Le livre, au millime : les comptes qui ne sont pas à zéro.
  const livre = async () => Object.fromEntries((await admin.query(`select l.compte, sum(l.debit - l.credit)::text s from compta.ligne l join compta.ecriture e on e.id = l.ecriture where e.entreprise = $1 group by 1 having sum(l.debit - l.credit) <> 0 order by 1`, [ent])).rows.map((l) => [String(l.compte), Number(l.s)]));
  expect((await appeler('PUT', `/entreprises/${ent}/caisse/code-responsable`, salma.jeton, { code: '4826' })).statut).toBe(200);
  await ouvrir(salma.jeton, '1120', 'apport');
  expect((await fermer(salma.jeton, '1120')).ecart).toBe('0.000');
  return { ent, salma: salma.jeton, ines: await caissiere('Ines', 'Comptoir du bas'), caissiere, envoyer, ouvrir, fermer, etat, garde, corriger, dire, mouvement, livre };
}

describe('un fond de caisse mal tapé', () => {
  it('après le Z : « le fond était mal tapé » annule la fausse perte et l\'attente, au millime, et le Z garde ses chiffres', async () => {
    const { ent, salma, ines, ouvrir, fermer, etat, garde, dire, mouvement, livre } = await boutique();
    const avant = await livre();
    const s = await ouvrir(ines, '1210');
    // Cinq millimes manquent vraiment ; quatre-vingt-dix dinars, non.
    const z = await fermer(ines, '1119.995');
    expect(z).toMatchObject({ fond: '1210.000', attendu: '1210.000', compte: '1119.995', ecart: '-90.005', fondEcart: '90.000' });
    const [f] = (await etat()).fonds ?? [];
    expect(f).toMatchObject({ session: s, entree: true, montant: '90.000', malTape: true, fond: '1210.000', garde: '1120.000', ecartZ: '-90.005' });
    const pendant = await livre();
    expect([pendant['658'], pendant['471']]).toEqual([90005, -90000]);
    // Une caissière ne le dit pas : c'est la réponse d'un responsable.
    expect((await dire(s, 'mal-tape', ines)).statut).toBe(403);
    const r = await dire(s, 'mal-tape');
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    expect(await mouvement(`fond-${s}`)).toMatchObject({ kind: 'autre-entree', amount: 90, compte: '658', accountId: 'k-caisse', malTape: { par: 'Salma', le: aujourdhui } });
    // Il ne reste que ce qui manquait : cinq millimes.
    expect(await livre()).toEqual({ ...avant, 54: 1119995, 658: 5 });
    expect(await garde()).toBe('1119.995');
    expect(await etat()).not.toHaveProperty('fonds');
    // Le Z ne se réécrit pas ; la correction se lit à côté.
    const relu = ((await appeler('GET', `/entreprises/${ent}/caisse/z`, salma)).corps.z as Json[])[0];
    expect(relu).toMatchObject({ session: s, fond: '1210.000', attendu: '1210.000', ecart: '-90.005', fondMalTape: { par: 'Salma', le: aujourdhui } });
    expect((await dire(s, 'mal-tape')).corps.motif).toContain('déjà précisée');
  });

  it('la caisse ouverte : Ines corrige sa faute de frappe, sans code ; la Trésorerie suit, et le Z dit qui, quand, avant, après', async () => {
    const { ent, salma, ines, ouvrir, fermer, etat, corriger, mouvement, livre } = await boutique();
    const avant = await livre();
    const s = await ouvrir(ines, '1210');
    expect((await corriger(ines, '1120,000')).corps).toEqual({ fond: '1120.000', aPreciser: false });
    expect(await mouvement(`fond-${s}`)).toBeUndefined();
    expect(await etat()).not.toHaveProperty('fonds');
    expect(await livre()).toEqual(avant);
    // La même somme redite ne laisse pas une seconde trace.
    expect((await corriger(ines, '1120')).statut).toBe(200);
    const z = await fermer(ines, '1119.995');
    expect(z).toMatchObject({ fond: '1120.000', attendu: '1120.000', ecart: '-0.005' });
    expect(z.fondCorrige).toMatchObject([{ avant: '1210.000', apres: '1120.000', qui: 'Ines' }]);
    expect((z.fondCorrige as Json[])[0]).toHaveProperty('le');
    expect(z).not.toHaveProperty('fondEcart');
    // Fermée, elle ne se corrige plus d'ici : le refus dit qui le fait.
    expect((await corriger(ines, '1000')).corps.motif).toContain('le propriétaire ou un administrateur le dit');
    // Le fond ne change en base que par une correction écrite.
    const s2 = await ouvrir(salma, '1119.995');
    await expect(admin.query('update caisse.session set fond = 5 where id = $1', [s2])).rejects.toThrow('ne change plus');
    expect(ent).toBeTruthy();
  });

  it('s\'éloigner de ce que SkanFact gardait demande un responsable : un manque du jour ne se fait pas passer pour un manque d\'hier', async () => {
    const { ines, ouvrir, fermer, etat, corriger, mouvement } = await boutique();
    const s = await ouvrir(ines, '1120');
    const refus = await corriger(ines, '1070');
    expect([refus.statut, refus.corps.bouton]).toEqual([403, 'caisse.responsable']);
    expect((await corriger(ines, '1070', '4827')).corps.motif).toContain('ne correspond pas');
    expect(await mouvement(`fond-${s}`)).toBeUndefined();
    expect((await corriger(ines, '1070', '4826')).corps).toEqual({ fond: '1070.000', aPreciser: true });
    // Les cinquante dinars ne disparaissent pas : ils restent à dire.
    expect(await mouvement(`fond-${s}`)).toMatchObject({ kind: 'autre-sortie', amount: 50, compte: '', accountId: 'k-caisse', ouverture: true, ouvertureDe: 'k-caisse', date: aujourdhui });
    expect((await etat()).fonds).toMatchObject([{ session: s, entree: false, montant: '50.000' }]);
    // Revenir vers ce que SkanFact gardait se fait sans code.
    expect((await corriger(ines, '1100')).statut).toBe(200);
    expect(await mouvement(`fond-${s}`)).toMatchObject({ kind: 'autre-sortie', amount: 20 });
    const z = await fermer(ines, '1100');
    expect(z).toMatchObject({ ecart: '0.000', fondCorrige: [{ avant: '1120.000', apres: '1070.000', qui: 'Ines', approuvePar: 'Salma' }, { avant: '1070.000', apres: '1100.000', qui: 'Ines' }] });
  });

  it('l\'argent était bien là : le Z tombe juste, et « mal tapé » ne se propose pas, ni ne s\'accepte', async () => {
    const { ines, ouvrir, fermer, etat, dire, livre } = await boutique();
    const s = await ouvrir(ines, '1210');
    expect((await fermer(ines, '1210')).ecart).toBe('0.000');
    const [f] = (await etat()).fonds ?? [];
    expect(f).toMatchObject({ montant: '90.000' });
    expect(f).not.toHaveProperty('malTape');
    expect((await dire(s, 'mal-tape')).statut).toBe(403);
    expect((await livre())['471']).toBe(-90000);
  });

  it('tapé trop bas : le gain s\'annule de même ; la caisse encore ouverte, la même réponse remet le fond', async () => {
    const { ines, ouvrir, fermer, dire, mouvement, livre, garde } = await boutique();
    const avant = await livre();
    const s = await ouvrir(ines, '1020');
    expect(await fermer(ines, '1120')).toMatchObject({ ecart: '100.000', fondEcart: '-100.000' });
    expect((await dire(s, 'mal-tape')).statut).toBe(200);
    expect(await livre()).toEqual(avant);
    const s2 = await ouvrir(ines, '1210');
    expect((await dire(s2, 'mal-tape')).corps.mouvements).toMatchObject([{ cle: `fond-${s2}`, contenu: null }]);
    expect(await mouvement(`fond-${s2}`)).toBeUndefined();
    expect(await fermer(ines, '1120')).toMatchObject({ fond: '1120.000', ecart: '0.000', fondCorrige: [{ avant: '1210.000', apres: '1120.000', qui: 'Salma' }] });
    expect(await garde()).toBe('1120.000');
  });

  it('Salma avait laissé « apportés par le gérant » : dit après le Z, l\'apport inventé s\'en va aussi', async () => {
    const { salma, ouvrir, fermer, dire, livre } = await boutique();
    const avant = await livre();
    const s = await ouvrir(salma, '1210', 'apport');
    expect((await fermer(salma, '1120')).ecart).toBe('-90.000');
    expect(await livre()).not.toEqual(avant);
    expect((await dire(s, 'mal-tape')).statut).toBe(200);
    expect(await livre()).toEqual(avant);
  });

  it('pris à l\'autre caisse, ou dans un mois clôturé : rien ne change, et le refus dit quoi faire', async () => {
    const { ent, salma, ines, caissiere, envoyer, ouvrir, fermer, corriger, dire, livre } = await boutique();
    const rania = await caissiere('Rania', 'Comptoir du haut');
    const etage = String((await appeler('POST', `/entreprises/${ent}/caisse/caisses`, salma, { nom: 'Étage' })).corps.id);
    await ouvrir(ines, '1120');
    const s = await ouvrir(rania, '100', 'a_preciser', etage);
    expect((await dire(s, 'compte:k-caisse')).statut).toBe(200);
    expect((await corriger(rania, '50', '4826')).corps.motif).toContain('« Rez-de-chaussée », et son tiroir en dépend');
    // Un rôle qui ne tient pas la caisse ne touche pas à son fond.
    expect((await corriger(await caissiere('Nejla', 'Portable', 'lecture'), '50')).statut).toBe(403);
    await fermer(ines, '1020');
    const s2 = await ouvrir(ines, '1110');
    await fermer(ines, '1020');
    await envoyer([{ collection: '_racine', cle: 'closedUntil', rang: null, revision: null, contenu: aujourdhui }]);
    const avant = await livre();
    expect((await dire(s2, 'mal-tape')).corps.motif).toContain('période clôturée');
    expect(await livre()).toEqual(avant);
  });
});
