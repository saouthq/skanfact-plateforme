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
déposés : SkanFact les compte à la banque dès leur réception, comme avant ce lot. **Reste connu** : l'ordre de virement des fournisseurs (lot suivant).

Tests : `tests/moteur/remise-banque-1390-410.test.ts`, `tests/web/remise-banque-1390-410.test.ts`, `tests/web/effets-1390-224.test.ts`. Preuves V64.
