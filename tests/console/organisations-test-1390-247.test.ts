// 1.390.247 — Ranger la console de production (demande de Skander, 14/12/2026). Le premier rangement (0225) laissait
// deux sortes d'essais dans les listes : les essais qui avaient émis une facture (« test vide ») et les cabinets de test.
// (0256) La direction range un essai qui a émis quand elle confirme que c'étaient des essais (jamais une entreprise qui a
// reçu une facture d'abonnement), et un cabinet de test dont aucun dossier n'est resté dans la liste.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { toutesLesPages } from '../toutes-les-pages.ts';

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
}
const totp = (secret: string) => codeTotp(depuisBase32(secret), Date.now());
const appareil = { nom: 'Bureau', type: 'navigateur' };
let k = 0;
const adresse = (qui: string) => `range-test-${qui}${++k}-${Date.now() % 100000}@exemple.tn`;
type Personne = { email: string; nom: string; id: string; secret: string; console: string };
async function membre(qui: string, role: 'direction' | 'support' | 'technique'): Promise<Personne> {
  const email = adresse(qui);
  const nom = `Range ${qui} ${k}`;
  await appeler('POST', '/inscription', undefined, { email, nom, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  const q = await quiEst(ctx, jeton);
  if (!q) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, q, 'application');
  await ajouterALEquipe(admin, email, role, 'mise en place des essais');
  return { email, nom, id: q.utilisateur, secret: secret ?? '', console: await entrer(email, secret ?? '') };
}
async function entrer(email: string, secret: string) {
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse: MDP, appareil });
  if (r.corps.etat !== 'code') throw new Error(`un défi de code attendu, pas ${String(r.corps.etat)}`);
  return String((await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: totp(secret) })).corps.jeton);
}

// Une personne de l'application (pas de l'équipe) : la propriétaire d'un essai, l'associée d'un cabinet de test.
async function client(qui: string) {
  const email = adresse(qui);
  await appeler('POST', '/inscription', undefined, { email, nom: `Range ${qui} ${k}`, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil })).corps.jeton);
  const q = await quiEst(ctx, jeton);
  if (!q) throw new Error('session attendue');
  return { jeton, id: q.utilisateur };
}
const ranger = (jeton: string, sorte: 'entreprises' | 'cabinets', id: string, corps: Record<string, unknown>) => appeler('POST', `/console/${sorte}/${id}/test`, jeton, corps);
async function emettre(ent: string, qui: string) {
  await admin.query('begin');
  await admin.query('set local session_replication_role = replica');
  await admin.query(`insert into ventes.piece (entreprise, type, statut, tiers, date_piece, emise_le, numero, numero_texte, copie, empreinte, net_a_payer, cree_par)
    values ($1, 'facture', 'emise', gen_random_uuid(), current_date, now(), 1, 'FAC-1', '{}'::jsonb, repeat('a', 64), 1180, $2)`, [ent, qui]);
  await admin.query('commit');
}
const ids = async (jeton: string, chemin: string) => (await toutesLesPages<{ id: string }>((c) => appeler('GET', c, jeton), chemin)).map((l) => l.id);

let direction: Personne;
let support: Personne;
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCabinet(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  direction = await membre('dir', 'direction');
  support = await membre('sup', 'support');
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('1.390.247 — les essais qui ont émis et les cabinets de test', () => {
  it('un essai qui a émis : refusé sans confirmation, rangé avec ; le journal garde ses pièces ; une facture d\'abonnement, jamais', async () => {
    const p = await client('proprio');
    const ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `Essai qui a émis ${k}` })).corps.id);
    const editeur = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `Éditeur d'essai ${k}` })).corps.id);
    await emettre(ent, p.id);
    const sans = await ranger(direction.console, 'entreprises', ent, { motif: 'compte créé pour essayer la plateforme' });
    expect(sans.statut).toBe(403);
    expect(String(sans.corps.motif)).toMatch(/confirme que c'étaient des essais/);
    // Le support ne range rien, même en confirmant.
    expect((await ranger(support.console, 'entreprises', ent, { motif: 'compte créé pour essayer', memeEmise: true })).statut).toBe(403);
    expect((await ranger(direction.console, 'entreprises', ent, { motif: 'compte créé pour essayer la plateforme', memeEmise: true })).statut).toBe(200);
    expect(await ids(direction.console, '/console/entreprises?frais=1')).not.toContain(ent);
    const j = (await admin.query(`select apres from plateforme.geste_console where entreprise = $1 and geste = 'clients.test_classee'`, [ent])).rows;
    expect(j.map((r) => r.apres)).toEqual([expect.objectContaining({ piecesEmises: 1, reglements: 0 })]);
    // Remise, puis une facture d'abonnement : même confirmée, elle reste dans la liste.
    expect((await ranger(direction.console, 'entreprises', ent, { motif: 'finalement un vrai client', remettre: true })).statut).toBe(200);
    await admin.query('begin');
    await admin.query('set local session_replication_role = replica');
    await admin.query(`insert into plateforme.facture_abonnement (entreprise, editeur, piece_v10, client_v10, offre, periodicite, debut, fin, montant_ht, prepare_par)
      values ($1, $2, 'p-1390-247', 'c-1390-247', 'essentiel', 'mensuel', current_date, current_date + 30, 49000, $3)`, [ent, editeur, p.id]);
    await admin.query('commit');
    const abo = await ranger(direction.console, 'entreprises', ent, { motif: 'compte créé pour essayer la plateforme', memeEmise: true });
    expect(abo.statut).toBe(403);
    expect(String(abo.corps.motif)).toMatch(/facture d'abonnement/);
  });

  // 1.390.258 (Skander, 14/12/2026 : « test vide » rangé restait dans Abonnements). Une organisation de test sort de
  // TOUTES les listes ; sa fiche se lit encore, c'est de là qu'on la remet.
  it('1.390.258 : une organisation de test sort aussi des abonnements ; remise, elle y revient', async () => {
    const p = await client('abo');
    const ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `Essai aux abonnements ${k}` })).corps.id);
    const vues = ['avenir', 'essai', 'actif', 'en_retard', 'lecture_seule', 'hors'];
    const partout = async () => {
      const lus: string[] = [];
      for (const v of vues) lus.push(...(await toutesLesPages<{ entreprise: { id: string } }>((c) => appeler('GET', c, direction.console), `/console/abonnements?vue=${v}`)).map((l) => l.entreprise.id));
      return lus;
    };
    expect(await partout()).toContain(ent);
    expect((await ranger(direction.console, 'entreprises', ent, { motif: 'compte créé pour essayer la plateforme' })).statut).toBe(200);
    expect(await partout()).not.toContain(ent);
    expect((await appeler('GET', `/console/entreprises/${ent}`, direction.console)).statut).toBe(200);
    expect((await ranger(direction.console, 'entreprises', ent, { motif: 'finalement un vrai client', remettre: true })).statut).toBe(200);
    expect(await partout()).toContain(ent);
  });

  it('un cabinet de test : refusé tant qu\'un dossier est dans la liste et que rien ne le confirme ; rangé, il sort des deux listes ; la liste à part le nomme et le remet', async () => {
    const jA = (await client('associe')).jeton;
    const cab = String((await appeler('POST', '/cabinets', jA, { nom: `Cabinet d'essai ${k}` })).corps.id);
    expect((await appeler('POST', `/cabinets/${cab}/dossiers`, jA, { raisonSociale: `Dossier d'essai ${k}` })).statut).toBeLessThan(300);
    const ent = (await admin.query('select id from socle.entreprise where tenue_par = $1', [cab])).rows[0].id as string;
    expect(await ids(direction.console, '/console/cabinets')).toContain(cab);
    const refus = await ranger(direction.console, 'cabinets', cab, { motif: 'cabinet créé pour essayer' });
    expect(refus.statut).toBe(403);
    expect(String(refus.corps.motif)).toMatch(/^ce cabinet tient un dossier encore dans la liste : confirme que ce sont aussi des essais/i);
    expect((await ranger(direction.console, 'entreprises', ent, { motif: 'dossier créé pour essayer' })).statut).toBe(200);
    expect((await ranger(support.console, 'cabinets', cab, { motif: 'cabinet créé pour essayer' })).statut).toBe(403);
    expect((await ranger(direction.console, 'cabinets', cab, { motif: 'cabinet créé pour essayer' })).statut).toBe(200);
    expect(await ids(direction.console, '/console/cabinets')).not.toContain(cab);
    expect(await ids(direction.console, '/console/entreprises?frais=1')).not.toContain(cab);
    // Sa fiche reste lisible.
    expect((await appeler('GET', `/console/cabinets/${cab}`, direction.console)).statut).toBe(200);
    const liste = (await appeler('GET', '/console/organisations-test', direction.console)).corps.organisations as { id: string; sorte: string }[];
    expect(liste.find((o) => o.id === cab)?.sorte).toBe('cabinet');
    expect(liste.find((o) => o.id === ent)?.sorte).toBe('entreprise');
    expect((await ranger(direction.console, 'cabinets', cab, { motif: 'finalement un vrai cabinet', remettre: true })).statut).toBe(200);
    expect(await ids(direction.console, '/console/cabinets')).toContain(cab);
    const j = (await admin.query(`select geste from plateforme.geste_console where cabinet = $1 order by le, id`, [cab])).rows.map((r) => r.geste);
    expect(j).toEqual(['clients.test_classee', 'clients.test_remise']);
  });
});
