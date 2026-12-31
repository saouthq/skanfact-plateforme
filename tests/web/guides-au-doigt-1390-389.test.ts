// (1.390.389) Les guides et les visites se suivent VRAIMENT au téléphone. Un plombier, sur son iPhone, les a presque tous
// abandonnés : la bulle couvrait la case à remplir ou le bouton à toucher, un guide n'éclairait rien. Ici, chaque guide est
// joué au doigt, dans l'exemple de cinq ans, jusqu'à sa fin (`jouer-guides.ts` dit ce qui est mesuré à chaque étape) : les
// ventes, les achats et le comptable ; le reste dans `guides-au-doigt-suite-1390-389.test.ts`.

import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { jouerLots } from './jouer-guides.ts';
import { monterTelephone } from './outils-telephone.ts';

describe('les guides des ventes, des achats et du comptable, au doigt', () => {
  let T: Awaited<ReturnType<typeof monterTelephone>>;
  beforeAll(async () => { T = await monterTelephone('guides'); }, 120_000);
  afterAll(async () => { await T?.fermer(); });

  it('régler, corriger par un avoir, envoyer une facture émise, répondre au comptable : chacun vise ce que le téléphone montre', async () => {
    expect(await jouerLots(T, [['regler', 'justificatif', 'repondre-comptable'], ['avoir', 'envoyer@facture']], 'guides-1', { montre: { avoir: 'Ce que l\'avoir retire' } })).toEqual([]);
  }, 300_000);

  it('aucun autre ne couvre ce qu\'il demande de toucher, et chacun va au bout', async () => {
    expect(await jouerLots(T, [
      ['premier-client', 'premier-devis', 'premiere-facture', 'envoyer', 'devis-facture', 'emettre'],
      ['encaisser', 'relancer', 'proforma', 'contrat-recurrent', 'texte-predefini', 'lire-tva', 'lire-stats'],
      ['article', 'fournisseur', 'achat', 'envois', 'declarer-mois', 'cloturer', 'numeros-serie'],
    ], 'guides-2')).toEqual([]);
  }, 580_000);
});
