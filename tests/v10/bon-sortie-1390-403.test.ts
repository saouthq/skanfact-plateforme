// 1.390.403 — Le bon de sortie d'un véhicule, tenu par le serveur (serveur/v10/bons-sortie.ts) : il naît entier, sous un numéro
// libre ; il ne se modifie pas et ne se supprime pas ; il s'annule une fois, et ses mouvements de stock partent avec lui.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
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
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
type Objet = { collection: string; cle: string; rang: number | null; contenu: Record<string, unknown>; revision: number };
let n = 0;
async function personne(prenom: string) {
  const email = `droits-${prenom}${++n}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: 'Un-bon-mot-de-passe' });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton };
}
const aujourdhui = new Date().toISOString().slice(0, 10);

// Une entreprise avec un peu de tout, et une personne par rôle.
async function entreprise() {
  const proprio = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
  await appeler('POST', '/moi/code', proprio.jeton, { methode: 'application' });
  const membres: Record<string, { jeton: string }> = {};
  for (const role of ['magasinier', 'comptabilite_interne', 'commercial']) {
    const p = await personne(role);
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, proprio.jeton, { email: p.email, roles: [role] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', p.jeton, { jeton: inv });
    // La paie demande le code du téléphone.
    if (role === 'paie') await appeler('POST', '/moi/code', p.jeton, { methode: 'application' });
    membres[role] = p;
  }
  const lire = async (jeton: string, depuis = '') => (await appeler('GET', `/entreprises/${ent}/dossier-v10${depuis}`, jeton)).corps as { objets: Objet[]; droits: { cachees: string[]; lectureSeule: string[]; ecrivables: string[]; tout: boolean; responsable: boolean }; marque: string; profil: string; partiel?: boolean };
  const envoyer = (jeton: string, changements: unknown[]) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements });
  await lire(proprio.jeton);
  expect((await envoyer(proprio.jeton, [
    { collection: 'catalog', cle: 'ciment', rang: 0, revision: null, contenu: { id: 'ciment', label: 'Ciment gris 50 kg', unitPrice: 21 } },
    { collection: 'employees', cle: 'e1', rang: 0, revision: null, contenu: { id: 'e1', name: 'Sami Trabelsi', cin: '01234567' } },
    { collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: { id: 's1', name: 'Ciments de Bizerte' } },
    { collection: '_racine', cle: 'payrollSettings', rang: null, revision: null, contenu: { smig: 528 } },
    { collection: '_racine', cle: 'counters', rang: null, revision: null, contenu: {} },
  ])).statut).toBe(200);
  return { ent, proprio, membres, lire, envoyer };
}

beforeAll(async () => {
  await admin.connect();
  declarerGestesVentes();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesVentes(ctx), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('1.390.403 — un bon de sortie enregistré ne change plus, il s\'annule', () => {
  type Contenu = Record<string, unknown>;
  const mouvement = (id: string, bonId: string, qty: number, depotId: string, plus: Contenu = {}) => ({ id, itemId: 'ciment', qty, date: aujourdhui, source: 'transfert', transfertId: `${bonId}-0`, depotId, bonId, ...plus });
  const bon = (id: string, number: string, plus: Contenu = {}): Contenu => ({ id, number, date: aujourdhui, de: 'principal', vers: 'cam', deNom: 'Dépôt principal', versNom: 'Camion 1', plaque: '123 TU 4567', chauffeur: '', note: '',
    status: 'validé', createdAt: 1000, transferts: [`${id}-0`], lines: [{ itemId: 'ciment', code: '', label: 'Ciment gris 50 kg', unit: 'sac', qty: { '~n': '12.5' } }], ...plus });
  const poser = (collection: string, contenu: Contenu, revision: number | null = null) => ({ collection, cle: String(contenu.id), rang: 0, revision, contenu });
  const charger = (id: string, number: string, plus: Contenu = {}) => [poser('bonsSortie', bon(id, number, plus)),
    poser('stockAdjustments', mouvement(`${id}-s`, id, 0, 'principal', { qty: { '~n': '-12.5' } })), poser('stockAdjustments', mouvement(`${id}-e`, id, 0, 'cam', { qty: { '~n': '12.5' } }))];
  const motif = (r: Reponse) => String(r.corps.motif);
  const an = aujourdhui.slice(0, 4);

  it('le magasinier charge le camion et prend le numéro ; le commercial, non ; le même numéro ne sert pas deux fois', async () => {
    const e = await entreprise(), mag = e.membres.magasinier?.jeton ?? '', com = e.membres.commercial?.jeton ?? '';
    const compteurs = (await e.lire(mag)).objets.find((o) => o.collection === '_racine' && o.cle === 'counters');
    const r = await e.envoyer(mag, [...charger('b1', `BS-${an}-001`), { collection: '_racine', cle: 'counters', rang: null, revision: compteurs?.revision ?? null, contenu: { ...compteurs?.contenu, [`BS-${an}`]: 1 } }]);
    expect(r.statut, motif(r)).toBe(200);
    expect((await e.envoyer(com, charger('b9', `BS-${an}-009`))).statut).toBe(403);
    const pris = await e.envoyer(mag, charger('b2', `BS-${an}-001`));
    expect(pris.statut).toBe(403);
    expect(motif(pris)).toContain(`Le numéro BS-${an}-001 est déjà pris`);
    expect((await e.envoyer(mag, [...charger('b3', `BS-${an}-003`), ...charger('b4', `BS-${an}-003`)])).statut).toBe(403);
    expect((await e.envoyer(mag, charger('b2', `BS-${an}-002`))).statut).toBe(200);
  });

  it('un bon naît entier : numéro, plaque, et les quantités qui partent vraiment', async () => {
    const e = await entreprise(), mag = e.membres.magasinier?.jeton ?? '';
    for (const plus of [{ number: 'BS-1' }, { plaque: '  ' }, { lines: [] }, { date: '2026-13-01' }, { status: 'brouillon' }]) {
      const r = await e.envoyer(mag, charger('b1', `BS-${an}-001`, plus));
      expect([r.statut, motif(r)], JSON.stringify(plus)).toEqual([403, expect.stringMatching(/^Un bon de sortie porte un numéro/)]);
    }
    const lignes = [{ itemId: 'ciment', label: 'Ciment', qty: 10 }];
    // Le papier dirait 10 quand 12,5 partent ; un bon sans mouvement ; un mouvement qui part d'un autre dépôt que le bon.
    for (const envoi of [charger('b1', `BS-${an}-001`, { lines: lignes }), [poser('bonsSortie', bon('b1', `BS-${an}-001`))], charger('b1', `BS-${an}-001`, { de: 'sfax' })]) {
      const r = await e.envoyer(mag, envoi);
      expect([r.statut, motif(r)]).toEqual([403, expect.stringMatching(/ne dit pas la même chose que le stock/)]);
    }
    // Un mouvement qui se réclame d'un bon absent ; la liste entière écrite d'un bloc.
    expect(motif(await e.envoyer(mag, charger('b1', `BS-${an}-001`).slice(1)))).toMatch(/vient du bon de sortie/);
    expect((await e.envoyer(mag, [{ collection: '_racine', cle: 'bonsSortie', rang: null, revision: null, contenu: [bon('b1', `BS-${an}-001`)] }])).statut).toBe(403);
    // Fait puis annulé sans réseau : il arrive déjà annulé, sans mouvement, et son numéro compte.
    expect((await e.envoyer(mag, [poser('bonsSortie', bon('b1', `BS-${an}-001`, { status: 'annulé', annuleLe: aujourdhui }))])).statut).toBe(200);
    expect((await e.lire(mag)).objets.filter((o) => ['bonsSortie', 'stockAdjustments'].includes(o.collection)).map((o) => o.cle)).toEqual(['b1']);
  });

  it('enregistré, il ne se modifie ni ne se supprime, ses mouvements non plus ; il s\'annule une fois, avec tous ses mouvements', async () => {
    const e = await entreprise(), mag = e.membres.magasinier?.jeton ?? '', proprio = e.proprio.jeton;
    expect((await e.envoyer(mag, charger('b1', `BS-${an}-001`))).statut).toBe(200);
    const lu = async (collection: string, cle: string) => (await e.lire(mag)).objets.find((o) => o.collection === collection && o.cle === cle) as Objet;
    const b = await lu('bonsSortie', 'b1'), s = await lu('stockAdjustments', 'b1-s'), en = await lu('stockAdjustments', 'b1-e');
    const retirer = (o: Objet) => ({ collection: o.collection, cle: o.cle, rang: null, revision: o.revision, contenu: null });
    const devenir = (o: Objet, plus: Contenu) => ({ collection: o.collection, cle: o.cle, rang: 0, revision: o.revision, contenu: { ...o.contenu, ...plus } });
    const refuse = async (envoi: unknown[], dit: RegExp) => { const r = await e.envoyer(proprio, envoi); expect([r.statut, motif(r)]).toEqual([403, expect.stringMatching(dit)]); };
    // Pour tous, propriétaire compris.
    await refuse([devenir(b, { plaque: '999 TU 1' })], /il ne se modifie plus/);
    await refuse([devenir(b, { status: 'annulé', plaque: '999 TU 1' }), retirer(s), retirer(en)], /il ne se modifie plus/);
    await refuse([retirer(b)], /ne se supprime pas/);
    await refuse([devenir(b, { status: 'annulé', annuleLe: aujourdhui })], /n'a pas été retirée/);
    await refuse([devenir(b, { status: 'annulé', annuleLe: aujourdhui }), retirer(s)], /n'a pas été retirée/);
    await refuse([retirer(s), retirer(en)], new RegExp(`vient du bon de sortie BS-${an}-001`));
    await refuse([devenir(s, { qty: -3 }), devenir(en, { qty: 3 })], /vient du bon de sortie/);
    await refuse([devenir(s, { bonId: '' }), devenir(en, { bonId: '' })], /vient du bon de sortie/);
    await refuse([poser('stockAdjustments', mouvement('x-s', 'b1', -1, 'principal')), poser('stockAdjustments', mouvement('x-e', 'b1', 1, 'cam'))], /vient du bon de sortie/);
    // Changé de place dans la liste, ou le même nombre écrit autrement : rien n'a changé.
    expect((await e.envoyer(mag, [{ ...devenir(b, {}), rang: 3 }])).statut).toBe(200);
    const annulation = [devenir({ ...b, revision: (await lu('bonsSortie', 'b1')).revision }, { status: 'annulé', annuleLe: aujourdhui }), retirer(s), retirer(en)];
    const fait = await e.envoyer(mag, annulation);
    expect(fait.statut, motif(fait)).toBe(200);
    const apres = await lu('bonsSortie', 'b1');
    expect(apres.contenu).toMatchObject({ status: 'annulé', number: `BS-${an}-001` });
    await refuse([devenir(apres, { status: 'validé' }), ...charger('b1', `BS-${an}-001`).slice(1)], /il ne se modifie plus/);
    expect((await e.lire(mag)).objets.filter((o) => o.collection === 'stockAdjustments')).toEqual([]);
  });
});
