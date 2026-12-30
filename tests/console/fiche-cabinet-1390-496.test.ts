// La fiche d'un cabinet a ce que celle d'une entreprise avait déjà (1.390.496 ; 0333) : des notes, des appels, un mot épinglé, des rappels, et son histoire d'un
// seul tenant. Les mêmes tables et les mêmes portes ; une note porte une entreprise OU un cabinet. L'argent d'un cabinet : abonnement-cabinet.test.ts.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesCabinet } from '../../serveur/cabinet/routes.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { lireRappels } from '../../serveur/console/histoire.ts';

const MDP = 'Un-bon-mot-de-passe', k = Date.now().toString(36);
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => new Date() };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Obj & { motif?: string } }> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function inscrit(prenom: string) {
  const email = `fiche-cab-${prenom.toLowerCase()}-${k}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Fiche`, motDePasse: MDP });
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  return { email, jeton: String(c.corps.jeton) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await inscrit(prenom), qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const v = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), Date.now()) });
  expect(v.corps.etat, JSON.stringify(v.corps)).toBe('connecte');
  return { id: qui.utilisateur, jeton: String(v.corps.jeton) };
}
type Fait = { id: string; le: string; famille: string; sorte: string; cote: string; qui: string | null } & Obj;
type Histoire = { lignes: Fait[]; suite: string | null; comptes: Record<string, number> };
type Fiche = Obj & { numero: string | null; epingle: { texte: string; par: string } | null; freines: { email: string; erreurs: number }[]; rappels: { id: string; le: string; texte: string; entreprise: Obj }[];
  histoire: Histoire; attend: (Obj & { sorte: string })[]; support: { ouvertes: Obj[]; closes: Obj[] }; collaborateurs: { nom: string }[] };
let direction: Awaited<ReturnType<typeof membre>>, support: typeof direction, technique: typeof direction, associe: Awaited<ReturnType<typeof inscrit>>, cab: string, autre: string;
const nom = `Cabinet de la Fiche ${k}`;
const jourDe = (d: Date) => new Date(d.getTime() + 3_600_000).toISOString().slice(0, 10);
const dansJours = (n: number) => jourDe(new Date(Date.now() + n * 86_400_000));
const fiche = async (jeton = direction.jeton) => { const r = await appeler('GET', `/console/cabinets/${cab}`, jeton); expect(r.statut, JSON.stringify(r.corps).slice(0, 300)).toBe(200); return r.corps as unknown as Fiche; };
const histoire = async (q = '', jeton = direction.jeton) => { const r = await appeler('GET', `/console/cabinets/${cab}/histoire${q}`, jeton); expect(r.statut, JSON.stringify(r.corps).slice(0, 300)).toBe(200); return r.corps as unknown as Histoire; };
const noter = (sur: string, corps: Obj, jeton = support.jeton, ou = cab) => appeler('POST', `/console/cabinets/${ou}/${sur}`, jeton, corps);
beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCabinet(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  direction = await membre('Skander', 'direction'); support = await membre('Nour', 'support'); technique = await membre('Anis', 'technique');
  associe = await inscrit('Salma');
  cab = String((await appeler('POST', '/cabinets', associe.jeton, { nom })).corps.id);
  autre = String((await appeler('POST', '/cabinets', (await inscrit('Hedi')).jeton, { nom: `Cabinet voisin ${k}` })).corps.id);
}, 120_000);
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('1.390.496 : la fiche d\'un cabinet', () => {
  it('note, appel, mot épinglé et rappel se posent sur un cabinet, chacun par sa porte ; le voisin n\'en voit rien, la technique non plus', async () => {
    expect((await noter('notes', { texte: 'Il amène quatre clients en janvier.' })).statut).toBe(201);
    expect((await noter('appels', { resultat: 'parle', resume: 'Il veut une démonstration.' })).statut).toBe(201);
    expect((await noter('epingle', { texte: 'Passer par sa collaboratrice.' })).statut).toBe(200);
    const r = await noter('rappels', { le: dansJours(0), texte: 'Ses quatre clients sont-ils entrés ?' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(201);
    const f = await fiche();
    expect(f.numero).toMatch(/^C-\d{4,}$/);
    expect(f.epingle).toMatchObject({ texte: 'Passer par sa collaboratrice.', par: 'Nour Fiche' });
    expect(f.rappels).toEqual([expect.objectContaining({ id: r.corps.id, texte: 'Ses quatre clients sont-ils entrés ?', entreprise: { id: cab, nom, cabinet: true } })]);
    expect(f.histoire.lignes.map((l) => `${l.famille} ${l.sorte}`).sort()).toEqual(['echanges appel', 'echanges note', 'echanges rappel', 'equipe geste']);
    expect(f.histoire.lignes.map((l) => l.le)).toEqual(f.histoire.lignes.map((l) => l.le).sort().reverse());
    expect(f.histoire).toEqual(await histoire());
    // Le mot se change et se retire ; le journal ne garde jamais ce qu'il disait.
    expect((await noter('epingle', { texte: '' }, direction.jeton)).statut).toBe(200);
    expect((await fiche()).epingle).toBeNull();
    expect((await admin.query('select geste, motif from plateforme.geste_console where cabinet = $1 and geste like \'clients.epingle%\' order by le, id', [cab])).rows).toEqual([
      { geste: 'clients.epingle', motif: 'mot épinglé' }, { geste: 'clients.epingle_retiree', motif: 'mot épinglé retiré' }]);
    const voisin = (await appeler('GET', `/console/cabinets/${autre}`, direction.jeton)).corps as unknown as Fiche;
    expect([voisin.epingle, voisin.rappels, voisin.histoire.comptes.tout]).toEqual([null, [], 0]);
    for (const [methode, url, corps] of [['GET', '', undefined], ['GET', '/histoire', undefined], ['POST', '/notes', { texte: 'non' }], ['POST', '/epingle', { texte: 'non' }], ['POST', '/appels', { resultat: 'sans_reponse' }]] as const) {
      expect((await appeler(methode, `/console/cabinets/${cab}${url}`, technique.jeton, corps)).statut, url).toBe(403);
    }
  });

  it('le rappel d\'un cabinet vient dans « Aujourd\'hui », mène à sa fiche, et « C\'est fait » le clôt pour toute l\'équipe', async () => {
    type Ligne = { sorte: string; texte?: string; repere: string; entreprise?: Obj };
    const aujourdhui = async (jeton = support.jeton) => ((await appeler('GET', '/console/accueil', jeton)).corps.decider as Ligne[]).filter((l) => l.sorte === 'rappel' && l.entreprise?.id === cab);
    const [ligne] = await aujourdhui();
    expect(ligne).toMatchObject({ texte: 'Ses quatre clients sont-ils entrés ?', entreprise: { id: cab, nom, cabinet: true } });
    expect((await fiche()).attend).toEqual([expect.objectContaining({ sorte: 'rappel' })]);
    const id = (await fiche()).rappels[0]?.id ?? '';
    expect((await appeler('POST', `/console/rappels/${id}/clore`, direction.jeton, {})).statut).toBe(200);
    expect(await aujourdhui()).toEqual([]);
    expect((await fiche()).histoire.lignes[0]).toMatchObject({ sorte: 'rappel_fait', qui: 'Skander Fiche' });
    expect((await admin.query('select cabinet, entreprise from plateforme.geste_console where geste = \'clients.rappel_fait\' and cabinet = $1', [cab])).rows).toEqual([{ cabinet: cab, entreprise: null }]);
    // À venir, il attend sur la fiche, pas à l'accueil.
    expect((await noter('rappels', { le: dansJours(9), texte: 'Reprendre contact.' })).statut).toBe(201);
    expect([(await fiche()).rappels.length, (await aujourdhui()).length, (await fiche()).attend.length]).toEqual([1, 0, 0]);
  });

  it('rangé avec les tests, un cabinet ne rappelle plus rien à l\'accueil ; sa fiche garde son rappel, et l\'accueil le retrouve quand on le remet', async () => {
    const surAccueil = async () => ((await appeler('GET', '/console/accueil', support.jeton)).corps.decider as { sorte: string; entreprise?: Obj }[]).filter((l) => l.sorte === 'rappel' && l.entreprise?.id === autre).length;
    expect((await noter('rappels', { le: dansJours(0), texte: 'Rappeler le cabinet voisin.' }, support.jeton, autre)).statut).toBe(201);
    expect(await surAccueil()).toBe(1);
    const range = await appeler('POST', `/console/cabinets/${autre}/test`, direction.jeton, { motif: 'cabinet créé pour essayer' });
    expect(range.statut, JSON.stringify(range.corps)).toBe(200);
    expect(await surAccueil()).toBe(0);
    expect(((await appeler('GET', `/console/cabinets/${autre}`, support.jeton)).corps as unknown as Fiche).rappels.map((r) => r.texte)).toEqual(['Rappeler le cabinet voisin.']);
    expect((await appeler('POST', `/console/cabinets/${autre}/test`, direction.jeton, { remettre: true, motif: 'un vrai cabinet' })).statut).toBe(200);
    expect(await surAccueil()).toBe(1);
  });

  it('ses dossiers font son histoire : un client qui le mandate, qui s\'en va, et vingt dossiers ouverts le même matin en une ligne', async () => {
    const cliente = await inscrit('Ines'), ent = String((await appeler('POST', '/entreprises', cliente.jeton, { raisonSociale: `Hôtel du Lac ${k}` })).corps.id);
    const qui = (await admin.query('select m.utilisateur from socle.membre m where m.entreprise = $1', [ent])).rows[0].utilisateur;
    await admin.query('insert into socle.mandat (cabinet, entreprise, accorde_par, debut, fin, perimetre, statut, cree_le) values ($1, $2, $3, $4, $5, \'{}\', \'termine\', now() - interval \'40 days\')', [cab, ent, qui, dansJours(-40), dansJours(-3)]);
    for (let i = 1; i <= 5; i++) expect((await appeler('POST', `/cabinets/${cab}/dossiers`, associe.jeton, { raisonSociale: `Dossier ${i} ${k}` })).statut).toBe(201);
    const h = await histoire('?famille=dossiers');
    expect(h.lignes.map((l) => l.sorte)).toEqual(['dossiers_ouverts', 'mandat_fini', 'mandat']);
    expect(h.lignes[0]).toMatchObject({ n: 5, noms: [`Dossier 1 ${k}`, `Dossier 2 ${k}`, `Dossier 3 ${k}`], cote: 'client' });
    expect(h.lignes[1]).toMatchObject({ entreprise: { id: ent, nom: `Hôtel du Lac ${k}` }, jourSeul: true });
    expect(h.comptes.dossiers).toBe(3);
    // Chaque filtre compte ce qu'il montre.
    for (const f of ['echanges', 'argent', 'abonnement', 'dossiers', 'equipe']) expect((await histoire(`?famille=${f}`)).lignes.length, f).toBe(h.comptes[f]);
  });

  it('un geste sur son abonnement se lit dans son histoire, avec son motif ; le support, des autres gestes de l\'équipe, ne lit que les siens', async () => {
    const r = await appeler('POST', `/console/cabinets/${cab}/abonnement`, direction.jeton, { geste: 'gratuits', valeur: '10', jusquAu: dansJours(90), motif: 'Il amène ses clients' });
    expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    for (const jeton of [direction.jeton, support.jeton]) {
      const [f] = (await histoire('?famille=abonnement', jeton)).lignes;
      expect(f).toMatchObject({ sorte: 'geste', geste: 'abonnement.cabinet-gratuits', motif: 'Il amène ses clients', qui: 'Skander Fiche' });
      expect(f?.apres).toMatchObject({ valeur: '10', jusquAu: dansJours(90) });
    }
    const equipe = async (jeton: string) => (await histoire('?famille=equipe', jeton)).lignes.map((l) => l.geste);
    expect(await equipe(direction.jeton)).toEqual(['clients.epingle_retiree', 'clients.epingle']);
    expect(await equipe(support.jeton)).toEqual(['clients.epingle']);
  });

  it('sa demande au support attend sur sa fiche, et l\'accueil mène à la fiche du CABINET', async () => {
    const u = (await admin.query('select m.utilisateur from socle.membre m where m.organisation = $1', [cab])).rows[0].utilisateur;
    const d = (await admin.query(`insert into plateforme.demande_support (cabinet, demandeur, canal, sujet, ouverte_le) values ($1, $2, 'application', 'Mes clients ne me voient pas', now() - interval '30 hours') returning id, numero`, [cab, u])).rows[0];
    await admin.query('insert into plateforme.message_support (demande, cote, auteur, texte, ecrit_le) values ($1, \'client\', $2, \'Aucun ne me trouve.\', now() - interval \'30 hours\')', [d.id, u]);
    const f = await fiche(support.jeton);
    expect(f.support.ouvertes.map((x) => x.numero)).toEqual([d.numero]);
    expect(f.attend).toEqual([expect.objectContaining({ sorte: 'support', entreprise: { id: cab, nom, cabinet: true } })]);
    expect(f.histoire.lignes.find((l) => l.sorte === 'demande')).toMatchObject({ sujet: 'Mes clients ne me voient pas', texte: 'Aucun ne me trouve.', qui: 'Salma Fiche', cote: 'client' });
    const accueil = (await appeler('GET', '/console/accueil', support.jeton)).corps.decider as { sorte: string; entreprise?: Obj }[];
    expect(accueil.find((l) => l.sorte === 'support' && l.entreprise?.id === cab)?.entreprise).toEqual({ id: cab, nom, cabinet: true });
    await admin.query('update plateforme.demande_support set close_le = now(), close_cote = \'equipe\', close_par = $2 where id = $1', [d.id, support.id]);
    const apres = await fiche(support.jeton);
    expect([apres.support.ouvertes.length, apres.support.closes.length, apres.attend.length]).toEqual([0, 1, 0]);
  });

  it('à qui téléphoner : son associé, si son numéro est vérifié ; jamais un numéro qu\'il n\'a pas prouvé, ni celui d\'un collaborateur', async () => {
    const collab = await inscrit('Rim'), poser = (email: string, numero: string, verifie: boolean) => admin.query('update socle.utilisateur set telephone = $2, telephone_verifie_le = $3 where email = $1', [email, numero, verifie ? new Date() : null]);
    await admin.query('insert into socle.membre (utilisateur, organisation, roles) select id, $2, \'{revision}\' from socle.utilisateur where email = $1', [collab.email, cab]);
    const huit = String(Date.now() % 90_000_000 + 10_000_000);
    await poser(collab.email, `+216${huit}`, true); await poser(associe.email, '+21698000111', false);
    expect((await fiche(support.jeton)).aQui).toBeNull();
    await poser(collab.email, '+21698000112', false); await poser(associe.email, `+216${huit}`, true);
    expect((await fiche(support.jeton)).aQui).toEqual({ personne: 'Salma Fiche', telephone: `+216${huit}` });
  });

  it('un collaborateur freiné après cinq mots de passe faux se dit, et une adresse qui n\'est pas un cabinet se refuse', async () => {
    await admin.query('insert into socle.tentative (cle, erreurs, attente_jusqu_au) values ($1, 6, now() + interval \'10 minutes\') on conflict (cle) do update set erreurs = 6, attente_jusqu_au = excluded.attente_jusqu_au', [associe.email]);
    expect((await fiche(support.jeton)).freines).toEqual([expect.objectContaining({ email: associe.email, erreurs: 6 })]);
    await admin.query('delete from socle.tentative where cle = $1', [associe.email]);
    const ent = String((await admin.query('select id from socle.entreprise where not essai limit 1')).rows[0].id);
    const r = await noter('notes', { texte: 'Pas un cabinet' }, support.jeton, ent);
    expect([r.statut, String(r.corps.motif)]).toEqual([403, 'Ce cabinet n\'existe pas.']);
    expect((await noter('notes', { texte: 'ab' })).statut).toBe(403);
    expect((await noter('rappels', { le: dansJours(-1), texte: 'Hier' })).statut).toBe(403);
    // Une note porte une entreprise OU un cabinet, jamais les deux ni aucun.
    await expect(admin.query('insert into plateforme.note_client (entreprise, cabinet, texte, qui, le) values ($1, $2, \'deux\', $3, now())', [ent, cab, support.id])).rejects.toThrow(/note_client_un_client/);
    await expect(admin.query('insert into plateforme.rappel_client (le, texte, pose_par, pose_le) values (current_date, \'personne\', $1, now())', [support.id])).rejects.toThrow(/rappel_client_un_client/);
  });

  it('un rappel illisible ne casse pas la fiche ; un rappel d\'entreprise ne se dit jamais cabinet', () => {
    const r = { id: 'a', le: '2026-12-30', texte: 'x', par: 'Nour', poseLe: '2026-12-29T10:00:00Z' };
    expect(lireRappels([{ ...r, entreprise: { id: 'e', nom: 'E' }, cabinet: null }, { ...r, entreprise: null, cabinet: { id: 'c', nom: 'C' } }, { ...r, entreprise: null, cabinet: null }, 'rien'])).toEqual([
      { ...r, entreprise: { id: 'e', nom: 'E' } }, { ...r, entreprise: { id: 'c', nom: 'C', cabinet: true } }]);
  });
});
