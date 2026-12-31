# Les commandes fournisseurs et leurs réceptions, même partielles

*30/09/2026, briques 87 à 90. Le cadrage fait foi : `docs/cadrage/14-fonctions-et-integrations.md` § 3.2 (au lancement : « Côté achats : demande de prix, commande fournisseur, réception (même
partielle), et la facture rapprochée de la réception (un écart de quantité ou de prix se signale) »).
La brique 87 fait la commande, la réception et la facture saisie depuis les réceptions ; la brique 88
signale les écarts ; la brique 89 fait la demande de prix, à un ou plusieurs fournisseurs ; la brique 90 les annonce dans « À faire ». Toutes les décisions sont prises par délégation, le
30/09/2026.*

## Ce que la v10 faisait

Côté achats, la v10 n'avait que les pièces comptables : la facture du fournisseur, la dépense, l'avoir,
l'acompte. Le grossiste qui commande 100 sacs de ciment et en reçoit 60, puis 40 la semaine suivante,
n'avait nulle part où écrire sa commande, ni ce qui restait à venir ; la marchandise n'entrait en stock
qu'avec la facture, souvent des jours après son arrivée.

## Ce que fait la brique 87

**C1. Une page « Commandes fournisseurs »** (famille « Acheter », module des achats), en deux onglets :
les commandes et les réceptions, paginés. La commande et la réception allument cette entrée du menu.

**C2. La commande** : le fournisseur, la date, la livraison souhaitée, une référence, la devise (et son
taux), les lignes (un article du catalogue arrive à son **coût d'achat** et à son taux de TVA d'achat ;
une ligne libre pour le transport) et des notes imprimées. Son statut se choisit : brouillon, envoyée,
soldée, annulée. Son numéro (**BCF-AAAA-NNN**, sa propre série) naît au premier enregistrement : le plus
grand numéro déjà porté ou le compteur, le plus grand des deux, plus un. Elle s'imprime pour le
fournisseur : « Bon de commande », adressée au « Fournisseur », avec la date, la livraison souhaitée, la
référence, et la demande de confirmer la commande, ses prix et sa date de livraison. Les quantités restent
des quantités (2,5 t, jamais « 2,500 » comme un montant).

**C3. « Recevoir » tire de la commande une réception qui reprend ce qui RESTE à recevoir** : ni reçu, ni
dans une réception en préparation. Elle naît en brouillon ; on y saisit ce qui est vraiment arrivé, ligne
par ligne. Chaque ligne garde le rang de SA ligne de commande (`ligneCommande`). Ce qui arrive en plus de
la commande se dit **avant** de valider (« … de plus que ce qui reste à recevoir ») ; il entre quand même
en stock. Rien ne reste : « Rien ne reste à recevoir sur BCF-… ». Une réception datée d'une **période clôturée** ne se
valide pas et ne s'annule pas (1.390.422) : elle changerait le stock d'un mois remis au comptable. Valider rend le curseur
à la date ; pour corriger une réception déjà clôturée, l'écran nomme le mouvement de stock daté d'aujourd'hui.

**C4. Ce qui est reçu se compte par UNE fonction** (`suiviCommandeFournisseur`, dans le moteur de la
v10) : une réception **validée** a reçu ; **en brouillon**, elle est « en préparation » (elle ne reçoit
rien, mais la réception suivante ne reprend pas ce qu'elle porte) ; **annulée**, elle ne compte pas. Le
statut, le panneau « Réceptions » de la commande, son bouton et la réception suivante la lisent. Le statut
se déduit : « reçue en partie », puis « reçue » ; « soldée », choisie à la main, clôt une commande dont le
reste ne viendra pas ; « annulée » n'attend plus rien. Le bouton principal de la commande est l'étape
suivante : « Recevoir », puis « Recevoir le reste », puis « Saisir la facture du fournisseur ».

**C5. Une commande qui a une réception, même en préparation, ne change plus ses lignes** (ni son
fournisseur, ni sa devise) : ses réceptions s'y rattachent par leur rang, et retirer une ligne les
décalerait toutes. Le message dit comment débloquer : supprimer d'abord la réception en préparation. Une
commande qui a des réceptions ne se supprime pas : elle s'annule, ses réceptions restent.

**C6. Une réception validée fait entrer la marchandise suivie en stock**, à sa date, au **prix de la
commande ramené en dinars** (au millime, comme une ligne d'achat : 17,25 € × 3,3715 = 58,158), puis au prix
de sa facture dès qu'elle est saisie (1.390.401, « Reste connu »). Elle prend
son numéro (**BR-AAAA-NNN**) à la validation. C'est une **entrée**, comme un achat, pas une charge du mois :
le coût des sorties ne la compte pas comme consommée. Annuler une réception validée fait ressortir sa
marchandise et la commande attend de nouveau ce qu'elle avait reçu ; c'est refusé tant qu'une facture la
couvre (on corrige d'abord la facture).

**C7. La facture du fournisseur se saisit depuis ses réceptions** (« Saisir la facture du fournisseur »,
sur la commande ou sur la réception) : un achat pré-rempli avec les réceptions validées de la commande
qu'aucune facture ne couvre encore. **Chaque ligne de commande y fait UNE ligne**, sa quantité reçue en tout
au prix de la commande (un arrondi, pas un par réception) ; un article suivi y va en « Stock ». Un bandeau
le dit : la marchandise est déjà entrée par les réceptions, ces lignes (marquées `recue`) ne l'y font pas
entrer une seconde fois ; une ligne ajoutée à la main, si. On saisit le numéro du fournisseur et on vérifie
les prix ; le serveur tient la facture au millime comme tout achat. Une réception couverte ne se propose
plus ; supprimer la facture la libère. **Une copie** de cette facture ne couvre aucune réception, et ses
lignes font entrer leur marchandise en stock comme n'importe quel achat ; de même une ligne copiée (⧉).
Chaque ligne reçue le dit sous sa destination : « reçue par une réception ».

**C8. Ni la commande ni la réception n'est une pièce comptable** : elles vivent dans le dossier
(`supplierOrders`, `receptions`), pas parmi les achats que le serveur tient au millime (`achats.piece`).
Seule la facture du fournisseur en est une, et elle seule passe au livre.

**C9. Les écarts entre la facture et les réceptions se disent** (brique 88, 30/09/2026 ; 14 § 3.2 : « un
écart de quantité ou de prix se signale »). Chaque ligne de la facture saisie depuis les réceptions garde sa
ligne de commande (`origine`) ; la facture se compare à ce qui a été reçu (`ecartsAchatReceptions`) : une
quantité facturée qui n'est pas la quantité reçue (« 105 sac facturés, 100 reçus (5 de plus) »), un prix qui
n'est pas celui de la commande (seulement dans la même devise), une ligne reçue que la facture oublie. C'est
dit pendant la saisie, **sous** les lignes (ce qui apparaît ne pousse pas la ligne qu'on tape), et sur la
commande (« Facture : F-8841 (un écart avec les réceptions) »). **Rien n'est refusé** : la facture
s'enregistre telle que le fournisseur l'a émise, et l'écart se règle avec lui (un avoir, la livraison du
reste). Deux lignes de commande du même nom (le même ciment à deux prix) se comparent chacune à la sienne.

**C10. La demande de prix** (brique 89, 30/09/2026). « + Demande de prix » : le même écran qu'une commande,
au statut « Demande de prix » ; elle a **sa propre série** (DP-2026-001 ; depuis la 1.390.422 : dans la série des
commandes, une demande sans suite faisait un trou dans les bons de commande) et s'imprime **« Demande de prix », sans aucun prix**, « Demandé
le … », avec « Merci de nous indiquer vos prix unitaires hors taxes et votre délai de livraison ». Elle ne
reçoit rien. « Demander aussi à… » crée la même demande chez un autre fournisseur (les mêmes lignes, **sans
prix** ; ni un fournisseur déjà sollicité, ni « Dépenses diverses » ; aucun choisi d'avance) ; elles partagent un groupe.
**« Envoyer la demande… »** télécharge le PDF et ouvre le message dans la messagerie, comme pour une commande ; sans adresse
e-mail, elle propose de l'ajouter ou de télécharger seulement. Le prix du catalogue ne se pose pas dans « Prix répondu » :
il se lirait comme la réponse du fournisseur. On saisit sur chacune
les prix que son fournisseur a répondus ; le panneau « Les réponses des fournisseurs » les compare ligne par
ligne, **ramenés en dinars** (le moins cher en gras ; une ligne sans prix est « sans réponse » et ne gagne pas),
puis le total hors taxes des demandes **complètes** (le moins cher en gras, son bouton est le principal).
« Commander chez … » fait de sa demande la commande : un numéro BCF-… à la date du jour, en brouillon (elle n'est pas encore
partie), et le papier dit « Suite à : Demande de prix DP-… ». Les autres se lisent **« non retenue »**, avec le lien vers la commande
passée ailleurs (jamais « annulée » : personne ne les a annulées) ;
commander sans le prix du fournisseur est refusé, et le refus nomme les lignes à compléter. Une demande seule
a son bouton « Commander ». Les titres de l'écran disent « la demande » tant qu'elle en est une.

**C11. « À faire » annonce ce qui attend** (brique 90). Sur l'accueil : « N bons de livraison à facturer »
(le montant hors taxes livré, pas facturé), « N commandes fournisseurs en retard de livraison » (envoyées ou
reçues en partie, dont la livraison souhaitée est passée ; la plus ancienne nommée : « Relance le
fournisseur ») et « N réceptions attendent la facture du fournisseur ». Chaque ligne compte avec la fonction
de la liste qu'elle ouvre (`bonsAFacturer`, `commandesFournisseurEnRetard`, `receptionsAFacturer`), et cette
liste marque ce qu'elle annonce (« en retard », « à facturer ») : deux écrans, un chiffre.

**C12. La facture qui arrive avant la marchandise** (1.390.509). Une usine à l'étranger facture avant d'expédier, et le conteneur arrive des semaines plus tard. Chaque ligne de cette
facture dit de quelle ligne de commande elle vient (`origine`), sans réception entre les deux (pas de `recue`) :

- **« Saisir sa facture »** la remplit depuis la commande (ce qu'elle attend encore, à son prix, dans sa devise) et la dit en route (`docs/achats.md`, 1.390.508), attendue le jour
  souhaité s'il n'est pas passé. C'est l'étape suivante chez un fournisseur à l'étranger ; chez un autre, « Recevoir » le reste, et le geste est à côté (« avant l'arrivée »).
- **Ce qui est facturé ne s'attend plus sur la commande** : il est arrivé, il est en route, ou il ne viendra plus, et c'est la facture qui le dit (`suiviCommandeFournisseur`, `facturesDeCommandes`).
  Avant, le conteneur comptait deux fois dans « attendu », et l'article paraissait commandé au double. Une ligne hors stock (le moule de l'usine) suit le sort de sa facture. L'usine envoie
  en deux fois : ce qu'elle n'a pas facturé reste attendu, se facture ou se reçoit.
- **La commande se dit « facturée, en route »**, puis « reçue en partie » et « reçue et facturée » ; sa frise passe « Facturée » avant « Reçue », et son bouton est « Elle est arrivée… » (la même
  fenêtre que depuis la facture). Tout perdu en mer, elle n'est ni envoyée ni reçue : plus rien n'est attendu. Tout étant en route, elle ne compte plus « en retard » : c'est sa facture qui le dira.
- **Une facture saisie, importée ou lue par l'IA sans passer par sa commande la retrouve** (`aRattacherACetAchat`) : le même fournisseur, les mêmes articles (à défaut la même désignation), une
  commande d'avant la facture. La liste « Avant d'enregistrer » le propose, puis le résumé de la facture enregistrée ; plusieurs, on choisit, la plus ressemblante d'abord. La commande qui attend
  toujours propose de son côté la facture qui porte ses articles (`facturesPossibles`). Rien ne se rattache sans qu'on le dise, et « Annuler » ou « Détacher » défait.
- **La marchandise déjà reçue n'entre plus deux fois** : la facture dont les articles sont sur une réception sans facture se rattache à cette réception. Pas dans un mois clôturé : le stock de ces
  jours-là changerait. Rattacher une commande, si : ni le stock ni une écriture ne bougent.
- **Les écarts se comparent à la commande** (`ecartsAvecLaCommande`) : plus que commandé, toutes ses factures comptées, ou un autre prix dans la même devise. Moins n'en est pas un.
- **Ses lignes ne changent plus** dès qu'elle a une facture, comme après une réception, et elle ne se supprime pas. « Importer des lignes » dans cette facture remplace celles de la commande, et la
  facture lui reste rattachée. Un autre fournisseur choisi : ce n'est plus sa facture.
- **Le délai du fournisseur** (« Commander à temps ») se mesure au jour où la marchandise est venue, facture comprise : une usine n'en avait jamais.

La colonne « Reste à recevoir » de la liste se comptait en dinars et s'écrivait dans la devise de la commande (12 442 dollars pour 3 950) : corrigé.

**C13. Ce qu'une commande te reviendra, avant de la passer** (1.390.510, manque n° 7 des vidéos). L'usine donne ses prix en dollars ; la décision se prend sur ce que chaque article coûtera
une fois ici. Sur une commande ou une demande de prix dans une monnaie étrangère, dès qu'une ligne a son prix et tant qu'elle n'a pas de facture, un panneau « Ce que ça te reviendra »
(`arrivage.js`, chargé quand on l'ouvre) :

- **Ce qui se propose** (`dernierePart`) : le cours de LA commande, plus la PART que les frais ont ajoutée au prix de l'usine sur le dernier arrivage payé dans cette monnaie. Jamais le coefficient
  d'alors : il porte le cours d'alors. La part est celle que la page « Coût de revient de l'arrivage » calcule, l'avance d'impôt comprise quand on l'y compte. Un conteneur en mer dont la douane
  n'est pas saisie ne dit rien : on remonte au précédent. Aucun arrivage : rien ne s'invente, la page demande les frais prévus.
- **Ce qui se tape** : les frais prévus en dinars, OU ce qu'un dollar reviendra (le coefficient des importateurs) ; le dernier tapé des deux compte, l'autre s'en déduit. Puis la marge voulue
  et l'arrondi, comme sur la page de l'arrivage. Des frais tapés tombent juste : la somme des articles fait la marchandise plus ces frais. Un coefficient sous le cours se signale.
- **Le transport écrit sur la commande** (« Ocean freight ») n'est pas un article : il entre dans le coût des autres, et les frais prévus sont ce qui vient en plus.
- **Ce qui se lit** : par article, son prix d'usine, ce qu'il te reviendra, ce que tu le vends et la marge que ça laisserait (« à perte » en rouge), le prix à donner pour la marge voulue.
- **Rien ne s'écrit** ailleurs que sur la commande (`estimation` : `coef` ou `frais`, `marge`, `arrondi`, et `retenu`, le chiffre montré) : ni dette, ni stock, ni prix de vente. Un rôle qui ne
  lit pas les achats ne la reçoit pas. Changer de monnaie oublie le coefficient, garde les frais en dinars ; « Demander aussi à… » ne la recopie pas : les frais d'une autre usine sont autres.
- **À l'arrivée**, la page du coût de revient redit ce qu'on avait prévu (« Prévu sur BCF-4 : 1 $ à 4,700 DT »), sous ce qu'un dollar coûte vraiment.

**« Importer des lignes… »** sur la commande : la même fenêtre que sur une facture (`lignes-achat.js`, `papier`), qui parle alors d'une commande. Le numéro que l'usine écrit sur chaque ligne devient
la référence de la commande, si elle n'en a pas (un numéro de conteneur, non) ; un transport entre tel quel ; les articles neufs vont au catalogue. La liste corrigée que l'usine renvoie prend la place de la
première dès que la moitié de ses articles y sont déjà. « Annuler » rend tout : les lignes, la monnaie, le cours, la référence, le catalogue.

## Ce qui part au serveur

Rien vers un tiers. Deux collections nouvelles du dossier de l'entreprise, sur le serveur de SkanFact :
`supplierOrders` (la commande : fournisseur, dates, référence, statut, devise et taux, lignes, notes, estimation) et
`receptions` (la réception : commande, fournisseur, date, statut, lignes reçues avec `ligneCommande`,
notes) ; et deux champs sur un achat, `receptions` (identifiant et numéro de chaque réception couverte) et
`recue` et `origine` (la commande et le rang de sa ligne) sur une ligne.

## Les tests

- Le moteur (`tests/v10/commandes-fournisseurs.test.ts`, le code de la v10 chargé tel quel) : la
  réception qui reprend le reste, le brouillon en préparation, la réception annulée, « reçue en partie »
  puis « reçue », « soldée » et « annulée » à la main, les deux séries de numéros (et le changement
  d'année), le stock entré par les réceptions validées seules au prix en dinars, la facture qui n'y fait
  pas entrer une seconde fois ses lignes reçues (une ligne ajoutée à la main, si), le coût des sorties nul,
  la réception couverte qui ne se propose plus, la commande imprimée ; les écarts (une quantité, un prix, une ligne oubliée, une autre devise, deux
  lignes du même nom, la copie d'une ligne qui ne compte pas) ; la demande de prix (le groupe, la comparaison en dinars, la
  demande incomplète qui ne gagne pas, l'imprimé sans prix).
- À la souris (`tests/web/commandes-fournisseurs.test.ts`) : la commande créée depuis le catalogue,
  imprimée, reçue en deux fois (ses lignes figées pendant la préparation), le panneau, le stock de la fiche
  article, la facture saisie depuis les deux réceptions et tenue par le serveur (7 311,250 HT), le stock
  entré une seule fois, sa copie (et la copie d'une ligne) qui y entre, l'écart dit pendant la saisie (105 sacs pour 100, puis le transport à 65 au lieu de 60) et sur la commande,
  puis la commande au téléphone. Sept écrans regardés.
- La demande de prix à la souris (`tests/web/demandes-prix.test.ts`) : créée, imprimée sans prix, envoyée
  aussi à un second fournisseur, le refus de commander sans prix, la comparaison (17,250 contre 16,900),
  « Commander chez Béton du Nord », l'autre demande écartée ; puis la comparaison au téléphone. Quatre écrans
  regardés.
- « À faire » à la souris (`tests/web/a-faire-achats.test.ts`) : les deux lignes sur l'accueil, puis chaque
  bouton vers la liste qui les marque. Deux écrans regardés.
- 75 preuves (`tests/preuves.sh`, briques 87 à 90) : chaque défaut remis fait tomber son test.
- La facture avant la marchandise (1.390.509) : `tests/moteur/commande-en-route-1390-509.test.ts` (dont 300 dossiers au hasard, où ce qui est attendu se recompte pièce par pièce),
  `tests/web/commande-en-route-1390-509.test.ts`, `tests/v10/stock-par-role-1390-241.test.ts`.
- L'estimation et la liste de l'usine (1.390.510) : `tests/moteur/estimer-commande-1390-510.test.ts` (dont 300 arrivages au hasard, où le chiffre proposé doit être celui de leur page),
  `tests/web/estimer-commande-1390-510.test.ts`.

## L'arrivée d'une facture (1.390.508)

Une réception peut venir d'une facture au lieu d'une commande : la marchandise achetée à l'étranger, facturée des semaines avant d'arriver (`docs/achats.md`). Elle
nomme son achat (`achat`), la colonne dit « Facturé », la frise « Facturée, Arrivée, En stock ». Elle s'annule même facturée : la marchandise est de nouveau en route.
L'onglet « Réceptions » montre d'abord ce qui est en route, le plus proche en tête.

## Où c'est écrit

Les trois pages (la liste, une commande, une réception) sont dans `modules/achats/ecrans/entreprise/commandes.js`, chargé à leur ouverture depuis la 1.390.512 (`docs/leger.md`, L25) ; ce que
d'autres pages lisent (l'état d'une commande, facturer des réceptions, les écarts d'une facture) reste dans `app-1.js`. Le calcul est au moteur, `core-1.js` et `core-2.js`.

## Reste connu

- La comparaison ne tient compte que des prix : ni le délai de livraison répondu, ni les conditions de
  paiement (ils peuvent s'écrire dans les notes de chaque demande). Une réponse en devise se compare au cours
  saisi sur sa demande.
- Une demande ne part pas d'elle-même chez le fournisseur : on l'imprime (PDF) et on la lui envoie.
- Un écart ne se lit que sur la facture et sur sa commande : la liste des achats ne le montre pas encore.
- **Le prix du stock** (réglé en 1.390.401) : la marchandise entre au prix de la commande, puis prend celui
  de sa facture (prix, cours de change, TVA non récupérable, frais d'approche rattachés) à partir de la date
  de la facture ; le coût moyen se recalcule, et les mois d'avant ne bougent pas. 98 pièces reçues pour 100
  facturées : les 98 portent tous les frais, les 2 autres sont une charge.
- **Une réception non facturée à la clôture** (réglé en 1.390.470, constat 156) : la facture qui n'est pas arrivée au
  31 décembre s'écrit au 408 par le débit du 607, hors taxes, un fournisseur par ligne, et l'écriture s'annule le
  1er janvier (`docs/comptabilite.md`, « Le résultat d'un exercice fini »).
- **Les droits** : la commande et la réception s'écrivent avec le droit de modifier le dossier. La grille
  du cadrage (`03-droits.md` § 1 et § 2.3 : l'acheteur prépare une commande ; le magasinier valide une
  réception ; une commande au-delà d'un seuil demande un accord) n'est pas encore appliquée geste par geste.
- Une facture saisie sans passer par sa réception ferait entrer sa marchandise deux fois : elle le dit et le
  propose depuis la 1.390.509 (C12) ; laissée ainsi, elle compte deux fois.
- **Une seule facture pour une commande dont une partie est reçue et l'autre en route** : elle se saisit depuis la réception, pour ce qui est là ; le reste se reçoit ensuite, et cette
  seconde réception se dit « à facturer » alors qu'elle l'est déjà. Deux factures, comme en envoie une usine qui expédie en deux fois, ne posent pas ce problème.
- **L'estimation donne la même part de frais à chaque article** : un article lourd, ou taxé plus fort à la douane, reviendra plus cher que prévu. Le vrai partage (au poids, au volume, au taux) se
  fait à l'arrivée (`docs/achats.md`, 1.390.502).
- L'acompte versé à la commande (30 % avant fabrication) se saisit dans les achats : la commande ne le montre pas.
- Une réception en préparation d'une commande annulée ensuite peut encore se valider (la marchandise est
  peut-être arrivée) : rien ne le dit.
