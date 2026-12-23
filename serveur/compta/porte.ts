// La porte du module de la comptabilité, au serveur (cadrage 17 ; le contrôle des frontières, F13) : ce que les autres
// dossiers du serveur en appellent passe par ici, pour que le module se range sans les casser. Sa première entrée (1.303.0) :
// l'opération diverse que le client saisit, suivie dans les livres. Les appels plus anciens (les ventes, les achats, les
// mouvements, la paie) restent comptés dans la liste des écarts connus, jusqu'à ce qu'ils passent par ici.

export { garderLaComptaConfiee, reecrireLesOperations, suivreOperations } from './operations.ts';
// (1.390.344) L'encaissement d'une facture d'avant SkanFact, suivi dans les livres.
export { reecrireLesVentesAvant, suivreVentesAvant } from './avant.ts';
// (1.390.392) Le timbre de la facture d'un ticket.
export { suivreFacturesDeTickets } from './facture-ticket.ts';
// (1.357.6) Le compte de trésorerie d'un règlement, tel que les livres le choisissent : la Caisse s'en sert pour savoir ce
// qui passe par son tiroir (`suivreLeTiroir`) — deux chemins, un compte.
export { compteAEcrire, compteDeTresorerie, lirePlan, type PlanDuDossier } from './plan.ts';
// (1.390.354) Le plan changé (celui de l'entreprise, ou les comptes de son cabinet quand elle lui confie sa comptabilité) :
// tout le brouillard le suit.
export { reecrireToutLeBrouillard } from './reecrire.ts';
