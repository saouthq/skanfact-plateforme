# La trésorerie de l'entreprise : ce que l'écran promet

*24/12/2026 (1.390.399), d'après ce que Skander a trouvé en filmant la page (points 21 à 25).*

- **Un compte dit ce qu'il est.** La fiche d'une caisse ne demande ni banque ni RIB : ces champs suivent le type choisi, et une caisse n'en garde
  aucun (`accountForm`, `C.seCompte`).
- **« Compter le tiroir »** ne parle du Z qu'à une entreprise qui a la caisse, sur le compte qui reçoit ses espèces.
- **Un relevé avec sa colonne « Solde »** propose le solde de sa **dernière opération** comme solde final, avec sa date ; il se corrige. Une ligne
  « Solde final » écrite dans le fichier passe devant. Rien n'est proposé si une ligne qui porte un montant n'a pas de date lisible
  (`soldesDeColonne`, `releveDepuisCsv`).
- **« Voir ce qui arrive »** mène à l'onglet ; quand on y est déjà, le bouton dit « Voir l'échéance en cause » et descend à elle, à sa page du détail,
  avec « Décaler (essai)… » sous la main. Déjà sous le seuil aujourd'hui, aucune échéance n'est en cause : le bandeau le dit, et le bouton principal
  passe à l'étape suivante.
- **« Essayer cette date »** remonte à la courbe et dit le résultat : le solde ne passe plus sous le seuil, ou il y passe encore, et quand.

- **« Ce qui arrive » dit toutes les échéances fiscales de la période** (1.390.470, constat 159), pas une seule par déclaration : à soixante jours du
  24 décembre, la déclaration de décembre (28 janvier) manquait à la liste alors que la courbe la comptait. `C.upcomingFiscal(…, toutes)` ; sans
  `toutes`, c'est un rappel, une date par déclaration (« À faire », « Où j'en suis »).
- **Une déclaration a un seul nom partout**, celui de la Comptabilité : « Déclaration de décembre », « CNSS du 4e trimestre » (`C.nomDeLaDeclaration`).

Tests : `tests/moteur/releve-colonne-solde-1390-399.test.ts`, `tests/web/video-tresorerie-1390-399.test.ts`, `tests/web/tresorerie-ecran.test.ts` ;
preuves V53A à V53T.

## Le bordereau de remise de chèques (1.390.410)

Un commerçant reçoit ses chèques toute la semaine, les garde dans le tiroir, et les dépose ensemble. Jusqu'ici, SkanFact ne suivait que les effets à
échéance (1.390.224) : un chèque ordinaire se notait sur sa facture, et rien ne disait s'il était encore dans le tiroir.

- **Ce qui est en main** (`C.chequesARemettre`) : les chèques et les traites reçus d'un client, sur une facture, un ticket de caisse ou une facture d'avant
  SkanFact, qui ne sont ni remis, ni pointés sur un relevé, ni revenus impayés. Un chèque qui règle trois factures est **un** papier : même client, même
  jour, même numéro (ou la note du paiement groupé). Un chèque de plus de soixante jours attend derrière « Les voir » : il est sûrement déjà à la banque.
- **Ce qui presse** : une échéance d'ici cinq jours. Un chèque ordinaire ne se réclame dans « À surveiller » que chez qui note déjà ses remises : à qui ne
  l'a jamais fait, SkanFact propose, sans rien réclamer.
- **Où** : Trésorerie › Où j'en suis, « Remises à la banque » ; « À surveiller » ; le menu d'un paiement sur sa facture ; le menu d'un effet en portefeuille.
- **La fenêtre** (`modules/tresorerie/ecrans/entreprise/remise.js`, chargée au premier geste) : on coche, on corrige au besoin la banque du chèque (celle
  du dernier chèque de ce client est proposée) et son tireur, on choisit le jour et le compte. « Déjà déposés : ne plus me les proposer » range ce qui est
  à la banque depuis longtemps, sans jour ni bordereau ; un effet, lui, garde toujours son jour.
- **La feuille** (`C.bordereauDeRemiseHtml`) : une par nature et par devise, avec le nombre, le total en chiffres et en lettres, le RIB du compte crédité.
  Elle se refait de ce qui est noté : elle se rouvre autant qu'on veut. Une donnée qui manque laisse sa case vide, à remplir au stylo.

**La règle : le règlement ne bouge pas.** Sa date et son montant restent ceux du jour où le chèque a été reçu ; la remise se range à côté, sur le règlement :
`remiseBanque: { id, le }`, ou `{ deja: true }`. Un effet garde aussi son `effet.remisLe`, que tout l'existant lit. La banque et le tireur vivent dans
`cheque: { banque, tireur }`. Il n'y a pas de table des remises : la liste se refait des règlements (`C.remisesDeBanque`), si bien qu'elle ne peut pas les
contredire. Une remise d'avant ce lot se reconnaît à son jour et à son compte.

Seul le **compte** peut suivre la remise, parce que l'argent arrive là où on dépose. Il ne change pas quand le paiement est dans un mois clôturé, ni quand
il est déjà pointé sur un relevé : la fenêtre le refuse et dit quoi faire. Un mois déjà validé par le comptable prévient avant, comme pour un paiement. Un
paiement qui n'est plus un chèque ni une traite quitte sa remise. Tout se défait : « Défaire la remise », puis « Annuler » dans le message.

**Le relevé.** Une remise notée se retrouve d'une ligne « REMISE CHEQUES », même si ses chèques ont été reçus un mois plus tôt : elle se cherche autour du
jour du dépôt, et répond seule quand d'autres mouvements font la même somme. Un chèque déposé seul se cherche aussi autour de sa remise.

**Qui** : qui écrit les ventes remet et corrige ; qui les lit voit les remises et leur bordereau.

**À VÉRIFIER.** Les mentions qu'exige chaque banque sur son bordereau ; et, avec un comptable, un compte à part pour les chèques reçus et pas encore
déposés : SkanFact les compte à la banque dès leur réception, comme avant ce lot.

Tests : `tests/moteur/remise-banque-1390-410.test.ts`, `tests/web/remise-banque-1390-410.test.ts`, `tests/web/effets-1390-224.test.ts`. Preuves V64.

## Payer par virement : l'ordre de virement des fournisseurs (1.390.411)

En fin de mois, on paie dix fournisseurs d'un coup, avec une seule lettre à la banque. « Régler ensemble » n'allait qu'à un fournisseur, et rien ne sortait
pour la banque : le RIB des fiches ne servait à personne.

- **Où** : Achats, « À payer » (« Payer par virement… » : ce qui est en retard ou tombe d'ici sept jours est coché d'avance) ; la barre des pièces
  choisies ; ensuite Trésorerie › Où j'en suis, « Ordres de virement », et le menu du règlement sur sa pièce.
- **Ce qui se coche** (`C.piecesAVirer`) : les pièces qui restent à payer, un fournisseur après l'autre. Sans RIB, avec un RIB dont la clé est fausse, à
  l'étranger ou sans fournisseur : la case ne se coche pas et dit pourquoi ; le RIB se complète depuis la fenêtre, qui revient telle quelle. Une pièce en
  devise se règle seule, au taux du jour. Une partie seulement peut partir : jamais plus que ce qui reste.
- **Ce que la fenêtre dit avant** : la retenue gardée pour l'État (`C.retenueDUnReglement`, la règle de tous les règlements), deux fournisseurs au même
  RIB, un compte sans RIB ou qui ne porte pas la somme, un fournisseur qui doit déjà quelque chose, un mois validé par le comptable.
- **La feuille** (`C.ordreDeVirementHtml`, la même lettre que les salaires) : une ligne par fournisseur (la somme de ses pièces, leurs numéros en motif), le
  compte débité, le total en chiffres et en lettres, la référence. Elle se regarde avant d'enregistrer, et sort en PDF ou en fichier (CSV).

**La règle : un règlement par pièce, l'ordre à côté.** Chaque pièce reçoit son règlement, comme « Régler ensemble » ; ce que la banque a signé se garde sur
ce règlement : `ordre: { id, le, nom, rib, banque, compteRib, compteBanque, total }`. Il n'y a pas de table des ordres : la liste se refait des règlements
(`C.ordresDeVirement`). La fiche du fournisseur peut changer ensuite, la feuille garde le nom et le RIB du jour. Un règlement corrigé, supprimé ou passé en
chèque depuis : la feuille dit la somme d'avant et celle d'aujourd'hui.

« Défaire l'ordre » retire ses règlements, avec « Annuler ». Pas s'il est pointé sur un relevé (la banque l'a fait), ni dans un mois clôturé. Sans réseau,
rien ne se paie, comme pour tout règlement. Une pièce réglée entre-temps se décoche, et le refus la nomme.

**Le relevé.** La ligne unique d'un ordre se retrouve d'un coup, et répond seule quand d'autres mouvements font la même somme ; une banque qui débite
fournisseur par fournisseur se rapproche aussi.

**SkanFact ne vire rien** : il écrit la lettre et note les règlements. **À VÉRIFIER** : les mentions que chaque banque exige, son propre formulaire, ou le
fichier qu'elle prend sur son site (le CSV est un tableau simple, pas un format bancaire) ; le taux et l'assiette de la retenue, comme partout.

Tests : `tests/moteur/ordre-virement-1390-411.test.ts`, `tests/web/ordre-virement-1390-411.test.ts`. Preuves V65.

## Du relevé de banque à la facture (1.390.424)

Un client a payé, l'argent est sur le relevé, et personne ne l'a noté dans SkanFact. Jusqu'ici, la ligne tombait dans « pas dans SkanFact », avec un seul
geste : « Créer le mouvement ». La facture restait ouverte, et le client était relancé pour une somme déjà payée.

- **Ce qui se propose** (`C.facturesDuReleve`) : parmi les lignes reçues que SkanFact ne connaît pas, celles qui répondent à une facture ouverte de la même
  devise, ou à une facture d'avant SkanFact. Dans cet ordre : la banque écrit **le numéro** ; elle écrit **le nom du client** ; c'est **un dépôt de
  chèques** dont une seule somme tombe juste ; **le montant seul**.
- **Ce qui se présente coché** : la banque nomme la facture ou le client, **et** le montant tombe juste au millime (ou à l'arrondi que SkanFact sait
  solder). Un montant seul ne prouve rien, deux clients peuvent avoir le même forfait : il se propose décoché, et la phrase dit pourquoi. Une facture datée
  après le paiement, ou un même montant déjà dans SkanFact, ne se coche pas non plus d'office.
- **Une facture ne répond qu'à une ligne.** Les réponses sûres servent d'abord, celles qui citent un numéro avant les autres, quel que soit leur rang dans
  le relevé. À l'écran, une facture prise par une ligne ne se choisit plus sur une autre.
- **Plusieurs réponses** : la personne choisit laquelle, ou « Aucune de celles-là ». Au-delà de quatre, SkanFact ne propose plus rien : tant de hasards ne
  prouvent plus rien.
- **Trop ou pas assez.** Un virement plus petit que la facture citée la laisse « payée en partie », et dit ce qui resterait. Plus grand, il ne se coche pas :
  la phrase dit de combien, et rappelle la retenue à la source si c'est elle ; « Noter ce paiement… » ouvre la fenêtre habituelle, déjà remplie.
- **Ce qui s'écrit** (`C.noterPaiementsDuReleve`) : un paiement par facture, au jour de la banque, sur le compte du relevé, déjà pointé. Une ligne qui paie
  trois factures leur laisse la même note. Le reste dû se relit au moment d'écrire : si un autre poste a encaissé entre-temps, la ligne n'écrit rien et le
  message le dit. « Annuler » retire tout ce que l'import a noté.

**Le cabinet.** Un paiement qu'il a déjà à son livre se note sans se compter deux fois (`dejaAuLivre`). S'il n'en a écrit qu'une part, la case se ferme et la
phrase envoie vers la note à la main. Un mois clôturé ferme la case ; un mois déjà validé prévient avant.

**Qui.** Il faut écrire les ventes pour noter un paiement. La comptabilité interne, qui importe le relevé, voit la facture que la ligne paie sans pouvoir la
cocher ; elle garde « Créer le mouvement ».

**La vitesse.** Cinq cents lignes devant deux mille factures ouvertes : environ une seconde. Ce qu'une ligne dit (numéros, noms) se lit une seule fois.

**Pas encore.** L'argent qui sort (l'achat ouvert que paie un prélèvement) ; la retenue que le client n'a pas annoncée ; un relevé en PDF.

Où : `modules/tresorerie/ecrans/entreprise/releve.js` (chargée à l'import), le moteur dans `core-tresorerie.js`. Rien au serveur. Tests :
`tests/moteur/releve-factures-1390-424.test.ts`, `tests/web/releve-factures-1390-424.test.ts`. Preuves V77T à V77Z et V79.
