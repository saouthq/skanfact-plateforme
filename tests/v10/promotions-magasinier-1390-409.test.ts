// 1.390.409 — Le prix qu'imprime le magasinier. Il ne lit pas les listes de prix : pendant une promotion, son étiquette portait le prix plein,
// et la caisse en encaissait un autre. Il reçoit les promotions, réduites à leurs dates et à leurs prix, et rien des listes négociées ; une
// promotion supprimée, ou devenue la liste d'un client, quitte la copie de son poste.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { quandToutEstEcrit } from '../tout-est-ecrit.ts';

const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Obj = Record<string, unknown>;
type Lu = { objets: { collection: string; cle: string; contenu: Obj; revision: number }[]; retires?: { collection: string; cle: string }[]; droits: { cachees: string[] }; marque: string; profil: string; partiel?: boolean };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown) {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Obj }) });
  return { statut: r.statusCode, corps: r.json() as Obj };
}
// Un nombre à virgule voyage en texte exact.
const N = (v: string) => ({ '~n': v });
let n = 0;
async function personne(prenom: string) {
  const email = `rayon-${prenom}${++n}-${Date.now()}@exemple.tn`, motDePasse = 'Un-bon-mot-de-passe';
  await appeler('POST', '/inscription', undefined, { email, nom: `${prenom} ${n}`, motDePasse });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse, appareil: { nom: 'Poste', type: 'navigateur' } })).corps.jeton) };
}
beforeAll(async () => { app = creerApp(ctx, [...routesSocle(ctx), ...routesV10(ctx)]); await app.ready(); });
afterAll(async () => { await app.close(); await pool.end(); });

describe('1.390.409 — les promotions, chez le magasinier', () => {
  it('il reçoit la promotion sans son nom ; négociée ou supprimée, elle quitte sa copie ; il ne les écrit pas', async () => {
    const proprio = await personne('Nadia'), mag = await personne('Walid');
    const ent = String((await appeler('POST', '/entreprises', proprio.jeton, { raisonSociale: 'Épicerie Ben Youssef' })).corps.id), url = `/entreprises/${ent}/dossier-v10`;
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, proprio.jeton, { email: mag.email, roles: ['magasinier'] })).corps.jeton);
    await appeler('POST', '/invitations/accepter', mag.jeton, { jeton: inv });
    const lire = async (jeton: string, apres?: Lu) => (await appeler('GET', url + (apres ? `?depuis=${apres.marque}&profil=${encodeURIComponent(apres.profil)}` : ''), jeton)).corps as unknown as Lu;
    const ecrire = (jeton: string, changements: unknown[]) => appeler('POST', url, jeton, { changements });
    const listes = (lu: Lu) => lu.objets.filter((o) => o.collection === 'priceLists').map((o) => o.contenu);
    const liste = (id: string, plus: Obj) => ({ id, nom: `Liste ${id}`, clientIds: [], categorie: '', depuis: '2026-01-01', jusquau: '', lignes: [{ itemId: 'bis', prix: N('2.8') }], ...plus });
    await lire(proprio.jeton);
    expect((await ecrire(proprio.jeton, [
      { collection: 'catalog', cle: 'bis', rang: 0, revision: null, contenu: { id: 'bis', label: 'Biscuits', unitPrice: N('3.2'), vatRate: 19, tracked: true } },
      { collection: 'priceLists', cle: 'noel', rang: 0, revision: null, contenu: liste('noel', { pourTous: true }) },
      { collection: 'priceLists', cle: 'ete', rang: 1, revision: null, contenu: liste('ete', { pourTous: true, lignes: [{ itemId: 'bis', prix: N('2.5'), prixEtiquette: 3 }] }) },
      { collection: 'priceLists', cle: 'hotels', rang: 2, revision: null, contenu: liste('hotels', { clientIds: ['c1'] }) },
    ])).statut).toBe(200);

    await quandToutEstEcrit(pool);
    const lu = await lire(mag.jeton), lignes = [{ itemId: 'bis', prix: N('2.8') }];
    expect(listes(lu)).toEqual([{ id: 'noel', pourTous: true, depuis: '2026-01-01', jusquau: '', lignes }, { id: 'ete', pourTous: true, depuis: '2026-01-01', jusquau: '', lignes: [{ itemId: 'bis', prix: N('2.5'), prixEtiquette: 3 }] }]);
    expect(lu.droits.cachees).toContain('priceLists');

    // La gérante réserve la première à un client et supprime la seconde : à sa prochaine lecture, son poste les retire.
    const chef = await lire(proprio.jeton), rev = (cle: string) => chef.objets.find((o) => o.collection === 'priceLists' && o.cle === cle)?.revision ?? null;
    expect((await ecrire(proprio.jeton, [
      { collection: 'priceLists', cle: 'noel', rang: 0, revision: rev('noel'), contenu: liste('noel', { clientIds: ['c1'] }) },
      { collection: 'priceLists', cle: 'ete', rang: null, revision: rev('ete'), contenu: null },
    ])).statut).toBe(200);
    const apres = await lire(mag.jeton, lu);
    expect([apres.partiel, listes(apres), (apres.retires ?? []).map((x) => `${x.collection}/${x.cle}`).sort()]).toEqual([true, [], ['priceLists/ete', 'priceLists/noel']]);
    expect(listes(await lire(mag.jeton))).toEqual([]);
    // Elle, qui les lit, garde celle du client.
    const chezElle = await lire(proprio.jeton, chef);
    expect([listes(chezElle).map((x) => x.id), (chezElle.retires ?? []).map((x) => x.cle)]).toEqual([['noel'], ['ete']]);
    // Lire pour l'étiquette n'ouvre pas l'écriture.
    expect((await ecrire(mag.jeton, [{ collection: 'priceLists', cle: 'mienne', rang: 0, revision: null, contenu: liste('mienne', { pourTous: true }) }])).statut).not.toBe(200);
  });
});
