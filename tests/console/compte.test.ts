// Ton compte dans la console (1.24.0 ; base 0117 ; serveur/console/routes.ts, /console/moi/… ; docs/console.md C40) :
// chaque membre de l'équipe lit son propre compte, quel que soit son rôle, et y change son mot de passe, son code et ses
// codes de secours, par les mêmes étapes que dans l'application (serveur/compte.ts). Chaque geste entre au journal ; le
// mot de passe ferme ses autres sessions ; un code ne change qu'après le premier code juste du nouveau.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { empreinte, listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const sms: { telephone: string; texte: string }[] = [];
const ctx: Contexte = {
  pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')),
  sms: { envoyer: async (telephone, texte) => { sms.push({ telephone, texte }); } },
};
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
}
const totp = (secret: string) => codeTotp(depuisBase32(secret), Date.now());
const dernierSms = () => /(\d{3}) ?(\d{3})\s*$/.exec(sms.at(-1)?.texte ?? '')?.slice(1).join('') ?? ''; // « Ton code SkanFact : 946 282 »
let k = 0;
async function personne(prenom: string) {
  const email = `compte-${prenom.toLowerCase()}${++k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Compte${k}`, motDePasse: MDP });
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  return { email, jeton: String(c.corps.jeton) };
}
async function entrer(email: string, motDePasse: string, secret: string) {
  const r = await appeler('POST', '/console/connexion', undefined, { email, motDePasse, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: totp(secret) });
  return { statut: c.statut, jeton: String(c.corps.jeton) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom);
  const qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const e = await entrer(p.email, MDP, secret ?? '');
  const utilisateur = (await admin.query('select id from socle.utilisateur where email = $1', [p.email])).rows[0].id as string;
  return { ...p, secret: secret ?? '', console: e.jeton, utilisateur };
}
const auJournal = async (utilisateur: string) => (await admin.query(`select geste, motif, apres from plateforme.geste_console where qui = $1 and geste like 'equipe.m%' order by le`, [utilisateur]))
  .rows as { geste: string; motif: string; apres: Record<string, unknown> | null }[];

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('ton compte, dans la console (0117)', () => {
  it('chacun lit le sien, quel que soit son rôle : son rôle, son code, ses codes de secours, ce que son rôle ouvre — jamais le secret', async () => {
    const support = await membre('Sonia', 'support');
    const technique = await membre('Taha', 'technique');
    const r = await appeler('GET', '/console/moi/compte', support.console);
    expect(r.statut).toBe(200);
    expect(r.corps).toMatchObject({ email: support.email, role: 'support', code: 'application', secours: 10, motDePasseChange: false, telephone: null });
    // Ce que le rôle ouvre vient de la liste des gestes du serveur : le support lit ses demandes, pas la mesure.
    expect(r.corps.droits).toContain('console.support.voir');
    expect(r.corps.droits).not.toContain('console.mesure.voir');
    expect(r.corps.droits).not.toContain('console.session');
    const t = await appeler('GET', '/console/moi/compte', technique.console);
    expect(t.corps).toMatchObject({ email: technique.email, role: 'technique' });
    expect(JSON.stringify(r.corps)).not.toContain(support.secret);
    // Une session de l'application n'ouvre pas la console, ni sa fonction dans la base.
    expect((await appeler('GET', '/console/moi/compte', support.jeton)).statut).toBe(401);
    await expect(enTantQue(pool, support.utilisateur, (tx) => tx.query('select plateforme.console_mon_compte(now())'))).rejects.toThrow();
  });

  it('changer son mot de passe : l\'actuel prouvé, la règle du serveur ; ses autres sessions se ferment (console et application), celle-ci reste ; au journal', async () => {
    const m = await membre('Malek', 'support');
    const autre = await entrer(m.email, MDP, m.secret);
    expect(autre.statut).toBe(200);
    const faux = await appeler('POST', '/console/moi/mot-de-passe', m.console, { actuel: 'pas-le-bon-mot', nouveau: 'Un-autre-bon-mot-de-passe' });
    expect([faux.statut, faux.corps.champ]).toEqual([400, 'actuel']);
    const court = await appeler('POST', '/console/moi/mot-de-passe', m.console, { actuel: MDP, nouveau: 'court' });
    expect([court.statut, court.corps.champ]).toEqual([400, 'nouveau']);
    expect(await auJournal(m.utilisateur)).toEqual([]);
    const r = await appeler('POST', '/console/moi/mot-de-passe', m.console, { actuel: MDP, nouveau: 'Un-autre-bon-mot-de-passe' });
    expect(r.corps).toEqual({ ok: true, sessionsFermees: 1 });
    expect((await appeler('GET', '/console/moi/compte', autre.jeton)).statut).toBe(401);
    expect((await appeler('GET', '/moi', m.jeton)).statut).toBe(401);
    const lu = await appeler('GET', '/console/moi/compte', m.console);
    expect(lu.corps.motDePasseChange).toBe(true);
    expect(await auJournal(m.utilisateur)).toEqual([{ geste: 'equipe.mon_mot_de_passe', motif: 'changé depuis Ton compte', apres: { sessionsFermees: 1 } }]);
    // Le nouveau ouvre la console ; l'ancien, plus.
    expect((await entrer(m.email, 'Un-autre-bon-mot-de-passe', m.secret)).statut).toBe(200);
  });

  it('l\'audit C02 : changé dans l\'application, ou réinitialisé, le mot de passe ferme aussi ses sessions de la console et ses défis en attente', async () => {
    const m = await membre('Nadia', 'technique');
    expect((await appeler('POST', '/moi/mot-de-passe', m.jeton, { actuel: MDP, nouveau: 'Un-autre-bon-mot-de-passe' })).statut).toBe(200);
    expect((await appeler('GET', '/console/moi/compte', m.console)).statut).toBe(401);
    // Celle d'où il a changé reste ouverte.
    expect((await appeler('GET', '/moi', m.jeton)).statut).toBe(200);
    // « Mot de passe oublié » : toutes ses sessions, des deux espaces, et le défi de la console qui attendait son code.
    const ouverte = await entrer(m.email, 'Un-autre-bon-mot-de-passe', m.secret);
    expect(ouverte.statut).toBe(200);
    const enAttente = await appeler('POST', '/console/connexion', undefined, { email: m.email, motDePasse: 'Un-autre-bon-mot-de-passe', appareil: { nom: 'Bureau', type: 'navigateur' } });
    const lien = `essai-reinitialisation-${k}-${Date.now()}`;
    await admin.query(`select * from socle.demander_reinitialisation($1, $2, now(), interval '1 hour')`, [m.email, lien]);
    expect((await admin.query('select socle.conclure_reinitialisation($1, $2, now()) ok', [lien, await empreinte('Un-troisieme-bon-mot-de-passe')])).rows[0]?.ok).toBe(true);
    expect((await appeler('GET', '/console/moi/compte', ouverte.jeton)).statut).toBe(401);
    expect((await appeler('GET', '/moi', m.jeton)).statut).toBe(401);
    expect((await appeler('POST', '/console/connexion/code', undefined, { defi: enAttente.corps.defi, code: totp(m.secret) })).statut).not.toBe(200);
    expect((await entrer(m.email, 'Un-troisieme-bon-mot-de-passe', m.secret)).statut).toBe(200);
  });

  // (1.390.529, base 0341) La page disait « jamais changé », et la date de l'inscription, d'un mot de passe refait par le lien reçu.
  it('un mot de passe refait par « Mot de passe oublié ? » se lit changé, ce jour-là ; changé encore, c\'est le dernier qui compte', async () => {
    const m = await membre('Samia', 'support'), voisine = await membre('Voisine', 'support');
    // Le mot de passe refait de quelqu'un d'autre ne dit rien du sien.
    await admin.query(`select * from socle.demander_reinitialisation($1, $2, now(), interval '1 hour')`, [voisine.email, `essai-voisine-${Date.now()}`]);
    await admin.query('update socle.reinitialisation set utilise_le = now() where utilisateur = $1', [voisine.utilisateur]);
    const lire = async (jeton: string) => { const { motDePasseChange: change, motDePasseLe: le } = (await appeler('GET', '/console/moi/compte', jeton)).corps; return [change, new Date(String(le)).toISOString()]; };
    const inscrite = (await admin.query('select cree_le from socle.utilisateur where id = $1', [m.utilisateur])).rows[0].cree_le as Date;
    expect(await lire(m.console)).toEqual([false, inscrite.toISOString()]);
    const refait = async (quand: string, motDePasse: string) => {
      const lien = `essai-refait-${++k}-${Date.now()}`;
      await admin.query(`select * from socle.demander_reinitialisation($1, $2, $3::timestamptz, interval '1 hour')`, [m.email, lien, quand]);
      // Une demande laissée sans suite ne change rien.
      await admin.query(`select * from socle.demander_reinitialisation($1, $2, $3::timestamptz, interval '1 hour')`, [m.email, `${lien}-oublie`, quand]);
      await admin.query('select socle.conclure_reinitialisation($1, $2, $3::timestamptz)', [lien, await empreinte(motDePasse), quand]);
    };
    await admin.query(`select * from socle.demander_reinitialisation($1, $2, now(), interval '1 hour')`, [m.email, `essai-sans-suite-${Date.now()}`]);
    expect(await lire(m.console)).toEqual([false, inscrite.toISOString()]);
    await admin.query(`update socle.reinitialisation set cree_le = now() - interval '3 hours', expire_le = now() - interval '2 hours' where utilisateur = $1`, [m.utilisateur]);
    const avant = new Date(Date.now() - 60_000).toISOString();
    await refait(avant, 'Un-autre-bon-mot-de-passe');
    const e = await entrer(m.email, 'Un-autre-bon-mot-de-passe', m.secret);
    expect(await lire(e.jeton)).toEqual([true, avant]);
    await appeler('POST', '/console/moi/mot-de-passe', e.jeton, { actuel: 'Un-autre-bon-mot-de-passe', nouveau: 'Un-troisieme-bon-mot-de-passe' });
    const [change, le] = await lire(e.jeton);
    expect([change, String(le) > avant]).toEqual([true, true]);
  });

  it('l\'audit C03 : changé depuis la console, le mot de passe tient dans la transaction de la route — avec une seule connexion, il aboutit', async () => {
    const m = await membre('Omar', 'support');
    const seule = creerPool(inject('pgApp'), 1);
    const c = { ...ctx, pool: seule };
    const a = creerApp(c, routesConsole(c, { veille: null }));
    await a.ready();
    try {
      const changer = (actuel: string) => Promise.race([
        a.inject({ method: 'POST', url: `${VERSION}/console/moi/mot-de-passe`, headers: { authorization: `Bearer ${m.console}` }, payload: { actuel, nouveau: 'Un-autre-bon-mot-de-passe' } }),
        new Promise<never>((_, non) => { setTimeout(() => non(new Error('bloqué : une seconde connexion attendue pendant que la route tient la sienne')), 10_000); })]);
      // Refusé : l'erreur se compte, rien d'autre ne s'écrit.
      expect((await changer('pas-le-bon-mot')).statusCode).toBe(400);
      expect(await auJournal(m.utilisateur)).toEqual([]);
      const r = await changer(MDP);
      expect([r.statusCode, r.json()]).toEqual([200, { ok: true, sessionsFermees: 0 }]);
      expect(await auJournal(m.utilisateur)).toEqual([{ geste: 'equipe.mon_mot_de_passe', motif: 'changé depuis Ton compte', apres: { sessionsFermees: 0 } }]);
    } finally { await a.close(); await seule.end(); }
  }, 30_000);

  it('l\'audit 1.42.0, A02 : le code et les codes de secours tiennent aussi dans la transaction de la route — avec une seule connexion, ils aboutissent', async () => {
    const m = await membre('Hedi', 'support');
    const seule = creerPool(inject('pgApp'), 1);
    const c = { ...ctx, pool: seule };
    const a = creerApp(c, routesConsole(c, { veille: null }));
    await a.ready();
    try {
      const poster = (url: string, payload: Record<string, unknown>) => Promise.race([
        a.inject({ method: 'POST', url: `${VERSION}${url}`, headers: { authorization: `Bearer ${m.console}` }, payload }),
        new Promise<never>((_, non) => { setTimeout(() => non(new Error(`bloqué sur ${url} : une seconde connexion attendue pendant que la route tient la sienne`)), 10_000); })]);
      // Un code faux : refusé, et l'erreur se compte quand même (la transaction de la route s'achève sur le refus).
      expect((await poster('/console/moi/codes-secours', { code: '000000' })).statusCode).toBe(400);
      expect((await admin.query('select erreurs from socle.tentative where cle = $1', [m.email])).rows[0]?.erreurs).toBeGreaterThan(0);
      const codes = await poster('/console/moi/codes-secours', { code: totp(m.secret) });
      expect(codes.statusCode).toBe(200);
      expect((codes.json() as { codesDeSecours: string[] }).codesDeSecours).toHaveLength(10);
      const prep = await poster('/console/moi/code/preparer', { code: totp(m.secret) });
      expect(prep.statusCode).toBe(200);
      const cle = String((prep.json() as { cle: string }).cle);
      expect((await poster('/console/moi/code/activer', { code: totp(cle) })).statusCode).toBe(200);
      expect((await auJournal(m.utilisateur)).map((g) => g.geste)).toEqual(['equipe.mes_codes_secours', 'equipe.mon_code']);
    } finally { await a.close(); await seule.end(); }
  }, 30_000);

  it('changer de code pour une application : le code actuel prouvé ; préparé, rien ne change ; un code faux ne l\'active pas ; juste, l\'ancien s\'arrête', async () => {
    const m = await membre('Nour', 'technique');
    const sans = await appeler('POST', '/console/moi/code/preparer', m.console, {});
    expect([sans.statut, sans.corps.champ]).toEqual([400, 'code']);
    const p = await appeler('POST', '/console/moi/code/preparer', m.console, { code: totp(m.secret) });
    expect(p.statut).toBe(200);
    const cle = String(p.corps.cle);
    expect(p.corps.codesDeSecours).toHaveLength(10);
    // Préparé : l'ancien code ouvre toujours la console, et rien n'est au journal.
    expect((await entrer(m.email, MDP, m.secret)).statut).toBe(200);
    const faux = await appeler('POST', '/console/moi/code/activer', m.console, { code: '000000' });
    expect([faux.statut, faux.corps.champ]).toEqual([400, 'code']);
    expect(await auJournal(m.utilisateur)).toEqual([]);
    expect((await appeler('POST', '/console/moi/code/activer', m.console, { code: totp(cle) })).statut).toBe(200);
    expect(await auJournal(m.utilisateur)).toEqual([{ geste: 'equipe.mon_code', motif: 'changé depuis Ton compte', apres: { methode: 'application' } }]);
    expect((await entrer(m.email, MDP, m.secret)).statut).not.toBe(200);
    expect((await entrer(m.email, MDP, cle)).statut).toBe(200);
  });

  it('passer au SMS, puis refaire ses codes de secours avec un code reçu par SMS : le numéro reste masqué, chaque geste au journal', async () => {
    const m = await membre('Rim', 'support');
    const p = await appeler('POST', '/console/moi/code/sms/preparer', m.console, { telephone: '20 123 457', code: totp(m.secret) });
    expect(p.corps).toEqual({ telephone: '+216 •• ••• 457' });
    expect(sms.at(-1)?.telephone).toBe('+21620123457');
    const a = await appeler('POST', '/console/moi/code/sms/activer', m.console, { code: dernierSms() });
    expect(a.corps.codesDeSecours).toHaveLength(10);
    const lu = await appeler('GET', '/console/moi/compte', m.console);
    expect(lu.corps).toMatchObject({ code: 'sms', telephone: '+216 •• ••• 457' });
    expect(JSON.stringify(lu.corps)).not.toContain('20123457');
    // Les codes de secours : un code par SMS d'abord (sans lui, refusé).
    expect((await appeler('POST', '/console/moi/codes-secours', m.console, { code: '123456' })).statut).toBe(400);
    expect((await appeler('POST', '/console/moi/code/preuve-sms', m.console)).corps).toEqual({ telephone: '+216 •• ••• 457' });
    const s = await appeler('POST', '/console/moi/codes-secours', m.console, { code: dernierSms() });
    expect(s.corps.codesDeSecours).toHaveLength(10);
    expect((await auJournal(m.utilisateur)).map((x) => [x.geste, x.apres])).toEqual([['equipe.mon_code', { methode: 'sms' }], ['equipe.mes_codes_secours', null]]);
  });

  it('la base refuse un geste inconnu sur son compte', async () => {
    const m = await membre('Ines', 'support');
    const session = (await admin.query('select id from plateforme.session_console where utilisateur = $1 and fermee_le is null', [m.utilisateur])).rows[0].id as string;
    await expect(enTantQue(pool, m.utilisateur, async (tx) => {
      await tx.query(`select set_config('app.session_console', $1, true)`, [session]);
      await tx.query(`select plateforme.console_mon_compte_change('role', now())`);
    })).rejects.toThrow(/ce geste sur ton compte n'existe pas/);
  });
});
