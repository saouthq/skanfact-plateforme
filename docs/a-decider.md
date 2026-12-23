# Ce qui attend une décision de Skander

*Écrit le 01/12/2026 (1.390.207), à la fin des contre-vérifications des issues 3 à 16. Chaque point a été relu dans le code
du jour : il n'est pas un oubli, il demande un choix — de produit, de charte, ou une réponse du comptable pilote. Le reste
des contre-vérifications est corrigé (le détail, version par version, est dans `revue-modules.md`). Les points de sécurité
ne sont pas écrits ici : le dépôt est public, ils se voient de vive voix.*

Quand un point est tranché, il sort de cette liste et la version qui le fait le dit.

## Des choix de produit

| Point | Ce que l'écran fait aujourd'hui | Ce qu'il faut choisir |
|---|---|---|
| M26 (essai du plombier, 1.390.389) | « Combien j'ai gagné cette semaine ? » n'a de réponse nulle part : l'accueil compte un mois, la Trésorerie un compte, les Statistiques une marge « estimée » (100 % quand aucun coût n'est noté), et rien ne se lit à la semaine. | Une fonction neuve, à dessiner avant de la faire. Proposition : sur l'accueil, une carte « Cette semaine » avec trois lignes et leurs pièces derrière, « Encaissé » (les paiements reçus), « Dépensé » (les règlements et dépenses payées), « Il reste » (la différence), et une bascule semaine / mois. Elle dirait l'ARGENT, pas le bénéfice (ni la TVA à reverser, ni le stock, ni les factures émises et pas payées), avec cette phrase dessous. À choisir : la semaine du lundi au dimanche ou les sept derniers jours ; la TVA encaissée à part ou dans le total ; pour l'artisan seul ou pour tous. |
| M20 (essai du plombier, 1.390.389) | Un matricule déjà pris : l'écran propose « Demander l'accès » à qui gère cette entreprise, et de créer la sienne sans matricule. Rien pour celui dont le matricule a été pris par un inconnu. | Qui tranche quand deux personnes se disputent un matricule, sur quelle pièce, par quel canal (À VÉRIFIER avec les règles de l'INPDP avant de demander un papier officiel). |
| ENTREE-14 | L'aide a plusieurs portes : « Guide-moi », « Me guider », la boussole du bas, « ? », « Ces étapes, expliquées en détail → ». | Garder une seule porte vers les visites et l'aide, et laquelle. |
| ENTREE-16 | Une inscription avec une adresse déjà prise renvoie à « Bon retour » sans dire pourquoi, et le nom tapé est perdu. | Dire « cette adresse a déjà un compte » apprendrait à n'importe qui qu'un compte existe ; se taire laisse la personne sans explication. Lequel des deux. |
| ENTREE-25 | L'offre « Essentiel » ne dit pas laquelle est conseillée ; la barre « 30 jours sur 30 » est pleine le premier jour. | L'offre à mettre en avant, et si la barre doit se vider avec le temps ou se remplir. |
| DIR-8 | L'exemple s'appelle « Entreprise d'essai de … » pendant que la vraie entreprise est « en essai, 30 jours » : le mot « essai » a deux sens. | Renommer l'exemple (« Entreprise d'exemple de … ») : le nom naît dans la base, à la création du compte, et changerait pour les comptes déjà créés seulement si on le décide. |
| CP-33 | La fiche d'un dossier n'a pas de « Lettre de mission » ; le Tableau de bord n'a pas de page « Priorités ». | Ce sont deux fonctions neuves : les faire, et dans quel ordre. |
| CABPAIE-10 | Une augmentation (780 → 800) s'enregistre sans demander « depuis quel mois » ; le temps partiel n'existe pas. | Deux fonctions neuves : l'historique du salaire, le temps partiel. |
| CABPAIE-31 | La Paie montre deux listes d'étapes : la frise du mois (1 à 5) et « Bulletins remis aux salariés », hors de la frise. | Faire entrer la remise des bulletins dans la frise, ou la garder à part. |
| ENTACHATS-20 | Un article n'a qu'un champ « Code-barres ou référence ». L'image et les promotions sont faites ; l'import met la taille et la couleur dans le nom (1.390.386). | FODEC à l'achat (avec le comptable), quantité refusée à la réception, relevé de compte fournisseur : lesquels, et quand. Et pour une boutique de vêtements ou de chaussures, un MODÈLE avec ses déclinaisons (une grille tailles × couleurs, une seule tuile à la caisse) : le faire, et quand ; maquette d'abord. |
| S12 (essai, 23/12/2026) | Au Catalogue, la liste montre le prix hors taxes seulement, même quand l'entreprise vend à la caisse. | Pour une entreprise qui a la caisse, montrer le prix TTC de l'étiquette : à la place du HT, à côté (deux colonnes, sauf au téléphone), ou au choix de la personne. |
| ENTACHATS-23 | Une facture d'achat offre quatre portes vers son justificatif et trois vers un règlement. | En garder une de chaque, et laquelle : chacune sert un chemin (l'en-tête, le bandeau, la frise). |

| SOCIAL-3 | Une prime non mensuelle s'impose en la multipliant sur l'année, comme une prime du mois. | La méthode d'imposition d'une prime trimestrielle ou annuelle : à faire vérifier par un expert. |
| SOCIAL-4 | Une ligne « non imposable » sort de la CNSS, de l'impôt, de la TFP et du FOPROLOS ; l'avantage en nature n'existe pas. | Concevoir l'avantage en nature (logement, voiture) et ses assiettes, avec le comptable. |
| MET1-9 | La liste des chantiers vit sous Piloter › Marges ; Ctrl K les trouve. | Une entrée de menu « Chantiers » pour l'artisan, ou non. |
| CHIFFRE-8 | Au Cabinet, la contre-passation d'un règlement supprimé chez le client cite le numéro de l'entreprise (« BQ-2026-000002 »), que la Recherche du Cabinet ne retrouve que dans le libellé. | Une numérotation partagée entre l'entreprise et le Cabinet (la recherche par le numéro du client). |
| CAB2-5 | Une ligne du brouillard se voit, se valide, se reprend, se supprime ; elle ne se renvoie pas au client avec un motif. | Le renvoi d'une pièce au client avec son motif : à concevoir avec le cabinet pilote. |
| MET2-2 | Un compte de trésorerie a un solde de départ en dinars, sans devise. | Un compte en devise (euros), et ce que la trésorerie en fait. |
| MET2-9 | Dans l'éditeur, une désignation longue défile dans sa case, et une unité longue s'abrège (« mètre lin… »). | La désignation sur deux lignes dans l'éditeur, et des unités courtes (« ml ») ou longues. |
| ENT2-11 | Les questions du cabinet se demandent avec le dossier, pour un chargement rapide ; un rôle qui ne les lit pas reçoit un refus, sans rien à l'écran. | Garder la vitesse, ou attendre les droits du dossier avant de les demander. |
| Y22 | (1.390.388) Un achat payé « de ta poche » se range au compte de l'associé. Quand c'est un salarié qui avance l'argent (un taxi, un câble), rien ne le note à son nom ni ne rappelle qu'on le lui doit. | La note de frais, prévue en vague 3 (`cadrage/14` § 3.6) : l'avancer ou non ; remboursée avec la paie ou à part ; qui l'accepte ; et le compte qui la porte, à demander au comptable. |
| Y43 | (1.390.395) Un contrat pour un forfait (un site livré une fois) propose encore une durée de douze mois et sa reconduction, comme un abonnement : seule sa clause de paiement suit ce qu'il vend. | Ce que ces deux clauses disent d'un forfait (jusqu'à la livraison ?), avec un juriste ; la même relecture vaut pour les textes en anglais. |
| Y26 | (1.390.388) Une facture émise seule par son contrat reste à envoyer : l'accueil le dit, une personne clique. | L'envoi au client sans personne, contrat par contrat : l'e-mail partirait au nom de l'entreprise sans que quelqu'un l'ait relu. |
| Y2 | (1.390.388) Le PDF fait par le serveur dessine ses lettres avec ses propres polices : l'aperçu à l'écran a la même mise en page, pas toujours le même dessin des lettres. | Mettre toutes les pièces dans une seule police, embarquée dans le PDF : les pièces déjà envoyées se réimprimeraient avec une autre allure. |

## Des choix de charte

| Point | Ce que l'écran fait aujourd'hui | Ce qu'il faut choisir |
|---|---|---|
| ENTREE-20 | L'entrée est en Bricolage Grotesque et Instrument Sans ; l'application, juste après, en Inter ; les bulles des visites sont bleues. | Une seule famille de polices de l'entrée à l'application, et la couleur des bulles. |
| CAB-24 | Les deux applications rangent leurs listes de deux façons (fil, tri par en-têtes, filtres accolés contre pastilles). | La forme commune, puis l'appliquer partout. |
| CABSAISIE-25 | « À VÉRIFIER » s'écrit en capitales dans les règles de banque et les retenues. | Capitales ou minuscules pour cette mention, partout pareil. |
| CABSAISIE-29 | Le message « 14 lignes rapprochées · Annuler » passe quelques secondes sur le pied du relevé. | Le laisser par-dessus (il disparaît seul) ou le poser ailleurs. |
| ENTACHATS-24 | Rien ne dit qu'une fenêtre longue défile (« Suivi en stock » coupé au bas de « Nouvel article »). | Une ombre au bas de toute fenêtre qui défile : elle changerait toutes les fenêtres des deux applications. |
| — | Le refus d'une fenêtre s'écrit sous sa case et pousse ce qui suit (« Nouveau mouvement », 17 px). | Le poser par-dessus couvrirait la case suivante : choisir entre les deux. |

## Des réponses du comptable pilote

| Point | Ce que le logiciel fait aujourd'hui | La question |
|---|---|---|
| CABPAIE-3 | Dans l'écriture de paie, le 425 reçoit le net ET les retenues (juste pour le remboursement d'une avance). | Une opposition sur salaire va-t-elle au 427 ? Et les autres retenues ? |
| N49 (essai du Cabinet, 1.390.394) | Une facture d'achat arrivée après le dépôt de son mois garde sa date ; sa TVA se déduit dans le premier mois pas encore déposé, comprise dans « TVA déductible » et nommée sur une ligne à part. Une vente, un timbre ou une retenue oubliés se déclarent de la même façon. | Jusqu'à quand une TVA oubliée se récupère, et dans quelle case du formulaire (la même, ou une ligne de régularisation). Une vente oubliée se déclare-t-elle le mois suivant, ou seulement par une déclaration rectificative du mois déposé, avec quelles pénalités ? Et une pièce de décembre arrivée quand tout l'exercice est déposé ? À VÉRIFIER. |
| CABPAIE-30 | Le code d'exploitation CNSS s'écrit « 0000 » à l'écran et « 00 » sur l'état imprimé. | Combien de chiffres, et où le lire. |
| Y10 | (1.390.388) Un devis ou une facture en devise propose « vente à l'exportation », sans TVA ; rien ne se coche tout seul. | Un service (un site web) rendu à un client de Berlin est-il une exportation, et avec quelle mention exacte sur la facture ? |
| Timbre sur déclaration | (1.390.392) « Droit de timbre payé sur déclaration » s'imprime pour une société seulement, avec l'autorisation si elle est remplie. | L'autorisation des art. 124 et 125 du code du timbre vise justement ceux qui ne sont pas soumis à l'impôt sur les sociétés : une personne en nom propre qui l'a reçue doit-elle avoir la mention elle aussi ? Et la mention d'un avoir est-elle la même ? (1.390.396) Une société civile qui a choisi « Société » dans ses Réglages la porte aujourd'hui : est-elle soumise à cet impôt ? À VÉRIFIER avec un comptable. |
| Y1 | (1.390.388) Le fichier El Fatoora d'un client à l'étranger porte son pays dans l'adresse, et « TN » comme code de pays. | Le code que la TTN attend pour un client étranger, et si sa facture passe par El Fatoora. |
| Écart de règlement (M52) | (1.390.394) Le millime qui reste après un paiement se solde sans argent, jusqu'à 10 millimes par facture : 63 « Charges diverses ordinaires » pour ce qu'on n'aura pas, 73 « Produits divers ordinaires » pour ce que le client donne en trop. La TVA ne change pas. | Le sous-compte exact (il se règle au plan de comptes, « Écarts de règlement »), et la limite de 10 millimes (`LIMITE_ECART`, un seul endroit). Au-delà, c'est une remise : un avoir. |
| Prix TTC ronds sur une facture (M15) | (1.390.394) À 19 %, 16 % des prix TTC ronds n'ont aucun hors taxe au millime qui les redonne (13 % : 11,5 % ; 7 % : 6,5 %). La caisse extrait la TVA du TTC et tombe juste ; une facture calcule la TVA sur le hors taxe, et 650 donne 649,999. | Peut-on extraire la TVA du TTC sur une FACTURE (650,000 = 546,218 + 103,782, alors que 19 % de 546,218 font 103,781) ? L'écart est d'un millime au plus par taux, jamais plus (mesuré de 1 à 20 000 DT). Ce qu'on a trouvé le 23/12/2026 : le schéma TEIF 1.8.8 de la TTN ne compare aucun montant (il ne vérifie que leur forme, et le matricule : `tests/donnees/teif/`) ; d'après un validateur libre qui a lu le guide TEIF V2.0 ([tn-einvoice-validator](https://github.com/ayoubgaouet/tn-einvoice-validator)), le guide ne donne « ni formule, ni méthode d'arrondi », et ce validateur se contente d'avertir au-delà de 0,001. Ce que la plateforme de la TTN refuse vraiment n'est écrit nulle part où nous l'ayons lu. À VÉRIFIER avec l'accès de test El Fatoora (deux factures, l'une juste, l'autre à un millime), puis avec un comptable. Rien n'est codé en attendant : « Total voulu… » (1.390.397) donne le total le plus proche et le dit. |
| Facture d'un ticket, après la clôture du jour | (1.390.392) La facture demandée le lendemain se fait : la vente reste au jour du ticket, seul le timbre entre au jour de la facture. | Le détaillant qui établit chaque soir une facture globale de ses ventes non facturées : comment la corriger quand un client de la veille demande la sienne ? |
| TVA d'un ticket | (1.390.396, Skander le 23/12/2026) Une dépense saisie d'après un ticket compte sa TVA dans « TVA à payer » ; la fiche et la page disent maintenant qu'il faut une facture au nom de l'entreprise, et combien vient d'achats sans pièce. Lu : code de la TVA, art. 9 et 18 (détenir une facture au nom de l'acheteur ; rien n'oblige à la joindre). | Un ticket sans le nom ni le matricule de l'acheteur donne-t-il droit à la TVA ? Si non, une dépense neuve naîtra « Déduct. » décochée, avec « J'ai la facture » pour la recocher tant que le mois n'est pas déclaré. Et une facture reçue après la déclaration se déduit-elle dans le mois où elle arrive ? |
| FODEC au comptoir | Un produit fabriqué porte la FODEC sur une facture (250,000 HT : 300,475 TTC), jamais sur un ticket de caisse (297,500). La fiche dit les deux prix (1.390.386). | Un fabricant qui vend au détail à son comptoir doit-il la FODEC sur ces ventes ? Si oui, comment elle se lit dans un prix TTC de ticket. À VÉRIFIER. |

## Voulu, gardé

- COLLAB-31 : `#/licences` s'ouvre à un caissier et dit qu'aucune clé de signature n'est installée — la page ne montre
  rien à qui n'en a pas (1.390.38).
- CABPAIE-23 : « Ajouter un bien… » paraît deux fois sur l'écran vide des biens (l'en-tête en gris, l'état vide en vert),
  depuis la 1.345.0.
