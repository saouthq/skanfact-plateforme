// La porte du module du cabinet, au serveur (cadrage 17 ; le contrôle des frontières, F13) : ce que les autres dossiers du
// serveur en appellent passe par ici, pour que le module se range sans les casser. Sa première entrée (1.325.1) : la lecture
// d'un fichier El Fatoora, que les livres du client font aussi (le justificatif d'une écriture, ouvert au Cabinet en feuille).

// (1.390.415) Les routes de la demande du mois, que le serveur assemble (`serveur/principal.ts`).
export { lireEfacture } from './efacture.ts';
export { routesManques } from './manques.ts';
