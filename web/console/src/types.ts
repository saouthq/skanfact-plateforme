// Les mots que plusieurs écrans partagent, sans rien dessiner : ce qui est pur (adresses.ts, accueil.ts) les lit d'ici, et ses
// essais aussi, sans charger un écran.
export type Role = 'direction' | 'support' | 'technique';
// Les dessins qui existent (ui.tsx les trace, un par nom : il en manque un, ou un de trop, et la compilation s'arrête).
export type NomIcone =
  | 'decider' | 'clients' | 'service' | 'equipe' | 'journal' | 'chercher' | 'cadenas' | 'fleche' | 'bas' | 'droite' | 'sortir' | 'soleil' | 'lune'
  | 'personne' | 'telephone' | 'appel' | 'oeil' | 'cache' | 'alerte' | 'base' | 'calendrier' | 'carte' | 'facture' | 'ok' | 'croix' | 'menu' | 'courriel'
  | 'horloge' | 'sablier' | 'serveur' | 'plus' | 'trombone' | 'info' | 'relire' | 'version' | 'nuage' | 'disque' | 'retour' | 'echange' | 'sourdine'
  | 'telecharger' | 'copier' | 'cloche' | 'points' | 'reglages' | 'mesure' | 'bulle' | 'ecran' | 'argent' | 'couches' | 'croissance' | 'note' | 'epingle' | 'crayon' | 'annonce';
// Par où une demande de support est arrivée ; ce qui reste d'une sortie ; pourquoi on écrit à un client (le message proposé).
export type Canal = 'application' | 'email' | 'whatsapp' | 'telephone' | 'skanfact';
export type Etape = 'contrat' | 'donnees' | 'remboursement';
// `essai_fini` (1.390.473) : l'essai est passé, sans offre payée ; « touche à sa fin » se lisait trois jours après sa fin.
export type Contexte = 'essai' | 'essai_fini' | 'en_retard' | 'lecture_seule' | 'facture_due' | 'envoi' | 'autre';
// Les gestes sur l'abonnement d'un client (serveur/abonnement/gestes.ts).
export type GesteAbonnement = 'prolonger' | 'payer' | 'resilier' | 'annuler-resiliation' | 'suspendre' | 'reprendre' | 'offrir' | 'retirer-offert' | 'ouvrir-module' | 'fermer-module'
  | 'accorder-delai' | 'offrir-mois' | 'changer-offre';
// Ce qu'une page compte pour le menu : ses règles à relire, le message affiché, ses alertes ouvertes…, sous la clé du lieu.
export type Signes = Readonly<Record<string, { n: number; dit: string; grave?: boolean } | undefined>>;
// Le ton d'une puce (ui.tsx, `Puce`) : ici, pour les modules purs qui en rendent un.
export type TonPuce = 'essai' | 'actif' | 'en_retard' | 'lecture_seule' | 'hors' | 'urgent' | 'aujourdhui' | 'semaine' | 'a_regarder' | 'direction' | 'support' | 'technique';
