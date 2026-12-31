// (1.390.389) La suite des guides joués au doigt (`guides-au-doigt-1390-389.test.ts` dit pourquoi) : l'argent, le personnel,
// le stock, les réglages, et les visites qui montrent.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jouerLots } from './jouer-guides.ts';
import { monterTelephone } from './outils-telephone.ts';

describe('les guides de l\'argent, du personnel et du stock, au doigt', () => {
  let T: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { T = await monterTelephone('guides2'); }, 120_000);
  afterAll(async () => { await T?.fermer(); });

  it('pointer, ajouter un compte, déposer la CNSS : chacun vise ce que le téléphone montre', async () => {
    expect(await jouerLots(T, [['pointage', 'compte', 'deposer-cnss']], 'guides-3')).toEqual([]);
  }, 300_000);

  // (31/12/2026) Une visite qui cherche un endroit que la page n'a plus dit « On s'est perdus de vue » à qui prend trois secondes pour lire.
  it('le seuil et les premiers pas montrent un endroit qui existe, à qui prend le temps de lire', async () => {
    expect(await jouerLots(T, [['lire-seuil']], 'guides-5', { vide: [['premiers-pas']] })).toEqual([]);
  }, 200_000);

  it('aucun autre ne couvre ce qu\'il demande de toucher, et chacun va au bout', async () => {
    expect(await jouerLots(T, [
      ['salarie', 'conge', 'avance', 'document-rh', 'immobilisation', 'ceder-bien', 'affaire'],
      // Dans une entreprise à lui : le dernier jour d'un mois, le salarié embauché et mis en congé par les guides d'à côté n'a plus rien à gagner ce mois-là, et le
      // serveur refuse son bulletin (GitHub, le 31/12/2026).
      ['bulletin'],
      ['rapprocher', 'mouvement', 'virement', 'mouvement-stock', 'inventaire', 'lire-garanties', 'modules', 'signaler', 'decouvrir'],
    ], 'guides-4', { vide: [['societe', 'marque', 'relier-comptable']] })).toEqual([]);
  }, 580_000);
});
