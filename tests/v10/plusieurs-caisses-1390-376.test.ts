// Plusieurs caisses dans une entreprise (1.390.376 ; docs/caisse.md, « Plusieurs caisses »). Ce que le serveur garantit : deux
// comptoirs encaissent en même temps, chacun avec sa série de tickets, son tiroir et son Z ; l'argent de l'un ne se compte
// jamais chez l'autre ; et avec une seule caisse, rien n'a changé.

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
  const email = `multi-${prenom}${++n}-${Date.now()}@exemple.tn`;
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

// La boutique : Nadia la patronne, deux caissiers, deux comptoirs.
async function boutique() {
  const nadia = await personne('Nadia', 'Bureau');
  const ent = String((await appeler('POST', '/entreprises', nadia.jeton, { raisonSociale: 'Boutique Essai' })).corps.id);
  await appeler('POST', '/moi/code', nadia.jeton, { methode: 'application' });
  const caisses = `/entreprises/${ent}/caisse/caisses`;
  // Sans compte de caisse, la première caisse n'a pas de tiroir : la deuxième attend.
  expect((await appeler('POST', caisses, nadia.jeton, { nom: 'Terrasse' })).corps.motif).toContain('première caisse');
  expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [
    { collection: 'accounts', cle: 'k-caisse', rang: 0, revision: null, contenu: { id: 'k-caisse', name: 'Caisse', kind: 'caisse', opening: 0, openingDate: aujourdhui } },
    { collection: 'accounts', cle: 'k-biat', rang: 1, revision: null, contenu: { id: 'k-biat', name: 'BIAT', kind: 'banque', opening: 0, openingDate: aujourdhui, isDefault: true } },
  ] })).statut).toBe(200);
  const caissier = async (prenom: string, poste: string) => {
    const p = await personne(prenom, poste);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, nadia.jeton, { email: p.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv })).statut).toBe(200);
    return p;
  };
  const sami = await caissier('Sami', 'Comptoir'), mouna = await caissier('Mouna', 'Tablette');
  const etat = async (jeton: string) => (await appeler('GET', `/entreprises/${ent}/caisse`, jeton)).corps as { session: { id: string; ici: boolean } | null; caisses: { id: string; nom: string; compte: string; session: unknown }[]; numerotation: { serie: { prefixe: string } } | null };
  const ouvrir = (jeton: string, fond: string, caisse?: string) => appeler('POST', `/entreprises/${ent}/caisse/ouvrir`, jeton, { fond, ...(caisse ? { caisse } : {}) });
  const fermer = async (jeton: string, compte: string, session?: string) => (await appeler('POST', `/entreprises/${ent}/caisse/fermer`, jeton, { compte, ...(session ? { session } : {}) })).corps;
  // L'écran envoie toujours le premier compte de caisse : c'est le serveur qui met les espèces dans le bon tiroir.
  const vendre = (jeton: string, id: string, prix: number) => appeler('POST', `/entreprises/${ent}/dossier-v10/ticket`, jeton, { rang: 0, netAPayer: `${prix}.000`, document: {
    id, type: 'facture', ticket: true, number: '', date: aujourdhui, dueDate: aujourdhui, clientId: '', subject: '', reference: '',
    lines: [{ itemId: '', label: 'Article', unit: '', qty: 1, unitPrice: prix, vatRate: 0 }], discountRate: 0, applyStamp: false, stampFee: 0, status: 'envoyée', notes: '', withholdingRate: 0,
    lang: 'fr', currency: 'DT', exchangeRate: '', createdAt: 1, issuedTs: Date.now(), caisse: { mode: 'especes', recu: null, rendu: null },
    payments: [{ id: `p-${id}`, date: aujourdhui, amount: prix, method: 'especes', accountId: 'k-caisse', reference: '', note: '' }] } });
  const comptesDe = (r: Reponse) => (r.corps.contenu as { payments: { accountId: string }[] }).payments.map((p) => p.accountId);
  return { nadia, sami, mouna, ent, caisses, etat, ouvrir, fermer, vendre, comptesDe };
}

describe('plusieurs caisses, au serveur', () => {
  it('deux caisses ouvertes en même temps : chacune sa série, son tiroir et son Z', async () => {
    const { nadia, sami, mouna, ent, caisses, etat, ouvrir, fermer, vendre, comptesDe } = await boutique();
    // Une seule caisse : tenue par Sami, elle est « ailleurs » pour Mouna, comme avant.
    expect((await ouvrir(sami.jeton, '20')).statut).toBe(200);
    expect((await etat(mouna.jeton)).session).toMatchObject({ ici: false });
    expect((await ouvrir(mouna.jeton, '10')).corps.motif).toContain('Comptoir');

    // Un caissier n'ajoute pas une caisse ; Nadia, si. Son compte rejoint la Trésorerie.
    expect((await appeler('POST', caisses, sami.jeton, { nom: 'Terrasse' })).statut).toBe(403);
    const t = await appeler('POST', caisses, nadia.jeton, { nom: 'Terrasse' });
    expect(t.corps).toMatchObject({ compte: { contenu: { name: 'Terrasse', kind: 'caisse' } } });
    const compteTerrasse = (t.corps.compte as { cle: string }).cle;
    expect((await appeler('POST', caisses, nadia.jeton, { nom: 'terrasse' })).corps.motif).toContain('déjà');

    // La Terrasse est libre : rien d'ouvert chez Mouna, qui l'ouvre. La sienne, pas celle de Sami.
    const e = await etat(mouna.jeton);
    expect(e.session).toBeNull();
    expect(e.caisses.map((k) => [k.nom, k.compte, Boolean(k.session)])).toEqual([['Caisse', 'k-caisse', true], ['Terrasse', compteTerrasse, false]]);
    expect((await ouvrir(mouna.jeton, '10', e.caisses[0]?.id)).corps.motif).toContain('Comptoir');
    expect((await ouvrir(mouna.jeton, '10', e.caisses[1]?.id)).statut).toBe(200);
    expect((await etat(mouna.jeton)).numerotation?.serie.prefixe).toBe('TIC2');

    const a = await vendre(sami.jeton, 'a', 30), b = await vendre(mouna.jeton, 'b', 7);
    expect([a.corps.numero, b.corps.numero]).toEqual([`TIC-${aujourdhui.slice(0, 4)}-001`, `TIC2-${aujourdhui.slice(0, 4)}-001`]);
    expect([comptesDe(a), comptesDe(b)]).toEqual([['k-caisse'], [compteTerrasse]]);
    // 5 DT mis dans le tiroir de la Terrasse : le Z de Sami ne les compte pas.
    expect((await appeler('POST', `/entreprises/${ent}/caisse/tiroir`, mouna.jeton, { id: randomUUID(), nature: 'apport', montant: '5' })).statut).toBe(200);
    expect((await fermer(sami.jeton, '50')).z).toMatchObject({ caisse: 'Caisse', nombre: 1, attendu: '50.000', ecart: '0.000' });

    // La tablette de Mouna est perdue : Nadia ferme SA session d'ici, bien que la première caisse soit libre. Il manque 2 DT.
    const session = (await etat(nadia.jeton)).caisses.find((k) => k.nom === 'Terrasse')?.session as { id: string };
    const z = await fermer(nadia.jeton, '20', session.id);
    expect(z.z).toMatchObject({ caisse: 'Terrasse', nombre: 1, attendu: '22.000', ecart: '-2.000' });
    expect((z.mouvement as { contenu: { accountId: string } }).contenu.accountId).toBe(compteTerrasse);
    // (1.390.386, S18) L'état des caisses dit ce que chaque dernier Z attendait, à qui lit ce Z : Nadia les deux, Sami le sien.
    const attendus = async (jeton: string) => (await etat(jeton)).caisses.map((k) => (k as unknown as { dernierZ: { compte: string; attendu?: string } }).dernierZ).map((d) => [d.compte, d.attendu ?? null]);
    expect(await attendus(nadia.jeton)).toEqual([['50.000', '50.000'], ['20.000', '22.000']]);
    expect(await attendus(sami.jeton)).toEqual([['50.000', '50.000'], ['20.000', null]]);
    // (1.390.390) Le dernier Z de l'entreprise, au pied de la même réponse, suit la même règle : Sami n'y lit que le compté de Mouna ;
    // Mouna, qui avait ouvert cette session, et Nadia y lisent tout.
    const dernier = async (jeton: string) => (await etat(jeton) as unknown as { dernierZ: Record<string, unknown> }).dernierZ;
    expect(Object.keys(await dernier(sami.jeton)).sort()).toEqual(['compte', 'fermeeLe']);
    expect(await dernier(sami.jeton)).toMatchObject({ compte: '20.000' });
    for (const x of [nadia.jeton, mouna.jeton]) expect(await dernier(x)).toMatchObject({ compte: '20.000', attendu: '22.000', ecart: '-2.000', caisse: 'Terrasse' });
  });

  it('deux caisses ouvertes : l\'avance d\'un salarié prise dans le tiroir de la Terrasse ne sort que de son Z', async () => {
    const { nadia, sami, mouna, ent, caisses, ouvrir, fermer } = await boutique();
    expect((await ouvrir(sami.jeton, '20')).statut).toBe(200);
    const t = (await appeler('POST', caisses, nadia.jeton, { nom: 'Terrasse' })).corps as { id: string; compte: { cle: string } };
    expect((await ouvrir(mouna.jeton, '30', t.id)).statut).toBe(200);
    expect((await appeler('POST', `/entreprises/${ent}/dossier-v10`, nadia.jeton, { changements: [
      { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Karim Essai', grossSalary: 900, contract: 'cdi', hireDate: '2025-01-01', headOfFamily: false, children: 0, method: 'especes' } },
      { collection: 'advances', cle: 'a1', rang: 1, revision: null, contenu: { id: 'a1', employeeId: 'e1', date: aujourdhui, amount: 12, monthly: 10, accountId: t.compte.cle, method: 'especes' } },
    ] })).statut).toBe(200);
    expect((await fermer(sami.jeton, '20')).z).toMatchObject({ caisse: 'Caisse', sorties: '0.000', attendu: '20.000', ecart: '0.000' });
    expect((await fermer(mouna.jeton, '18')).z).toMatchObject({ caisse: 'Terrasse', sorties: '12.000', attendu: '18.000', ecart: '0.000' });
  });

  it('une caisse se renomme et se retire : jamais ouverte, jamais la dernière ; une facture ne prend pas sa série', async () => {
    const { nadia, sami, caisses, etat, ouvrir, fermer, vendre } = await boutique();
    const id = String((await appeler('POST', caisses, nadia.jeton, { nom: 'Étage' })).corps.id);
    expect((await ouvrir(sami.jeton, '0', id)).statut).toBe(200);
    expect((await appeler('PUT', `${caisses}/${id}`, nadia.jeton, { retirer: true })).corps.motif).toContain('ferme-la d\'abord');
    expect((await vendre(sami.jeton, 'a', 3)).corps.numero).toMatch(/^TIC2-/);
    await fermer(sami.jeton, '3');
    expect((await appeler('PUT', `${caisses}/${id}`, nadia.jeton, { nom: 'Premier étage', retirer: true })).statut).toBe(200);
    const reste = (await etat(nadia.jeton)).caisses;
    expect(reste.map((k) => k.nom)).toEqual(['Caisse']);
    expect((await appeler('PUT', `${caisses}/${reste[0]?.id}`, nadia.jeton, { retirer: true })).corps.motif).toContain('seule caisse');
    // La suivante ne reprend pas la série de la caisse retirée.
    expect((await appeler('POST', caisses, nadia.jeton, { nom: 'Cour' })).statut).toBe(200);
    expect(((await appeler('GET', caisses, nadia.jeton)).corps.caisses as { prefixe: string }[]).map((k) => k.prefixe)).toEqual(['TIC', 'TIC3']);
  });
});
