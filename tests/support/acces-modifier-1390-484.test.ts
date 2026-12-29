// (1.390.484 ; 0328 ; docs/support.md, « Modifier ») Le support de SkanFact modifie le dossier d'un client, avec son accord (Skander,
// 29/12/2026 : « j'aimerais pouvoir choisir si j'ai accès en lecture ou en modification »), par l'API. Ce que le serveur garantit :
//   - la demande dit « modifier » ; la direction seule peut la faire ; le client accorde, n'accorde que la lecture, ou refuse ;
//   - entrer rend une session à CETTE entreprise, sous le nom de la personne, avec les droits d'un administrateur ; ses autres sessions
//     n'y voient rien, et celle-ci ne voit rien d'autre : ni son compte, ni ses entreprises ;
//   - ce qui gouverne l'entreprise reste au client, à la porte comme dans la base : son équipe, son abonnement, sa signature, son RIB…
//   - chaque objet ajouté, changé ou retiré se compte, chaque geste porte l'accès : le client lit ce qui a été fait ;
//   - retiré, rendu, échu, une heure sans rien faire, ou la personne sortie de la direction : la requête suivante est refusée, avec la raison ;
//   - un lot de factures confié au serveur pendant l'accès se lit jusqu'au bout, l'accès fini compris : rien ne se perd.
import fs from 'node:fs';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { lireLaDemande } from '../../serveur/achats/lecture-fond.ts';
import type { ReponseIA } from '../../serveur/achats/lecture-ia.ts';
import { creerApp, VERSION, type Route } from '../../serveur/app.ts';
import { creerPool, enTantQue, pendantLIntervention } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { GESTES } from '../../serveur/porte/gestes.ts';
import { routesDuServeur } from '../../serveur/principal.ts';
import { lireAcces } from '../../serveur/support/acces.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
let horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
let app: FastifyInstance, routes: Route<never>[];

type Corps = Record<string, unknown> & { id: string; motif: string };
async function appeler(methode: string, url: string, jeton?: string, corps?: unknown): Promise<{ statut: number; corps: Corps }> {
  const r = await app.inject({ method: methode as 'GET', url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.body ? r.json() : {} as Corps };
}
let n = 0;
async function personne(prenom: string) {
  const email = `modifier-${prenom.toLowerCase()}${++n}-${Math.random().toString(36).slice(2, 7)}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} Essai${n}`, motDePasse: MDP });
  const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
  const qui = await quiEst(ctx, jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  return { email, jeton, id: qui.utilisateur, secret: secret ?? '' };
}
type Personne = Awaited<ReturnType<typeof personne>>;
async function equipe(prenom: string, role: 'direction' | 'support') {
  const p = await personne(prenom);
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const k = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(p.secret), horloge.getTime()) });
  expect(k.corps.etat, JSON.stringify(k.corps)).toBe('connecte');
  return { ...p, console: String(k.corps.jeton) };
}
type Equipier = Awaited<ReturnType<typeof equipe>>;
async function entreprise(nom: string) {
  const p = await personne('Nadia');
  const ent = String((await appeler('POST', '/entreprises', p.jeton, { raisonSociale: nom })).corps.id);
  const objets: [string, string, unknown][] = [['_racine', 'company', { name: nom, rib: '08001000000001234538', bank: 'BIAT', city: 'Tunis' }], ['clients', 'c1', { id: 'c1', name: 'Hôtel Dar El Marsa' }],
    ['suppliers', 's1', { id: 's1', name: 'Bois du Nord' }], ['payslips', 'b1', { id: 'b1', employeeId: 'e1', net: 1200 }]];
  for (const [collection, cle, contenu] of objets) {
    await admin.query('insert into socle.dossier_v10 (entreprise, collection, cle, rang, contenu) values ($1, $2, $3, $4, $5)', [ent, collection, cle, collection === '_racine' ? null : 0, JSON.stringify(contenu)]);
  }
  return { ent, p };
}
const demander = (m: Equipier, ent: string, modifier = true) => appeler('POST', '/console/support/acces', m.console, { entreprise: ent, demande: null, motif: 'Importer ton catalogue avec toi', modifier });
const repondre = (ent: string, p: Personne, acces: string, plus: Record<string, unknown> = {}) => appeler('POST', `/entreprises/${ent}/acces-support/${acces}/repondre`, p.jeton, { accorder: true, heures: 2, ...plus });
const entrer = (m: Equipier, acces: string) => appeler('POST', `/console/support/acces/${acces}/entrer`, m.console);
const vu = async (ent: string, p: Personne) => lireAcces((await appeler('GET', `/entreprises/${ent}/acces-support`, p.jeton)).corps.acces)[0];
const dossier = async (ent: string, jeton: string) => (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string; contenu: Record<string, unknown>; revision: number }[];
// Un accès en modification, ouvert : l'entreprise, sa propriétaire, l'accès, et le jeton de l'intervention.
async function ouvert(nom: string, m: Equipier) {
  const { ent, p } = await entreprise(nom), acces = (await demander(m, ent)).corps.id;
  expect((await repondre(ent, p, acces)).statut).toBe(200);
  const e = await entrer(m, acces);
  expect(e.statut, JSON.stringify(e.corps)).toBe(201);
  return { ent, p, acces, jeton: String(e.corps.jeton), entre: e.corps };
}

let direction: Equipier, support: Equipier;
beforeAll(async () => {
  await admin.connect();
  routes = routesDuServeur(ctx, { veille: null });
  app = creerApp(ctx, routes);
  await app.ready();
  direction = await equipe('Amira', 'direction');
  support = await equipe('Karim', 'support');
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('l\'accès du support en modification', () => {
  it('la direction demande à modifier, le support non ; le client voit ce qu\'on lui demande, et peut n\'accorder que la lecture', async () => {
    const { ent, p } = await entreprise('Menuiserie Zaghouan');
    expect((await demander(support, ent)).corps.motif).toMatch(/ne permet pas ce geste/);
    const a = (await demander(direction, ent)).corps.id;
    expect(await vu(ent, p)).toMatchObject({ id: a, etat: 'demande', demandeur: 'Amira', modifier: true, modifierAccorde: false, changements: [] });
    expect((await entrer(direction, a)).corps.motif).toMatch(/n'a pas encore accordé/);
    expect((await repondre(ent, p, a, { lecture: true })).statut).toBe(200);
    expect(await vu(ent, p)).toMatchObject({ etat: 'actif', modifier: true, modifierAccorde: false });
    // La lecture s'ouvre, l'entrée non, et le refus dit quoi faire.
    expect((await appeler('GET', `/console/support/acces/${a}/dossier?page=clients`, direction.console)).statut).toBe(200);
    expect(await entrer(direction, a)).toMatchObject({ statut: 403, corps: { motif: 'L\'entreprise n\'a accordé que la lecture : ouvre son dossier en lecture.' } });
    expect((await admin.query('select count(*)::int n from socle.session where intervention = $1', [a])).rows[0].n).toBe(0);
    // Une demande de lecture ne devient jamais plus que cela.
    const b = await entreprise('Couture Rades'), l = (await demander(support, b.ent, false)).corps.id;
    await repondre(b.ent, b.p, l);
    expect(await vu(b.ent, b.p)).toMatchObject({ etat: 'actif', modifier: false, modifierAccorde: false });
    await expect(admin.query('update plateforme.acces_support set modifier_accorde = true where id = $1', [l])).rejects.toThrow(/acces_support_modifier_accorde/);
  });

  it('pendant l\'accès, elle travaille sous son nom, la paie comprise ; le client lit ce qui a été ajouté, changé, retiré', async () => {
    const { ent, p, acces, jeton, entre } = await ouvert('Décor Sidi Bou', direction);
    expect(entre).toMatchObject({ entreprise: ent, nom: 'Décor Sidi Bou', moi: expect.stringMatching(/^Amira/) });
    const objets = await dossier(ent, jeton);
    expect(objets.map((o) => o.collection).sort()).toEqual(['_racine', 'clients', 'payslips', 'suppliers']);
    const c1 = objets.find((o) => o.cle === 'c1'), s1 = objets.find((o) => o.cle === 's1');
    const range = await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [
      ...['Lanterne', 'Plateau', 'Coussin'].map((label, i) => ({ collection: 'catalog', cle: `a${i}`, rang: i, revision: null, contenu: { id: `a${i}`, label, unitPrice: 12 } })),
      { collection: 'clients', cle: 'c1', rang: 0, revision: c1?.revision, contenu: { ...c1?.contenu, phone: '71 000 000' } },
      { collection: 'purchases', cle: 'p1', rang: 0, revision: null, contenu: { id: 'p1', kind: 'depense', subject: 'Gazole', date: '2026-11-02', lines: [] } },
      { collection: 'suppliers', cle: 's1', rang: null, revision: s1?.revision, contenu: null }] });
    expect(range.statut, JSON.stringify(range.corps)).toBe(200);
    expect((await admin.query(`select distinct cree_par from socle.dossier_v10 where entreprise = $1 and collection = 'catalog'`, [ent])).rows).toEqual([{ cree_par: direction.id }]);
    // Le client lit qui l'a saisi, alors que cette personne n'est pas de son équipe ; une entreprise qui n'a rien accordé, non.
    expect((await appeler('GET', `/entreprises/${ent}/dossier-v10`, p.jeton)).corps.saisiPar).toEqual({ p1: 'Amira' });
    const noms = (jeton: Personne) => enTantQue(pool, jeton.id, async (tx) => (await tx.query('select count(*)::int n from socle.utilisateur where id = $1', [direction.id])).rows[0].n as number);
    expect([await noms(p), await noms((await entreprise('Autre Maison')).p)]).toEqual([1, 0]);
    expect(await vu(ent, p)).toMatchObject({ etat: 'actif', modifierAccorde: true, changements: [
      { collection: 'catalog', quoi: 'ajoute', n: 3 }, { collection: 'clients', quoi: 'change', n: 1 }, { collection: 'purchases', quoi: 'ajoute', n: 1 }, { collection: 'suppliers', quoi: 'retire', n: 1 }] });
    // Ce que l'application range d'elle-même en s'ouvrant (une partie vide, le compteur des numéros) ne se dit pas, mais la trace le garde.
    await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'projects', rang: null, revision: null, contenu: [] }, { collection: '_racine', cle: 'version', rang: null, revision: null, contenu: 3 }] });
    expect((await vu(ent, p))?.changements.filter((x) => x.collection === '_racine')).toEqual([]);
    expect((await admin.query(`select cle from plateforme.changement_support where acces = $1 and collection = '_racine' order by 1`, [acces])).rows.map((x) => x.cle)).toEqual(['projects', 'version']);
    // Le même objet changé deux fois ne compte qu'une fois ; ce que le client fait pendant ce temps ne se compte pas.
    const c2 = (await dossier(ent, jeton)).find((o) => o.cle === 'c1');
    await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: 'clients', cle: 'c1', rang: 0, revision: c2?.revision, contenu: { ...c2?.contenu, city: 'Sousse' } }] });
    await appeler('POST', `/entreprises/${ent}/dossier-v10`, p.jeton, { changements: [{ collection: 'clients', cle: 'c9', rang: 1, revision: null, contenu: { id: 'c9', name: 'Café des Nattes' } }] });
    expect((await vu(ent, p))?.changements).toEqual([{ collection: 'catalog', quoi: 'ajoute', n: 3 }, { collection: 'clients', quoi: 'change', n: 1 }, { collection: 'purchases', quoi: 'ajoute', n: 1 }, { collection: 'suppliers', quoi: 'retire', n: 1 }]);
    // La console le lit de même ; le journal dit l'entrée ; la piste d'audit porte l'accès sur ce que la personne du support a fait, sur rien d'autre.
    const [vuParElle] = lireAcces((await appeler('GET', `/console/support/acces?client=${ent}`, direction.console)).corps.acces);
    expect(vuParElle).toMatchObject({ aMoi: true, modifierAccorde: true, changements: expect.arrayContaining([{ collection: 'catalog', quoi: 'ajoute', n: 3 }]) });
    expect((await admin.query('select geste from plateforme.geste_console where entreprise = $1 order by le, id', [ent])).rows.map((r) => r.geste)).toEqual(['support.acces_demander', 'support.acces_entrer']);
    const audit = (await admin.query('select utilisateur, intervention from socle.audit where entreprise = $1', [ent])).rows as { utilisateur: string; intervention: string | null }[];
    expect(audit.filter((a) => a.utilisateur === direction.id).every((a) => a.intervention === acces)).toBe(true);
    expect(audit.filter((a) => a.utilisateur !== direction.id).every((a) => a.intervention === null)).toBe(true);
  });

  it('la page ouverte se note par la session de l\'application, « J\'ai fini » rend l\'accès ; ces deux gestes ne servent à personne d\'autre', async () => {
    const { ent, p, acces, jeton } = await ouvert('Verrerie Gammarth', direction), voisine = await entreprise('Verrerie Voisine');
    const page = (j: string, nom: unknown, e = ent) => appeler('POST', `/entreprises/${e}/acces-support/page`, j, { page: nom });
    expect([(await page(jeton, 'catalogue')).statut, (await page(jeton, 'catalogue')).statut, (await page(jeton, 'achats')).statut]).toEqual([200, 200, 200]);
    // (« dashboard » : l'entrée, sous le nom que l'écran lui donne.) Une page relue dans la minute ne se note pas deux fois.
    expect((await vu(ent, p))?.lectures.map((l) => l.page).sort()).toEqual(['achats', 'catalogue', 'dashboard']);
    expect((await page(jeton, 'client/<b>')).statut).toBe(400);
    expect((await page(jeton, 'achats', voisine.ent)).statut).toBe(404);
    for (const geste of ['page', 'rendre']) {
      const r = await appeler('POST', `/entreprises/${ent}/acces-support/${geste}`, p.jeton, geste === 'page' ? { page: 'achats' } : undefined);
      expect([r.statut, r.corps.motif], geste).toEqual([403, 'Ce geste ne sert qu\'au support de SkanFact, pendant un accès que l\'entreprise lui a accordé.']);
    }
    expect((await appeler('POST', `/entreprises/${ent}/acces-support/rendre`, jeton)).statut).toBe(200);
    expect(await vu(ent, p)).toMatchObject({ etat: 'fini', closLe: expect.any(String) });
    expect((await admin.query('select geste, role, motif from plateforme.geste_console where entreprise = $1 order by le desc, id desc limit 1', [ent])).rows)
      .toEqual([{ geste: 'support.acces_clore', role: 'direction', motif: 'Importer ton catalogue avec toi' }]);
    expect((await admin.query('select clos_le is not null rendu from plateforme.acces_support where id = $1', [acces])).rows).toEqual([{ rendu: true }]);
  });

  it('ce qui gouverne l\'entreprise reste au client : à la porte, pour chaque route, et dans la base', async () => {
    const { ent, p, acces, jeton } = await ouvert('Atelier Hammamet', direction);
    const gardees = routes.filter((r) => GESTES.get(r.geste)?.horsSupport), codes = [...new Set(gardees.map((r) => r.geste))];
    // L'équipe, l'abonnement, le cabinet, la signature, l'export, les clés, les messages : chaque route de ces gestes refuse, en nommant le geste.
    expect(codes).toEqual(expect.arrayContaining(['socle.equipe.gerer', 'socle.abonnement.payer', 'socle.cabinet.choisir', 'socle.support.autoriser', 'socle.export_complet', 'socle.cles_api.gerer', 'ventes.facture.signer', 'messagerie.ecrire', 'messagerie.lire']));
    const passees: string[] = [];
    let refusees = 0;
    for (const r of gardees) {
      const url = r.chemin.replace(':entreprise', ent).replace(/:[a-zA-Z]+/g, '00000000-0000-4000-8000-000000000000');
      const x = await appeler(r.methode, url, jeton, r.methode === 'GET' ? undefined : {});
      if (x.statut === 403 && /le support de SkanFact ne peut pas/i.test(x.corps.motif)) refusees++;
      else if (x.statut !== 400) passees.push(`${r.methode} ${r.chemin} : ${x.statut}`);
    }
    // (Une route qui vérifie d'abord son corps répond 400 à un corps vide : celles-là ne se comptent pas.)
    expect([passees, refusees > 25]).toEqual([[], true]);
    expect(await appeler('POST', `/entreprises/${ent}/invitations`, jeton, { email: 'intrus@exemple.tn', roles: ['administrateur'] })).toMatchObject({ statut: 403, corps: { motif: expect.stringContaining('ce geste lui reste') } });
    // Le RIB où l'entreprise est payée : refusé ; le reste de sa fiche, non.
    const fiche = (await dossier(ent, jeton)).find((o) => o.cle === 'company');
    const poser = (contenu: unknown) => appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements: [{ collection: '_racine', cle: 'company', rang: null, revision: fiche?.revision, contenu }] });
    expect(await poser({ ...fiche?.contenu, rib: '08001000000009999999' })).toMatchObject({ corps: { motif: expect.stringContaining('RIB de l\'entreprise se change par elle seule') } });
    expect(await poser({ ...fiche?.contenu, signatureImage: 'data:image/png;base64,AAAA' })).toMatchObject({ corps: { motif: expect.stringContaining('signature de l\'entreprise se posent par elle seule') } });
    expect((await poser({ ...fiche?.contenu, city: 'Nabeul' })).statut).toBe(200);
    // La base elle-même refuse, si une route venait à manquer sa garde.
    const enBase = (sql: string, v: unknown[]) => pendantLIntervention(acces, () => enTantQue(pool, direction.id, (tx) => tx.query(sql, v)));
    await expect(enBase('select socle.inviter($1, $2, $3, $4, $5)', [ent, 'intrus@exemple.tn', ['administrateur'], 'empreinte', new Date(Date.now() + 86_400_000)])).rejects.toThrow(/ce geste reste à l'entreprise/);
    await expect(enBase('select socle.creer_cle_api($1, $2, $3, $4, $5, $6)', [ent, 'Clé', 'sk_x', 'empreinte', ['ventes.pieces.voir'], new Date(Date.now() + 86_400_000)])).rejects.toThrow(/ce geste reste à l'entreprise/);
    for (const [table, sql] of [['membre', 'update socle.membre set actif = false where entreprise = $1'], ['acces_support', 'update plateforme.acces_support set fin = fin + interval \'1 day\' where entreprise = $1']] as const) {
      const tx = await admin.query('begin').then(() => admin.query('select set_config(\'app.intervention\', $1, true)', [acces])).then(() => admin.query(sql, [ent])).then(() => 'passé', (e: Error) => e.message);
      await admin.query('rollback');
      expect(tx, table).toMatch(/ce geste reste à l'entreprise/);
    }
    expect((await admin.query('select count(*)::int n from socle.membre where entreprise = $1 and actif', [ent])).rows[0].n).toBe(1);
    expect((await vu(ent, p))?.changements).toEqual([{ collection: '_racine', quoi: 'change', n: 1 }]);
  });

  it('la session ne sert qu\'à ce dossier, et le dossier qu\'à cette session', async () => {
    const autre = await entreprise('Épicerie Voisine'), { ent, jeton } = await ouvert('Poterie Nabeul', direction);
    // La même personne, par sa session à elle : rien. Une autre entreprise, par cette session : rien. Ses propres affaires : rien.
    expect((await appeler('GET', `/entreprises/${ent}/dossier-v10`, direction.jeton)).statut).toBe(404);
    expect((await appeler('GET', `/entreprises/${autre.ent}/dossier-v10`, jeton)).statut).toBe(404);
    const sienne = String((await appeler('POST', '/entreprises', direction.jeton, { raisonSociale: 'La sienne' })).corps.id);
    expect((await appeler('GET', `/entreprises/${sienne}/dossier-v10`, jeton)).statut).toBe(404);
    const moi = (await appeler('GET', '/moi', jeton)).corps;
    expect((moi.entreprises as { id: string; roles: string[]; parCabinet: boolean }[]).map((e) => [e.id, e.roles, e.parCabinet])).toEqual([[ent, ['administrateur'], false]]);
    const personnelles = routes.filter((r) => !GESTES.has(r.geste) && r.geste !== 'public' && !r.geste.startsWith('console.') && !['compte.voir', 'compte.deconnecter', 'compte.pdf.imprimer'].includes(r.geste));
    expect(personnelles.length).toBeGreaterThan(30);
    const passees: string[] = [];
    for (const r of personnelles) {
      const x = await appeler(r.methode, r.chemin.replace(/:[a-zA-Z]+/g, '00000000-0000-4000-8000-000000000000'), jeton, r.methode === 'GET' ? undefined : {});
      if (!(x.statut === 403 && /ne sert qu'au dossier/.test(x.corps.motif)) && x.statut !== 400) passees.push(`${r.methode} ${r.chemin} : ${x.statut}`);
    }
    expect(passees).toEqual([]);
    // La console ne la reconnaît pas non plus.
    expect((await appeler('GET', '/console/moi', jeton)).statut).toBe(401);
  });

  it('le client lit ce qui reste, une fois par objet : un import annulé puis refait, un article corrigé, un fournisseur retiré puis remis', async () => {
    const { ent, p, acces, jeton } = await ouvert('Brocante Sousse', direction);
    const article = (cle: string, plus: Record<string, unknown> = {}) => ({ collection: 'catalog', cle, rang: 0, revision: null as number | null, contenu: { id: cle, label: cle, unitPrice: 12, ...plus } as unknown });
    const ranger = async (changements: unknown[]) => { const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, jeton, { changements }); expect(r.statut, JSON.stringify(r.corps)).toBe(200); };
    const revision = async (cle: string) => (await dossier(ent, jeton)).find((o) => o.cle === cle)?.revision;
    await ranger(['a0', 'a1', 'a2'].map((c) => article(c)));
    for (const c of ['a0', 'a1', 'a2']) await ranger([{ ...article(c), revision: await revision(c), contenu: null }]);
    await ranger(['b0', 'b1'].map((c) => article(c)));
    await ranger([{ ...article('b0', { unitPrice: 15 }), revision: await revision('b0') }]);
    const s1 = (await dossier(ent, jeton)).find((o) => o.cle === 's1');
    await ranger([{ collection: 'suppliers', cle: 's1', rang: 0, revision: s1?.revision, contenu: null }]);
    await ranger([{ collection: 'suppliers', cle: 's1', rang: 0, revision: null, contenu: s1?.contenu }]);
    expect((await vu(ent, p))?.changements).toEqual([{ collection: 'catalog', quoi: 'ajoute', n: 2 }, { collection: 'suppliers', quoi: 'change', n: 1 }]);
    // La trace garde aussi ce qui est venu puis reparti.
    expect((await admin.query('select cle, avant, apres from plateforme.changement_support where acces = $1 order by cle', [acces])).rows).toEqual([
      ...['a0', 'a1', 'a2'].map((cle) => ({ cle, avant: false, apres: false })), { cle: 'b0', avant: false, apres: true }, { cle: 'b1', avant: false, apres: true }, { cle: 's1', avant: true, apres: true }]);
  });

  it('un lot de factures confié au serveur se lit au nom de la personne du support ; l\'accès fini, même pendant la lecture, au nom de qui l\'avait accordé', async () => {
    const lue: ReponseIA = { estUneFacture: true, fournisseur: 'Bureau Plus Sfax', matricules: [], numero: 'BP-7001', date: '2026-10-05', echeance: null, objet: null, devise: 'TND',
      lignes: [{ designation: 'Ramettes A4', quantite: '11', prixUnitaire: '12.350', remise: null, tauxTva: '19', totalHT: '135.850' }], totalHT: '135.850', totalTVA: '25.812', timbre: '1.000', fodec: null, retenue: null,
      totalTTC: '162.662', netAPayer: '162.662', ou: [], doutes: [] };
    let pendant: () => Promise<unknown> = async () => undefined;
    const contexte: Contexte = { ...ctx, lecteurIA: { disponible: true, lire: async () => { await pendant(); return lue; } } };
    const photo = fs.readFileSync(path.join(import.meta.dirname, '../donnees/lecture/quincaillerie-photo.jpg')).toString('base64');
    const { ent, p, acces, jeton } = await ouvert('Papeterie Kram', direction);
    const pile = async () => (await admin.query(`select contenu->>'nom' nom, contenu->>'statut' statut, cree_par from socle.dossier_v10 where entreprise = $1 and collection = 'aVerifier' order by rang`, [ent])).rows as { nom: string; statut: string; cree_par: string }[];
    // La pièce déposée et sa lecture demandée, comme la route le fait ; mise de côté un jour, que ce lecteur-ci la lise (la base sert à d'autres essais).
    const confier = async (nom: string) => {
      const fiche = (await appeler('POST', `/entreprises/${ent}/pieces-jointes`, jeton, { nom, contenu: photo })).corps as unknown as { file: string };
      const r = await pendantLIntervention(acces, () => enTantQue(pool, direction.id, (tx) => tx.query(`insert into achats.lecture_attente (entreprise, piece, nom, lot, rang, fiche, demande_par, prochain_essai)
        values ($1, $2, $3, 'lot', 0, $4::jsonb, $5, now() + interval '1 day') returning id`, [ent, fiche.file, nom, JSON.stringify(fiche), direction.id])));
      return { id: String(r.rows[0]?.id), entreprise: ent };
    };
    expect(await lireLaDemande(contexte, await confier('pendant.jpg'))).toBe('lue');
    expect(await pile()).toEqual([{ nom: 'pendant.jpg', statut: 'lue', cree_par: direction.id }]);
    expect((await vu(ent, p))?.changements).toEqual([{ collection: 'aVerifier', quoi: 'ajoute', n: 1 }]);
    const [encore, coupee] = [await confier('apres.jpg'), await confier('coupee.jpg')];
    pendant = () => appeler('POST', `/entreprises/${ent}/acces-support/rendre`, jeton);
    expect(await lireLaDemande(contexte, coupee)).toBe('lue');
    expect((await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).statut).toBe(401);
    pendant = async () => undefined;
    expect(await lireLaDemande(contexte, encore)).toBe('lue');
    expect(await pile()).toEqual([{ nom: 'pendant.jpg', statut: 'lue', cree_par: direction.id }, { nom: 'coupee.jpg', statut: 'lue', cree_par: p.id }, { nom: 'apres.jpg', statut: 'lue', cree_par: p.id }]);
    expect((await admin.query('select count(*)::int n from achats.lecture_attente where entreprise = $1', [ent])).rows[0].n).toBe(0);
  }, 60_000);

  it('retiré, rendu, échu, une heure sans rien faire, ou sortie de la direction : la requête suivante est refusée, avec la raison', async () => {
    const essai = async (nom: string, fermer: (o: Awaited<ReturnType<typeof ouvert>>) => Promise<unknown>, m = direction) => {
      const o = await ouvert(nom, m);
      expect((await appeler('GET', `/entreprises/${o.ent}/dossier-v10`, o.jeton)).statut).toBe(200);
      const avant = horloge;
      await fermer(o);
      const r = await appeler('POST', `/entreprises/${o.ent}/dossier-v10`, o.jeton, { changements: [{ collection: 'clients', cle: 'trop-tard', rang: 9, revision: null, contenu: { id: 'trop-tard', name: 'Trop tard' } }] });
      horloge = avant;
      expect((await admin.query(`select count(*)::int n from socle.dossier_v10 where entreprise = $1 and cle = 'trop-tard'`, [o.ent])).rows[0].n).toBe(0);
      return [r.statut, r.corps.intervention, r.corps.motif];
    };
    expect(await essai('Retiré', (o) => appeler('POST', `/entreprises/${o.ent}/acces-support/${o.acces}/retirer`, o.p.jeton))).toEqual([401, 'retire', 'L\'entreprise a retiré cet accès.']);
    expect(await essai('Rendu', (o) => appeler('POST', `/console/support/acces/${o.acces}/clore`, direction.console))).toEqual([401, 'fini', 'Cet accès est rendu.']);
    // « J'ai fini », depuis l'application même : la session de la console a pu se fermer pendant un long import.
    expect(await essai('Rendu ici', (o) => appeler('POST', `/entreprises/${o.ent}/acces-support/rendre`, o.jeton))).toEqual([401, 'fini', 'Cet accès est rendu.']);
    expect(await essai('Échu', async () => { horloge = new Date(horloge.getTime() + 2 * 3_600_000 + 1000); })).toEqual([401, 'echu', 'Cet accès est fini : ses heures sont passées.']);
    expect(await essai('Inactif', async () => { horloge = new Date(horloge.getTime() + 3_600_000 + 1000); })).toEqual([401, 'inactif', expect.stringMatching(/après une heure sans rien faire/)]);
    const m = await equipe('Sonia', 'direction');
    expect((await essai('Sortie', () => admin.query(`update plateforme.equipe set role = 'support' where utilisateur = $1`, [m.id]), m)).slice(0, 2)).toEqual([401, 'inactif']);
  });
});
