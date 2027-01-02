// La base n'attend personne (docs/mise-en-ligne.md B13 ; serveur/base.ts, serveur/app.ts). Le serveur a dix connexions à la base pour tout le monde : une demande
// n'en tient qu'une à la fois, et aucune pendant que quelqu'un d'autre (l'IA, un relais d'e-mails, un prestataire de paiement) lui répond. Toutes prises, l'attente a
// sa fin et sa phrase. L'IA, l'e-mail et le paiement se vérifient dans leurs propres essais (cabinet/classeur, lien-du-mois, abonnement/mes-factures) ; et partout,
// une demande qui tient deux connexions fait tomber l'essai qui l'a faite (tests/une-connexion.ts).
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { afterAll, describe, expect, inject, it, vi } from 'vitest';
import { creerApp, VERSION, type Route } from '../../serveur/app.ts';
import { aCote, auJournal, BaseOccupee, creerPool, enTantQue, vigie } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { avecTrace, type Courriel } from '../../serveur/courriel.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { oublierLesReglagesDistants } from '../../serveur/reglages-distants.ts';
import { routesFile } from '../../serveur/routes/file.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { codeTotp, depuisBase32 } from '../../serveur/totp.ts';

const MDP = ['Une', 'porte', 'pour', 'tous', '2027'].join('-');
const listeVolee = listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt'));
const fermer: (() => Promise<unknown>)[] = [];
afterAll(async () => { for (const f of fermer) await f(); });

async function parLAdmin<T>(travail: (c: pg.Client) => Promise<T>): Promise<T> {
  const c = new pg.Client({ connectionString: inject('pgAdmin') });
  await c.connect();
  try { return await travail(c); } finally { await c.end(); }
}

// Un serveur à lui, avec le nombre de connexions et l'attente qu'on lui donne.
function serveur(connexions: number, attenteMs: number, enPlus: Route<never>[] = [], envoyer?: (c: Courriel) => Promise<void>) {
  const pool = creerPool(inject('pgApp'), connexions, attenteMs);
  const ctx: Contexte = { pool, listeVolee, sms: { envoyer: async () => {} }, ...(envoyer ? { courriel: { envoi: avecTrace(pool, { envoyer }), adresse: () => 'https://app.exemple.tn' } } : {}) };
  const app = creerApp(ctx, [...routesSocle(ctx), ...routesFile(ctx, new Map()), ...enPlus]);
  fermer.push(() => app.close(), () => pool.end());
  const appeler = async (methode: 'GET' | 'POST' | 'PUT' | 'DELETE', chemin: string, jeton?: string, corps?: Record<string, unknown>) => {
    const r = await app.inject({ method: methode, url: VERSION + chemin, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps ? { payload: corps } : {}) });
    return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
  };
  const entrer = async () => {
    const email = `une-connexion-${randomUUID().slice(0, 8)}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Amira', motDePasse: MDP });
    return String((await appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Chrome', type: 'navigateur' } })).corps.jeton);
  };
  return { pool, appeler, entrer };
}

describe('la base n\'attend personne', () => {
  it('avec une seule connexion pour tout le serveur, chaque geste sur son compte répond, et vingt demandes ensemble aussi', async () => {
    const s = serveur(1, 4_000), jeton = await s.entrer();
    const faire = (methode: 'GET' | 'POST' | 'PUT' | 'DELETE', chemin: string, corps?: Record<string, unknown>) => s.appeler(methode, chemin, jeton, corps);
    const code = await faire('POST', '/moi/code', { methode: 'application' });
    const geste = { id: randomUUID(), ordre: 1, geste: 'essai.inconnu', entreprise: randomUUID(), format: 1, instantPoste: new Date().toISOString(), charge: {} };
    const statuts = {
      cles: await faire('GET', '/moi/cles'),
      nom: await faire('PUT', '/moi/nom', { nom: 'Amira B.' }),
      code,
      essayer: await faire('POST', '/moi/code/essayer', { code: codeTotp(depuisBase32(String(code.corps.cle)), Date.now()) }),
      appareils: await faire('GET', '/moi/appareils'),
      appareilInconnu: await faire('DELETE', `/moi/appareils/${randomUUID()}`),
      mauvaisMotDePasse: await faire('POST', '/moi/cles/preparer', { motDePasse: 'pas le bon' }),
      file: await faire('POST', '/operations', { operations: [geste] }),
    };
    expect(Object.fromEntries(Object.entries(statuts).map(([k, v]) => [k, v.statut]))).toEqual({ cles: 200, nom: 200, code: 200, essayer: 200, appareils: 200, appareilInconnu: 404, mauvaisMotDePasse: 400, file: 200 });
    const ensemble = await Promise.all(Array.from({ length: 20 }, () => faire('GET', '/moi/cles')));
    expect(ensemble.map((r) => r.statut)).toEqual(ensemble.map(() => 200));
    expect((await faire('POST', '/deconnexion')).statut).toBe(200);
  });

  it('avec une seule connexion, on entre par un code reçu par e-mail : il part, et son départ se note', async () => {
    const partis: Courriel[] = [];
    const s = serveur(1, 4_000, [], async (c) => { partis.push(c); });
    const email = `une-connexion-${randomUUID().slice(0, 8)}@exemple.tn`;
    await s.appeler('POST', '/inscription', undefined, { email, nom: 'Amira', motDePasse: MDP });
    partis.length = 0;
    const traces = async () => await parLAdmin(async (c) => Number((await c.query('select count(*)::int n from plateforme.courriel_trace')).rows[0].n));
    const avant = await traces();
    // Le réglage de la durée du code se relit : il ne se demande pas à la base pendant que la connexion est déjà tenue.
    oublierLesReglagesDistants();
    const r = await s.appeler('POST', '/connexion', undefined, { email, motDePasse: MDP, appareil: { nom: 'Chrome', type: 'navigateur' } });
    expect([r.statut, r.corps.etat, r.corps.methode]).toEqual([200, 'code', 'courriel']);
    await expect.poll(traces).toBe(avant + 1);
    const code = /\b\d{6}\b/.exec(partis.at(-1)?.texte ?? '')?.[0];
    expect((await s.appeler('POST', '/connexion/code', undefined, { defi: r.corps.defi, code })).corps.etat).toBe('connecte');
  });

  it('une demande qui tient une connexion et en prend une deuxième se voit d\'où qu\'on l\'appelle ; en service, le journal le dit une fois par endroit', async () => {
    const { pool } = serveur(4, 4_000);
    const lire = () => enTantQue(pool, null, async (tx) => Number((await tx.query('select 1 n')).rows[0].n));
    const deux = () => enTantQue(pool, null, () => lire()), ailleurs = () => enTantQue(pool, null, async (tx) => { await tx.query('select 1'); return lire(); });
    const celleDesEssais = vigie.deuxConnexions, vues: string[] = [];
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      vigie.deuxConnexions = (pile) => { vues.push(pile); };
      expect([await deux(), vues.length]).toEqual([1, 1]);
      expect(vues[0]).toContain('une demande tient déjà une connexion à la base et en attend une deuxième');
      // Ce qui part à côté le dit ; ce qui vient une fois la transaction close ne tient plus rien, même lancé pendant elle.
      expect(await enTantQue(pool, null, () => aCote(lire))).toBe(1);
      let continuer = () => {};
      const attente = new Promise<void>((ok) => { continuer = ok; }), suite: Promise<number>[] = [];
      await enTantQue(pool, null, async () => { suite.push(attente.then(lire)); });
      continuer();
      expect([await Promise.all(suite), vues.length]).toEqual([[1], 1]);
      vigie.deuxConnexions = auJournal;
      for (let i = 0; i < 3; i++) expect([await deux(), await ailleurs()]).toEqual([1, 1]);
      expect(journal.mock.calls.filter((x) => String(x[0]).includes('en attend une deuxième'))).toHaveLength(2);
    } finally { journal.mockRestore(); vigie.deuxConnexions = celleDesEssais; }
  });

  it('toutes les connexions prises : la demande le dit au bout de son attente, sans rien citer, et la suivante passe', async () => {
    const PHRASE = 'Beaucoup de monde en ce moment : ta demande n\'a pas pu passer. Réessaie dans un instant.';
    const s = serveur(1, 400, [{ methode: 'GET', chemin: '/essai-occupe', geste: 'public', traiter: async () => { throw new BaseOccupee('attente finie'); } }]);
    const jeton = await s.entrer();
    const tenue = await s.pool.connect();
    const journal = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      // La session se lit avant la route : c'est là que l'attente commence, et la réponse est la même des deux côtés.
      expect(await s.appeler('GET', '/moi', jeton)).toEqual({ statut: 503, corps: { motif: PHRASE } });
      expect(await s.appeler('GET', '/essai-occupe')).toEqual({ statut: 503, corps: { motif: PHRASE } });
      expect(journal.mock.calls.map((x) => String(x[0]).split(' — ').slice(0, 2).join(' — '))).toEqual(['panne : GET /v1/moi — Error, code base_occupee', 'panne : GET /v1/essai-occupe — Error, code base_occupee']);
    } finally { journal.mockRestore(); tenue.release(); }
    expect((await s.appeler('GET', '/moi', jeton)).statut).toBe(200);
    // En service : dix secondes, moins que la patience de l'écran qui enregistre.
    const enService = creerPool(inject('pgApp'));
    fermer.push(() => enService.end());
    expect((enService as unknown as { options: { max: number; connectionTimeoutMillis: number } }).options).toMatchObject({ max: 10, connectionTimeoutMillis: 10_000 });
  });
});
