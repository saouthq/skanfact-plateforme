# Le stock par dépôt, et les transferts

*30/09/2026, briques 94 et 95. Le cadrage fait foi : `docs/cadrage/14-fonctions-et-integrations.md` § 3.2 (au lancement : « Stock par dépôt, transferts »). Décisions prises par délégation, le 30/09/2026.*

## Ce que fait la brique 94

**D1. Les dépôts se nomment depuis la page Stock** (« Dépôts… ») : le dépôt principal est toujours là et se
renomme (« Magasin de Tunis ») ; les autres s'ajoutent. Deux dépôts ne portent pas le même nom. **Tant qu'il n'y
a qu'un dépôt, rien ne change à l'écran.**

**D2. Chaque mouvement appartient à un dépôt** : celui de sa réception (on le choisit sur la réception), de sa
pièce ou de son ajustement ; le stock de départ, celui de l'article ; sinon le dépôt principal. La page d'un
article dit son stock dépôt par dépôt (`stockParDepot`), et son historique le dépôt de chaque mouvement.

**D3. « Transférer… »** fait passer de la marchandise d'un dépôt à l'autre (`transfertStock`) : deux mouvements,
la sortie et l'entrée, **sans coût imposé** — la quantité totale et le coût moyen ne bougent pas, le résultat non
plus. La sortie passe un instant avant l'entrée : l'historique ne montre jamais un stock total gonflé.
On ne transfère pas ce que le dépôt n'a pas à cette date (le refus dit combien il en a), ni vers lui-même.
Un transfert se supprime **entier** : ses deux mouvements partent ensemble.

**D4. Corrigé en passant** (défaut de la brique 87) : la ligne d'une réception dans l'historique d'un article menait
à une page de vente ; elle mène à la réception.

## Ce que fait la brique 95 : le dépôt sur les ventes et les achats

**D5. Une facture, un bon de livraison, un avoir et un achat choisissent leur dépôt** (le champ « Dépôt » de
l'en-tête, seulement à partir de deux dépôts ; le principal par défaut). La marchandise sort de ce dépôt (y
rentre, pour un avoir ou un achat). Une facture tirée d'un bon de livraison n'en a pas : c'est le bon qui sort le
stock, et « Transformer » recopie son dépôt. Une pièce émise garde le sien (champ en lecture seule).

**D6. L'avoir rentre la marchandise là d'où elle était sortie** : tiré d'une facture, ou quand on choisit la
facture concernée, il prend le dépôt de cette facture (qu'on peut encore changer avant de l'émettre).

**D7. « Stock insuffisant » regarde le dépôt de la pièce** (`stockImpact`) : « il en reste 20 sacs dans Dépôt
principal ». Quand les autres dépôts en ont assez, l'avertissement le dit et propose de choisir le bon dépôt ou de
transférer d'abord, plutôt que de soupçonner un achat oublié. Comme avant, c'est un avertissement : on peut
émettre quand même.

**D8. Le bon de sortie d'un véhicule** (1.390.403, 24/12/2026). Un camion est un dépôt qui roule : « Dépôts… », case « C'est un
véhicule », sa plaque et son chauffeur habituel. Transférer vers lui fait un **bon de sortie** en plus du transfert :

- un **numéro** (`BS-2026-001`, la série repart à 001 chaque année), la plaque (obligatoire), le chauffeur (facultatif), et la
  **copie** de ce qui part (code, désignation, unité, quantité), sans aucun prix. Réimprimé dans un an, il dit ce qui est parti
  ce jour-là, même si l'article ou le camion ont changé de nom ;
- il se retrouve dans Stock, onglet Mouvements : son numéro est la référence de ses mouvements (liste, fiche de l'article,
  recherche, export), et la liste « Bons de sortie » le réimprime ou l'annule ;
- il **ne se modifie pas et ne se supprime pas**. Il s'**annule** : la marchandise revient, le numéro reste, marqué « annulé ».
  C'est possible tant que le véhicule n'est jamais descendu sous ce que le bon y a mis, depuis ce chargement ; sinon l'écran dit
  ce qui reste et propose « Décharger… ». Un de ses mouvements ne se retire pas seul ;
- le **numéro s'imprime une fois le bon au serveur**. Pendant une coupure, le camion part quand même : le papier dit « Numéro
  donné au retour du réseau ». Le réseau revenu, imprimer renvoie d'abord ce qui attend encore (1.390.420). Deux postes qui chargent en même temps prennent le même numéro : la fusion donne le suivant au
  bon que le serveur n'a pas encore, et le dit ;
- le serveur tient tout cela (`serveur/v10/bons-sortie.ts`), pour tous les rôles. Le magasinier charge ; le commercial, non ;
- vers un magasin, rien ne change : « Transfert enregistré », et le bon de transfert sans numéro.

**D9. La caisse vend depuis son magasin** (1.390.423, 25/12/2026). Chaque caisse a son dépôt (`caisse.caisse.depot_v10`), le principal tant
que personne n'a choisi. Le serveur l'écrit sur le ticket et sur le retour (`depotId`). Détail : `docs/caisse.md`, même titre.

**À VÉRIFIER** (comptable, douane) : le texte en vigueur sur les mentions du bon de sortie et le contrôle sur la route, la série
par année, le papier d'un transfert entre deux magasins, un papier au numéro donné plus tard.

## Ce qui part au serveur

Dans le dossier : la liste des dépôts (`depots`, `depotPrincipalNom`), le dépôt d'une réception, d'une pièce de
vente ou d'un achat (`depotId`), et
les mouvements de transfert (`stockAdjustments`, `source: 'transfert'`, liés par `transfertId`). Depuis la 1.390.403 : sur un
dépôt, `vehicule`, `plaque`, `chauffeur` ; la liste `bonsSortie` (numéro, date, dépôts et leurs noms, plaque, chauffeur, note,
état, lignes copiées) ; et `bonId` sur chacun de ses mouvements.

## Les tests

- Le moteur (`tests/v10/depots.test.ts`) : le dépôt de chaque mouvement (départ, achat, réception, facture, bon),
  le stock par dépôt à une date, le transfert qui garde la quantité, la valeur et le coût moyen, les refus.
- À la souris (`tests/web/depots.test.ts`) : les dépôts nommés, la réception entrée à Sfax, le stock par dépôt, le
  transfert trop grand refusé puis 25 sacs transférés, l'historique, la suppression du transfert entier, le lien
  de la réception. Un écran regardé.
- Brique 95 : le moteur (le stock insuffisant lu dans le dépôt de la pièce, et le total quand il n'y a qu'un dépôt) ;
  à la souris, l'achat rangé à Sfax, l'avertissement du principal qui propose le transfert (écran regardé), la
  facture émise depuis Sfax, l'avoir qui reprend le dépôt de sa facture.
- 11 preuves pour la brique 94, 7 pour la 95 (`tests/preuves.sh`).
- 1.390.403 : le moteur (`tests/moteur/bon-sortie-1390-403.test.ts`), le serveur (`tests/v10/`), la souris, le téléphone et la
  tablette (`tests/web/`), même nom de fichier ; 22 preuves V56.

## Reste connu

- Un bon de commande client ne porte pas encore de dépôt (le bon de livraison le choisit).
- Le **seuil d'alerte** a son minimum par dépôt (`seuilsDepots`, `docs/livraisons.md`) ; le « seuil » de la fiche reste global.
- La valeur du stock est au **coût moyen de l'entreprise**, pas un coût par dépôt. **À VÉRIFIER** avec un
  comptable : est-ce attendu pour l'inventaire du 31 décembre ?
- Un transfert se fait en un geste : pas de marchandise « en route » entre deux dépôts.
