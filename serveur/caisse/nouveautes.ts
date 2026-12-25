// Ce qu'une caisse ouverte vend, suivi sans recharger la page (1.390.386 ; docs/caisse.md, « Une caisse ouverte suit le
// catalogue »). La patronne change un prix à son bureau, crée un article ou un compte bancaire : le poste du comptoir demande
// ce qui a changé depuis sa dernière lecture, et rien d'autre — le catalogue, les listes de prix (et les promotions), les
// comptes et les clients. Chacun n'en reçoit que ce que ses rôles lisent : un caissier, qui ne lit pas les fiches des clients,
// apprend seulement qu'il y a du neuf, et redemande la liste qui lui est faite (`/caisse/clients`).

import type { Route } from '../app.ts';
import { filtrer, mesRoles } from '../v10/droits.ts';
import { magasinDuPoste } from './caisses.ts';
import { lireDepuis, marqueDeLecture } from '../v10/dossier.ts';

// (1.390.423) Et ce qui fait entrer de la marchandise dans son magasin : une réception, un achat, un transfert. La tuile disait « Rupture »
// une heure après l'arrivage, jusqu'à ce qu'on recharge la page. Avec le magasin de sa caisse, que le propriétaire peut changer d'ailleurs.
export const PARTIES_DU_COMPTOIR = ['accounts', 'catalog', 'clients', 'depots', 'priceLists', 'purchases', 'receptions', 'stockAdjustments'];

export function routeNouveautes(): Route<never> {
  const route: Route<undefined> = {
    methode: 'GET', chemin: '/entreprises/:entreprise/caisse/nouveautes', geste: 'caisse.voir',
    traiter: async ({ params, query, qui }, tx) => {
      if (!tx) throw new Error('transaction attendue');
      const ent = params.entreprise ?? '';
      const { marque, avenir } = await marqueDeLecture(tx);
      const magasin = await magasinDuPoste(tx, ent, qui?.appareil ?? null);
      const depuis = query.depuis ?? '';
      // Une marque illisible, ou d'une autre base : rien ne se compare ; le poste relira tout à son prochain chargement.
      if (!/^\d{1,20}$/.test(depuis) || BigInt(depuis) > BigInt(marque)) return { corps: { marque, objets: [], retires: [], clients: false, magasin } };
      const roles = await mesRoles(tx, ent);
      const d = await lireDepuis(tx, ent, depuis, avenir, PARTIES_DU_COMPTOIR);
      return { corps: { marque, objets: filtrer(roles, d.objets).objets, retires: filtrer(roles, d.retires).objets,
        clients: [...d.objets, ...d.retires].some((o) => o.collection === 'clients'), magasin } };
    },
  };
  return route as unknown as Route<never>;
}
