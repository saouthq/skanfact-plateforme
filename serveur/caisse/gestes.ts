// Les gestes du module Caisse (03 § 2.1, tableau « Caisse » ; brique 115 ; docs/caisse.md). Le module les DÉCLARE
// (02 M1) ; la porte ne connaît que ces déclarations.
//

import { declarerGestes, type Geste } from '../porte/gestes.ts';
import './textes.ts';

export const GESTES_CAISSE: Geste[] = [
  // Encaisser un ticket : une personne au comptoir, jamais une clé de l'API.
  { code: 'caisse.ticket.encaisser', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // La session (brique 116) : l'ouvrir avec le fond de caisse, la fermer en comptant le tiroir (le Z). Une personne au
  // comptoir, sur l'appareil qui tient la caisse.
  { code: 'caisse.session.ouvrir', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  { code: 'caisse.session.fermer', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Changer de caissier (brique 123 ; 03 § 6) : sur le poste qui tient la caisse, un caissier prend la main avec son code
  // à 4 chiffres. Le geste est celui de qui tient le poste ; le code, celui de qui prend la main (et lui seul le pose).
  { code: 'caisse.relais', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  { code: 'caisse.code.poser', module: 'caisse', horsSupport: true, horsCle: true, ecrit: true,
    roles: { caissier: 'oui' } },
  // Le retour (brique 124 ; 03 § 2.1) : le caissier le fait, avec le code d'un responsable présent ; le propriétaire et
  // l'administrateur, eux-mêmes. Chacun de ces deux-là pose son code de responsable.
  { code: 'caisse.ticket.rendre', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // La facture d'un ticket déjà payé (1.390.392) : le client qui la demande y a droit. Le caissier la fait à sa caisse ; pour le ticket
  // d'un autre jour, avec le code d'un responsable présent.
  { code: 'caisse.ticket.facturer', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', commercial: 'oui', caissier: 'oui' } },
  { code: 'caisse.code_responsable.poser', module: 'caisse', horsSupport: true, horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui' } },
  // Le tiroir (1.390.369) : ce qui y entre et en sort au comptoir, et l'ouvrir sans vente. Le caissier fait le geste ; ce qui
  // sort, et l'ouverture, avec le code d'un responsable présent.
  { code: 'caisse.tiroir', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Le compte d'un client (1.390.371) : ce qu'il doit, pour lui vendre à crédit, et l'encaisser au comptoir.
  { code: 'caisse.compte.voir', module: 'caisse', horsCle: true, ecrit: false,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  { code: 'caisse.compte.regler', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Un bon d'achat (1.390.375) : ce qu'il en reste, quand un client paie avec.
  { code: 'caisse.bon.voir', module: 'caisse', horsCle: true, ecrit: false,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Un client créé au comptoir (1.390.378) : son nom et son téléphone, pour lui compter ses points.
  { code: 'caisse.client.creer', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Les caisses de l'entreprise (1.390.376) : en ajouter une, la renommer, la retirer.
  { code: 'caisse.caisses.gerer', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui' } },
  // L'accord d'un responsable présent (1.390.386) : son code, tapé sur le poste de qui tient la caisse.
  { code: 'caisse.accord.demander', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Le fond d'une ouverture (1.390.386) : dire d'où vient l'argent que qui ouvrait ne savait pas nommer.
  { code: 'caisse.fond.preciser', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui' } },
  // Un fond de caisse mal tapé (1.390.397) : le corriger tant que la caisse est ouverte, sur le poste qui la tient.
  { code: 'caisse.fond.corriger', module: 'caisse', horsCle: true, ecrit: true,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui' } },
  // Voir la caisse, sa session et ses Z (03 § 2.1 : la comptabilité interne et la lecture voient).
  { code: 'caisse.voir', module: 'caisse', ecrit: false,
    roles: { proprietaire: 'oui', administrateur: 'oui', caissier: 'oui', comptabilite_interne: 'voir', lecture: 'voir' } },
];

let declares = false;
// Au démarrage du serveur (et une seule fois).
export function declarerGestesCaisse(): void {
  if (declares) return;
  declarerGestes(GESTES_CAISSE);
  declares = true;
}
