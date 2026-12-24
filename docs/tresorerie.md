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
