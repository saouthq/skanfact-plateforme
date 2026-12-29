// Un essai ne compte nulle part, et un compte sans entreprise se voit (1.390.485 ; 0329 ; docs/console.md ; Skander, 29/12/2026 : « nettoyer les conversations test
// du support et tout ce qui est test aussi dans la console ») :
//   - une organisation rangée avec les tests sort aussi du support, de la cloche, de la mesure, des modules : ses demandes se lisent à part ; remise, elles reviennent ;
//   - qui s'est inscrit sans créer d'entreprise se compte et se lit, avec où il s'est arrêté ; l'entreprise d'essai n'en est pas une ; l'équipe de SkanFact n'en est pas ;
//   - un compte créé pour essayer se range par la direction seule, avec son motif, et se remet ; qui a une entreprise ne se range pas ainsi ;
//   - la recherche du haut trouve ces personnes ; la demande d'un essai ne sort plus qu'à son numéro.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import type { Compte } from '../../serveur/console/comptes.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = 'Un-bon-mot-de-passe', k = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj & { motif?: string } }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prenom: string) {
  const email = `essais-${prenom.toLowerCase()}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Zmirni${k}`, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  return { email, jeton, nom: `${prenom} Zmirni${k}`, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom), qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) });
  expect(c.corps.etat, JSON.stringify(c.corps)).toBe('connecte');
  return { ...p, console: String(c.corps.jeton) };
}
async function demande(ent: string, de: string, sujet: string, close = false) {
  const id = String((await admin.query(`insert into plateforme.demande_support (entreprise, demandeur, canal, sujet, ouverte_le) values ($1, $2, 'application', $3, now() - interval '30 hours') returning id`, [ent, de, sujet])).rows[0].id);
  await admin.query(`insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, 'client', $2, 'Bonjour, ça ne marche pas.', now() - interval '30 hours')`, [id, de]);
  if (close) await admin.query(`update plateforme.demande_support set close_le = now(), close_cote = 'client', close_par = $2 where id = $1`, [id, de]);
  return id;
}
const numero = async (id: string) => Number((await admin.query('select numero from plateforme.demande_support where id = $1', [id])).rows[0].numero);
const lire = async (url: string, jeton: string) => { const r = await appeler('GET', url, jeton); expect(r.statut, `${url} ${JSON.stringify(r.corps).slice(0, 300)}`).toBe(200); return r.corps; };
const ids = (l: unknown) => (l as { id: string }[]).map((x) => x.id);
const ranger = (sorte: 'entreprises' | 'comptes', id: string, jeton: string, corps: Obj = {}) => appeler('POST', `/console/${sorte}/${id}/test`, jeton, { motif: 'créé pour essayer la plateforme', ...corps });

let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction;
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  direction = await membre('Skander', 'direction'); support = await membre('Nour', 'support'); technique = await membre('Anis', 'technique');
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('une organisation rangée avec les tests', () => {
  it('ses demandes n\'attendent plus personne : ni ouvertes, ni closes, ni à la cloche, ni dans la mesure ; elles se lisent à part, et reviennent avec elle', async () => {
    const p = await personne('Olfa'), ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `Pressing ${k}` })).corps.id);
    const ouverte = await demande(ent, p.id, `Mon ticket ${k}`), close = await demande(ent, p.id, `Mon PDF ${k}`, true);
    const boite = async () => lire('/console/support', support.console), cloche = async () => JSON.stringify((await lire('/console/avis', support.console)).avis ?? []);
    // Les réponses promises dues ces deux mois : une demande laissée plus de vingt-quatre heures en est une, ouverte ou close.
    const dues = async () => ((await lire('/console/mesure', direction.console)).promesses as { support: { dues: number }[] }).support.reduce((s, m) => s + m.dues, 0);
    const avant = await boite(), clocheAvant = await cloche(), duesAvant = await dues();
    expect([ids(avant.ouvertes).includes(ouverte), ids(avant.closes).includes(close), ids(avant.essais).includes(ouverte), clocheAvant.includes(`Mon ticket ${k}`)]).toEqual([true, true, false, true]);
    expect((await ranger('entreprises', ent, direction.console)).statut).toBe(200);
    const b = await boite();
    expect([ids(b.ouvertes).includes(ouverte), ids(b.closes).includes(close)]).toEqual([false, false]);
    expect((b.pagesCloses as { total: number }).total).toBe((avant.pagesCloses as { total: number }).total - 1);
    expect(ids(b.essais).filter((x) => x === ouverte || x === close).sort()).toEqual([ouverte, close].sort());
    expect(b.nEssais).toBe((avant.nEssais as number) + 2);
    expect(await cloche()).not.toContain(`Mon ticket ${k}`);
    expect(await dues()).toBe(duesAvant - 2);
    // Sur sa fiche, ses demandes se lisent toujours, ouvertes et closes.
    const f = await lire(`/console/support?entreprise=${ent}`, support.console);
    expect([ids(f.ouvertes), ids(f.closes)]).toEqual([[ouverte], [close]]);
    expect((f.ouvertes as { entreprise: { test: boolean } }[])[0]?.entreprise.test).toBe(true);
    // La recherche du haut ne la montre plus qu'à son numéro ; celle du support la trouve encore, après les autres.
    const trouve = async (q: string) => ids((await lire(`/console/chercher?q=${encodeURIComponent(q)}`, support.console)).demandes);
    expect([await trouve(`Mon ticket ${k}`), await trouve(`S-${await numero(ouverte)}`)]).toEqual([[], [ouverte]]);
    expect(ids(((await lire(`/console/support?q=${encodeURIComponent(`ticket ${k}`)}`, support.console)).cherchees as { lignes: unknown }).lignes)).toEqual([ouverte]);
    expect((await ranger('entreprises', ent, direction.console, { remettre: true })).statut).toBe(200);
    const apres = await boite();
    expect([ids(apres.ouvertes).includes(ouverte), ids(apres.closes).includes(close), ids(apres.essais).includes(ouverte)]).toEqual([true, true, false]);
    expect(await dues()).toBe(duesAvant);
  }, 60_000);

  it('elle ne compte plus dans les modules', async () => {
    const p = await personne('Rached'), ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `Garage ${k}` })).corps.id);
    await admin.query(`insert into socle.dossier_v10 (entreprise, collection, cle, rang, contenu) values ($1, 'payslips', 'b1', 0, '{"id":"b1"}')`, [ent]);
    const paie = async () => { const m = (await lire('/console/modules', direction.console)).modules as { id: string; avecDonnees?: number; donnees?: number }[]; return JSON.stringify(m.find((x) => x.id === 'paie')); };
    const avant = await paie();
    expect((await ranger('entreprises', ent, direction.console)).statut).toBe(200);
    expect(await paie()).not.toBe(avant);
    expect((await ranger('entreprises', ent, direction.console, { remettre: true })).statut).toBe(200);
    expect(await paie()).toBe(avant);
  }, 60_000);
});

describe('un compte sans entreprise', () => {
  const chercher = async (q: string, jeton = support.console) => { const r = await lire(`/console/comptes?q=${encodeURIComponent(q)}`, jeton); return { n: r.n as number, lignes: r.lignes as Compte[] }; };

  it('se compte et se lit, avec où la personne s\'est arrêtée ; l\'essai qu\'elle ouvre n\'est pas une entreprise ; la sienne créée, elle sort de la liste', async () => {
    // Une autre, sans entreprise elle aussi : ce qu'on compte est ce qu'on cherche, jamais tout le monde.
    await personne('Zied');
    const p = await personne('Yosra');
    const { n, lignes } = await chercher(p.email);
    expect(n).toBe(1);
    expect(lignes).toEqual([{ id: p.id, nom: p.nom, email: p.email, telephone: null, inscritLe: expect.any(String), verifieLe: null, vuLe: expect.any(String), essaiLe: null, invite: null, demande: null, etaitChez: null }]);
    // Sans accents ni majuscules, par le nom ; l'onglet de Clients compte par la même fonction.
    expect(ids((await chercher(`YOSRA zmirni${k}`)).lignes)).toEqual([p.id]);
    const onglet = async () => (await lire(`/console/entreprises?frais=1&limite=1&q=${encodeURIComponent(p.email)}`, support.console)).sansEntreprise;
    expect(await onglet()).toBe(1);
    // Une invitation l'attend ; elle ouvre l'entreprise d'essai ; son téléphone ne se montre que vérifié.
    const hote = await personne('Hedi'), chez = String((await appeler('POST', '/entreprises', hote.jeton, { raisonSociale: `Librairie ${k}` })).corps.id);
    await admin.query(`insert into socle.invitation (entreprise, email, roles, jeton_empreinte, invite_par, expire_le) values ($1, $2, '{lecture}', $3, $4, now() + interval '7 days')`, [chez, p.email, `e-${k}`, hote.id]);
    await admin.query(`update socle.utilisateur set telephone = '+21621600105' where id = $1`, [p.id]);
    expect((await chercher(p.email)).lignes[0]).toMatchObject({ telephone: null, invite: { chez: `Librairie ${k}` } });
    await admin.query(`update socle.utilisateur set telephone_verifie_le = now() where id = $1`, [p.id]);
    expect((await chercher(p.email)).lignes[0]?.telephone).toBe('+21621600105');
    expect((await appeler('POST', '/entreprises-essai', p.jeton, {})).statut).toBeLessThan(300);
    expect((await chercher(p.email)).lignes[0]?.essaiLe).toEqual(expect.any(String));
    // La recherche du haut la trouve, une fois, parmi les inscrits.
    const haut = async () => (await lire(`/console/chercher?q=${encodeURIComponent(`Yosra Zmirni${k}`)}`, support.console)).comptes;
    expect(await haut()).toEqual([{ id: p.id, nom: p.nom, email: p.email, telephone: '+21621600105', inscritLe: expect.any(String) }]);
    expect((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: `Maison Yosra ${k}` })).statut).toBeLessThan(300);
    expect([(await chercher(p.email)).n, await onglet(), await haut()]).toEqual([0, 0, []]);
    // Hors de son équipe depuis : elle y revient, avec d'où elle est partie.
    await admin.query(`update socle.membre set actif = false where utilisateur = $1 and entreprise = (select id from socle.entreprise where raison_sociale = $2)`, [p.id, `Maison Yosra ${k}`]);
    expect((await chercher(p.email)).lignes[0]?.etaitChez).toBe(`Maison Yosra ${k}`);
  }, 60_000);

  it('l\'équipe de SkanFact n\'y est pas ; la technique ne lit pas cette liste', async () => {
    expect((await chercher(support.email)).n).toBe(0);
    expect((await appeler('GET', '/console/comptes', technique.console)).statut).toBe(403);
  });

  it('créé pour essayer, il se range par la direction seule, avec son motif, et se remet ; qui a une entreprise ne se range pas ainsi', async () => {
    const p = await personne('Test');
    expect((await ranger('comptes', p.id, support.console)).statut).toBe(403);
    expect((await ranger('comptes', p.id, direction.console, { motif: 'x' })).corps.motif).toMatch(/demande son motif/);
    expect((await ranger('comptes', p.id, direction.console)).statut).toBe(200);
    expect((await ranger('comptes', p.id, direction.console)).corps.motif).toMatch(/déjà rangé/);
    expect((await chercher(p.email, direction.console)).n).toBe(0);
    const aPart = async () => ((await lire('/console/organisations-test', direction.console)).organisations as Obj[]).filter((o) => o.id === p.id);
    expect(await aPart()).toEqual([expect.objectContaining({ sorte: 'compte', nom: p.nom, motif: 'créé pour essayer la plateforme', par: direction.nom })]);
    // Rien ne lui arrive : elle se connecte comme avant.
    expect((await appeler('GET', '/moi', p.jeton)).statut).toBe(200);
    expect((await ranger('comptes', p.id, direction.console, { remettre: true, motif: 'une vraie personne' })).statut).toBe(200);
    expect([(await chercher(p.email)).n, await aPart()]).toEqual([1, []]);
    expect((await ranger('comptes', p.id, direction.console, { remettre: true })).corps.motif).toMatch(/pas rangé/);
    expect((await admin.query(`select geste, motif, apres->>'nom' nom from plateforme.geste_console where apres->>'compte' = $1 order by le, id`, [p.id])).rows).toEqual([
      { geste: 'clients.compte_classe', motif: 'créé pour essayer la plateforme', nom: p.nom }, { geste: 'clients.compte_remis', motif: 'une vraie personne', nom: p.nom }]);
    const q = await personne('Aymen');
    await appeler('POST', '/entreprises', q.jeton, { raisonSociale: `Vraie ${k}` });
    expect((await ranger('comptes', q.id, direction.console)).corps.motif).toMatch(/a une entreprise/);
    expect((await ranger('comptes', '00000000-0000-4000-8000-000000000000', direction.console)).corps.motif).toMatch(/n'existe pas/);
    expect((await ranger('comptes', 'pas-un-compte', direction.console)).statut).toBe(404);
  }, 60_000);
});
