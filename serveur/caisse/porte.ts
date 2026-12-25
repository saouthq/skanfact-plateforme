// La porte du module de la caisse, au serveur (cadrage 17 ; le contrôle des frontières, F13) : ce que les autres dossiers
// du serveur en appellent passe par ici, pour que le module se range sans les casser. Sa première entrée (1.357.6) : ce qui
// entre et sort du tiroir hors des tickets, suivi depuis le dossier (`suivreLeTiroir`). L'appel plus ancien de la paie
// (`noterSortieDeCaisse`) reste compté dans la liste des écarts connus, jusqu'à ce qu'il passe par ici.

export { suivreLeTiroir } from './sortie.ts';
// (1.390.399) Ce que la règle « un tiroir compté ne bouge plus » écrit de lui-même dans la Trésorerie.
export type { MouvementEcrit } from './comptages.ts';
// (1.390.371) Laisser une vente sur le compte d'un client : la route du ticket demande si un responsable doit l'approuver.
export { creditAuDela } from './compte.ts';
// (1.390.375) Un ticket payé par un bon d'achat.
export { payerParBon, verifierLesBons } from './bon.ts';
// (1.390.378) Les points de fidélité d'un ticket.
export { noterLesPoints, verifierLaRecompense } from './fidelite.ts';
// (1.390.386) Qui a vendu, et à quelle caisse ; (1.390.423) d'où sort la marchandise.
export { depotDuTicket, venduPar } from './caisses.ts';
// (1.390.392) La facture d'un ticket, que l'avoir de ce ticket cite.
export { factureACiter } from './facture-liee.ts';
