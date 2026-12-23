// (1.390.386, S3 et S20 ; docs/caisse.md, « Une caisse ouverte suit le catalogue ») Ce qu'un poste du comptoir redemande pendant
// qu'il vend : ce qui a changé depuis sa dernière lecture dans ses articles, ses prix, ses comptes et ses clients, et rien d'autre.
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, inject, it } from 'vitest';
import { creerApp, VERSION } from '../../serveur/app.ts';
import { creerPool } from '../../serveur/base.ts';
import { declarerGestesCaisse } from '../../serveur/caisse/gestes.ts';
import { routesCaisse } from '../../serveur/caisse/routes.ts';
import type { Contexte } from '../../serveur/connexion.ts';
import { listeDepuisFichier } from '../../serveur/mot-de-passe.ts';
import { routesSocle } from '../../serveur/routes/socle.ts';
import { routesV10 } from '../../serveur/v10/routes.ts';
import { declarerGestesVentes } from '../../serveur/ventes/gestes.ts';

const pool = creerPool(inject('pgApp'));
const ctx: Contexte = { pool, listeVolee: listeDepuisFichier(path.join(import.meta.dirname, '../donnees/mots-de-passe-voles.txt')), sms: { envoyer: async () => {} } };
let app: FastifyInstance;
type Objet = { collection: string; cle: string; revision: number; contenu: Record<string, unknown> };
type Reponse = { statut: number; corps: Record<string, unknown> };
async function appeler(methode: 'GET' | 'POST', url: string, jeton?: string, corps?: unknown): Promise<Reponse> {
  const r = await app.inject({ method: methode, url: VERSION + url, headers: jeton ? { authorization: `Bearer ${jeton}` } : {}, ...(corps === undefined ? {} : { payload: corps as Record<string, unknown> }) });
  return { statut: r.statusCode, corps: r.json() };
}
async function personne(prenom: string) {
  const email = `neuf-${prenom}-${Date.now()}@exemple.tn`;
  await appeler('POST', '/inscription', undefined, { email, nom: prenom, motDePasse: 'Un-bon-mot-de-passe' });
  return { email, jeton: String((await appeler('POST', '/connexion', undefined, { email, motDePasse: 'Un-bon-mot-de-passe', appareil: { nom: prenom, type: 'navigateur' } })).corps.jeton) };
}

beforeAll(async () => {
  declarerGestesVentes();
  declarerGestesCaisse();
  app = creerApp(ctx, [...routesSocle(ctx), ...routesCaisse(), ...routesV10(ctx)]);
  await app.ready();
});
afterAll(async () => { await app.close(); await pool.end(); });

describe('ce qui a changé depuis que la caisse est ouverte', () => {
  it('la boutique : l\'article et le prix changés au bureau arrivent au comptoir, sans les fiches des clients, ni le reste du dossier', async () => {
    const salma = await personne('Salma');
    const ent = String((await appeler('POST', '/entreprises', salma.jeton, { raisonSociale: 'Maison Essai' })).corps.id);
    await appeler('POST', '/moi/code', salma.jeton, { methode: 'application' });
    const ecrire = async (changements: unknown[]) => {
      const r = await appeler('POST', `/entreprises/${ent}/dossier-v10`, salma.jeton, { changements });
      expect(r.statut, JSON.stringify(r.corps)).toBe(200);
    };
    await ecrire([
      { collection: 'catalog', cle: 'ceinture', rang: 0, revision: null, contenu: { id: 'ceinture', label: 'Ceinture', unitPrice: 25, vatRate: 19 } },
      { collection: 'catalog', cle: 'foulard', rang: 1, revision: null, contenu: { id: 'foulard', label: 'Foulard', unitPrice: 30, vatRate: 19 } },
      { collection: 'clients', cle: 'c1', rang: 0, revision: null, contenu: { id: 'c1', name: 'Hédi', notes: 'à relancer' } },
    ]);
    const ines = await personne('Ines');
    const inv = String((await appeler('POST', `/entreprises/${ent}/invitations`, salma.jeton, { email: ines.email, roles: ['caissier'] })).corps.jeton);
    expect((await appeler('POST', '/invitations/accepter', ines.jeton, { jeton: inv })).statut).toBe(200);

    const dossier = (await appeler('GET', `/entreprises/${ent}/dossier-v10`, ines.jeton)).corps;
    const marque = String(dossier.marque);
    const revision = (dossier.objets as Objet[]).find((o) => o.cle === 'ceinture')?.revision;
    const neuf = async (depuis: string, qui = ines) => (await appeler('GET', `/entreprises/${ent}/caisse/nouveautes?depuis=${depuis}`, qui.jeton)).corps as { marque: string; objets: Objet[]; retires: { cle: string }[]; clients: boolean };
    // Rien n'a bougé : au plus ce que la dernière écriture portait déjà, à la même révision.
    const calme = await neuf(marque);
    expect(calme.objets.every((o) => (dossier.objets as Objet[]).some((x) => x.cle === o.cle && x.revision === o.revision))).toBe(true);

    await ecrire([
      { collection: 'catalog', cle: 'ceinture', rang: 0, revision, contenu: { id: 'ceinture', label: 'Ceinture', unitPrice: { '~n': '22.689' }, vatRate: 19 } },
      { collection: 'catalog', cle: 'sac', rang: 2, revision: null, contenu: { id: 'sac', label: 'Sac', code: '619001', unitPrice: 60, vatRate: 19 } },
      { collection: 'accounts', cle: 'k-stb', rang: 0, revision: null, contenu: { id: 'k-stb', name: 'STB', kind: 'banque', opening: 5000, openingDate: '2026-01-01' } },
      { collection: 'priceLists', cle: 'l1', rang: 0, revision: null, contenu: { id: 'l1', name: 'Soldes', pourTous: true, items: [] } },
      { collection: 'clients', cle: 'c2', rang: 1, revision: null, contenu: { id: 'c2', name: 'Rim', notes: 'secret de Salma' } },
      { collection: 'suppliers', cle: 'f1', rang: 0, revision: null, contenu: { id: 'f1', name: 'Le grossiste' } },
    ]);
    const vu = await neuf(marque);
    expect(vu.objets.find((o) => o.cle === 'ceinture')?.contenu.unitPrice).toEqual({ '~n': '22.689' });
    expect(vu.objets.map((o) => `${o.collection}/${o.cle}`)).toEqual(expect.arrayContaining(['catalog/ceinture', 'catalog/sac', 'accounts/k-stb', 'priceLists/l1']));
    expect(vu.objets.some((o) => ['clients', 'suppliers'].includes(o.collection))).toBe(false);
    expect(vu.clients).toBe(true);
    expect(JSON.stringify(vu)).not.toMatch(/secret de Salma|grossiste/);
    // La patronne, elle, lit les fiches des clients : la sienne les porte.
    expect((await neuf(marque, salma)).objets.map((o) => o.cle)).toContain('c2');

    // La marque avancée ne redonne pas ce qui est lu ; un article retiré se dit.
    await ecrire([{ collection: 'catalog', cle: 'foulard', rang: 1, revision: (dossier.objets as Objet[]).find((o) => o.cle === 'foulard')?.revision, contenu: null }]);
    expect((await neuf(vu.marque)).retires.map((o) => o.cle)).toContain('foulard');
    expect((await neuf(vu.marque)).objets.map((o) => o.cle)).not.toContain('foulard');
    // Une marque illisible, ou venue d'une autre base : rien ne se compare.
    for (const m of ['', 'abc', '99999999999999999999']) expect(await neuf(m)).toMatchObject({ objets: [], retires: [], clients: false });
  });
});
