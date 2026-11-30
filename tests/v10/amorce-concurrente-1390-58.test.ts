// (1.390.58) Un dossier naît une fois (serveur/v10/dossier.ts, amorcer). Au téléphone, « On prépare l'exemple » versait
// l'exemple pendant que la page lisait le dossier : deux lectures d'un dossier neuf l'amorçaient toutes deux, la seconde
// tombait sur la clé déjà posée (23505) et l'écran disait « SkanFact n'a pas pu ouvrir ton entreprise ».

import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';

const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() as Record<string, unknown> };
}
beforeAll(async () => { app = creerApp(ctx, [...routesSocle(ctx), ...routesV10(ctx)]); await app.ready(); });
afterAll(async () => { await app.close(); await pool.end(); });


describe('un dossier neuf lu deux fois à la fois', () => {
  it('naît une fois : chaque lecture répond, et la fiche de l\'entreprise n\'y est qu\'une fois', async () => {
    const email = `amorce-${Date.now()}@exemple.tn`;
    await appeler('POST', '/inscription', undefined, { email, nom: 'Nadia', motDePasse: 'Un-bon-mot-de-passe' });
    const jeton = String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton);
    const ent = String((await appeler('POST', '/entreprises', jeton, { raisonSociale: 'Matériaux Ben Youssef' })).corps.id);
    await appeler('POST', '/moi/code', jeton, { methode: 'application' });
    const lectures = await Promise.all([1, 2, 3, 4].map(() => appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)));
    expect(lectures.map((r) => r.statut)).toEqual([200, 200, 200, 200]);
    const objets = (await appeler('GET', `/entreprises/${ent}/dossier-v10`, jeton)).corps.objets as { collection: string; cle: string }[];
    expect(objets.filter((o) => o.collection === '_racine' && o.cle === 'company')).toHaveLength(1);
  });
});
