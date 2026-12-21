// Le téléphone perdu, et ses codes de secours avec (1.390.350 ; proposition A ; migration 0271, serveur/telephone-perdu.ts).
// Leïla a mis le code de son téléphone ; elle perd le téléphone et la feuille de ses codes de secours. Depuis l'écran du
// code (son mot de passe est prouvé par le défi), un lien part à son adresse ; elle le confirme : 48 heures courent, et
// elle comme Hela, la gérante de son entreprise, reçoivent « Si ce n'est pas toi, arrête la demande ». Le délai passé, le
// code tombe : la connexion revient au code par e-mail. Sami, lui, n'a rien demandé : Hela arrête la demande faite en son
// nom, et son code reste. Chaque pas se trace ; rien ne se fait sans relais d'e-mails.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import type { Courriel } from '../../serveur/courriel.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { executerRetraitsCode } from '../../serveur/telephone-perdu.ts';
import { motif, rendre } from '../../textes/index.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
let horloge = new Date('2026-12-21T08:00:00Z');
const partis: Courriel[] = [];
const base = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), maintenant: () => horloge, sms: { envoyer: async () => {} } };
const ctx: Contexte = { ...base, courriel: { envoi: { envoyer: async (c) => { partis.push(c); } }, adresse: () => 'https://app.exemple.tn' } };
const sansCourriel: Contexte = { ...base };
let app: FastifyInstance;
let appSans: FastifyInstance;
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, routesSocle(ctx)); await app.ready();
  appSans = creerApp(sansCourriel, routesSocle(sansCourriel)); await appSans.ready();
});
afterAll(async () => { await app.close(); await appSans.close(); await pool.end(); await admin.end(); });

const PHRASE = 'Une-phrase-de-test-du-telephone-perdu-2026';
const appeler = async (url: string, corps?: unknown, jeton?: string, a = app) => {
  const r = await a.inject({ method: 'POST', url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {},
    ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
};
const dire = (cle: string) => rendre(motif(cle), 'fr');
let n = 0;
// Un compte neuf, son adresse vérifiée par le code reçu par e-mail ; `avecCode` : le code d'une application en plus.
async function personne(nom: string, avecCode: boolean) {
  const email = `perdu-${++n}-${Date.now()}@exemple.tn`;
  expect((await appeler('/inscription', { email, nom, motDePasse: PHRASE })).statut).toBe(201);
  const c = await appeler('/connexion', { email, motDePasse: PHRASE, appareil: { nom: 'Poste', type: 'navigateur' } });
  const code = /\n\n(\d{6})\n\n/.exec(partis.filter((m) => m.a === email).at(-1)?.texte ?? '')?.[1] ?? '';
  const ok = await appeler('/connexion/code', { defi: c.corps.defi, code });
  expect(ok.corps.etat).toBe('connecte');
  if (avecCode) expect((await appeler('/moi/code', { methode: 'application' }, String(ok.corps.jeton))).statut).toBe(200);
  const id = (await admin.query('select id from socle.utilisateur where email = $1', [email])).rows[0].id as string;
  return { email, id };
}
// Une connexion depuis un appareil inconnu : le défi de l'écran du code.
const defiDe = async (email: string) => {
  const c = await appeler('/connexion', { email, motDePasse: PHRASE, appareil: { nom: 'Téléphone neuf', type: 'telephone' } });
  return c.corps as { etat: string; methode: string; defi: string };
};
const lien = (email: string, param: string) => {
  const m = partis.filter((c) => c.a === email).at(-1);
  return m ? new RegExp(`\\?${param}=([A-Za-z0-9_-]+)`).exec(m.texte)?.[1] ?? null : null;
};
const methode = async (id: string) => (await admin.query('select code_methode from socle.utilisateur where id = $1', [id])).rows[0].code_methode as string | null;
const secours = async (id: string) => Number((await admin.query('select count(*) n from socle.code_secours where utilisateur = $1', [id])).rows[0].n);
const traces = async (id: string) => (await admin.query(`select geste from socle.audit where objet_id = $1 and geste like 'compte.code.perdu.%' order by id`, [id])).rows.map((r) => r.geste as string);

let leila: { email: string; id: string };
let sami: { email: string; id: string };
let hela: { email: string; id: string };
beforeAll(async () => {
  leila = await personne('Leïla Mansour', true);
  sami = await personne('Sami Gharbi', true);
  hela = await personne('Hela Ben Salah', false);
  const org = (await admin.query(`insert into socle.organisation (type, nom) values ('independant', 'Atelier Ben Salah') returning id`)).rows[0].id;
  const ent = (await admin.query(`insert into socle.entreprise (organisation, raison_sociale) values ($1, 'Atelier Ben Salah') returning id`, [org])).rows[0].id;
  await admin.query(`insert into socle.membre (utilisateur, entreprise, roles) values ($1, $4, '{proprietaire}'), ($2, $4, '{commercial}'), ($3, $4, '{caissier}')`, [hela.id, leila.id, sami.id, ent]);
}, 120_000);

describe('le téléphone perdu, et ses codes de secours avec (1.390.350)', () => {
  it('sans relais d\'e-mails, la demande se refuse en le disant', async () => {
    const d = await defiDe(leila.email);
    expect(d.methode).toBe('application');
    expect(await appeler('/connexion/code/perdu', { defi: d.defi }, undefined, appSans)).toEqual({ statut: 409, corps: { motif: dire('connexion.oubli_indisponible') } });
  });

  it('le lien part à l\'adresse du compte, seulement ; la même réponse pour un défi inconnu, et une demande à la fois', async () => {
    const avant = partis.length;
    expect(await appeler('/connexion/code/perdu', { defi: '01900000-0000-7000-8000-000000000000' })).toEqual({ statut: 202, corps: { ok: true } });
    expect(partis.length).toBe(avant);
    const d = await defiDe(leila.email);
    expect(await appeler('/connexion/code/perdu', { defi: d.defi })).toEqual({ statut: 202, corps: { ok: true } });
    expect(partis.length).toBe(avant + 1);
    expect(partis.at(-1)?.a).toBe(leila.email);
    expect(lien(leila.email, 'code-perdu')).not.toBeNull();
    // Une demande en cours : la suivante ne renvoie rien.
    expect(await appeler('/connexion/code/perdu', { defi: d.defi })).toEqual({ statut: 202, corps: { ok: true } });
    expect(partis.length).toBe(avant + 1);
  });

  it('confirmée, 48 heures courent : Leïla et sa gérante sont prévenues ; le délai passé, le code et les codes de secours tombent', async () => {
    const jeton = lien(leila.email, 'code-perdu') as string;
    expect(await appeler('/connexion/code/perdu/confirmer', { jeton: 'x'.repeat(43) })).toEqual({ statut: 409, corps: { motif: dire('perdu.lien_perime') } });
    const avant = partis.length;
    const c = await appeler('/connexion/code/perdu/confirmer', { jeton });
    expect(c).toEqual({ statut: 200, corps: { ok: true, effet: new Date(horloge.getTime() + 48 * 3_600_000).toISOString(), heures: 48 } });
    const nouveaux = partis.slice(avant);
    expect(nouveaux.map((m) => m.a).sort()).toEqual([hela.email, leila.email].sort());
    expect(nouveaux.find((m) => m.a === hela.email)?.objet).toBe('Leïla Mansour a demandé à retirer le code de son compte SkanFact');
    expect(nouveaux.find((m) => m.a === leila.email)?.texte).toContain('le 23/12/2026 à 09:00');
    expect(lien(hela.email, 'code-garde')).toBe(lien(leila.email, 'code-garde'));
    // Le lien sert une fois.
    expect((await appeler('/connexion/code/perdu/confirmer', { jeton })).statut).toBe(409);

    horloge = new Date(horloge.getTime() + 47 * 3_600_000);
    expect(await executerRetraitsCode(ctx)).toBe(0);
    expect(await methode(leila.id)).toBe('application');
    expect((await defiDe(leila.email)).methode).toBe('application');

    horloge = new Date(horloge.getTime() + 3_600_000 + 60_000);
    expect(await secours(leila.id)).toBeGreaterThan(0);
    expect(await executerRetraitsCode(ctx)).toBe(1);
    expect(partis.at(-1)).toMatchObject({ a: leila.email, objet: 'Le code de ton téléphone est retiré de ton compte SkanFact' });
    expect([await methode(leila.id), await secours(leila.id)]).toEqual([null, 0]);
    expect((await defiDe(leila.email)).methode).toBe('courriel');
    expect(await executerRetraitsCode(ctx)).toBe(0);
    expect(await traces(leila.id)).toEqual(['compte.code.perdu.demander', 'compte.code.perdu.confirmer', 'compte.code.perdu.retirer']);
    // Le lien « arrêter » ne sert plus à rien une fois le code retiré.
    expect(await appeler('/connexion/code/perdu/annuler', { jeton: lien(hela.email, 'code-garde') as string })).toEqual({ statut: 409, corps: { motif: dire('perdu.annulation_perimee') } });
  });

  it('Sami n\'a rien demandé : la gérante arrête la demande faite en son nom, et son code reste', async () => {
    const d = await defiDe(sami.email);
    await appeler('/connexion/code/perdu', { defi: d.defi });
    expect((await appeler('/connexion/code/perdu/confirmer', { jeton: lien(sami.email, 'code-perdu') as string })).statut).toBe(200);
    const arreter = lien(hela.email, 'code-garde') as string;
    expect(await appeler('/connexion/code/perdu/annuler', { jeton: arreter })).toEqual({ statut: 200, corps: { ok: true } });
    expect(partis.at(-1)).toMatchObject({ a: sami.email, objet: 'La demande de retrait de ton code SkanFact est arrêtée' });
    expect((await appeler('/connexion/code/perdu/annuler', { jeton: arreter })).statut).toBe(409);
    horloge = new Date(horloge.getTime() + 49 * 3_600_000);
    expect(await executerRetraitsCode(ctx)).toBe(0);
    expect(await methode(sami.id)).toBe('application');
    expect(await traces(sami.id)).toEqual(['compte.code.perdu.demander', 'compte.code.perdu.confirmer', 'compte.code.perdu.annuler']);
  });

  it('trois demandes par jour au plus', async () => {
    horloge = new Date(horloge.getTime() + 24 * 3_600_000);
    const avant = partis.length;
    for (let i = 0; i < 4; i++) {
      const d = await defiDe(sami.email);
      expect(await appeler('/connexion/code/perdu', { defi: d.defi })).toEqual({ statut: 202, corps: { ok: true } });
      horloge = new Date(horloge.getTime() + 40 * 60_000); // le lien précédent a expiré : une nouvelle demande est possible
    }
    expect(partis.slice(avant).filter((m) => m.texte.includes('?code-perdu=')).length).toBe(3);
  });
});
