# Rapport — mission « Guides » (Mehdi Gharbi, débutant complet)

*Production `app.skanfact.tn`, le 14/12/2026. Compte d'essai créé et vérifié, entreprise « Gharbi Distribution SARL » (commerce, TVA au réel), modules ouverts un par un : Vendre, Achats, Stock, Immobilisations, Argent (trésorerie, marges, statistiques), Salariés et paie, Comptabilité. Ordinateur 1440×900 et iPhone 13. Le détail de chaque guide est dans `journal.md` (52 lignes).*

## Le verdict de Mehdi (dix lignes)

1. Je n'ai jamais utilisé de logiciel de gestion et, au bout d'une heure, j'avais fait un devis, une facture, un paiement, un avoir, un achat, un inventaire, un salarié : **les guides m'ont vraiment porté**.
2. La visite de l'exemple (12 chapitres, 37 bulles) va au bout, change de page toute seule, parle simplement. C'est la meilleure porte d'entrée que j'aie vue.
3. « Me guider » (48 gestes, 32 visites de page), « Guide-moi » sur chaque page, les « i », l'Aide à 32 articles et la recherche Ctrl K forment un ensemble cohérent, rare dans un logiciel de ce prix.
4. Sur les **ventes, les achats, le stock, la trésorerie** les guides disent vrai et vont au bout, à quelques détails près.
5. Sur la **paie**, trois guides (congé, avance, bulletins) **tournent en rond** : ils montrent un bouton qui n'existe pas à l'écran.
6. Trois guides m'ont laissé en plan à la dernière marche : « Saisir une facture d'achat » (aucune étape ne dit d'écrire une ligne), « Joindre un justificatif » (montre un bouton « œil » qui n'ouvre rien), « Régler un fournisseur » (se met en pause dès que la fenêtre s'ouvre).
7. Sur **téléphone**, la visite est trop lourde : une bulle de 574 px sur 664 recouvre ce qu'elle montre, et dit « à droite » alors qu'il n'y a pas de droite.
8. Une page du menu (**Commandes fournisseurs**) ne s'ouvre pas : on reste sur l'accueil. La **caisse** est annoncée partout (visite, abonnement) mais « arrive bientôt ».
9. Je continuerais : oui, volontiers. Je paierais : oui pour l'offre Essentiel à 390 DT HT par an, **si** la caisse existe ou si elle disparaît de la promesse, et si les guides de la paie sont réparés (je vais avoir des salariés).
10. Le débutant que je suis a surtout eu peur d'une chose : un guide qui crée de vraies données (un salarié à 10 DT) sans dire que ce n'est pas un exercice.

## Ce qui est à corriger (du plus grave au moins grave)

1. **Paie, guides « Noter un congé ou une absence », « Accorder une avance sur salaire », « Établir les bulletins du mois »** : la bulle dit « Clique sur « + Congé ou absence » / « + Avance » », ce bouton n'existe pas à l'écran (le guide s'ouvre sur l'onglet « Le mois » ou « L'équipe » ; les vrais boutons sont « Une absence prévue », « Une avance », dans l'onglet « Aujourd'hui »). La bulle passe à « On s'est perdus de vue », « M'y ramener » dépose sur un onglet où le bouton n'est pas non plus, et ça recommence. **Bloquant** pour ces guides (il ne reste que « Passer cette étape »). Le guide doit ouvrir lui-même le bon onglet.
2. **Menu Acheter > « Commandes fournisseurs »** : l'adresse devient `#/commandes` mais l'écran reste l'accueil. La page ne s'ouvre pas. *Gênant* (page annoncée dans le menu et dans l'aide).
3. **Guide « Joindre un justificatif »** : il demande de cliquer « Justificatif » (icône œil, en haut), qui n'ouvre rien tant qu'il n'y a pas de fichier ; la visite attend pour toujours. Les vrais boutons sont « Joindre » (dans la frise) et « Joindre la pièce » (dans le bandeau) ; par eux, la visite repart toute seule. *Gênant*.
4. **Guide « Saisir une facture d'achat »** : aucune étape ne demande de saisir une ligne ; en suivant les bulles à la lettre on arrive à « Enregistrer » et l'application répond « Saisis au moins une ligne avec un montant ». Même défaut dans « Créer la fiche d'un bien » (« Donne un nom à ce bien »). *Gênant*.
5. **Guide « Régler un fournisseur »** : au clic sur « Régler » la fenêtre de règlement s'ouvre et la visite se met en pause (« Une question s'est ouverte par-dessus… ») sans rien guider dans la fenêtre, alors que le guide « Enregistrer un paiement » (clients) guide très bien la même fenêtre. *Gênant*.
6. **Guide « Ajouter un client »** : les étapes retenue à la source, timbre, adresse mail, client étranger parlent de champs cachés derrière « Plus de détails » que le guide n'ouvre jamais ; la bulle est au milieu de l'écran, ne montre rien et cache la fiche. *Gênant*.
7. **Visite sur téléphone** : bulle de 574 px sur 664, elle recouvre 98 % de ce qu'elle montre à l'étape « Le haut de la page » ; phrases écrites pour l'ordinateur (« à droite »). Le menu « Guide-moi » passe sous la barre du bas et sort de l'écran à droite. *Gênant*.
8. **Caisse** : la visite de page décrit « scanner, encaisser, rendre la monnaie » sur une page qui dit « Caisse arrive bientôt » ; le bandeau dit « La page marche normalement » ; l'offre Essentiel promet « Une caisse au comptoir » ; « Me guider » propose la visite de « La caisse ». *Gênant* (dit faux).
9. **Visite « Démarrer dans ma vraie entreprise »** : elle dit « « Me guider », juste à côté » de chaque étape (il n'y en a pas, il faut aller à la boussole en bas à gauche) et cite « ton RIB si on te paie par virement » (aucune étape RIB). Faute : « Ici, c'est **ta** entreprise ». *Gênant* pour un débutant.
10. **Visite de la page Paramètres** : compteur incohérent (« chapitre 1 sur 9 », « 2 sur 8 », « 3 sur 6 »…), et sur l'onglet **Envois** la bulle est titrée « Identité de l'entreprise » avec le texte « Envoyer au comptable ». *Gênant*.
11. **Guide « Répondre aux questions de mon comptable »** : il montre le champ « code du cabinet » pour parler d'une liste de questions qui n'existe pas encore. *Détail*.
12. **Guides de la paie « Pointer à la main » et autres** : à chaque lancement ils démarrent sur « On s'est perdus de vue » (il faut cliquer « M'y ramener »). *Détail*.
13. **« Envoyer un devis »** : la bulle dit « Clique sur « E-mail » », le bouton s'appelle « Envoyer le devis ». *Détail*. **« Déclarer un salarié »** : la bulle dit « Créer mon premier salarié », le bouton est « Embaucher ». *Détail*.
14. **Guides qui créent de vraies données sans le dire** : « Déclarer un salarié » m'a créé un salarié à 10 DT de brut (l'appli accepte sans avertissement ; une phrase dit seulement « Le SMIG n'est pas réglé dans SkanFact : vérifie » — À VÉRIFIER). Aucun guide ne prévient que ce n'est pas un exercice. *Détail grave pour un débutant*.
15. **Fiche société** : un RIB faux de 2 chiffres a été enregistré (« Paramètres enregistrés ») pendant que le guide répondait « Ce n'est pas encore fait » sans nommer le champ ; le guide laisse passer un RIB faux avec « DÉJÀ REMPLI : garde ce qui est écrit ». Le nombre d'étapes change en route (6 puis 7), comme dans d'autres guides (3 puis 4). *Détail*.
16. **Compteurs de la visite de l'exemple** : « 8 / 11 » puis « 10 / 11 » (l'étape 9 saute sans le dire) ; chaque visite de page annonce n bulles et en affiche n+1 (la bulle de fin compte). *Détail*.
17. **Bulles qui recouvrent leur cible** : devis/proforma (« Ajouter un article »), visite « Fournisseurs » et « Comptabilité » (le titre de la page est caché), « Ce qui arrive » de la trésorerie (le haut du bloc est caché sous l'en-tête de page), la liste de suggestions d'article passe sous la bulle. *Détail*.
18. **Accueil** : « Tes premiers pas sont faits » alors qu'il reste trois gestes ; « 2 / 48 gestes guidés réussis » alors que je n'en ai fait aucun ; « 0 / 32 page découverte » (grammaire) ; « Compléter ma fiche société » proposé alors que « Fiche société complète » est déjà cochée. *Détail*.
19. **Menu « Au quotidien »** : quand j'ajoute un module, un autre élément sort de la liste (Relances, puis Clients, puis Devis) sans prévenir. *Détail*.
20. **Vocabulaire** : « compte 707 », « Destination », « Déduct. », « retenue », « timbre » sont du jargon pour un débutant ; seuls les « i » les expliquent. *Détail*.
21. **Recherche de l'Aide** : « démission » ne donne rien ; « rembourser » renvoie vers la marge au lieu de l'avoir ; « imprimer » renvoie vers la caisse. *Détail*.
22. **Visite de la page Comptabilité** : deux bulles pour une page à sept onglets. *Détail*.
23. **« Me guider »** propose les guides de modules fermés (Paie, Stock…) sans dire « ouvre d'abord le module » ; la page « Me guider » elle-même n'a pas de « Guide-moi ». *Détail*.

## Ce qui donne envie (à garder, à montrer en démonstration)

- **La visite de l'exemple** : une entreprise de cinq ans déjà remplie, 12 chapitres, « Passer au chapitre suivant », « Échap pour faire une pause », et la fin qui propose la suite.
- **La page « Me guider »** : « Tes réussites », les guides rangés par thème, et surtout les **prérequis dits en clair** (« Pas encore : il te faut d'abord un salarié » + « D'abord : déclarer un salarié »).
- **Le menu « Guide-moi » de chaque page** : visite, article, gestes avec leur temps (« 2 min »), leur état (« Fait ») et « Revoir la visite ».
- **Les guides qui jouent le geste pour de vrai** : devis, facture, émission, paiement, avoir, inventaire, mouvement de stock, compte bancaire, rapprochement, contrat récurrent. Le message « On s'est perdus de vue — M'y ramener » est élégant quand l'écran a changé.
- **Les « i »** : titre, explication, « À VÉRIFIER », lien vers l'article.
- **L'Aide** : 32 articles bien rangés, recherche qui lit le contenu ; **Ctrl K** qui mène aux pages, gestes et articles (« logo », « banque », « salarié »).
- **Le support** : un fil de discussion dans l'application, avec le numéro de la demande, tout simple.
- **« Tous les modules »** : « retirer un module ne supprime rien » ; un module masqué revient dès qu'on y enregistre quelque chose.
- **Pages « Mon comptable » et « Abonnement »**, la page **Paie**, la fiche **salarié** (« L'arrivée de Karim ») : belles, claires, pédagogiques.
- **Sur téléphone** : la barre du bas (Accueil, Achats, +, Factures, Plus) est parfaite.

## Mes idées pour améliorer SkanFact (de la plus utile à la moins utile)

1. **Un guide qui s'ouvre au bon endroit, toujours.** Avant l'étape 1, le guide ouvre lui-même l'onglet, la fenêtre ou la section (Paie > Aujourd'hui, « Plus de détails » du client, la frise « Joindre »). Pour moi : plus jamais « On s'est perdus de vue » à la première bulle, ni de bulle qui montre un bouton absent. (Paie, Ajouter un client, Joindre un justificatif.)
2. **Un test automatique qui vérifie chaque guide contre l'écran réel** : pour chaque étape, la cible existe et porte le nom cité dans la bulle (« Clique sur « + Congé ou absence » »). Les défauts 1, 3, 5, 6, 13 auraient été vus en une minute. Pour moi : des guides qui disent vrai.
3. **Les guides qui remplissent un formulaire obligent à le remplir** : avant « Enregistrer », une étape « Écris au moins une ligne / un nom » qui attend. Pour moi : je n'arrive plus à un message d'erreur après avoir suivi toutes les bulles.
4. **Dire quand un guide crée de vraies données.** Un petit bandeau « Ceci crée un vrai salarié dans ton entreprise » + un bouton « Annuler ce que ce guide a créé » à la fin. Pour moi (en production) : confiance.
5. **Un grand bouton « Continuer ma découverte »** en haut de « Me guider » : il propose LE prochain guide utile d'après ce que j'ai déjà (client, devis, facture, paiement…). Pour moi : je ne choisis plus parmi 48.
6. **Une vraie version téléphone de la visite** : phrases sans « à droite », bulle limitée à un tiers de l'écran, posée en bas, qui laisse voir la cible, avec « Suivant » à portée du pouce.
7. **Dire la vérité sur la caisse partout** (visite de page, offre Essentiel, « Me guider », bandeau « marche normalement »), jusqu'à ce qu'elle ouvre : « Caisse — bientôt ».
8. **Réparer ou masquer « Commandes fournisseurs »** tant que la page ne s'ouvre pas ; et un message d'erreur clair si une page du menu ne se charge pas (au lieu de rester sur l'accueil).
9. **Montrer « Me guider » à côté de chaque étape de « Tes premiers pas »** (la visite le promet) : un petit « Me montrer » à gauche du bouton vert. Pour moi : je clique et on me montre, sans chercher la boussole.
10. **Les mots du commerçant dans la recherche** : « rembourser un client » → avoir ; « démission », « licencier » → fin de contrat ; « imprimer », « PDF » → aperçu ; « livraison » → bon de livraison ; « caisse » → « arrive bientôt ». Une ligne « Tu ne trouves pas ? Pose ta question au support » au bas des résultats vides.
11. **Des visites de page qui suivent les onglets** : Comptabilité (7 onglets), fiche salarié (4 onglets), Paramètres (titres exacts, compteur fixe). Pour moi : je sais où se trouve chaque chose en deux minutes.
12. **Éviter les compteurs qui bougent** : annoncer le vrai nombre d'étapes dès le départ (6 puis 7, 3 puis 4, 9 puis 8 puis 6 sont trompeurs) et ne pas compter la bulle de fin.
13. **Garder les modules ouverts dans l'ordre où je les ai ajoutés** ou prévenir quand un élément quitte « Au quotidien » (« Clients est passé dans Vendre »). Les cases des modules non cochés sont grises comme si elles étaient interdites : un bouton « Ajouter au menu » plus visible les rendrait évidentes.
14. **Remplacer le jargon dans les formulaires par une phrase de commerçant** : « Destination » → « Pour quoi ? (charge, stock, matériel) », « Déduct. » → « TVA récupérable », « compte 707 » → « une marchandise que je revends » (le numéro de compte en petit, pour le comptable).
15. **Avertir fort quand un salaire est sous le SMIG** (À VÉRIFIER : le montant en vigueur), et refuser un RIB qui n'a pas 20 chiffres au lieu de l'enregistrer puis de s'en plaindre dans un guide.
16. **Agrandir le « i »** (12 px aujourd'hui) à 20 px sur téléphone, et ouvrir les bulles « i » vers le haut quand le champ est en bas de l'écran.
17. **Garder une trace visible de ce qu'un guide a fait** : « Fait » + la date + un lien vers la pièce créée (la facture FAC-2026-001) dans la ligne du guide de « Me guider ».
18. **Remplir le tour de l'accueil avec « Tes premiers pas sont faits »** seulement quand tout est fait (ou « presque »), et le texte « 3 sur 10 faits » à côté.
