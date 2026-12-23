// Le plan comptable changé : tout le brouillard de l'entreprise le suit (D3). Les écritures validées ne bougent
// jamais (elles se contre-passent) ; seules celles du brouillard sont réécrites avec les comptes du jour.
// (1.390.354) Un seul chemin pour le dossier qui change de plan (serveur/v10/dossier.ts) et pour le cabinet dont les
// comptes s'appliquent à une comptabilité confiée (serveur/cabinet/routes.ts).

import type { Transaction } from '../base.ts';
import { reecrireLesAchats } from './achats.ts';
import { reecrireLesMouvements } from './mouvements.ts';
import { reecrireLaPaie } from './paie.ts';
import { reecrireLesVentesAvant } from './avant.ts';
import { reecrireLesFacturesDeTickets } from './facture-ticket.ts';
import { reecrireLesOperations } from './operations.ts';
import { reecrireLesVentes } from './ventes.ts';

export async function reecrireToutLeBrouillard(tx: Transaction, entreprise: string): Promise<void> {
  await reecrireLesVentes(tx, entreprise);
  await reecrireLesAchats(tx, entreprise);
  await reecrireLaPaie(tx, entreprise);
  await reecrireLesMouvements(tx, entreprise);
  // (1.390.344) Une ligne 411 ou 401 qui nomme son tiers suit ses comptes auxiliaires.
  await reecrireLesOperations(tx, entreprise);
  await reecrireLesVentesAvant(tx, entreprise);
  await reecrireLesFacturesDeTickets(tx, entreprise);
}
