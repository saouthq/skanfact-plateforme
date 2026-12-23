// La porte du module des ventes, au serveur (cadrage 17 ; le contrôle des frontières, F13) : ce que les autres dossiers
// du serveur en appellent passe par ici, pour que le module se range sans les casser. Sa première entrée (1.390.232) : le
// contrôle d'un règlement noté « déjà au livre de ton cabinet », appelé depuis le dossier v10. Les appels plus anciens
// (`annonces.ts`, `pieces.ts`) restent comptés dans la liste des écarts connus, jusqu'à ce qu'ils passent par ici.

export { verifierDejaAuLivre } from './au-livre.ts';
// (1.390.371) Ce qu'une facture (ou un ticket) doit encore : le retour à la caisse ne rend que ce qui a été payé.
export { resteAvant } from './annonces.ts';
// (1.390.392) La facture d'un ticket (serveur/caisse/facturer.ts) : son brouillon refait des lignes scellées du ticket, puis son émission.
export { creerBrouillon, DECIMALES, emettre, lirePieceBrute, timbreDeFactureSurLeTicket } from './pieces.ts';
