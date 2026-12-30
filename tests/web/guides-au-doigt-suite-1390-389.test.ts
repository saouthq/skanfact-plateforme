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

  it('aucun autre ne couvre ce qu\'il demande de toucher, et chacun va au bout', async () => {
    expect(await jouerLots(T, [
      ['salarie', 'conge', 'avance', 'document-rh', 'immobilisation', 'ceder-bien', 'affaire'],
      // Dans une entreprise à lui : le dernier jour d'un mois, le salarié embauché et mis en congé par les guides d'à côté n'a plus rien à gagner ce mois-là, et le
      // serveur refuse son bulletin (GitHub, le 31/12/2026).
      ['bulletin'],
      ['rapprocher', 'mouvement', 'virement', 'mouvement-stock', 'inventaire', 'lire-seuil', 'lire-garanties', 'modules', 'signaler', 'decouvrir'],
    ], 'guides-4', { vide: [['premiers-pas', 'societe', 'marque', 'relier-comptable']] })).toEqual([]);
  }, 580_000);
});
