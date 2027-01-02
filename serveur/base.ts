// L'accès du serveur à la base. Une seule façon de lire ou d'écrire : `enTantQue`, qui ouvre une
// transaction et y pose le nom de la personne qui agit (03 D1 et D9 : chaque geste porte le nom de
// celui qui l'a fait, personne n'agit au nom d'un autre). Sans ce nom, la base ne montre rien.
// Dans cette transaction, les requêtes s'écrivent avec Kysely (`requetes`, 12 § 3) ; les appels aux
// fonctions du socle et les états lourds, en SQL écrit à la main.

import { AsyncLocalStorage } from 'node:async_hooks';
import { Kysely, PostgresDialect, type PostgresPoolClient } from 'kysely';
import pg from 'pg';
import type { BaseDeDonnees } from '../base/types.ts';

export type Transaction = pg.PoolClient;
export type Requetes = Kysely<BaseDeDonnees>;

// Une date de pièce est un JOUR du calendrier (01 R5) : le pilote la rendrait par défaut comme un
// instant à minuit, heure du serveur — le défaut de la 5.2.3 (une échéance un jour trop tôt). On la
// garde telle qu'elle est écrite : « 2026-10-01 ».
pg.types.setTypeParser(pg.types.builtins.DATE, (v: string) => v);
// Un entier de 64 bits (l'argent, les compteurs) se lit en `bigint` : ni texte à convertir, ni
// nombre à virgule qui perdrait les derniers chiffres (01 R3).
pg.types.setTypeParser(pg.types.builtins.INT8, (v: string) => BigInt(v));
// Une durée se lit telle que la base l'écrit (« 12:00:00 »).
pg.types.setTypeParser(pg.types.builtins.INTERVAL, (v: string) => v);

// (02/01/2027) Sans la compilation des requêtes (`jit`). PostgreSQL la déclenche sur un coût ESTIMÉ : « Croissance » passait 1,1 s à compiler ce qui se calcule en
// 3 ms, et chaque liste d'un gros client aurait fini par y passer. Nos lectures sont courtes ; elle ne sert qu'aux longues analyses.
// (le même jour) La base peut couper ses connexions à tout moment : elle redémarre quand une mise à jour du système se pose, et elles se posent toutes seules. Le
// pilote le dit par un événement « error », sur le pool pour une connexion au repos, sur la connexion elle-même quand une transaction la tient ; personne ne
// l'entendait, et tout le programme tombait avec elle. La requête en cours échoue d'elle-même, le pool jette la connexion, et la suivante en ouvre une neuve.
export function creerPool(adresse: string, max = 10): pg.Pool {
  const pool = new pg.Pool({ connectionString: adresse, max, options: '-c jit=off' });
  pool.on('error', (e) => { console.error(`une connexion à la base s'est coupée : ${e.message}`); });
  pool.on('connect', (c) => { c.on('error', () => undefined); });
  return pool;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// (1.390.225) Le décalage de l'horloge de l'essai, en jours (serveur/horloge-essai.ts) : chaque transaction le pose pour
// la base (`socle.aujourdhui()`, 0252). Zéro hors d'un essai.
let decalageJours = 0;
export function fixerDecalageBase(jours: number): void { decalageJours = jours; }

// (0328) L'accès au nom duquel le support de SkanFact modifie le dossier d'un client, le temps de la requête : posé une fois, par la
// porte (app.ts), d'après la session ; lu par CHAQUE transaction ouverte pendant la requête, où qu'elle le soit (une lecture par l'IA qui
// finit après la réponse comprise). La base en déduit les droits et la trace ; sans lui, la personne du support n'a rien chez ce client.
const intervention = new AsyncLocalStorage<string>();
export const pendantLIntervention = <T>(acces: string | null | undefined, travail: () => Promise<T>): Promise<T> => (acces ? intervention.run(acces, travail) : travail());
export const interventionEnCours = (): string | null => intervention.getStore() ?? null;

// La transaction en cours sur chaque connexion : un jeton neuf à chaque `enTantQue`.
const enCours = new WeakMap<Transaction, object>();
const parTransaction = new WeakMap<object, Requetes>();

// `cle` : une clé de l'API qui agit (03 § 8), à la place d'une personne (voir enTantQueCle).
// `instantane` : toutes les lectures de la transaction voient la base au même instant (« repeatable read ») ; l'export
// complet de l'entreprise le demande (0080) : sans cela, une facture émise pendant sa lecture partirait sans ses lignes.
export async function enTantQue<T>(pool: pg.Pool, utilisateur: string | null, travail: (tx: Transaction) => Promise<T>, cle: string | null = null, options: { instantane?: boolean } = {}): Promise<T> {
  if (utilisateur !== null && !UUID.test(utilisateur)) throw new Error('identifiant de personne invalide');
  if (cle !== null && (!UUID.test(cle) || utilisateur !== null)) throw new Error('une clé agit seule, avec un identifiant valide');
  const acces = utilisateur === null ? '' : interventionEnCours() ?? '';
  const tx = await pool.connect();
  try {
    await tx.query(options.instantane ? 'begin isolation level repeatable read' : 'begin');
    // `true` : le nom ne vaut que pour cette transaction. Une connexion rendue au pool ne garde
    // jamais le nom de la personne précédente.
    await tx.query(`select set_config('app.utilisateur', $1, true), set_config('app.cle_api', $2, true), set_config('app.decalage_jours', $3, true), set_config('app.intervention', $4, true)`, [utilisateur ?? '', cle ?? '', String(decalageJours), acces]);
    enCours.set(tx, {});
    const resultat = await travail(tx);
    await tx.query('commit');
    return resultat;
  } catch (e) {
    await tx.query('rollback').catch(() => {});
    throw e;
  } finally {
    enCours.delete(tx);
    tx.release();
  }
}

// Une transaction au nom d'une clé de l'API : la base ne lui montre que son entreprise, tant
// qu'elle n'est ni révoquée ni expirée (socle.mes_entreprises).
export const enTantQueCle = <T>(pool: pg.Pool, cle: string, travail: (tx: Transaction) => Promise<T>) => enTantQue(pool, null, travail, cle);

// Les requêtes Kysely de CETTE transaction : même connexion, même personne. Gardées au-delà, elles
// refusent de servir : la connexion est alors rendue au pool, peut-être déjà au nom d'un autre.
export function requetes(tx: Transaction): Requetes {
  const jeton = enCours.get(tx);
  if (!jeton) throw new Error('requetes() s\'emploie dans une transaction ouverte par enTantQue');
  let db = parTransaction.get(jeton);
  if (!db) {
    const client = {
      query: (texte: string, valeurs: readonly unknown[]) => {
        if (enCours.get(tx) !== jeton) throw new Error('requête après la fin de sa transaction : refusée');
        return tx.query(texte, [...valeurs]);
      },
      release: () => {},
    } as unknown as PostgresPoolClient;
    db = new Kysely<BaseDeDonnees>({ dialect: new PostgresDialect({ pool: { connect: async () => client, end: async () => {}, options: {} } }) });
    parTransaction.set(jeton, db);
  }
  return db;
}
