// La porte du module des achats, au serveur (cadrage 17 ; le contrôle des frontières, F13) : ce que les autres dossiers du
// serveur en appellent passe par ici, pour que le module se range sans les casser. Sa première entrée (1.390.294) :
// l'appel à l'IA de « Importer avec l'IA », que le serveur branche au démarrage.

export { appelImportAnthropic, type AppelImport } from './import-ia.ts';
export { secoursAnthropic, type SecoursClasseur } from './secours-classeur.ts';
// (1.390.312) Le lecteur des factures envoyées en lot, que le serveur fait tourner (principal.ts).
export { tourDuLecteur } from './lecture-fond.ts';
// (1.390.417) Ce que l'année a versé et retenu aux fournisseurs, pour la déclaration de l'employeur (serveur/paie/employeur.ts).
export { versementsDeLAnnee } from './employeur.ts';
// (1.390.387) Une pièce lue et recalculée : le Cabinet en tire le détail qu'il garde (serveur/cabinet/detail-lecture.ts).
export type { EcartLu, PropositionIA } from './lecture-ia.ts';
