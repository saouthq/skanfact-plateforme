# Rapport de l'essai d'une semaine — mis à jour au 31/01/2029 (essai A)

*Écrit au fil de l'eau ; ce rapport se met à jour à chaque mois (`mois-AAAA-MM.md` pour le détail). Joué sur
`dev.skanfact.tn`, à l'écran, avec des données inventées.*

## 1. Le verdict (fin novembre)

- **Amira continuerait.** En 12 minutes elle a un dossier prêt à facturer, avec ses clients, ses articles et son stock
  **repris de ses tableurs sans rien reformater**. Sa première facture à l'image de son entreprise lui prend 3 minutes.
- **Karim continuerait, avec réserves.** Ce qui l'achète : les pièces arrivent **saisies, justifiées et numérotées** ;
  le relevé de banque se rapproche en un geste ; la déclaration suit l'ordre du portail ; une balance « Sage » entre telle
  quelle. Ce qui le retient : ses **codes de journaux** et sa colonne « Ouverture », le dépôt qui reste à faire ailleurs,
  des taux de paie « à vérifier ».
- **Le risque principal est à l'entrée** : le code de vérification de l'adresse (3 minutes en vrai, et il peut ne pas
  venir), une inscription « entreprise » qui n'a pas de voie de secours, et deux clics ratés sur le choix du métier.
- Le prix, annoncé dans le produit (3 dossiers de cabinet gratuits, puis 60 DT HT par an et par dossier), est un
  argument de vente fort : à confirmer contre ce que paient Karim et ses confrères pour Sage.

## 2. Les dix choses à corriger avant de vendre (de la plus grave à la moins grave)

1. **Une autre voie quand le code de vérification n'arrive pas** (SMS, WhatsApp, lien magique) ; et ne pas annuler en
   silence un code déjà reçu quand on se reconnecte pendant l'attente.
2. **Un double-clic pendant un déploiement crée une pièce en double** (écriture de commission en deux exemplaires) : un
   clic doit valoir une écriture, et le bandeau « Maintenance en cours » doit disparaître quand le geste a réussi.
3. **La colonne « Ouverture » de la balance affiche 0,000** alors qu'une balance d'ouverture est reprise : un comptable
   qui rapproche avec Sage la cherche d'abord là.
4. **Le compte d'attente reste ouvert sans parcours pour l'imputer** (le bouton « L'imputer depuis la conversation »
   mène à la messagerie) : 25 000 DT « en attente » apparaissent sur la banque, la déclaration, la révision.
5. **Une fenêtre « Modifications des deux côtés — l'autre poste »** apparaît alors qu'il n'y a qu'un poste, après
   plusieurs émissions rapides : à reproduire sans pilote automatique (À VÉRIFIER).
6. **« Protège ton compte » est coché sur l'accueil** alors que rien n'a été fait, et une connexion sur un appareil
   inconnu ne demande aucun code : l'écran dit le contraire de ce que fait le compte.
7. **Le choix du métier** à l'inscription : un clic fait défiler la page, le clic suivant tombe ailleurs ; et un seul métier
   possible.
8. **Les fenêtres d'import cachent leur bouton « Importer »** sous le pli ; la retenue à la source n'est pas importable.
9. **Au téléphone**, le pied de la nouvelle facture occupe plus d'un tiers de l'écran et recouvre la liste de clients ;
   l'accueil ouvre sur « Découvre avec un exemple » alors que l'entreprise existe déjà.
10. **La lecture IA des factures d'achat échoue** sur `dev` (« rien n'a été lu », deux fois) : à confirmer en production,
    le repli à la main fonctionne.

## 2 bis. Les dix choses à corriger, remises dans l'ordre (après juillet 2028)

*Corrigé et vérifié depuis la liste précédente : la TVA négative d'un avoir (1.390.229 : **vérifiée de bout en bout le 01/09 : crédit de 618,833 DT écrit à août et repris à septembre**), l'essai gratuit d'une entreprise créée (1.390.226), le stock de départ à son coût (1.390.228), le magasinier sans coûts (1.390.222), **« Établir les 3 bulletins » qui n'en écrivait que 2 (1.390.231 : les 3 en ~3 s, vérifié le 31/07)**, **le paiement compté deux fois et les relances à des clients qui ont payé (1.390.232 : « déjà réglés au livre de ton cabinet · La noter payée »)**, **la photo d'achat qui n'arrivait pas chez la gérante (1.390.234 : « Saisis par ton cabinet »)**, le mot « définitif » d'un état avec écart (1.390.233), **« rapproché » compté sur le dernier fichier seulement, et la facture réglée au livre qui ne se disait que sur les relances (1.390.236)**.*

1. **On ne peut pas clôturer l'exercice 2028** *(nouveau, 02/01/2029)* : « Clôturer l'exercice… » est **grisé** (« 26 pièces encore en brouillard… valide-les ou supprime-les ») alors que le bandeau juste au-dessus affirme « *ils ne bloquent pas* ». Les 26 sont les restes de juin à septembre : le lot de validation les refuse (« Juillet est déjà déclaré : elle reste au brouillard »), il n'existe **aucun geste « écarter / supprimer »** pour les doublons venus de la gérante (FAC-001/002, qu'elle a dit de ne pas valider), et « Valider cette écriture » une à une **marche** sur la même catégorie (n° 153, le 02/01) : deux chemins, deux réponses. **Pire : valider un doublon de la gérante le rend éternel** (n° 154, le 15/01 : « Actions » ne propose pas « Contre-passer » pour une écriture venue de la gérante) — les deux issues promises (« valide-les ou supprime-les ») n'existent donc pas pour un doublon. *Joué jusqu'au bout le 19/01 : 24 validations une par une (2 min), puis « Clôturer l'exercice » marche ; l'exercice 2028 est clos **avec 21 331 DT dans le compte d'attente et les doublons éternels**, et les à-nouveaux de 2029 le reportent.* Un cabinet ne boucle donc pas un exercice dont un seul mois a reçu une écriture après son dépôt. *(Voir `mois-2029-01.md`.)*
2. ~~Une déclaration « payée » qui ne contient pas la TFP ni le FOPROLOS~~ **Corrigé, vérifié le 10/11/2028 (lot 1.390.243)** : le total du cabinet inclut « TFP et FOPROLOS ensemble (compte 4335) » (octobre 654,209 DT = ce que dit la gérante). **Reste** : les mois déjà cochés « payée » avant le lot (septembre, octobre : 139,500 DT de moins chacun) n'indiquent pas l'écart, et la gérante lit « payée : 6,000 DT » face à « tu verses 654,209 DT ».
3. **Ce que la gérante voit de ce que le cabinet vient de régler** *(toujours là, rejoué le 27/11/2028 sur cinq règlements)* : après « Valider les 5 de novembre », ses factures FAC-036, 040, 047, 048 portent « réglée au livre de ton cabinet le … » **et restent « En retard », reste = total, bouton « Relancer » en vedette** ; l'accueil dit « On te doit 3 946,265 DT · 27 factures » avant et après. Une gérante relance un client qui a payé. Et **la répartition par facture diffère d'un écran à l'autre** (Corail : FAC-035 « Reste 143,800 » chez elle, « payée en partie · 95,605 » au cabinet, FAC-041 « payée le 20/09 » chez elle, « ouverte 18,255 » au cabinet) : le cabinet impute les règlements « aux pièces les plus anciennes » au lieu d'honorer la facture que la gérante a choisie, et **la question qu'il lui pose en découle** (« il en reste 95,605 à payer… »), contredite par sa propre fiche.
4. **Un mois déposé qui se laisse écrire mais pas valider — et le contraire** (10 et 20/10/2028) : à la banque, le cabinet écrit dans un mois déposé (avertissement orange ; aucun avec « Écrire et rapprocher ») ; l'écriture est rapprochée mais **jamais validable** (« *Juillet est déjà déclaré : elle reste au brouillard* », 15 brouillards dorment en juillet) ; la fenêtre de validation promet « elles ne seront pas validées » et propose pourtant le bouton ; en même temps une saisie à la main (n° 121) ou un règlement lettré (n° 126) **se valident** dans un mois déposé et clos par la gérante. Trois chemins, trois résultats ; l'issue (« Reprendre dans la grille » puis redater en octobre) n'est annoncée nulle part. *(Le relevé de compte client est, lui, corrigé dès que la gérante a noté ses règlements : voir le 06/10.)*
5. **Un crédit de TVA bâti sur des dépenses sans justificatif** (31/08/2028) : la déclaration d'août reporte 618,833 DT de crédit dont 577,185 DT viennent de deux dépenses que l'écran de saisie disait « ni la charge ni la TVA récupérables sans justificatif » ; la fenêtre de validation les signale, la déclaration les compte sans le dire.
6. **Le brouillard du cabinet n'offre aucun geste pour écarter une écriture venue de la gérante** (doublon, erreur : seulement *Valider*, *Joindre* et *Poser une question* ; les écritures que le cabinet a écrites lui-même, elles, se *Reprendre dans la grille* ou se *Supprimer*, vérifié le 20/07). Les deux doublons de FAC-2028-001/002 (d'avant 1.390.232) y restent, d'accord avec la gérante. Et la ligne « déjà réglé au livre » d'une relance ne sait pas qu'un impayé (chèque revenu) attend, non validé, au brouillard.
7. **Un mois sans paie passe inaperçu** : une déclaration « à zéro » se dépose (« ni salaire »), la CNSS du trimestre « s'égale au millime » avec un seul mois sur trois, et rien ne dit « déclaration périmée » quand la paie arrive après.
8. **L'écran ne suit pas l'action pendant ~3,5 s** (le message « fait » paraît, l'étape reste décochée, état ancien ; délai mesuré à 3 553 et 3 568 ms) : une dizaine d'occurrences ; on recliquer ou on doute.
9. **Les promesses de l'offre** : « Une caisse au comptoir » / « deux caisses » dans l'abonnement, « Caisse arrive bientôt » à l'écran ; « un e-mail te prévient quand ta facture est prête » : aucun e-mail.
10. **Le texte rouge « Écart non expliqué » ne dit pas où se règle un solde d'ouverture manquant** (Exercice → « Reprendre les soldes d'ouverture… ») ; et le rapprochement bancaire écrit au *brouillard* : tant que le cabinet n'a pas validé, la gérante voit « Émise » (corrigé dans le texte, pas dans le geste).

*Sorties de la liste faute de place, toujours vraies : sortir de la lecture seule (pas de date, d'e-mail, de paiement en ligne) ; entrée par invitation et droits d'un collègue (« trois étapes, ton entreprise » dit à une assistante ; réglages du cabinet modifiables par le rôle « Saisie »).*

## 3. Ce qui donne envie (à garder et à montrer en démonstration)

- L'import de tableurs (clients, articles avec stock et marge, fournisseurs, salariés) : colonnes reconnues, aperçu,
  « Annuler », avertissement sur une ligne douteuse.
- L'aperçu de la facture qui se dessine pendant l'inscription, puis la facture à l'image de l'entreprise avec **ses vrais
  clients**.
- Les phrases de contrôle : « Après cet avoir, FAC-003 laisse 217,580 DT à payer », « revient en stock 352 → 356 »,
  « la date précède FAC-2026-016 : la numérotation ne suivrait plus l'ordre des dates ».
- Pour le comptable : **« Valider par lot »** avec ses avertissements, la banque qui rapproche d'office 7 lignes sur 10,
  la question au client prérédigée, la déclaration dans l'ordre du portail, **la balance Sage reprise au premier essai**.
- Le prix annoncé dans le produit.
- **Pour le comptable et la gérante ensemble** *(joué le 28/09/2028)* : la **boucle question → réponse → écriture** va de la ligne de banque du cabinet au fil de la gérante et revient en sept gestes, sans mail ni téléphone : « Demander à Amira » (question déjà rédigée, 2 gestes), réponse en une phrase (2 gestes), « Écrire d'après sa réponse » avec le client déjà reconnu dans le libellé (2 gestes). C'est ce qu'il faut montrer en premier à un cabinet.
- **La contre-passation** *(30/09/2028)* : une écriture miroir, l'originale barrée, « contre-passation ↩ n° 111 » : lisible et auditable ; elle n'est offerte que pour les écritures que le cabinet a lui-même écrites (celles de la gérante se corrigent chez elle).
- **Le crédit de TVA qui se reporte puis se consomme** (lot .229) : août reporte 618,833, septembre en consomme 192,470 et reporte 426,363, au millime, sans intervention ; « aucun crédit imputé en trop » dit par la page.

## 4. Face à Sage (avis du personnage, à confirmer)

- **Une entreprise** : plus simple que Sage Gestion pour facturer, et l'entrepreneur voit sa TVA et ses retards sans
  comptable. Manque : la caisse (« à venir »), la paie à valider.
- **Un cabinet** : la saisie disparaît ; le rapprochement et la déclaration sont plus rapides ; l'échange avec le client
  se fait en face de la pièce. Manque : codes de journaux à soi, colonne d'ouverture, lettrage en masse (non testé),
  dépôt depuis l'outil.
- **Surprend** : un comptable peut y tenir un dossier qui n'est pas client de SkanFact, avec les mêmes écrans.

## 4 bis. Ce que décembre et le volume ont ajouté (12/12/2026)

- **Vitesse** : 400 pièces importées en 6 s, validées en 9 s, grand livre de 402 écritures en 1,3 s. Aucune lenteur
  à ce volume ; à confirmer à 5 000 pièces.
- **Corriger** : « Contre-passer » (miroir barré/lié), « Extourner au 1er du mois suivant » (fin d'exercice), clôture
  d'un mois avec journal de réouverture : tout est là, et chaque fenêtre dit sa règle en phrases.
- **Le grand absent côté cabinet** : les **codes de journaux à soi** et le plan comptable à soi (VT, AC, BQ, CA, PAIE, OD,
  AN sont imposés ; un dossier repris de Sage a ses comptes à six chiffres **et** le plan de référence à trois).
- **Droits d'un collègue** : sept rôles lisibles, lien d'invitation par WhatsApp : bon ; non joué côté collègue.
- **Janvier 2027** : une date de 2027 est acceptée et la nouvelle série de numéros (FAC-2027-001) est annoncée avant
  l'émission ; la loi de finances 2027 n'est mentionnée nulle part (trouvaille).

## 4 ter. Ce que janvier 2027 a ajouté (horloge d'essai au 02/01/2027)

- **Un tableau de bord qui sait la date** : « 13 factures en retard », « CNSS du 4e trimestre avant le 15/01 »,
  « 3 bulletins à établir pour décembre » ; la numérotation repart (FAC-2027-001, BL-2027-001) et l'exercice 2027 s'ouvre tout seul.
- **La TVA vue des deux côtés se recoupe** (3 005,966 = TVA 2 339,958 + timbres 18,000 + part paie 648,008), mais l'accueil
  d'Amira dit « en retard » tant que le paiement n'est pas noté, même si le cabinet a déposé.
- **Bilan 2026** : « Stocks 0,000 » alors que le stock vaut 21 505 DT ; compte d'attente 471 à 25 000 DT ; 63,665 DT d'écart
  entre les créances du cabinet et le tableau d'Amira (non expliqué).
- **Achat en devise** : le change est dit (« soit … DT en comptabilité ») ; **les frais d'approche d'un import (douane, FODEC)
  manquent** : un importateur ne peut pas fixer son prix de revient.
- **Recherche** (Ctrl K) : excellente (client, factures, montant). **Bon de livraison** : « prix masqués », trois étapes de
  signature.

## 4 quater. Ce que février 2027 a ajouté (horloge d'essai au 02/02/2027)

- **La fin de l'essai gratuit se passe bien** : « Lecture seule depuis le 19/01/2027… Choisis ton offre : dès que sa facture est
  réglée, tout se rouvre ». Deux offres lisibles (Essentiel 390 DT HT/an, Complet 690 DT HT/an), **-20 % parce que
  l'entreprise est venue par son cabinet**, et des promesses honnêtes (rien n'est payé avant que la facture soit réglée ;
  rappels à J-15 et J-7, 7 jours de grâce).
- **Ce qui retiendrait un vrai client ici** : le choix « ne se change plus » (pour passer du Complet à l'Essentiel il faut écrire), et
  aucun paiement en ligne alors que l'accueil en parle ; le règlement se fait par virement ou chèque : Amira ne peut pas rouvrir
  son entreprise sans qu'une personne de SkanFact enregistre son paiement. C'est la vraie question de vente de février.
- **Le second facteur marche** (code par e-mail sur un appareil nouveau, « reconnu pendant 30 jours »).
- **Limite de l'essai** : sur `dev`, je ne règle pas l'abonnement ; l'entreprise d'Amira reste en lecture seule et je ne peux plus
  y créer de pièces (devis, factures, avoirs) : février et mars côté Amira se jouent donc en lecture, côté cabinet de Karim
  (dossier tenu au cabinet, qui n'est pas bloqué).

## 4 quinquies. Ce que mars 2027 a ajouté (horloge d'essai au 02/03/2027)

- **Reprise d'une session perdue** (cas réel « mot de passe et téléphone perdus ») : « Mot de passe oublié » → e-mail en 10 s → nouveau mot de passe → code
  par e-mail sur l'appareil nouveau : **quatre écrans, trois minutes, fluide**. Un point sur le choix du code de connexion après la réinitialisation est
  remonté dans le message de fin de journée (pas dans le dépôt).
- **Le cabinet fait tourner une entreprise bloquée en lecture seule** : paie, déclarations, messages, validation sans gêne ; Amira garde ses relances et ses
  messages ; la sortie de la lecture seule (« ta facture se prépare ») reste **sans date ni e-mail** après six semaines d'horloge.
- **Un collègue au cabinet** (rôle « Saisie ») : invitation, compte, arrivée, **état vide qui dit quoi faire**, dossier confié, isolement des autres dossiers
  (« Ce dossier n'est pas dans tes dossiers ») et pas de bouton « Valider » : bien joué. À corriger : l'écran d'inscription par invitation parle de « trois étapes,
  ton entreprise, ton activité » ; les réglages du cabinet sont modifiables par une assistante (refus seulement au clic).
- **Le volume tient** : relevé de 300 lignes lu en 4 s, importé en 3,6 s, solde de début repris du livre, règles de banque avec le mot déjà deviné,
  rapprochement « écart expliqué au millime » ; à-nouveaux de 2027 en un clic. Ce qui manque : un geste pour **toutes** les lignes d'une règle.
- **Défauts de fond trouvés** : (1) une TVA négative (avoir) empêche d'écrire l'écriture du mois avec un message technique (« lignes.1.credit »), le crédit
  n'est pas reporté, la déclaration suivante surévalue de 4,180 DT, et le montant affiché au client (107,020) diffère de celui qu'il lit chez lui (102,840) ;
  (2) une déclaration de janvier se dépose « à zéro » sans paie et dit « ni salaire » ; (3) l'écran ne se met pas à jour après une action (7 vues).
- Verdict de mars : **Karim continuerait** (c'est mieux que Sage sur la banque, les déclarations et la paie du cabinet) à condition que (1) soit corrigé avant qu'un
  vrai dossier ait un avoir ; **Amira ne continuerait pas sans date de sortie de la lecture seule**.

## 4 sexies. Avril à novembre 2027 en un coup d'œil

- **Rouvrir une entreprise** : « Paiement reçu (Complet, jusqu'au 11/01/2028) » → tout se rouvre à la première page : la promesse est tenue ; l'e-mail annoncé n'est pas venu.
- **Un mois ordinaire se fait vite** (facture de 2 lignes en ~15 s, règlement avec retenue en 4 s, 3 bulletins + écriture en ~25 s, inventaire compté par le magasinier et validé par la gérante avec son effet en dinars) ; **un magasinier ne voit plus les coûts** (lot 1.390.222 : corrigé, vérifié).
- **La boucle pointage → bulletins → déclaration** est la plus aboutie ; les trous sont à ses bords (voir 2 bis).
- **La fin d'exercice est honnête** (bilan « pas encore montrable à une banque », liasse sans taux d'impôt inventé, déclaration annuelle d'employeur prête) mais on ne peut pas la **clore proprement** : compte d'attente, stock à zéro, écriture de décembre.
- **Verdict d'automne** : Karim continuerait (la banque, la paie du cabinet et les à-nouveaux le font gagner du temps) ; **Amira continuerait si on la contacte** : le produit n'écrit jamais à celle qui ne revient pas.

## 4 septies. Juin 2028 joué en entier, juillet 2028 (une seconde entreprise d'Amira, « Électro Nour Sud »)

- **Un mois d'une petite entreprise** : 25 factures émises (10 à 14 s chacune), 6 achats (14 à 19 s), 4 devis, 3 salariés, 25 clients + 35 articles + 6 fournisseurs importés en 4 s chacun
  (valeur du stock importé = coût, au centime), un relevé de 31 lignes (18 rapprochées d'office, avec la preuve en mots) : **aucun refus, aucune lenteur côté entreprise**.
- **Le cabinet ferme le mois en quelques minutes** : 34 écritures validées en 2 s, déclaration de TVA préparée, écrite, validée, déposée, payée en 19 s ; **le montant du cabinet
  (496,219 DT) est celui que la gérante lit chez elle, au millime** ; la paie « pas confiée au cabinet » est dite en clair et se fait chez la gérante (prorata d'embauche juste).
- **Rejeux** : essai gratuit d'une entreprise créée sur le serveur d'essai (1.390.226) **corrigé, vérifié** ; stock de départ importé valorisé à son coût (1.390.228) **vérifié** ;
  la loi de finances 2028 est enfin **nommée** à l'écran de la paie (honnêtement : « pas encore lue, à vérifier »).
- **À ajouter à la liste des dix** : le lot de rapprochement bancaire (« Valider les 16 ») prend ~3 s par ligne **sans rien montrer** et s'arrête en silence si on quitte la page ; **règlement
  partiel** d'une facture : *correction du 14/07 — il existe* (« Une partie… » dans « Régler » et « Paiement reçu », statut « Partiel », reste recalculé, et une alerte « Plus que le reste dû »
  si on dépasse) ; ce que le relevé ne sait pas reconnaître, c'est un **virement libellé « ACOMPTE »** sans facture au même montant (il faut le choisir à la main) ; « Valider par lot » se déplie ou non selon le dossier.

## 4 octies. Juillet 2028 au jour le jour (04 au 13/07)

- **Joué** : devis → factures (14 s), photo d'achat du téléphone à l'écriture du cabinet (6 s + 10 s), relevé de juillet (import 11 s, propositions justes, 4 mouvements « rapprochés »), thème sombre (3 clics), paie de juin payée (3 clics, 4,5 s), règlement fournisseur (3 clics, 7,5 s), lot de juillet validé en 3,7 s.
- **Nouveau, grave, corrigé en 7 jours** : le paiement noté par la gérante doublait l'écriture de banque du cabinet (1.390.232, rejoué le 13/07 : « La noter payée » en 2 clics, aucun second encaissement). **Nouveau, gênant** : la ligne « Déclaration de juin — Marquer déposée et payée » reste offerte à la gérante alors que le cabinet l'a déjà déposée ; la fenêtre « Paiement reçu » date dans un mois déposé sans le dire.
- **Nouveau, 07/08 — bloquant** : le **relevé de compte du client** (« Envoyer au client… », PDF) réclame encore des factures que le cabinet a lettrées (Quincaillerie Ghali : FAC-2028-004, 220,317 DT, « 33 jours de retard », payée le 12/06) ; les lots .232 et .236 ont corrigé la liste et les relances, pas ce document.
- **Toujours là** : l'écart d'ouverture de 18 000 DT sous un « rapproché », la facture d'achat saisie par le cabinet qui n'arrive pas dans les achats, l'acompte fournisseur qui ne réduit pas le « reste à payer ».

## 4 nonies. Août 2028 au jour le jour (01/08 → 01/09)

- **Joué** : facture récurrente (le jour dit, objet « — août 2028 »), annulation totale par avoir (stock remis), inventaire de comptoir, relevé net de retenue à la source (reconnu au millime), dépense de comptoir sur le téléphone, immobilisation (fiche pré-remplie, registre du cabinet « même plan »), pièce demandée/rendue, autres pièces (proforma), droits de Sonia, marges, export du livre-journal, fin de mois (pointage, 3 bulletins, déclaration, crédit reporté).
- **Corrigés et vérifiés** : lots .229 (crédit de TVA, de bout en bout), .231 (3 bulletins sur 3, deux mois de suite), .232 à .236.
- **Nouveau, bloquant** : (1) le relevé de compte envoyé au client réclame une facture que le cabinet a lettrée ; (2) la déclaration « payée » omet TFP et FOPROLOS (139,500 DT par mois) et la page de la gérante dit « payée par ton cabinet » pour la part paie ; (3) le crédit de TVA d'août (618,833 DT) repose à 93 % sur deux dépenses sans justificatif.
- **Nouveau, gênant** : « Traiter le premier » ouvre la fenêtre d'une ligne déjà rapprochée ; le chèque impayé reste « réglé au livre » chez la gérante ; la fiche du dossier dit « révision de juillet : tout est fait » avec huit lignes de banque non écrites ; l'accueil annonce des déclarations de TVA « en retard » déjà déposées ; les cinq relevés d'un mois ont le même libellé dans la liste ; les e-mails promis (rappels, nouveau message) ne sont jamais arrivés.

## 4 decies. Septembre 2028 (04/09 → 22/09)

- **Joué** : comptabilité vue par la gérante (clôtures, calendrier fiscal juste, mandat), invitation d'un magasinier (droits propres, refus qui nomment qui peut), honoraires du cabinet, trésorerie (compte bancaire, caisse, paiement en espèces à la caisse), rapprochement de la gérante.
- **Lots rejoués, corrigés et vérifiés** : **.238** (la prévision ne compte plus une déclaration que le cabinet a payée ; le formulaire de dépense dit « en espèces : sortira de « Compte courant » (tu n'as pas de caisse) » avant le geste) ; **.239** (« Ton cabinet rapproche aussi ta banque : relevés jusqu'au 03/08, 41 lignes rapprochées sur 48. Ce pointage-ci est le tien, à part du sien »).
- **Nouveau, gênant** : l'émission d'une facture datée d'un mois que le cabinet a déposé n'avertit que de la numérotation, pas du dépôt ; la trésorerie de la gérante ne lisait pas la banque de son cabinet (corrigé en .239) ; les espèces déjà payées avant la création de la caisse ne passent pas à la caisse.

## 4 undecies. Fin septembre et octobre 2028 (23/09 → 31/10)

- **Joué** : validation du lot de septembre au cabinet (n° 105 à 109), contre-passation, arriéré de banque de juillet (4 lignes, boucle question-réponse), pointage de septembre (26 journées en 2 clics), trois bulletins (4 clics, 15 s), salaires d'août payés (2 clics), déclaration de septembre déposée et payée le 02/10 (7 clics, 27 s).
- **Joué en octobre** : la déclaration de septembre (02/10), la CNSS du T3 (gérante), les relances et le rattrapage de 17 règlements lettrés par le cabinet, la fiche client et son relevé, le stock du magasinier (casse, inventaire), le congé d'une salariée, le devis → facture, la facture du contrat, la clôture de juin à septembre par la gérante, le relevé de septembre et d'octobre importés (preuve de solde), le reclassement d'une TVA, les statistiques, le pointage et les bulletins d'octobre.
- **Rien de nouveau côté lots** : aucun lot sur `dev` depuis 1.390.239.
- **Toujours là** (les deux premiers du classement ci-dessus) : la TFP/FOPROLOS (139,500 DT par mois, portés au 4335 par l'écriture de paie) manquent au total de la déclaration, déclarée « payée » sans eux ; « Traiter le premier » rouvre une ligne déjà rapprochée *(corrigé et vérifié le 15/11/2028, lot .243)*.
- **Nouveau, gênant, voire bloquant pour une clôture** *(10/10/2028)* : le cabinet peut écrire à la banque une écriture **dans un mois déjà déposé** (avertissement orange, ou aucun avec « Écrire et rapprocher »), elle est rapprochée, puis **ne peut jamais être validée** (« *Juillet est déjà déclaré : elle reste au brouillard* ») ; la fenêtre de validation promet « elles ne seront pas validées » mais propose le bouton, et rien n'indique « Reprendre dans la grille » (redater en octobre) ni « rouvrir juillet ». Quinze brouillards dorment ainsi dans un mois déposé.
- **Nouveau, gênant** *(11/10/2028)* : la règle du « mois déposé » dépend du chemin : un brouillard existant **ne se valide pas** dans un mois déposé, mais une écriture saisie à la main dans septembre (déposé le 02/10, clos par la gérante) **se valide sans obstacle** (n° 121) ; le rapprochement d'un règlement client l'est aussi (n° 126, un virement de septembre), alors que l'écriture que propose une règle apprise (STEG → 606) reste au brouillard : trois chemins, trois résultats. La clôture de la gérante est, elle, bien tenue pour ses propres pièces (« Période clôturée : deux façons d'avancer », le meilleur refus de l'essai, mais dit au dernier clic).
- **Nouveau, bloquant pour le rôle magasinier** *(26/10/2028)* : l'écran Stock du magasinier montre des quantités **qui ne retranchent ni les ventes ni les inventaires** (Chauffe-eau 5 contre 1 chez la gérante, Prise 400 contre 392) ; son comptage « physique » donne donc de faux écarts, et la gérante se voit proposer de valider une « perte » de 248,800 DT sans voir le stock théorique en regard (refusée dans l'essai). À corriger avant de confier un inventaire à un magasinier : même quantité pour tous, ou comptage à l'aveugle avec écart calculé au serveur.
- **Nouveau, gênant** *(10/11/2028)* : une écriture OD du cabinet (la ventilation d'une TVA, 23,662 DT) fait dire à la page de la gérante « tes pièces disent 0, ton cabinet a déclaré 23,662 : dis-le à ton cabinet » ; et l'état des impayés qu'elle envoie au cabinet contient une facture que le cabinet a lui-même lettrée (proposée à la provision).
- **Nouveau, détail** : l'acompte d'un client sans facture à ce montant s'écrit au 411 sans qu'on puisse dire de quel client il s'agit (la fenêtre ne demande qu'un numéro de compte) ; l'avertissement « mois déjà déclaré » dépend du chemin pris (présent dans « Écrire autre chose », absent d'« Écrire et rapprocher ») ; la phrase de la contre-passation parle d'un mois déclaré même quand il est ouvert ; la carte « Trou de trésorerie prévu le 31/10 » cite une autre date dans sa phrase (28/11).
- **Artefacts de l'essai (pas des défauts du produit)** : « sans réponse depuis 655 jours » sur une question posée il y a cinq minutes (l'heure réelle est mêlée à la date de l'essai).

## 4 duodecies. Novembre 2028 (01/11 → 04/12)

- **Joué** : déclaration d'octobre (02/11), clôture d'octobre par la gérante, immobilisations, état des impayés, inventaire de bout en bout (−2 ampoules, −7 200 DT, validé), avoir (commencé, non émis), relevé de novembre (« Valider les 3 », ligne Ghali à choisir, question au Corail), salaires d'octobre (payés avec 28 jours de retard : **rien ne le dit fort**), pointage et bulletins de novembre, déclaration de novembre déposée le 04/12.
- **Corrigé et vérifié** : **.241** (stock du magasinier = celui de la gérante), **.243** (TFP/FOPROLOS dans le total ; « Traiter ce relevé »), **.245** (l'état des impayés n'envoie plus FAC-019), **.240** (« Valider les 3 » : un clic, 1,5 s, « Annuler » à côté), **.242** (trois factures au même montant : « rien ne les départage : coche celle que la ligne paie », avec l'écriture sous les yeux), **.246** (« 1 pièce de novembre attend encore au brouillard… valide-la d'abord, puis prépare »). **.244** à moitié (la demande d'opération diverse s'ouvre sans modèle ; une OD passée par le cabinet reste invisible chez la gérante).
- **Ce qui donne envie, nouveau** : la **chaîne de la paie** (pointage → bulletins « 9 contrôles dont écarts sur octobre : aucun » → payer → écriture au cabinet → validation) sans une ressaisie, nets identiques cinq mois de suite ; la **fenêtre « Envoyer la pièce demandée »** (3 choix clairs, miniature, 4 gestes) ; **le crédit de TVA sur cinq mois** (aug. 618,833 → nov. 306,005) ; « Demander à Amira » dont la réponse revient *en face de la ligne de banque*.
- **Nouveau, gênant** : **le magasinier voit de faux chiffres d'argent à l'accueil** (« On te doit 50,000 DT · 50 factures · rien en retard » alors que la gérante voit 27 factures, 3 946,265 DT) ; **des salaires dus depuis 28 jours ne sont qu'un sous-titre** de la carte « Tu dois », jamais un « ça coûte maintenant » ; **l'accueil de la gérante dit encore « 1 échéance fiscale sous 15 jours — déclaration du 28/11 »** alors que celle-ci est déposée et payée depuis le 02/11 ; **« Partager entre plusieurs pièces » du menu ⋯ n'ouvre rien sur une ligne « Amira a répondu »** (deux essais) et « Écrire d'après sa réponse » ne sait écrire qu'**une** contrepartie ; la pastille « En attente d'Amira » reste après sa réponse ; **FAC-040 reste proposée comme « non réglée »** dans la liste d'une autre ligne de même montant alors qu'un règlement brouillard vient de la régler (double paiement possible) ; **un geste d'écriture met >4 s à se redessiner** (la ligne rapprochée paraît encore « à traiter » : on reclique).
- **Toujours là** : règle apprise « STEG » → 606 pour le TTC entier ; faux « Un doublon ? » sur la facture de contrat mensuelle ; aucun e-mail du produit n'est jamais arrivé (test 17/11).
- **Artefacts de l'essai (pas des défauts du produit)** : « posée le 13/12/2026 », « validé à 13 h 45 », « sans réponse depuis 712 jours » (heure réelle mêlée à la date d'essai).

## 4 terdecies. Décembre 2028 et janvier 2029 (04/12 → 31/01)

- **Joué** : relevés de décembre (deux fichiers), primes de fin d'année, état du stock envoyé → inventaire → variation de stock (trois gestes), dotation aux amortissements (avec aperçu), paie de décembre et de janvier, déclaration de décembre (02/01), CNSS du T4 par la gérante (05/01), clôtures de novembre et de décembre par la gérante, liasse 2028, révision (feuilles maîtresses), **clôture de l'exercice 2028 (19/01) et à-nouveaux 2029**, relevé de janvier.
- **Corrigé et vérifié** : **.246** (« 1 pièce attend au brouillard » avant « Marquer déposée »). Aucun nouveau lot sur `dev` depuis 1.390.247 (console).
- **Ce qui donne envie, nouveau** : la **chaîne du stock de fin d'année** (3 gestes, aucune ressaisie) ; la **fenêtre « Envoyer la pièce demandée »** ; les **primes de paie avec contrôle « écarts sur novembre »** (tout se recoupe à la main) ; la **liasse** (montants soulignés, honnêteté sur ce qui manque pour TEJ) ; **l'écran Échéances du cabinet** (trois dossiers, le geste par dossier) ; **« Refaire les à-nouveaux »** (remplace le brouillon, ne touche pas au validé) ; le **refus « Période clôturée »** à l'émission d'une facture (texte exemplaire).
- **Nouveau, bloquant** : **l'exercice 2028 ne se clôt pas** tant que 26 écritures restent au brouillard (voir n° 1) ; la sortie « une par une » rend **les doublons éternels** et charge le compte d'attente de 21 331 DT, reporté en 2029.
- **Nouveau, gênant** : la demande de stock **reste « À envoyer » (avec relance)** quand la gérante a envoyé l'état ; l'accueil de la gérante **réaffiche une déclaration déjà déposée** (4ᵉ fois) ; **le magasinier voit de faux montants** ; une facture reçue en réponse à une demande est **étiquetée « relevé »** sans issue ; **le panneau de banque reproposait FAC-048 déjà lettrée** ; le relevé de janvier 2029 semble **rangé dans l'exercice 2028** (à confirmer) ; le **425 Personnel débiteur de 3 709,921** et le **411 (2 223,575) ≠ « On te doit » (4 045,797)** ne sont signalés nulle part ; la **correction d'une réponse** de la gérante n'est pas rattachée à la question dans le dossier de révision ; **« Signer » un compte ne demande rien**.
- **Toujours là** : les factures « réglées au livre » restent « En retard » chez la gérante (n° 3) ; règle « STEG → 606 TTC » ; « Un doublon ? » sur la facture de contrat ; aucun e-mail du produit n'est jamais arrivé.

## 5. Tous les défauts, par écran

Voir `jour-1.md` (inscription, vérification, entreprise, imports, invitation, téléphone), `mois-2027-03.md` (mars : déclarations, banque en volume, collègue, lecture seule), `mois-2027-04.md`, `mois-2027-05.md` (pointage et paie), `mois-2027-06.md` (fin d'exercice, photo d'achat, juin à novembre), `mois-2027-12.md`, `mois-2028-01.md`, `mois-2028-06.md` (juin 2028 joué en entier), `mois-2028-07.md` (le cabinet ferme juin) et `mois-2026-11.md` (devis,
factures, avoir, règlements, achats, banque, paie, déclaration, révision, dossier du cabinet).

*À confirmer en décembre et au-delà : le lettrage en masse, l'inventaire, la clôture de l'exercice, les attestations de
retenue, les congés, la loi de finances 2027, le droit d'un collègue, les corrections et annulations.*
