# Le plan : 32 chantiers acceptés le 24/12/2026

Skander a dit oui aux 32 propositions. Ce document garde la liste, l'ordre, et ce qui a été réglé avant de construire. Un chantier fini se barre, avec sa version.

## L'ordre retenu

0. **Des corrections seules, sans dessin** : ce que la préparation a trouvé de faux dans l'application d'aujourd'hui (plus bas).
1. **L'importateur** : la quittance de douane, puis le dossier d'importation, l'achat au carton, la fiche article. Un dessin se montre à Skander avant de construire.
2. **Les petits, utiles à tous** : le vrai risque d'un client, le bon de sortie du camion, la date promise, les étiquettes d'un arrivage, les papiers pour la banque, les adresses
   et contacts, l'avance de quinzaine, la demande du mois.
3. **Ce que l'administration demande** : le fichier TEJ des retenues, le fichier annuel de l'employeur.
4. **Les gros, un à la fois** : tailles et couleurs, la paie à l'heure ou à la journée, la liasse en fichiers à déposer.
5. **Le reste**, dans l'ordre du tableau.

## La liste

| Groupe | Chantier | Poids | Taille |
|---|---|---|---|
| L'importateur | La quittance de douane | bloquant | moyen |
| | Le dossier d'importation | bloquant | gros |
| | Revoir les prix après l'arrivage | utile | petit |
| | Une fiche article plus riche | utile | moyen |
| | Acheter au carton, vendre à la pièce | bloquant | moyen |
| | ~~Le stock vraiment disponible~~ (1.390.407), ~~commander à temps~~ (1.390.408) | utile | moyen |
| Boutiques et caisse | Tailles et couleurs | bloquant | gros |
| | ~~La caisse vend depuis son magasin~~ (1.390.423) | bloquant | moyen |
| | ~~Les étiquettes de tout un arrivage~~ (1.390.409) | utile | petit |
| | Titres-restaurant | utile | moyen |
| | Mise de côté et paiement en plusieurs fois | utile | gros |
| | La vendeuse sur le ticket | utile | moyen |
| Vendre et livrer | ~~Le vrai risque d'un client~~ (1.390.404) | bloquant | petit |
| | ~~Le bon de sortie du camion~~ (1.390.403) | bloquant | petit |
| | Le commercial et sa commission | bloquant | moyen |
| | ~~La date promise au client~~ (1.390.405, puis « À livrer » 1.390.406) | utile | petit |
| | ~~Plusieurs adresses~~ (1.390.412) et ~~contacts par client~~ (1.390.413) | utile | petit |
| | ~~Relancer tout le monde en un clic~~ (1.390.469, `docs/relances.md`) | utile | moyen |
| Banque et déclarations | ~~Du relevé de banque à la facture~~ (1.390.424) | bloquant | moyen |
| | Le fichier TEJ des retenues (le calcul et le fichier : 1.390.416 ; restent les écrans, à dessiner d'abord) | bloquant | gros |
| | Les papiers pour la banque : ~~le bordereau de remise de chèques~~ (1.390.410), ~~l'ordre de virement des fournisseurs~~ (1.390.411) | utile | petit |
| | Le relevé en PDF ou en photo | utile | moyen |
| | Un compte en dollars ou en euros | utile | gros |
| La paie | ~~Payé à l'heure ou à la journée~~ (1.390.426) | bloquant | gros |
| | Le fichier annuel de l'employeur (le calcul et les fichiers : 1.390.417 ; reste l'écran, à dessiner d'abord) | bloquant | moyen |
| | L'impôt juste sur l'année | utile | moyen |
| | ~~L'avance de quinzaine pour tous~~ (1.390.414) | utile | petit |
| | L'espace du salarié et le planning | utile | gros |
| Le Cabinet | La liasse en fichiers à déposer (le calcul et les cinq fichiers : 1.390.420 ; reste l'écran, à dessiner d'abord) | bloquant | gros |
| | Le calendrier fiscal et les tâches de l'équipe | utile | moyen |
| | ~~La demande du mois qui sait ce qui manque~~ (1.390.415) | utile | petit |
| | Les honoraires du cabinet | utile | gros |

## Réglé avant de construire

- **Une quittance qui couvre plusieurs achats passe par le dossier d'importation** : une seule fonction partage les frais, sinon les droits se comptent deux fois.
- **Une seule règle dit à qui se montre l'importation**, et rien de neuf ne se pose au milieu d'un écran de saisie : les champs nouveaux viennent à la fin de leur bloc.
- **Une seule date d'arrivée** par marchandise : celle du dossier d'importation gagne sur celle de la commande.
- **Le risque d'un client ne se lit jamais au livre** : un effet reçu y est déjà sorti du compte client. Un bon livré compte tant que sa facture n'est pas *émise*.
- **L'alerte de stock passe au disponible à un seul endroit** (1.390.407) ; la rupture et le stock négatif restent sur le stock réel.
- **Le délai d'un fournisseur se mesure, il ne se saisit pas** (1.390.408) : ses cinq dernières commandes reçues. Sans mesure, l'écran ne dit rien.
- **Les prix, la remise et les plans commerciaux** se décident avec Skander avant toute ligne de code.

## Les corrections seules (l'étape 0)

- ~~Le commercial et le caissier reçoivent un coût moyen sans les frais d'approche, et la pièce qu'ils émettent le garde.~~ Fait (1.390.401).
- ~~Un achat qui porte les frais d'un autre se supprime : l'écran et le serveur doivent le refuser, avec le lien vers la facture de frais.~~ Fait (1.390.401).
- ~~La fenêtre « Dépôts… » réécrit chaque dépôt avec son seul nom : à corriger avant d'y poser une plaque ou un chauffeur.~~ Fait (1.390.402).
- ~~Au Cabinet, « Certificat de retenue à la source » nomme un détail, pas un certificat ; l'échéance annuelle de l'employeur bascule trop tôt.~~ Fait (1.390.402) : « Détail de la retenue », et le 30 avril (À VÉRIFIER) comme chez l'entreprise.

## À VÉRIFIER avec un comptable

Les comptes des droits de douane (608 ou 606) et de l'avance d'impôt, ceux des effets (413, 403) et de l'escompte ; la table des natures de revenu du fichier TEJ et son seuil ; la liste de la déclaration
annuelle de l'employeur (`docs/paie.md`) ;
la méthode d'imposition d'une prime annuelle ; la commission des titres-restaurant.
