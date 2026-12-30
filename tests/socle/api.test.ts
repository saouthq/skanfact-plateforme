// L'API du socle, jouée de bout en bout par des requêtes (sans réseau) contre la vraie base :
// chaque route déclare son geste (03 D2), l'équipe suit ses règles (D4 à D6), la trace se lit
// page par page et ne se modifie jamais.

import path from 'node:path';
import { createHash } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import pg from 'pg';
import type { FastifyInstance } from 'fastify';
import { creerApp, RouteSansGeste, VERSION } from '../../serveur/app.ts';
import { creerPool, enTantQue } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { cabinetQuiExigeLeCode } from './cabinet-tenu.ts';

const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date('2026-10-01T08:00:00Z');
const ctx: Contexte = {
  pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')),
  maintenant: () => horloge, sms: { envoyer: async () => {} },
};
const MDP = 'Un-bon-mot-de-passe';

let app: FastifyInstance;

type Reponse = { statut: number; corps: Record<string, unknown> & { motif?: string } };
async function appeler(methode: 'GET' | 'POST' | 'PUT' | 'DELETE', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({
    method: methode, url: VERSION + url,
    headers: jeton ? { authorization: `Bearer ${jeton}` } : {},
    ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }),
  });
  return { statut: r.statusCode, corps: r.json() };
}

let n = 0;
// Une personne neuve (adresse unique), inscrite et connectée par l'API.
async function personne(prenom: string) {
  const email = `${prenom}${++n}@exemple.tn`;
  expect((await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: MDP })).statut).toBe(201);
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  expect(c.corps.etat).toBe('connecte');
  const jeton = String(c.corps.jeton);
  const id = String((await appeler('GET', '/moi', jeton)).corps.id);
  return { email, jeton, id };
}
const mettreLeCode = async (jeton: string) => expect((await appeler('POST', '/moi/code', jeton, { methode: 'application' })).statut).toBe(200);
async function entrepriseDe(p: { jeton: string }) {
  const r = await appeler('POST', '/entreprises', p.jeton, { raisonSociale: 'Menuiserie de l\'essai' });
  expect(r.statut).toBe(201);
  await mettreLeCode(p.jeton);
  return String(r.corps.id);
}
async function membreId(entreprise: string, utilisateur: string) {
  return (await admin.query('select id from socle.membre where entreprise = $1 and utilisateur = $2', [entreprise, utilisateur])).rows[0].id as string;
}
async function inviter(entreprise: string, jeton: string, email: string, roles: string[]) {
  const r = await appeler('POST', `/entreprises/${entreprise}/invitations`, jeton, { email, roles });
  expect(r.statut).toBe(201);
  return String(r.corps.jeton);
}

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, routesSocle(ctx, () => horloge));
  await app.ready();
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('chaque route déclare son geste (03 D2)', () => {
  const traiter = async () => ({ corps: {} });
  it('une route sans geste, ou avec un geste inconnu, empêche le serveur de démarrer', () => {
    expect(() => creerApp(ctx, [{ methode: 'GET', chemin: '/x', geste: '', traiter }])).toThrow(RouteSansGeste);
    expect(() => creerApp(ctx, [{ methode: 'GET', chemin: '/x', geste: 'socle.nimporte.quoi', traiter }])).toThrow(/geste inconnu/);
  });

  it('un geste d\'entreprise porte :entreprise dans son chemin, et lui seul', () => {
    expect(() => creerApp(ctx, [{ methode: 'GET', chemin: '/equipe', geste: 'socle.equipe.gerer', traiter }])).toThrow(RouteSansGeste);
    expect(() => creerApp(ctx, [{ methode: 'GET', chemin: '/entreprises/:entreprise/moi', geste: 'compte.voir', traiter }])).toThrow(RouteSansGeste);
  });

  it('sans session : 401 et le bouton qui mène à la connexion', async () => {
    const r = await appeler('GET', '/moi');
    expect(r).toEqual({ statut: 401, corps: { motif: 'Connecte-toi pour continuer.', bouton: 'connexion' } });
  });

  it('un corps qui ne va pas : 400, et le champ en cause', async () => {
    const r = await appeler('POST', '/inscription', undefined, { email: 'pas-une-adresse', nom: 'X', motDePasse: MDP });
    expect(r.statut).toBe(400);
    expect(r.corps.champ).toBe('email');
  });

  // (1.390.450) La base refuse le caractère nul : une seule désignation copiée d'un tableur faisait échouer tout l'enregistrement.
  it('un caractère nul dans un texte se retire à l\'entrée ; écrit en toutes lettres, il reste', async () => {
    const { jeton } = await personne('nul');
    await mettreLeCode(jeton);
    const r = await appeler('POST', '/entreprises', jeton, { raisonSociale: 'Atelier\u0000 du \\u0000 port' });
    expect(r.statut).toBe(201);
    const { rows } = await admin.query<{ raison_sociale: string }>('select raison_sociale from socle.entreprise where id = $1', [r.corps.id]);
    expect(rows[0]?.raison_sociale).toBe('Atelier du \\u0000 port');
  });

  it('un JSON cassé, une adresse qui ne mène à rien, un corps trop gros : un refus en français, jamais la phrase de la bibliothèque (BACK-8)', async () => {
    const brut = async (method: 'POST' | 'PATCH', url: string, payload: string) => {
      const r = await app.inject({ method, url: VERSION + url, headers: { 'content-type': 'application/json' }, payload });
      return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
    };
    expect(await brut('POST', '/inscription', '{pas du json')).toEqual({ statut: 400, corps: { motif: 'Ce qui a été envoyé n\'est pas un JSON lisible : rien n\'a été enregistré.' } });
    expect(await brut('PATCH', '/moi/rien', '{}')).toEqual({ statut: 404, corps: { motif: 'Cette adresse ne mène à rien : vérifie le chemin et la méthode.' } });
    const gros = await brut('POST', '/inscription', JSON.stringify({ email: 'x@exemple.tn', nom: 'x'.repeat(3_000_000) }));
    expect(gros).toEqual({ statut: 413, corps: { motif: 'Ce qui a été envoyé est trop gros pour cette adresse : rien n\'a été enregistré.' } });
  });

  // Vu le 19/10/2026 : une adresse qui a déjà son compte recevait « une erreur de notre côté » (500, et une panne notée
  // pour l'exploitant), ce qui disait justement qu'elle existe. On ne dit jamais si une adresse a un compte (docs/entree.md).
  it('s\'inscrire avec une adresse qui a déjà son compte : la même réponse qu\'une inscription, rien de changé, et le lien du mot de passe oublié par e-mail', async () => {
    const deja = await personne('dejala');
    const neuve = `neuve${++n}@exemple.tn`;
    const pannes: string[] = [];
    const erreur = console.error;
    console.error = (...x: unknown[]) => { pannes.push(x.map(String).join(' ')); };
    try {
      const r1 = await appeler('POST', '/inscription', undefined, { email: neuve, nom: 'Neuve', motDePasse: MDP });
      const r2 = await appeler('POST', '/inscription', undefined, { email: deja.email, nom: 'Une autre', motDePasse: 'Un-tout-autre-mot-de-passe' });
      expect(r2).toEqual(r1);
      expect(r2.statut).toBe(201);
      // Ni panne notée, ni compte changé : l'ancien mot de passe ouvre toujours, le nouveau non, et le nom n'a pas bougé.
      expect(pannes.filter((p) => /inscription|23505/.test(p))).toEqual([]);
      expect((await appeler('POST', '/connexion', undefined, { email: deja.email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.etat).toBe('connecte');
      expect((await appeler('POST', '/connexion', undefined, { email: deja.email, motDePasse: 'Un-tout-autre-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).statut).toBe(401);
      expect((await admin.query('select nom from socle.utilisateur where email = $1', [deja.email])).rows).toEqual([{ nom: `dejala ${n - 1}` }]);
    } finally { console.error = erreur; }
    // Un serveur qui sait envoyer un e-mail : le lien du mot de passe oublié part à l'adresse, avec un texte qui dit ce qui
    // s'est passé ; une adresse neuve, rien.
    const partis: { a: string; objet: string; texte: string }[] = [];
    const ctxCourriel: Contexte = { ...ctx, courriel: { envoi: { envoyer: async (c) => { partis.push(c); } }, adresse: () => 'https://app.exemple.tn' } };
    const avec = creerApp(ctxCourriel, routesSocle(ctxCourriel, () => horloge));
    try {
      const r = await avec.inject({ method: 'POST', url: `${VERSION}/inscription`, payload: { email: deja.email, nom: 'Encore', motDePasse: 'Un-tout-autre-mot-de-passe' } });
      expect(r.statusCode).toBe(201);
      await expect.poll(() => partis.length).toBe(1);
      expect(partis[0]).toMatchObject({ a: deja.email, objet: 'Ton compte SkanFact existe déjà' });
      expect(partis[0]?.texte).toMatch(/a voulu créer un compte SkanFact avec cette adresse, qui en a déjà un : rien n'a été créé ni changé[\s\S]*https:\/\/app\.exemple\.tn\/\?reinitialiser=/);
      await avec.inject({ method: 'POST', url: `${VERSION}/inscription`, payload: { email: `neuve${++n}@exemple.tn`, nom: 'Neuve', motDePasse: MDP } });
      expect(partis).toHaveLength(1);
    } finally { await avec.close(); }
  });
});

describe('le code sur le téléphone se juge à chaque requête', () => {
  // Depuis le 09/10/2026 (décision de Skander, 03 § 6), seul un comptable de cabinet doit avoir le code.
  it('une session ouverte avant de devenir comptable d\'un cabinet doit mettre le code en place avant tout', async () => {
    const alice = await personne('alice');
    await cabinetQuiExigeLeCode(pool, admin, alice.id, 'Cabinet sans code');
    const bloque = await appeler('POST', '/entreprises', alice.jeton, { raisonSociale: 'Société du cabinet' });
    expect(bloque.statut).toBe(403);
    expect(bloque.corps.bouton).toBe('compte.code.configurer');
    await mettreLeCode(alice.jeton);
    expect((await appeler('POST', '/entreprises', alice.jeton, { raisonSociale: 'Société du cabinet' })).statut).toBe(201);
  });

  it('un propriétaire continue sans code du téléphone : recommandé, jamais imposé', async () => {
    const alice = await personne('alice');
    const r = await appeler('POST', '/entreprises', alice.jeton, { raisonSociale: 'Société sans code' });
    expect((await appeler('GET', `/entreprises/${String(r.corps.id)}/equipe`, alice.jeton)).statut).toBe(200);
    expect((await appeler('GET', '/moi', alice.jeton)).corps).toMatchObject({ codeAConfigurer: false, compte: { codeExige: false } });
  });
});

describe('l\'équipe (03 D4 à D6)', () => {
  it('inviter, accepter : l\'invité reçoit ce qu\'on lui donne, une seule fois, à sa propre adresse', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    const jeton = await inviter(ent, alice.jeton, bob.email.toUpperCase(), ['commercial']);
    // La base ne garde que l'empreinte du lien.
    const gardees = (await admin.query('select jeton_empreinte from socle.invitation where entreprise = $1', [ent])).rows;
    expect(gardees.map((g) => g.jeton_empreinte)).toEqual([createHash('sha256').update(jeton).digest('hex')]);

    const carla = await personne('carla');
    const refus = await appeler('POST', '/invitations/accepter', carla.jeton, { jeton });
    expect(refus).toMatchObject({ statut: 403, corps: { motif: 'Cette invitation a été envoyée à une autre adresse.' } });

    expect((await appeler('POST', '/invitations/accepter', bob.jeton, { jeton })).statut).toBe(200);
    const encore = await appeler('POST', '/invitations/accepter', bob.jeton, { jeton });
    expect(encore.statut).toBe(403);
    expect(encore.corps.motif).toMatch(/plus valable/);

    const equipe = (await appeler('GET', `/entreprises/${ent}/equipe`, bob.jeton)).corps.membres as { utilisateur: string; roles: string[] }[];
    expect(equipe.find((m) => m.utilisateur === bob.id)?.roles).toEqual(['commercial']);
  });

  it('une invitation expirée ne sert plus', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    const jeton = await inviter(ent, alice.jeton, bob.email, ['lecture']);
    await admin.query(`update socle.invitation set expire_le = $1 where entreprise = $2`, [new Date(horloge.getTime() - 1000), ent]);
    expect((await appeler('POST', '/invitations/accepter', bob.jeton, { jeton })).statut).toBe(403);
  });

  it('un refus de rôle nomme qui peut, et le bouton « demander »', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['commercial']) });
    const r = await appeler('POST', `/entreprises/${ent}/invitations`, bob.jeton, { email: 'x@exemple.tn', roles: ['lecture'] });
    expect(r.statut).toBe(403);
    expect(r.corps.bouton).toBe('demander');
    expect((r.corps.qui as { utilisateur: string }[]).map((q) => q.utilisateur)).toEqual([alice.id]);
    // La trace de toute l'entreprise est au propriétaire et à l'administrateur.
    expect((await appeler('GET', `/entreprises/${ent}/trace`, bob.jeton)).statut).toBe(403);
  });

  it('D3 : une entreprise dont on n\'est pas membre répond « introuvable »', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const etranger = await personne('etranger');
    expect(await appeler('GET', `/entreprises/${ent}/equipe`, etranger.jeton)).toEqual({ statut: 404, corps: { motif: 'Introuvable.', qui: [], bouton: null } });
    expect((await appeler('GET', `/entreprises/pas-un-uuid/equipe`, etranger.jeton)).statut).toBe(404);
  });

  it('D6 : personne ne se donne un droit ; l\'administrateur ne touche ni à son rôle ni au propriétaire', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['commercial']) });
    const mBob = await membreId(ent, bob.id);
    const mAlice = await membreId(ent, alice.id);

    // Alice fait de Bob un administrateur : le code du téléphone lui est recommandé, jamais imposé (09/10/2026).
    expect((await appeler('PUT', `/entreprises/${ent}/membres/${mBob}/roles`, alice.jeton, { roles: ['administrateur'] })).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/equipe`, bob.jeton)).statut).toBe(200);

    const soi = await appeler('PUT', `/entreprises/${ent}/membres/${mBob}/roles`, bob.jeton, { roles: ['administrateur', 'paie'] });
    expect(soi).toMatchObject({ statut: 403, corps: { motif: 'Personne ne change son propre rôle.' } });
    const proprio = await appeler('PUT', `/entreprises/${ent}/membres/${mAlice}/roles`, bob.jeton, { roles: ['lecture'] });
    expect(proprio.statut).toBe(403);
    expect(proprio.corps.motif).toMatch(/propriétaire ne se change pas/);
    const retirer = await appeler('DELETE', `/entreprises/${ent}/membres/${mAlice}`, bob.jeton);
    expect(retirer.statut).toBe(403);
    expect(retirer.corps.motif).toMatch(/ne retire pas le propriétaire/);
    // Le rôle de propriétaire ne se donne pas : il se transfère.
    expect((await appeler('POST', `/entreprises/${ent}/invitations`, bob.jeton, { email: 'z@exemple.tn', roles: ['proprietaire'] })).statut).toBe(400);
    // On ne s'invite pas soi-même (le propriétaire perdrait son rôle en acceptant).
    const moiMeme = await appeler('POST', `/entreprises/${ent}/invitations`, alice.jeton, { email: alice.email, roles: ['lecture'] });
    expect(moiMeme).toMatchObject({ statut: 403, corps: { motif: 'Personne ne s\'invite soi-même.' } });
    // Un membre d'une autre entreprise ne se touche pas depuis celle-ci.
    const autre = await entrepriseDe(await personne('dora'));
    expect((await appeler('PUT', `/entreprises/${autre}/membres/${mBob}/roles`, alice.jeton, { roles: ['lecture'] })).statut).toBe(404);
  });

  it('D4 : le transfert de propriété, accepté par le nouveau ; l\'ancien reste administrateur', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    const carla = await personne('carla');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['commercial']) });
    await appeler('POST', '/invitations/accepter', carla.jeton, { jeton: await inviter(ent, alice.jeton, carla.email, ['lecture']) });

    expect((await appeler('POST', `/entreprises/${ent}/transfert`, alice.jeton, { vers: alice.id })).statut).toBe(403);
    const t = await appeler('POST', `/entreprises/${ent}/transfert`, alice.jeton, { vers: bob.id });
    expect(t.statut).toBe(201);
    const transfert = String(t.corps.id);
    expect((await appeler('POST', `/transferts/${transfert}/accepter`, carla.jeton)).statut).toBe(403);
    expect((await appeler('POST', `/transferts/${transfert}/accepter`, bob.jeton)).statut).toBe(200);

    const roles = async (u: string) => (await admin.query('select roles from socle.membre where entreprise = $1 and utilisateur = $2', [ent, u])).rows[0].roles;
    expect(await roles(alice.id)).toEqual(['administrateur']);
    expect((await roles(bob.id)).sort()).toEqual(['commercial', 'proprietaire']);
    // Alice n'est plus propriétaire : la porte refuse le transfert.
    expect((await appeler('POST', `/entreprises/${ent}/transfert`, alice.jeton, { vers: carla.id })).statut).toBe(403);
  });

  it('D4 : un transfert vers quelqu\'un qui a quitté l\'équipe ne laisse pas l\'entreprise sans propriétaire', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['lecture']) });
    const transfert = String((await appeler('POST', `/entreprises/${ent}/transfert`, alice.jeton, { vers: bob.id })).corps.id);
    expect((await appeler('DELETE', `/entreprises/${ent}/membres/${await membreId(ent, bob.id)}`, alice.jeton)).statut).toBe(200);
    expect((await appeler('POST', `/transferts/${transfert}/accepter`, bob.jeton)).statut).toBe(403);
    const proprietaires = (await admin.query(`select utilisateur from socle.membre where entreprise = $1 and actif and 'proprietaire' = any(roles)`, [ent])).rows;
    expect(proprietaires.map((p) => p.utilisateur)).toEqual([alice.id]);
  });

  // ── Deux propriétaires (0336, docs/equipe.md E10) ──────────────────────────────────────────────────────────────────
  const propriete = (methode: 'POST' | 'DELETE', ent: string, membre: string, jeton: string) => appeler(methode, `/entreprises/${ent}/membres/${membre}/proprietaire`, jeton);
  const equipe = async (ent: string, jeton: string) => ((await appeler('GET', `/entreprises/${ent}/equipe`, jeton)).corps.membres as { id: string; roles: string[]; rang: number | null }[]);
  // Le père ouvre l'entreprise, le fils y est administrateur : l'histoire vraie (30/12/2026).
  async function pereEtFils() {
    const pere = await personne('pere'), fils = await personne('fils');
    const ent = await entrepriseDe(pere);
    await appeler('POST', '/invitations/accepter', fils.jeton, { jeton: await inviter(ent, pere.jeton, fils.email, ['administrateur', 'commercial']) });
    return { ent, pere, fils, mPere: await membreId(ent, pere.id), mFils: await membreId(ent, fils.id) };
  }
  const roleDe = async (membre: string) => (await admin.query('select roles, proprietaire_depuis from socle.membre where id = $1', [membre])).rows[0] as { roles: string[]; proprietaire_depuis: Date | null };

  it('un copropriétaire a le même rôle que le propriétaire ; lui seul le nomme, et une seule fois', async () => {
    const { ent, pere, fils, mPere, mFils } = await pereEtFils();
    // Personne ne se donne un droit : l'administrateur ne se nomme pas, et la porte dit ce qui est refusé.
    const seul = await propriete('POST', ent, mFils, fils.jeton);
    expect(seul.statut).toBe(403);
    expect(String(seul.corps.motif)).toMatch(/nommer un copropriétaire/);
    // La base le refuse elle-même, sans la porte.
    await expect(enTantQue(pool, fils.id, (tx) => tx.query('select socle.nommer_coproprietaire($1, now())', [mFils]))).rejects.toThrow(/seul un propriétaire nomme/);
    expect((await appeler('POST', `/entreprises/${ent}/transfert`, fils.jeton, { vers: pere.id })).statut).toBe(403);

    expect(await propriete('POST', ent, mFils, pere.jeton)).toEqual({ statut: 200, corps: { ok: true } });
    expect((await roleDe(mFils)).roles).toEqual(['proprietaire']);
    // Le plus ancien d'abord, quelle que soit l'horloge (celle de l'essai est en retard de trois mois sur la base).
    const lue = await equipe(ent, fils.jeton);
    expect(lue.map((m) => [m.id, m.rang]).sort()).toEqual([[mPere, 1], [mFils, 2]].sort());
    // Les gestes réservés au propriétaire lui sont ouverts : céder sa place en est un.
    const carla = await personne('carla');
    await appeler('POST', '/invitations/accepter', carla.jeton, { jeton: await inviter(ent, fils.jeton, carla.email, ['lecture']) });
    expect((await appeler('POST', `/entreprises/${ent}/transfert`, fils.jeton, { vers: carla.id })).statut).toBe(201);
    expect((await equipe(ent, pere.jeton)).find((m) => m.roles.includes('lecture'))?.rang).toBeNull();

    const deux = await propriete('POST', ent, mFils, pere.jeton);
    expect(deux).toMatchObject({ statut: 403, corps: { motif: 'Cette personne est déjà propriétaire.' } });
    // On ne cède pas la propriété à qui l'a déjà.
    expect(await appeler('POST', `/entreprises/${ent}/transfert`, pere.jeton, { vers: fils.id })).toMatchObject({ statut: 403, corps: { motif: 'Cette personne est déjà propriétaire.' } });
    // Le journal de l'entreprise le dit, avec les rôles d'avant.
    expect((await admin.query(`select utilisateur, objet_id, avant, apres from socle.audit where entreprise = $1 and geste = 'socle.propriete.nommer'`, [ent])).rows)
      .toEqual([{ utilisateur: pere.id, objet_id: mFils, avant: { roles: ['administrateur', 'commercial'] }, apres: { roles: ['proprietaire'] } }]);
    // Quelqu'un d'une autre entreprise ne s'y nomme pas, et n'y nomme personne.
    const dora = await personne('dora'), autre = await entrepriseDe(dora);
    expect((await propriete('POST', autre, mFils, pere.jeton)).statut).toBe(404);
    for (const geste of ['nommer', 'retirer']) await expect(enTantQue(pool, dora.id, (tx) => tx.query(`select socle.${geste}_coproprietaire($1, now())`, [mFils]))).rejects.toThrow(/membre introuvable/);
    // Ni quelqu'un qui a quitté l'équipe.
    const mCarla = await membreId(ent, carla.id);
    expect((await appeler('DELETE', `/entreprises/${ent}/membres/${mCarla}`, pere.jeton)).statut).toBe(200);
    expect(await propriete('POST', ent, mCarla, pere.jeton)).toMatchObject({ statut: 403, corps: { motif: 'Membre introuvable.' } });
  });

  it('le plus ancien propriétaire reprend la propriété à un copropriétaire, jamais l\'inverse', async () => {
    const { ent, pere, fils, mPere, mFils } = await pereEtFils();
    expect((await propriete('POST', ent, mFils, pere.jeton)).statut).toBe(200);
    expect(await propriete('DELETE', ent, mPere, fils.jeton)).toMatchObject({ statut: 403, corps: { motif: 'Cette personne était propriétaire avant toi : elle peut te reprendre la propriété, pas l\'inverse.' } });
    expect((await roleDe(mPere)).roles).toEqual(['proprietaire']);
    // La propriété que le fils cédait à quelqu'un n'est plus la sienne à céder.
    const carla = await personne('carla');
    await appeler('POST', '/invitations/accepter', carla.jeton, { jeton: await inviter(ent, pere.jeton, carla.email, ['lecture']) });
    const transfert = String((await appeler('POST', `/entreprises/${ent}/transfert`, fils.jeton, { vers: carla.id })).corps.id);
    expect((await propriete('DELETE', ent, mFils, pere.jeton)).statut).toBe(200);
    expect(await roleDe(mFils)).toEqual({ roles: ['administrateur'], proprietaire_depuis: null });
    expect((await admin.query('select annule_le from socle.transfert_propriete where id = $1', [transfert])).rows[0].annule_le).toBeInstanceOf(Date);
    expect((await appeler('POST', `/transferts/${transfert}/accepter`, carla.jeton)).statut).toBe(403);
    // Il n'est plus propriétaire : on ne lui reprend pas deux fois, et il ne reprend rien à personne.
    expect(await propriete('DELETE', ent, mFils, pere.jeton)).toMatchObject({ statut: 403, corps: { motif: 'Cette personne n\'est pas propriétaire.' } });
    expect((await propriete('DELETE', ent, mPere, fils.jeton)).statut).toBe(403);
    await expect(enTantQue(pool, fils.id, (tx) => tx.query('select socle.retirer_coproprietaire($1, now())', [mPere]))).rejects.toThrow(/seul un propriétaire reprend/);
    expect((await admin.query(`select utilisateur, objet_id, avant, apres from socle.audit where entreprise = $1 and geste = 'socle.propriete.retirer'`, [ent])).rows)
      .toEqual([{ utilisateur: pere.id, objet_id: mFils, avant: { roles: ['proprietaire'] }, apres: { roles: ['administrateur'] } }]);
  });

  it('chacun renonce à la propriété tant qu\'il reste un autre propriétaire ; le dernier ne la quitte pas', async () => {
    const { ent, pere, fils, mPere, mFils } = await pereEtFils();
    expect(await propriete('DELETE', ent, mPere, pere.jeton)).toMatchObject({ statut: 403, corps: { motif: 'Personne d\'autre n\'est propriétaire : nomme d\'abord un copropriétaire, ou cède la propriété.' } });
    expect((await propriete('POST', ent, mFils, pere.jeton)).statut).toBe(200);
    // Le premier part : le second devient le premier, et le dernier.
    expect((await propriete('DELETE', ent, mPere, pere.jeton)).statut).toBe(200);
    expect((await roleDe(mPere)).roles).toEqual(['administrateur']);
    expect((await equipe(ent, fils.jeton)).find((m) => m.id === mFils)?.rang).toBe(1);
    expect((await propriete('DELETE', ent, mFils, fils.jeton)).statut).toBe(403);
    // Et le fils peut nommer son père à son tour : c'est lui, maintenant, le plus ancien.
    expect((await propriete('POST', ent, mPere, fils.jeton)).statut).toBe(200);
    expect((await equipe(ent, fils.jeton)).map((m) => [m.id, m.rang]).sort()).toEqual([[mFils, 1], [mPere, 2]].sort());
    expect((await propriete('DELETE', ent, mFils, pere.jeton)).statut).toBe(403);
  });

  it('deux propriétaires qui renoncent au même instant : un seul y arrive, l\'entreprise garde le sien', async () => {
    const { ent, pere, fils, mPere, mFils } = await pereEtFils();
    expect((await propriete('POST', ent, mFils, pere.jeton)).statut).toBe(200);
    // Le premier renonce, sans avoir encore refermé sa transaction ; le second renonce pendant ce temps.
    const t = await pool.connect();
    let second = '';
    try {
      await t.query('begin');
      await t.query(`select set_config('app.utilisateur', $1, true)`, [pere.id]);
      await t.query('select socle.retirer_coproprietaire($1, now())', [mPere]);
      const autre = enTantQue(pool, fils.id, (tx) => tx.query('select socle.retirer_coproprietaire($1, now())', [mFils])).then(() => { second = 'passé'; }, (e: Error) => { second = e.message; });
      await expect.poll(async () => second !== '' || (await admin.query(`select count(*)::int n from pg_locks where locktype = 'advisory' and not granted`)).rows[0].n > 0).toBe(true);
      await t.query('commit');
      await autre;
    } finally { t.release(); }
    expect(second).toMatch(/tu es seul propriétaire/);
    expect((await admin.query(`select utilisateur from socle.membre where entreprise = $1 and actif and 'proprietaire' = any(roles)`, [ent])).rows).toEqual([{ utilisateur: fils.id }]);
  });

  it('céder la propriété à deux : chacun cède sa place, avec son rang, sans effacer la demande de l\'autre', async () => {
    const { ent, pere, fils, mPere, mFils } = await pereEtFils();
    expect((await propriete('POST', ent, mFils, pere.jeton)).statut).toBe(200);
    const carla = await personne('carla'), dora = await personne('dora');
    for (const p of [carla, dora]) await appeler('POST', '/invitations/accepter', p.jeton, { jeton: await inviter(ent, pere.jeton, p.email, ['lecture']) });
    const tPere = String((await appeler('POST', `/entreprises/${ent}/transfert`, pere.jeton, { vers: carla.id })).corps.id);
    const tFils = String((await appeler('POST', `/entreprises/${ent}/transfert`, fils.jeton, { vers: dora.id })).corps.id);
    // Chacun lit d'abord la sienne.
    const lu = async (jeton: string) => ((await appeler('GET', `/entreprises/${ent}/equipe`, jeton)).corps.transfert as { id: string }).id;
    expect([await lu(pere.jeton), await lu(fils.jeton)]).toEqual([tPere, tFils]);
    expect((await appeler('POST', `/transferts/${tPere}/accepter`, carla.jeton)).statut).toBe(200);
    // Carla prend la place du père : première, devant le fils, qui l'était pourtant avant elle.
    const mCarla = await membreId(ent, carla.id);
    expect(await roleDe(mPere)).toEqual({ roles: ['administrateur'], proprietaire_depuis: null });
    expect((await equipe(ent, carla.jeton)).filter((m) => m.rang).map((m) => [m.id, m.rang]).sort()).toEqual([[mCarla, 1], [mFils, 2]].sort());
    expect((await propriete('DELETE', ent, mCarla, fils.jeton)).statut).toBe(403);
    // La demande du fils, elle, attendait toujours ; nommer Dora copropriétaire lui ôte son objet.
    const mDora = await membreId(ent, dora.id);
    expect((await propriete('POST', ent, mDora, carla.jeton)).statut).toBe(200);
    expect((await appeler('POST', `/transferts/${tFils}/accepter`, dora.jeton)).statut).toBe(403);
    expect((await roleDe(mFils)).roles).toEqual(['proprietaire']);
  });

  it('le propriétaire qui accepte une invitation dans sa propre entreprise garde son rôle', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['administrateur']) });
    await mettreLeCode(bob.jeton);
    // Depuis 0079, l'invitation elle-même se refuse : la propriétaire fait déjà partie de l'équipe.
    const refus = await appeler('POST', `/entreprises/${ent}/invitations`, bob.jeton, { email: alice.email, roles: ['lecture'] });
    expect(refus.corps.motif).toBe('Cette personne fait déjà partie de l\'équipe : change ses rôles dans la liste.');
    // Une invitation faite AVANT (posée telle quelle) ne lui retire toujours pas son rôle à l'acceptation.
    const jeton = 'jeton-d-une-invitation-d-avant-0079';
    await admin.query(`insert into socle.invitation (entreprise, email, roles, jeton_empreinte, invite_par, expire_le)
      values ($1, $2, '{lecture}', $3, $4, $5)`, [ent, alice.email, createHash('sha256').update(jeton).digest('hex'), bob.id, new Date('2026-10-08T00:00:00Z')]);
    expect((await appeler('POST', '/invitations/accepter', alice.jeton, { jeton })).statut).toBe(403);
    expect((await admin.query('select roles from socle.membre where entreprise = $1 and utilisateur = $2', [ent, alice.id])).rows[0].roles).toEqual(['proprietaire']);
  });

  // Lot équipe (0079) : l'écran de l'équipe lit les invitations qui attendent ; une invitation renvoyée remplace la
  // précédente ; un membre ne se réinvite pas ; une invitation s'annule, et son lien ne vaut plus.
  it('l\'équipe à l\'écran : les invitations qui attendent, pour qui gère l\'équipe seulement, et les rôles qu\'il peut donner', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['caissier']) });
    await inviter(ent, alice.jeton, 'yassine@exemple.tn', ['commercial', 'caissier']);
    const vue = (await appeler('GET', `/entreprises/${ent}/equipe`, alice.jeton)).corps;
    expect(vue.moi).toBe(alice.id);
    // Ce que son e-mail est devenu (0124 ; 0138, l'audit 1.42.0 A08) : ce serveur d'essai n'a pas de relais.
    expect(vue.invitations).toEqual([{ id: expect.any(String), email: 'yassine@exemple.tn', roles: ['commercial', 'caissier'], expire: '2026-10-08T08:00:00.000Z', courriel: 'sans_relais' }]);
    expect(vue.donnables).toEqual(['administrateur', 'commercial', 'caissier', 'serveur', 'magasinier', 'comptabilite_interne', 'paie', 'lecture']);
    // Un caissier voit l'équipe, jamais les invitations, et ne peut rien donner.
    const vueBob = (await appeler('GET', `/entreprises/${ent}/equipe`, bob.jeton)).corps;
    expect(vueBob.invitations).toEqual([]);
    expect(vueBob.donnables).toEqual([]);
  });

  it('une invitation renvoyée à la même adresse remplace la précédente : l\'ancien lien ne vaut plus', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    const ancien = await inviter(ent, alice.jeton, bob.email, ['commercial']);
    const neuf = await inviter(ent, alice.jeton, bob.email, ['caissier']);
    const vue = (await appeler('GET', `/entreprises/${ent}/equipe`, alice.jeton)).corps.invitations as { roles: string[] }[];
    expect(vue.map((i) => i.roles)).toEqual([['caissier']]);
    expect((await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: ancien })).corps.motif).toMatch(/plus valable/);
    expect((await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: neuf })).statut).toBe(200);
  });

  it('quelqu\'un qui fait déjà partie de l\'équipe ne se réinvite pas : ses rôles se changent dans la liste', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['caissier']) });
    const r = await appeler('POST', `/entreprises/${ent}/invitations`, alice.jeton, { email: ` ${bob.email.toUpperCase()}`, roles: ['administrateur'] });
    expect(r).toMatchObject({ statut: 403, corps: { motif: 'Cette personne fait déjà partie de l\'équipe : change ses rôles dans la liste.' } });
    // Retiré, il se réinvite.
    expect((await appeler('DELETE', `/entreprises/${ent}/membres/${await membreId(ent, bob.id)}`, alice.jeton)).statut).toBe(200);
    expect((await appeler('POST', `/entreprises/${ent}/invitations`, alice.jeton, { email: bob.email, roles: ['caissier'] })).statut).toBe(201);
  });

  it('annuler une invitation : son lien ne vaut plus ; une acceptée ne s\'annule plus ; une autre entreprise n\'en annule rien', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    const lien = await inviter(ent, alice.jeton, bob.email, ['commercial']);
    const id = String(((await appeler('GET', `/entreprises/${ent}/equipe`, alice.jeton)).corps.invitations as { id: string }[])[0]?.id);
    // Une autre entreprise, même gérée par la même personne, ne l'atteint pas.
    const autre = String((await appeler('POST', '/entreprises', alice.jeton, { raisonSociale: 'Autre Sarl' })).corps.id);
    expect((await appeler('DELETE', `/entreprises/${autre}/invitations/${id}`, alice.jeton)).statut).toBe(404);
    expect((await appeler('DELETE', `/entreprises/${ent}/invitations/${id}`, alice.jeton)).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/equipe`, alice.jeton)).corps.invitations).toEqual([]);
    expect((await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: lien })).corps.motif).toMatch(/plus valable/);
    // Acceptée, elle ne s'annule plus : on retire la personne.
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['commercial']) });
    const acceptee = (await admin.query('select id from socle.invitation where entreprise = $1 and acceptee_le is not null', [ent])).rows[0].id as string;
    const refus = await appeler('DELETE', `/entreprises/${ent}/invitations/${acceptee}`, alice.jeton);
    expect(refus).toMatchObject({ statut: 403, corps: { motif: 'Cette invitation a déjà été acceptée : retire la personne de l\'équipe si elle ne doit plus y être.' } });
    // Un membre qui ne gère pas l'équipe ne l'annule pas (la porte le refuse).
    const carla = await personne('carla');
    await appeler('POST', '/invitations/accepter', carla.jeton, { jeton: await inviter(ent, alice.jeton, carla.email, ['caissier']) });
    await inviter(ent, alice.jeton, 'dora@exemple.tn', ['caissier']);
    const enAttente = String(((await appeler('GET', `/entreprises/${ent}/equipe`, alice.jeton)).corps.invitations as { id: string }[])[0]?.id);
    expect((await appeler('DELETE', `/entreprises/${ent}/invitations/${enAttente}`, carla.jeton)).statut).toBe(403);
    // L'annulation laisse sa trace.
    expect((await admin.query('select count(*)::int n from socle.audit where entreprise = $1 and geste = \'socle.equipe.annuler\'', [ent])).rows[0].n).toBe(1);
  });

  it('ce qu\'un lien d\'invitation dit avant de se connecter : où il mène, qui invite, l\'adresse — et rien pour un lien qui ne vaut plus', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const lien = await inviter(ent, alice.jeton, 'Yassine@Exemple.tn', ['commercial']);
    // Sans session : c'est tout l'intérêt, la personne n'a peut-être pas encore de compte.
    const r = await appeler('POST', '/invitations/apercu', undefined, { jeton: lien });
    expect(r).toMatchObject({ statut: 200, corps: { valable: true, email: 'yassine@exemple.tn', ou: 'Menuiserie de l\'essai', type: 'entreprise' } });
    expect(String(r.corps.invitePar)).toMatch(/^alice \d+$/);
    // Rien de plus : ni les rôles, ni l'entreprise par son identifiant, ni l'adresse de qui invite.
    expect(Object.keys(r.corps).sort()).toEqual(['email', 'expire', 'invitePar', 'ou', 'type', 'valable']);
    // Un lien inventé, un lien remplacé, un lien annulé, un lien qui a servi : « ne vaut plus », et rien d'autre.
    expect((await appeler('POST', '/invitations/apercu', undefined, { jeton: 'un-lien-que-personne-n-a-donne' })).corps).toEqual({ valable: false });
    const neuf = await inviter(ent, alice.jeton, 'yassine@exemple.tn', ['commercial']);
    expect((await appeler('POST', '/invitations/apercu', undefined, { jeton: lien })).corps).toEqual({ valable: false });
    expect((await appeler('POST', '/invitations/apercu', undefined, { jeton: neuf })).corps.valable).toBe(true);
    const annule = await inviter(ent, alice.jeton, 'carla@exemple.tn', ['lecture']);
    const id = String(((await appeler('GET', `/entreprises/${ent}/equipe`, alice.jeton)).corps.invitations as { id: string; email: string }[]).find((i) => i.email === 'carla@exemple.tn')?.id);
    expect((await appeler('DELETE', `/entreprises/${ent}/invitations/${id}`, alice.jeton)).statut).toBe(200);
    expect((await appeler('POST', '/invitations/apercu', undefined, { jeton: annule })).corps).toEqual({ valable: false });
    const bob = await personne('bob');
    const servi = await inviter(ent, alice.jeton, bob.email, ['caissier']);
    expect((await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: servi })).statut).toBe(200);
    expect((await appeler('POST', '/invitations/apercu', undefined, { jeton: servi })).corps).toEqual({ valable: false });
  });

  it('retirer un membre : son accès tombe aussitôt', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['caissier']) });
    expect((await appeler('GET', `/entreprises/${ent}/equipe`, bob.jeton)).statut).toBe(200);
    expect((await appeler('DELETE', `/entreprises/${ent}/membres/${await membreId(ent, bob.id)}`, alice.jeton)).statut).toBe(200);
    expect((await appeler('GET', `/entreprises/${ent}/equipe`, bob.jeton)).statut).toBe(404);
  });
});

describe('la trace (01 R10, 03 § 7)', () => {
  it('chaque geste de l\'équipe laisse sa trace, lue page par page sans ligne sautée ni doublon', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    for (const prenom of ['bob', 'carla', 'dan']) {
      const p = await personne(prenom);
      await appeler('POST', '/invitations/accepter', p.jeton, { jeton: await inviter(ent, alice.jeton, p.email, ['lecture']) });
    }
    // Plusieurs gestes d'une même transaction portent le même instant : la page ne doit pas les perdre.
    await admin.query(`insert into socle.audit (instant, entreprise, utilisateur, geste) select $1, $2, $3, 'essai.meme_instant' from generate_series(1, 3)`,
      [new Date(), ent, alice.id]);
    const vues: string[] = [];
    const gestes: string[] = [];
    let suite: string | null = null;
    let pages = 0;
    do {
      const r: Reponse = await appeler('GET', `/entreprises/${ent}/trace?limite=2${suite ? `&avant=${encodeURIComponent(suite)}` : ''}`, alice.jeton);
      expect(r.statut).toBe(200);
      const lignes = r.corps.lignes as { id: string; geste: string }[];
      vues.push(...lignes.map((l) => l.id));
      gestes.push(...lignes.map((l) => l.geste));
      suite = r.corps.suite as string | null;
      pages++;
    } while (suite && pages < 20);
    // 1 création + 3 invitations + 3 acceptations + 3 gestes au même instant.
    const enBase = (await admin.query('select id from socle.audit where entreprise = $1', [ent])).rows.map((x) => x.id);
    expect(vues.slice().sort()).toEqual(enBase.slice().sort());
    expect(new Set(vues).size).toBe(vues.length);
    expect(gestes.filter((g) => g === 'socle.equipe.inviter')).toHaveLength(3);
    expect(gestes.filter((g) => g === 'socle.equipe.accepter')).toHaveLength(3);
    expect(gestes).toContain('socle.entreprise.creer');
    expect(vues).toHaveLength(10);
  });

  it('chacun lit sa propre activité, et seulement la sienne', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['lecture']) });
    const lignes = (await appeler('GET', '/moi/trace', bob.jeton)).corps.lignes as { geste: string }[];
    expect(lignes.map((l) => l.geste)).toEqual(['socle.equipe.accepter']);
    // Et la base elle-même ne lui montre rien d'autre de l'entreprise (sa règle de lecture).
    const enDirect = await enTantQue(pool, bob.id, async (tx) => (await tx.query('select geste from socle.audit where entreprise = $1', [ent])).rows);
    expect(enDirect.map((l) => l.geste)).toEqual(['socle.equipe.accepter']);
  });

  it('une lecture de donnée sensible est tracée (D10)', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    // L'export complet de l'entreprise (0080) est une lecture sensible : elle se trace.
    expect((await appeler('GET', `/entreprises/${ent}/export`, alice.jeton)).statut).toBe(200);
    const l = (await admin.query(`select utilisateur, lecture from socle.audit where entreprise = $1 and geste = 'socle.export_complet'`, [ent])).rows;
    expect(l).toEqual([{ utilisateur: alice.id, lecture: true }]);
  });

  it('la trace ne se modifie pas et ne s\'efface pas, même par le propriétaire des tables', async () => {
    await expect(admin.query(`update socle.audit set geste = 'maquillé'`)).rejects.toMatchObject({ code: '42501' });
    await expect(admin.query(`delete from socle.audit`)).rejects.toMatchObject({ code: '42501' });
  });

  it('on n\'écrit pas la trace d\'un autre, et on ne lit pas un mois en direct', async () => {
    const alice = await personne('alice');
    const bob = await personne('bob');
    await expect(enTantQue(pool, bob.id, (tx) => tx.query(`insert into socle.audit (utilisateur, geste) values ($1, 'faux')`, [alice.id])))
      .rejects.toMatchObject({ code: '42501' });
    await expect(enTantQue(pool, bob.id, (tx) => tx.query(`select * from socle.audit_2026_10`))).rejects.toMatchObject({ code: '42501' });
  });
});

describe('les règles et les séries par l\'API', () => {
  it('le propriétaire crée une série, annonce où elle en était, et lit le prochain numéro sans le prendre', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const s = await appeler('POST', `/entreprises/${ent}/series`, alice.jeton, { type: 'facture', prefixe: 'FAC', legale: true });
    expect(s.statut).toBe(201);
    const serie = String(s.corps.id);
    const prochain = async () => (await appeler('GET', `/entreprises/${ent}/series/${serie}/prochain?date=2026-10-01`, alice.jeton)).corps;
    expect(await prochain()).toEqual({ numero: 1, texte: 'FAC-2026-001' });
    expect((await appeler('POST', `/entreprises/${ent}/series/${serie}/reprise`, alice.jeton, { periode: 2026, dernier: 41 })).statut).toBe(200);
    expect(await prochain()).toEqual({ numero: 42, texte: 'FAC-2026-042' });
    expect(await prochain()).toEqual({ numero: 42, texte: 'FAC-2026-042' });
    expect((await appeler('GET', `/entreprises/${ent}/series/${serie}/prochain`, alice.jeton)).statut).toBe(400);
  });

  it('une série se touche depuis son entreprise, jamais par le chemin d\'une autre', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const serie = String((await appeler('POST', `/entreprises/${ent}/series`, alice.jeton, { type: 'facture', prefixe: 'FAC', legale: true })).corps.id);
    const bob = await personne('bob');
    const autre = await entrepriseDe(bob);
    await appeler('POST', '/invitations/accepter', alice.jeton, { jeton: await inviter(autre, bob.jeton, alice.email, ['lecture']) });
    expect((await appeler('GET', `/entreprises/${autre}/series/${serie}/prochain?date=2026-10-01`, alice.jeton)).statut).toBe(404);
  });

  it('un commercial ne crée pas de série et ne pose pas de règle (la porte le dit)', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    const bob = await personne('bob');
    await appeler('POST', '/invitations/accepter', bob.jeton, { jeton: await inviter(ent, alice.jeton, bob.email, ['commercial']) });
    const serie = await appeler('POST', `/entreprises/${ent}/series`, bob.jeton, { type: 'facture', prefixe: 'FAC', legale: true });
    expect(serie.statut).toBe(403);
    expect(serie.corps.motif).toMatch(/modifier le régime fiscal, l'exercice ou les séries/);
    expect((await appeler('POST', `/entreprises/${ent}/regles`, bob.jeton, { code: 'essai.taux', valeur: 1, debut: '2026-01-01', motif: 'x' })).statut).toBe(403);
  });

  it('une règle inconnue se dit « non renseignée » ; une règle posée se relit ; une virgule est refusée', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    expect((await appeler('GET', `/entreprises/${ent}/regles/essai.absente?date=2026-10-01`, alice.jeton)).corps)
      .toEqual({ valeur: null, motif: 'Règle non renseignée à cette date.' });
    const virgule = await appeler('POST', `/entreprises/${ent}/regles`, alice.jeton, { code: 'essai.api', valeur: 0.5, debut: '2026-01-01', motif: 'x' });
    expect(virgule.statut).toBe(400);
    expect(virgule.corps.champ).toBe('valeur');
    expect((await appeler('POST', `/entreprises/${ent}/regles`, alice.jeton, { code: 'essai.api', valeur: { taux: 15000 }, debut: '2026-01-01', motif: 'Attestation d\'essai' })).statut).toBe(201);
    expect((await appeler('GET', `/entreprises/${ent}/regles/essai.api?date=2026-10-01`, alice.jeton)).corps)
      .toMatchObject({ valeur: { taux: 15000 }, origine: 'entreprise', source: 'Attestation d\'essai' });
  });

  it('l\'état des chaînes du journal se lit par le propriétaire', async () => {
    const alice = await personne('alice');
    const ent = await entrepriseDe(alice);
    expect(await appeler('GET', `/entreprises/${ent}/chaines`, alice.jeton)).toEqual({ statut: 200, corps: { chaines: [] } });
  });
});

// Le matricule à la porte (lot facture vérifié sur le serveur d'essai, 05/10/2026 ; docs/facture-details.md, E4) : il
// partait tel qu'il était écrit. En minuscules ou avec des espaces, ou déjà pris, la base le refusait et la porte disait
// « le serveur a rencontré une erreur » ; sans barres, le même matricule passait une seconde fois ; la lettre-clé O
// passait. Les matricules de ce fichier sont à lui (les tests partagent une base : tests/matricule-libre.ts).
describe('le matricule à la porte (E4)', () => {
  it('écrit comme on le recopie, il se garde sous sa forme lisible ; mal formé, il se refuse sur son champ en disant pourquoi, et rien n\'est créé', async () => {
    const p = await personne('rania');
    const r = await appeler('POST', '/entreprises', p.jeton, { raisonSociale: 'Épicerie Sidi Bou', matriculeFiscal: ' 3141592 b a m 000 ' });
    expect(r.statut).toBe(201);
    expect((await admin.query('select matricule_fiscal m from socle.entreprise where id = $1', [r.corps.id])).rows[0].m).toBe('3141592B/A/M/000');
    // Propriétaire désormais : le code du téléphone d'abord (son rôle l'exige).
    await mettreLeCode(p.jeton);
    for (const faux of ['1414213O/A/M/000', '1414213i/a/m/000', '1414213U/A/M/000', '1414213', '1414213A/A/M/0000']) {
      const x = await appeler('POST', '/entreprises', p.jeton, { raisonSociale: 'Épicerie Sidi Bou, la seconde', matriculeFiscal: faux });
      expect(x.statut, faux).toBe(400);
      expect(x.corps.champ).toBe('matriculeFiscal');
      expect(x.corps.motif).toBe(`Le matricule fiscal « ${faux} » n'a pas la bonne forme : sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et établissement (1234567A/A/M/000), tels qu'ils figurent sur la carte d'identification fiscale.`);
    }
    expect(((await appeler('GET', '/moi', p.jeton)).corps.entreprises as unknown[]).length).toBe(1);
  });

  it('déjà celui d\'une autre entreprise, sous n\'importe quelle écriture : refusé en le disant, et rien n\'est créé', async () => {
    const a = await personne('sami');
    const b = await personne('hela');
    expect((await appeler('POST', '/entreprises', a.jeton, { raisonSociale: 'Quincaillerie Nour', matriculeFiscal: '5772156B/A/M/000' })).statut).toBe(201);
    for (const ecrit of ['5772156B/A/M/000', '5772156BAM000', '5772156 b a m 000']) {
      const x = await appeler('POST', '/entreprises', b.jeton, { raisonSociale: 'Droguerie Ennasr', matriculeFiscal: ecrit });
      expect(x.statut, ecrit).toBe(403);
      // (1.390.331) Souvent, quelqu'un de la famille ou un associé l'a déjà créée : le refus dit le chemin, et le propose.
      expect(x.corps.motif).toBe('Cette entreprise est déjà sur SkanFact. Si tu y travailles, demande l\'accès à la personne qui la gère ; sinon, relis le matricule sur ta carte d\'identification fiscale.');
      expect(x.corps.bouton).toBe('demander_acces');
      // Le refus nomme sa case (E5) : la porte la marque, au lieu d'un bandeau seul.
      expect(x.corps.champ).toBe('matriculeFiscal');
    }
    expect((await appeler('GET', '/moi', b.jeton)).corps.entreprises).toEqual([]);
  });
});
