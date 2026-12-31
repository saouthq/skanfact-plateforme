// Ce que chacun a fait (1.390.518 ; base 0339 ; serveur/console/journal.ts ; web/console/src/droits.ts ; docs/console.md).
//   - le nombre à côté d'un choix est celui de la liste qu'il ouvre : même période, même mot, même client ; la personne et la sorte se croisent ;
//   - la page de l'équipe compte les réponses, les appels et les messages de chacun, et chaque nombre ouvre ces gestes-là, sur cette période ;
//   - le support ne compte que les siens ; ce que SkanFact fait seul se compte à part, pour la direction ;
//   - ce que chaque rôle ouvre se range comme le menu : aucun geste ne s'y perd, aucun n'y est deux fois.

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { ajouter as ajouterALEquipe } from '../../base/equipe.ts';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { mettreEnPlaceCode, quiEst, type Contexte } from '../../serveur/connexion.ts';
import { LISTE_GESTES_CONSOLE } from '../../serveur/console/gestes.ts';
import { FAITS, faitsDeChacun, GESTES_DEMANDES_MAX, gestesDe, lireComptesDeGestes, type CompteDeGestes } from '../../serveur/console/journal.ts';
import { routesConsole } from '../../serveur/console/routes.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';
import { texteConnu } from '../../textes/index.ts';
import { FAMILLES_DE_DROITS, familleDuDroit, parFamille, part } from '../../web/console/src/droits.ts';
import '../../web/console/src/textes.ts';

describe('ce que chacun a fait, lu sans la base', () => {
  it('l\'adresse demande un ou plusieurs gestes : un nom mal formé se tait, un double ne compte pas, la liste a une fin', () => {
    expect(gestesDe('support.repondre')).toEqual(['support.repondre']);
    expect(gestesDe('clients.ecrit, lot.ecrire,clients.ecrit')).toEqual(['clients.ecrit', 'lot.ecrire']);
    expect(gestesDe('clients.appel,\'; drop table,SUPPORT.REPONDRE,support')).toEqual(['clients.appel']);
    for (const rien of ['', ' , ', 'support', undefined, null, 4, ['support.repondre']]) expect(gestesDe(rien), String(rien)).toBeNull();
    expect(gestesDe(Array.from({ length: 20 }, (_, i) => `clients.g${'x'.repeat(i + 1)}`.replace(/\d/g, '')).join(','))).toHaveLength(GESTES_DEMANDES_MAX);
  });

  it('un compte mal formé ne casse rien ; l\'outil de l\'exploitation et SkanFact tout seul n\'ont pas de personne', () => {
    expect(lireComptesDeGestes(null)).toEqual([]);
    expect(lireComptesDeGestes([{ qui: 'a', geste: 'clients.appel', sorte: 'clients', n: 2 }, { qui: null, geste: 'equipe.ajouter', sorte: 'equipe', n: 1 },
      { qui: 'a', geste: 'x.y', sorte: 'inconnue', n: 3 }, { qui: 'a', geste: 'clients.appel', sorte: 'clients', n: 0 }, { qui: 'a', sorte: 'clients', n: 1 }]))
      .toEqual([{ qui: 'a', geste: 'clients.appel', sorte: 'clients', n: 2 }, { qui: null, geste: 'equipe.ajouter', sorte: 'equipe', n: 1 }]);
  });

  it('par personne : ses réponses, ses appels, ses messages (à un client ou à plusieurs), et tous ses gestes', () => {
    const c = (qui: string | null, geste: string, n: number, sorte: CompteDeGestes['sorte'] = 'clients'): CompteDeGestes => ({ qui, geste, sorte, n });
    const f = faitsDeChacun([c('nour', 'support.repondre', 14, 'support'), c('nour', 'clients.appel', 6), c('nour', 'clients.ecrit', 2), c('nour', 'lot.ecrire', 3),
      c('nour', 'support.clore', 5, 'support'), c('anis', 'service.incident_ouvert', 1, 'service'), c(null, 'equipe.ajouter', 9, 'equipe'), c(null, 'systeme.relance', 40, 'systeme')]);
    expect([...f.keys()]).toEqual(['nour', 'anis']);
    expect(f.get('nour')).toEqual({ reponses: 14, appels: 6, messages: 5, gestes: 30 });
    expect(f.get('anis')).toEqual({ reponses: 0, appels: 0, messages: 0, gestes: 1 });
  });

  it('les gestes que l\'équipe compte ont tous un nom au journal : le nombre ouvre une liste qui se lit', () => {
    const noms = Object.values(FAITS).flat();
    expect(noms.length).toBeGreaterThanOrEqual(4);
    for (const g of noms) expect(texteConnu(`console.ecran.journal.g.${g}`), g).toBe(true);
    for (const k of [...Object.keys(FAITS), 'gestes']) expect(texteConnu(`console.ecran.equipe.fait.${k}`), k).toBe(true);
    for (const l of Object.values(FAITS)) expect(gestesDe(l.join(','))).toEqual([...l]);
  });

  it('ce que chaque rôle ouvre se range comme le menu : chaque droit du serveur a sa famille, une seule fois', () => {
    const droits = LISTE_GESTES_CONSOLE.filter((g) => g.code !== 'console.session').map((g) => ({ code: g.code, roles: [...g.roles] }));
    expect(droits.length).toBeGreaterThan(30);
    expect(droits.filter((d) => familleDuDroit(d.code) === null).map((d) => d.code)).toEqual([]);
    const familles = parFamille(droits);
    expect(familles.map((f) => f.famille)).toEqual([...FAMILLES_DE_DROITS]);
    expect(familles.flatMap((f) => f.droits.map((d) => d.code)).sort()).toEqual(droits.map((d) => d.code).sort());
    for (const f of FAMILLES_DE_DROITS) expect(texteConnu(`console.ecran.nav.r.${f}`), f).toBe(true);
    // La direction ouvre tout ; un rôle dit « tout », « rien », ou combien sur combien.
    for (const f of familles) expect(part(f.droits, 'direction').etat, f.famille).toBe('tout');
    const essai = [{ code: 'console.support.voir', roles: ['direction' as const, 'support' as const] }, { code: 'console.support.fermer', roles: ['direction' as const] }];
    expect(part(essai, 'support')).toEqual({ ouverts: 1, sur: 2, etat: 'part' });
    expect(part(essai, 'technique')).toEqual({ ouverts: 0, sur: 2, etat: 'rien' });
    // Un droit d'une famille que l'écran ne connaît pas encore ne disparaît pas : il se lit avec les réglages.
    expect(parFamille([{ code: 'console.nouveaute.voir', roles: ['direction'] }])).toEqual([{ famille: 'reglages', droits: [{ code: 'console.nouveaute.voir', roles: ['direction'] }] }]);
  });
});

const MDP = 'Un-bon-mot-de-passe';
const admin = new pg.Client({ connectionString: inject('pgAdmin') });
const pool = creerPool(inject('pgApp'));
const horloge = new Date();
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} }, maintenant: () => horloge };
let app: FastifyInstance;
type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
let n = 0;
async function personne(prenom: string) {
  const email = `chacun-${prenom}${++n}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse: MDP });
  const c = await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Poste', type: 'navigateur' } });
  const jeton = String(c.corps.jeton);
  return { email, jeton, id: String((await appeler('GET', '/moi', jeton)).corps.id) };
}
async function membre(prenom: string, role: 'direction' | 'support' | 'technique') {
  const p = await personne(prenom);
  const qui = await quiEst(ctx, p.jeton);
  if (!qui) throw new Error('session attendue');
  const { secret } = await mettreEnPlaceCode(ctx, qui, 'application');
  await ajouterALEquipe(admin, p.email, role, 'mise en place des essais');
  const r = await appeler('POST', '/console/connexion', undefined, { email: p.email, motDePasse: MDP, appareil: { nom: 'Bureau', type: 'navigateur' } });
  const c = await appeler('POST', '/console/connexion/code', undefined, { defi: r.corps.defi, code: codeTotp(depuisBase32(secret ?? ''), horloge.getTime()) });
  expect(c.corps.etat, JSON.stringify(c.corps)).toBe('connecte');
  return { id: p.id, role, jeton: String(c.corps.jeton) };
}

// La base est partagée : les gestes d'ici portent tous ce mot, dans leur motif ou dans le nom du client.
const MOT = 'zinnia des comptes';
type Compte = CompteDeGestes & { reserve: boolean };
type Page = { lignes: { geste: string; sorte: string; reserve: boolean; systeme: boolean; qui: { id: string } | null }[]; suite: string | null; comptes?: Compte[] };
let dir: Awaited<ReturnType<typeof membre>>, sup: Awaited<ReturnType<typeof membre>>, tech: Awaited<ReturnType<typeof membre>>;
let ent = '', autre = '';
const lire = async (q: Record<string, string>, jeton = dir.jeton) => {
  const r = await appeler('GET', `/console/journal?${new URLSearchParams({ q: MOT, limite: '200', ...q })}`, jeton);
  expect(r.statut, JSON.stringify(r.corps).slice(0, 300)).toBe(200);
  return r.corps as unknown as Page;
};
const poser = async (qui: { id: string; role: string } | null, geste: string, combien: number, ilYA: string, entreprise: string | null = null) => {
  for (let i = 0; i < combien; i++) {
    await admin.query('insert into plateforme.geste_console (qui, role, geste, motif, le, entreprise) values ($1, $2, $3, $4, now() - $5::interval, $6)', [qui?.id ?? null, qui?.role ?? null, geste, `essai ${MOT} ${i}`, ilYA, entreprise]);
  }
};
const somme = (l: Compte[]) => l.reduce((s, c) => s + c.n, 0);

beforeAll(async () => {
  await admin.connect();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesConsole(ctx, { veille: null })]);
  await app.ready();
  dir = await membre('direction', 'direction');
  sup = await membre('support', 'support');
  tech = await membre('technique', 'technique');
  const proprio = await personne('proprio');
  const creer = async (nom: string, mat: string) => String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: nom, matriculeFiscal: `${mat}C/A/M/000` })).corps.id);
  ent = await creer(`Pépinière ${MOT}`, '5410001');
  autre = await creer(`Serres ${MOT}`, '5410002');
  // Aujourd'hui, il y a dix jours, il y a quarante jours : trois périodes, trois nombres.
  await poser(sup, 'support.repondre', 4, '0 hours', ent);
  await poser(sup, 'support.repondre', 3, '10 days', ent);
  await poser(sup, 'support.repondre', 2, '40 days', ent);
  await poser(sup, 'clients.appel', 2, '0 hours', ent);
  await poser(sup, 'clients.ecrit', 1, '0 hours', autre);
  await poser(sup, 'support.clore', 5, '0 hours', autre);
  await poser(dir, 'lot.ecrire', 1, '0 hours');
  await poser(dir, 'clients.ecrit', 2, '10 days', ent);
  await poser(dir, 'journal.exporte', 3, '0 hours');
  await poser(tech, 'service.incident_ouvert', 1, '0 hours');
  await poser(null, 'equipe.ajouter', 2, '0 hours');
  // SkanFact tout seul : deux relances chez l'une, une chez l'autre (il y a dix jours), un paiement reconnu.
  await admin.query('begin');
  await admin.query('set local session_replication_role = replica');
  await admin.query(`insert into plateforme.relance_abonnement (entreprise, echeance, rang, partie_le) values ($1, '2020-01-05', 'j15', now()), ($1, '2020-01-05', 'j7', now()), ($2, '2020-01-05', 'j15', now() - interval '10 days')`, [ent, autre]);
  await admin.query(`insert into plateforme.evenement_abonnement (entreprise, nature, par, motif, le) values ($1, 'paye', 'systeme', 'payée en ligne', now()), ($1, 'paye', 'exploitation', 'virement noté', now())`, [ent]);
  await admin.query('commit');
});
afterAll(async () => { await app.close(); await admin.end(); await pool.end(); });

describe('ce que chacun a fait, dans la base (0339)', () => {
  it('le nombre à côté d\'un choix est la longueur de la liste qu\'il ouvre : chaque personne, chaque sorte, et les deux à la fois', async () => {
    for (const plage of ['1j', '7j', '30j', 'tout']) {
      const { comptes = [], lignes } = await lire({ plage });
      const faits = comptes.filter((c) => c.sorte !== 'systeme');
      expect(somme(faits), plage).toBe(lignes.length);
      expect(lignes.length).toBeGreaterThan(10);
      for (const qui of [dir.id, sup.id, tech.id]) {
        const siennes = (await lire({ plage, qui })).lignes;
        expect(somme(faits.filter((c) => c.qui === qui)), `${plage} ${qui}`).toBe(siennes.length);
        for (const sorte of ['clients', 'support', 'service']) expect(somme(faits.filter((c) => c.qui === qui && c.sorte === sorte)), `${plage} ${sorte}`).toBe((await lire({ plage, qui, sorte })).lignes.length);
      }
      for (const sorte of new Set(faits.map((c) => c.sorte))) expect(somme(faits.filter((c) => c.sorte === sorte)), `${plage} ${sorte}`).toBe((await lire({ plage, sorte })).lignes.length);
      // Réservés à la direction : le compte le dit geste par geste, comme la ligne.
      expect(somme(faits.filter((c) => c.reserve)), `${plage} réservés`).toBe((await lire({ plage, reserves: '1' })).lignes.length);
    }
    // Trois périodes, trois nombres (sinon tout ce qui précède se vérifie dans le vide).
    const reponses = async (plage: string) => (await lire({ plage })).comptes?.find((c) => c.qui === sup.id && c.geste === 'support.repondre')?.n;
    expect([await reponses('1j'), await reponses('30j'), await reponses('tout')]).toEqual([4, 7, 9]);
  });

  it('des gestes demandés par leur nom : la liste, son compte et l\'export ne gardent qu\'eux ; avec « réservés », ceux qui sont les deux', async () => {
    const deux = await lire({ plage: 'tout', geste: 'clients.ecrit,lot.ecrire' });
    expect(deux.lignes.map((l) => l.geste).sort()).toEqual(['clients.ecrit', 'clients.ecrit', 'clients.ecrit', 'lot.ecrire']);
    expect(somme((deux.comptes ?? []).filter((c) => c.sorte !== 'systeme'))).toBe(4);
    expect((await lire({ plage: 'tout', geste: 'clients.ecrit', reserves: '1' })).lignes).toEqual([]);
    expect((await lire({ plage: 'tout', geste: 'clients.ecrit,journal.exporte', reserves: '1' })).lignes.map((l) => l.geste)).toEqual(['journal.exporte', 'journal.exporte', 'journal.exporte']);
    // Un geste mal formé ne filtre rien (et ne casse rien).
    expect((await lire({ plage: 'tout', geste: 'nimporte quoi' })).lignes.length).toBeGreaterThan(20);
    const x = await appeler('POST', '/console/journal/export', dir.jeton, { motif: 'contrôle des appels', filtres: { q: MOT, plage: 'tout', geste: 'clients.appel' } });
    expect((x.corps.lignes as { geste: string }[]).map((l) => l.geste)).toEqual(['clients.appel', 'clients.appel']);
    // Ce que l'export garde au journal dit aussi quels gestes on a demandés.
    expect((await admin.query(`select apres->'filtres'->>'geste' g from plateforme.geste_console where geste = 'journal.exporte' and motif = 'contrôle des appels'`)).rows).toEqual([{ g: 'clients.appel' }]);
  });

  it('d\'un seul client, le compte est celui de sa liste ; la suite d\'une liste ne recompte rien', async () => {
    const chez = await lire({ plage: 'tout', entreprise: ent });
    expect(somme((chez.comptes ?? []).filter((c) => c.sorte !== 'systeme'))).toBe(chez.lignes.length);
    expect(chez.lignes).toHaveLength(13);
    const debut = await lire({ plage: 'tout', limite: '3' });
    expect(debut.comptes?.length).toBeGreaterThan(5);
    const suite = await lire({ plage: 'tout', limite: '3', avant: debut.suite ?? '' });
    expect(suite.lignes).toHaveLength(3);
    expect(suite.comptes).toBeUndefined();
  });

  it('ce que SkanFact fait tout seul se compte à part, au même nombre que sa liste ; un paiement noté à la main n\'en est pas', async () => {
    const seul = async (q: Record<string, string>) => {
      const c = somme(((await lire(q)).comptes ?? []).filter((x) => x.sorte === 'systeme'));
      expect(c, JSON.stringify(q)).toBe((await lire({ ...q, geste: '', reserves: '', systeme: '1', sorte: 'systeme' })).lignes.length);
      return c;
    };
    expect(await seul({ plage: '1j' })).toBe(3);
    expect(await seul({ plage: '30j' })).toBe(4);
    expect(await seul({ plage: '30j', entreprise: autre })).toBe(1);
    // Quel que soit l'autre choix : le toucher les enlève, et la liste s'ouvre entière.
    expect(await seul({ plage: '30j', reserves: '1' })).toBe(4);
    expect(await seul({ plage: '30j', geste: 'clients.appel' })).toBe(4);
  });

  it('le support ne compte que ses gestes, jamais ceux de SkanFact ; la technique n\'y lit rien', async () => {
    const s = await lire({ plage: 'tout' }, sup.jeton);
    expect(new Set((s.comptes ?? []).map((c) => c.qui))).toEqual(new Set([sup.id]));
    expect(somme(s.comptes ?? [])).toBe(s.lignes.length);
    expect(s.lignes).toHaveLength(17);
    expect((await appeler('GET', '/console/journal', tech.jeton)).statut).toBe(403);
    await expect(pool.query('select plateforme.console_journal_comptes(null, null, null, null)')).rejects.toThrow();
  });

  it('la page de l\'équipe dit les mêmes nombres, sur sept et sur trente jours ; chacun ouvre sa liste', async () => {
    const r = await appeler('GET', '/console/equipe', dir.jeton);
    const { membres, colonnes } = r.corps as unknown as { membres: { utilisateur: string; faits: Record<string, Record<string, number>> }[]; colonnes: Record<string, string[]> };
    expect(colonnes).toEqual({ reponses: ['support.repondre'], appels: ['clients.appel'], messages: ['clients.ecrit', 'lot.ecrire'] });
    const m = (id: string) => membres.find((x) => x.utilisateur === id)?.faits;
    // Le support n'a fait que ce qu'on lui a posé ici ; la direction, elle, s'est aussi connectée, a exporté : on relit ses listes.
    expect(m(sup.id)).toEqual({ '7j': { reponses: 4, appels: 2, messages: 1, gestes: 12 }, '30j': { reponses: 7, appels: 2, messages: 1, gestes: 15 } });
    expect(m(dir.id)?.['7j']?.messages).toBe(1);
    expect(m(dir.id)?.['30j']?.messages).toBe(3);
    for (const id of [sup.id, dir.id, tech.id]) {
      for (const plage of ['7j', '30j']) {
        for (const [cle, gestes] of [...Object.entries(colonnes), ['gestes', []] as [string, string[]]]) {
          const p = new URLSearchParams({ qui: id, plage, limite: '200', ...(gestes.length ? { geste: gestes.join(',') } : {}) });
          const liste = (await appeler('GET', `/console/journal?${p}`, dir.jeton)).corps.lignes as unknown[];
          expect(m(id)?.[plage]?.[cle], `${cle} ${plage}`).toBe(liste.length);
        }
      }
    }
  });
});
