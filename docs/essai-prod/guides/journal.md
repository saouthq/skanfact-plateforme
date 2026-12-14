# Journal — mission « Guides » (Mehdi, débutant complet)

*Production `app.skanfact.tn`, 14/12/2026. Compte vérifié, connexion sans code. Chromium 1440×900 (et iPhone 13 plus tard).*

## Tableau des guides, visites et aides rencontrés

| # | Où | Quoi | Étapes | Au bout ? | Dit vrai ? | Ce qui cloche |
|---|----|------|--------|-----------|-----------|---------------|
| 1 | Exemple (`/v10/`, dès l'accueil) | Visite guidée « Découvrir SkanFact avec un exemple », 12 chapitres | 37 bulles | **oui** | oui, en grand | Compteur « 10 / 11 » au chapitre Vendre : l'étape 9/11 saute sans le dire ; la bulle de « Ce qui arrive » (Trésorerie) cadre un bloc dont le haut est caché sous l'en-tête de page (le titre et les boutons chevauchent les filtres 30/60/90 jours) ; bulles en haut à gauche (Fournisseurs, Comptabilité) cachent le titre de la page ; « un seul bouton est vert » alors que Créer, Guide-moi et « Voir les relances » le sont |
| 2 | Accueil, après création | Visite « Démarrer dans ma vraie entreprise » | 4 | oui | **en partie** | « Me guider, juste à côté » : il n'y a aucun bouton « Me guider » à côté des étapes de « Tes premiers pas » ; elle cite « ton RIB si on te paie par virement » : aucune étape RIB dans la liste ; « Ici, c'est **ta** entreprise » (faute : ton) |
| 3 | Paramètres | Geste guidé « Compléter ma fiche société » | 6, puis 7 | oui (à la 2e) | oui | Le nombre d'étapes change en route (6 → 7 dès qu'on tape une banque). Un RIB faux de 2 chiffres est enregistré (« Paramètres enregistrés ») pendant que le guide répond « Ce n'est pas encore fait » sans nommer le champ ; « DÉJÀ REMPLI : garde ce qui est écrit » même quand le RIB est faux ; relancé quand tout est juste : « Ta fiche est à jour » sans rien montrer |
| 4 | Clients | Geste guidé « Ajouter un client » | 11 | oui | **non, en partie** | Les étapes retenue, timbre, mail, étranger (5, 6, 8, 9) parlent de champs cachés derrière « Plus de détails » que le guide n'ouvre jamais : la bulle est au milieu de l'écran, ne pointe rien et cache la fiche (capture cl2-06) |
| 5 | Catalogue | Geste guidé « Ajouter au catalogue ce que tu vends » | 9 | oui | oui | Le formulaire parle de « compte 707 » (jargon) ; « Suivi en stock » proposé alors que le module Stock est fermé |
| 6 | Devis | Geste guidé « Faire un devis » | 14 | oui | oui | La liste de suggestions des articles passe sous la bulle |
| 7 | Facture | Geste guidé « Faire une facture » | 15 | oui | oui | RAS |
| 8 | Devis (fiche) | Geste guidé « Envoyer un devis ou une facture » | 2 (arrêté à la 1re : prod) | non testé (envoi réel) | **non** | La bulle dit « Clique sur « E-mail » » ; le bouton s'appelle « Envoyer le devis » |
| 9 | Devis (fiche) | Geste guidé « Transformer un devis en facture » | 2 | oui | oui | Toast « Visite mise en pause » apparu alors que la visite continue |
| 10 | Facture | Geste guidé « Émettre une facture » | 3 puis 4 | oui | oui | L'étape « Ta toute première facture ici » s'ajoute en route (3 → 4) |
| 11 | Facture | Geste guidé « Enregistrer un paiement » | 4 | oui | oui | La 1re bulle n'a pas de titre (le texte du corps est en gras à la place du titre) |
| 12 | Facture | Geste guidé « Corriger une facture par un avoir » | 4 | oui | oui | RAS |
| 13 | Facturation récurrente | Geste guidé « Facturer chaque mois sans y penser » | 7 | oui | oui | Une liste déroulante sans option guidée : on doit deviner de cliquer d'abord dans la liste (la bulle passe de « Le client » à « Choisis le client. » et se réduit à une phrase) |
| 14 | Proforma | Geste guidé « Faire une proforma » | 5 (saute de 1 à 3) | oui | oui | La bulle de l'étape 3 couvre la case « Ajouter un article » qu'elle montre ; le module « Proforma, bons et contrats » était fermé et la page s'ouvre quand même (bien) |
| 15 | Catalogue | Geste guidé « Écrire un texte qu'on réutilise » | 4 | oui | oui | RAS |
| 16 | Toutes les pages Vendre (Accueil, Devis, Factures, Relances, Récurrent, Proforma, Clients, Catalogue) | « Visite de la page » via Guide-moi | 3 à 6 chacune | oui | oui | Chaque visite ouvre sur une étape sans cadre puis « Le haut de la page » ; le compteur annonce n et affiche n+1 bulles (la bulle de fin compte) ; les cadres du haut de page débordent de 6 px au-dessus de l'écran |
| 17 | Éditeur d'une pièce | « Visite de la page » | 9 | oui | oui | L'ordre saute (Paiements avant Lignes : l'écran remonte puis redescend) ; le dernier cadre fait 1030 px de haut, commence à −138 px |
| 18 | Fournisseurs | Geste guidé « Ajouter un fournisseur » | 3 | oui | oui | RAS |
| 19 | Achats | Geste guidé « Saisir une facture d'achat » | 7 | **non sans aide** | **non** | Aucune étape ne demande de saisir une ligne : en suivant les bulles à la lettre on arrive à « Enregistrer » et l'appli répond « Saisis au moins une ligne avec un montant » |
| 20 | Achats | Geste guidé « Régler un fournisseur » | 5 | **non** | non | Au clic sur « Régler » la fenêtre de règlement s'ouvre et la visite se met en pause (« Une question s'est ouverte par-dessus : réponds-y d'abord ») sans rien guider dans la fenêtre — c'est là qu'il faudrait de l'aide |
| 21 | Achat (fiche) | Geste guidé « Joindre un justificatif » | 3 puis 4 | oui (par un autre bouton) | **non** | Elle demande de cliquer « Justificatif » (icône œil, en haut) : ce bouton n'ouvre rien tant qu'il n'y a pas de fichier ; la visite attend pour toujours. Les vrais boutons sont « Joindre » (frise) et « Joindre la pièce » (bandeau). Une fois joint par là, la visite repart toute seule (bien) |
| 22 | Achats, Fournisseurs, Achat | « Visite de la page » | 6, 4, 6 | oui | oui | RAS |
| 23 | Stock | Geste guidé « Faire l'inventaire » | 3 puis 4 | oui | oui | RAS (le compteur passe de 3 à 4 en route) |
| 24 | Stock | Geste guidé « Noter une casse ou de la matière utilisée » | 4 | oui | oui | RAS |
| 25 | Garanties | Geste guidé « Voir les garanties qui se terminent » | 2 | non testé à fond (attend un choix d'horizon, aucun bouton Suivant) | oui | La bulle n'a pas de cadre |
| 26 | Immobilisations | Geste guidé « Créer la fiche d'un bien » | 3 | oui | oui | L'étape « Sa fiche » n'oblige pas à remplir : on arrive à Enregistrer avec « Donne un nom à ce bien » ; la bulle d'étape 3 recouvre une partie du formulaire |
| 27 | Stock, Garanties, Immobilisations | « Visite de la page » | 3, 3, 2 | oui | oui | RAS |
| 28 | Trésorerie | Geste guidé « Ajouter un compte bancaire » | 3 | oui | oui | RAS |
| 29 | Trésorerie | Geste guidé « Noter une entrée ou une sortie d'argent » | 4 | oui | oui | RAS |
| 30 | Trésorerie | Geste guidé « Rapprocher mon relevé bancaire » | 2 | oui | oui | Joli : « On s'est perdus de vue — M'y ramener » quand on pointe autre chose |
| 31 | Trésorerie, Marges, Statistiques | « Visite de la page » | 5, 3, 7 | oui | oui | RAS |
| 32 | Marges | Geste guidé « Suivre ce que rapporte un chantier » | 4 | oui | oui | RAS |
| 33 | Statistiques, Marges | Gestes « Lire mes statistiques », « Savoir à partir de quand je gagne de l'argent » | 3, 2 | non testés (attendent un choix, pas de bouton Suivant) | ? | Bulle sans cadre au 1er pas |
| 34 | Paie | Geste guidé « Déclarer un salarié » | 4 | oui | oui | Le bouton est « Embaucher » alors que la bulle dit « Créer mon premier salarié » ; un brut de 10 DT est accepté sans avertissement fort (une phrase dit « Le SMIG n'est pas réglé dans SkanFact : vérifie » — À VÉRIFIER) |
| 35 | Paie | Geste guidé « Noter un congé ou une absence » | 4 | **non** (boucle) | **non** | Elle dit « Clique sur « + Congé ou absence » » : ce bouton n'existe pas (c'est « Une absence prévue » dans l'onglet Aujourd'hui) ; « M'y ramener » dépose sur un onglet où il n'y est pas non plus, et ça recommence : on ne peut que « Passer cette étape » |
| 36 | Paie | Gestes « Accorder une avance » et « Établir les bulletins du mois » | 4, 2 | **non** | **non** | Même boucle : « Clique sur + Avance » sur l'onglet Le mois / L'équipe, sans bouton ; la bulle est au milieu de l'écran, sans cadre |
| 37 | Paie | Geste guidé « Pointer à la main » | 5 | en partie (la dernière étape attend un clic sur une case) | oui | Démarre sur « On s'est perdus de vue » : à chaque lancement il faut cliquer « M'y ramener » |
| 38 | Fiche salarié | Geste guidé « Établir une attestation de travail » | 5 | oui | oui | Fin : « Lis ce que la fenêtre te dit, puis ferme-la » (bien) |
| 39 | Comptabilité | Geste guidé « Lire ma TVA du mois » | 2 | oui | oui | RAS |
| 40 | Comptabilité > Cabinet | Geste guidé « Confier mon dossier à mon comptable » | 5 | non testé jusqu'au bout (aucun cabinet : « il faudrait une boîte e-mail / un code de cabinet ») | oui | La bulle d'étape 1 recouvre 4 % de son champ |
| 41 | Comptabilité > Cabinet | Geste guidé « Répondre aux questions de mon comptable » | 1 | oui (il n'y a rien à répondre) | **non** | Elle montre le champ « code du cabinet » alors qu'elle parle d'une liste de questions qui n'existe pas encore |
| 42 | Paramètres | Gestes « Choisir ce qui s'affiche dans le menu », « Régler l'envoi de mes mails » | 1 puis 3 | oui | oui | RAS |
| 43 | Paramètres | Geste guidé « Ta facture à ton image » | 5 | en partie (le choix de couleur et le logo ne peuvent pas être joués par un robot) | oui | RAS |
| 44 | Paramètres | « Visite de la page » | 9 chapitres, 11 bulles | oui | **en partie** | Le compteur dit « chapitre 1 sur 9 », puis « 2 sur 8 », « 3 sur 6 »… ; l'onglet Envois s'ouvre avec la bulle titrée « Identité de l'entreprise » (mauvais titre) et le texte « Envoyer au comptable » ; la bulle cache le bas de la page |
| 45 | Comptabilité, Paie, Tous les modules, Aide | « Visite de la page » | 2, 4, 3, 3 | oui | oui | Comptabilité : seulement 2 bulles pour une page à 7 onglets (Ventes, Achats, TVA, Écritures, Calendrier, Clôtures, Cabinet) |
| 46 | Fiche salarié | « Visite de la page » | 2 | oui | oui | Courte : ne dit rien des onglets Bulletins / Congés / Avances / Documents |
| 47 | Caisse | « Visite de la page » | 3 | oui | **non** | Décrit « scanner, encaisser, rendre la monnaie » alors que la page dit « Caisse arrive bientôt » ; le bandeau dit « La page marche normalement » |
| 48 | Paramètres > Aide et dépannage | Geste « Signaler un problème ou proposer une idée » | 4 | oui | oui | Visite d'information : elle n'envoie rien. J'ai écrit UN message « [ESSAI] » au support par « Écrire au support » : parcours parfait (S-0007, la conversation reste dans l'appli) |
| 49 | Téléphone (iPhone 13) | « Visite de la page » (Factures) | 4 | oui | **en partie** | Bulle de 574 px sur 664 : à l'étape « Le haut de la page » elle recouvre 98 % de ce qu'elle montre ; le texte parle de « à droite » comme sur ordinateur ; le menu « Guide-moi » passe sous la barre du bas |
| 50 | Toute l'appli | Les « i » d'aide (Paramètres, Catalogue) | ~19 sur Paramètres | oui | oui | Bulle claire : titre, explication, « À VÉRIFIER », lien vers l'article. Le « i » mesure 12 px : petit |
| 51 | Aide | 32 articles, recherche | — | oui | oui | La recherche trouve : bon de livraison, congé, relance, FEC, TVA, retenue à la source, chèque, acompte, mot de passe. Ne trouve pas : « démission » (aucun résultat), « rembourser » (renvoie vers la marge, pas vers l'avoir), « imprimer » (renvoie vers la caisse qui n'existe pas) |
| 52 | Recherche Ctrl K | pages, gestes, articles | — | oui | oui | Très bonne : « logo », « banque », « fournisseur », « salarié » mènent au bon endroit ; « démission » : « Rien ne s'appelle démission » (honnête) |

## Fil de l'eau

### 1. Arrivée
- Page de connexion : claire, jolie, « Besoin d'aide ? » en haut à droite. Connexion directe, sans code.
- Après connexion, écran « Bienvenue dans SkanFact » avec trois cartes : *Découvrir avec une entreprise d'essai* (recommandé, « visite guidée de 12 minutes »), *Commencer avec mon entreprise*, *Tenir les dossiers de mes clients* (cabinet). Très lisible. Mehdi prend la première.

### 2. Découvrir avec un exemple (visite guidée de 12 chapitres)
- Clic sur « Commencer la découverte » : écran « On prépare l'exemple… » (≈ 30 s), puis « L'exemple est prêt » avec le bouton « Commencer la visite ». Texte annoncé « visite de 12 minutes ».
- Chapitres : 1 Bienvenue (5), 2 L'accueil (3), 3 Vendre (11), 4 Clients et catalogue (3), 5 Acheter (4), 6 L'argent (3), 7 Le personnel (2), 8 Stock et biens (2), 9 Piloter (2), 10 Ton comptable (4), 11 Réglages et sécurité (3), 12 Pour la suite (3), puis écran « Tu as fait le tour ! » avec « Passer à ma vraie entreprise ».
- La visite change de page toute seule, éclaire la bonne zone, flèche vers la cible. Le vocabulaire est simple, bien écrit. Fin très bien faite (propose « L'accueil » ou « Faire un devis » comme suites).
- **Gênant** : à l'étape « Ce qui arrive » (Trésorerie), le cadre éclairé commence sous l'en-tête de page : on lit le titre « Trésorerie » et les boutons « Guide-moi / + Compte / Relancer 65 factures » écrasés par-dessus la rangée de filtres (30/60/90 jours). Capture c2-18.
- **Détail** : au chapitre 3 le compteur passe de « 8 / 11 » à « 10 / 11 » : une étape (9/11) disparaît sans explication (la cible n'existe pas dans l'exemple ?).
- **Détail** : « Sur chaque écran, un seul bouton est vert » — sur l'accueil, trois sont verts (Créer, Voir les relances, Guide-moi).
- **Détail** : les bulles de Fournisseurs et Comptabilité se posent en haut à gauche et masquent le titre de la page (on ne voit plus « Fournisseurs »).
- **À garder** : la barre de progression en 12 segments, « Précédent / Suivant », les raccourcis « ← → / Échap », le lien « Passer au chapitre suivant ».

### 3. Création de l'entreprise (Gharbi Distribution SARL, commerce, TVA au réel)
- Assistant en 3 écrans (« Ton entreprise », « Ton activité 1/3, 2/3, 3/3 ») : clair, aperçu de facture à droite. **Détail** : « Ton entreprise · 2 sur 2 » alors que la barre du haut montre 3 étapes.
- Écran « De quoi as-tu besoin ? » : **Caisse = « À venir »** (n'existe pas encore, il le dit). J'ai décoché Achats, Stock et Trésorerie pour tout ajouter un par un ensuite.
- Menu de départ : Accueil, Factures, Devis, Clients, Relances ; Vendre, Articles et stock, Argent. « Essai : 30 jours ».
- Page « Me guider » (boussole en bas à gauche) : très riche — 48 gestes guidés rangés par thème, 32 visites de page, « Tes réussites » (9). **Détails** : « 0 / 32 page découverte » (grammaire) ; « 2 / 48 gestes guidés réussis » alors que je n'en ai fait aucun ; « Compléter ma fiche société » proposé alors que la réussite « Fiche société complète » est déjà cochée ; des guides sont proposés pour des modules fermés (Achats, Personnel, Stock) et « La caisse » a sa visite de page alors qu'elle est « à venir ».
- Un guide dont le prérequis manque l'écrit clairement (« Pas encore : il te faut d'abord un salarié… » + « D'abord : déclarer un salarié ») : excellent.

### 4. Constats hors guides (au fil de l'eau)
- **Gênant** : menu Acheter > « Commandes fournisseurs » → l'adresse devient `#/commandes` mais l'écran affiché reste l'accueil (« Bonjour Mehdi ») : la page ne s'ouvre pas. Rechargé : pareil. Aucune erreur dans la console.
- **Détail** : l'accueil dit « Tes premiers pas sont faits » alors qu'il reste 3 étapes (Protège ton compte, facture à ton image, Inviter) ; la phrase d'en dessous dit « Restent ces gestes, quand tu veux ».
- **Détail** : l'ordre des modules du menu « Au quotidien » change quand j'ajoute un module (Relances, puis Clients, puis Devis sortent de la liste).
- **Bien** : la page « Tous les modules » explique que retirer un module ne supprime rien et qu'un module masqué revient dès qu'on y enregistre quelque chose (« Salariés et paie revient dans ton menu : tu viens d'y enregistrer quelque chose ») : très rassurant.
- **Bien** : les guides dont le prérequis manque sont grisés avec « Pas encore : … » et « D'abord : … » : le débutant sait quoi faire avant.
- **Un guide lancé crée de vraies données** : « Déclarer un salarié » a créé un salarié à 10 DT quand j'ai suivi les bulles à la lettre ; aucune étape ne prévient que ce n'est pas un exercice (sur la prod, c'est ton vrai compte).


### 5. Ce que je n'ai pas pu jouer
- « Relancer un client » (aucune facture en retard : « Pas encore »), « Clôturer un mois » (« Pas encore »), « Entrer des numéros de série » (« Pas encore »), « Passer de l'argent d'un compte à l'autre » (demande deux comptes), « Préparer la déclaration CNSS » et « Établir les bulletins » (demandent un mois de paie : la visite se coince au premier pas, voir ligne 36).
- Les visites de page de la fiche client, de la fiche fournisseur, de la fiche article, de la fiche bien, de l'affaire, du contrat : non jouées (le robot n'a pas réussi à ouvrir la fiche ; à refaire).
- « Inviter mon comptable » : j'ai lu l'écran, pas envoyé (« non testé : il faudrait une boîte e-mail »). Même chose pour « Envoyer un devis ».
- Thème sombre : non regardé en détail.

## Idées (au fil de l'eau)

- **Me guider / Accueil « Tes premiers pas »** : mettre vraiment un bouton « Me guider » à côté de chaque étape (la visite le promet) ; pour moi, débutant, ça supprime le détour par la boussole en bas à gauche.
- **Ajouter un client (guide)** : ouvrir « Plus de détails » avant d'en parler. Je verrais le champ dont on me parle.
- **Tous les modules** : les modules non cochés sont grisés comme s'ils étaient désactivés ; un petit bouton « Ajouter au menu » visible lèverait le doute.
- **Me guider** : masquer ou marquer « module fermé : l'ouvrir ? » les guides d'un module que je n'ai pas activé (Paie, Stock…), et la visite de « La caisse » tant que la caisse n'existe pas.
- **Guide « Saisir une facture d'achat »** : une étape « Écris une ligne » avant « Enregistrer ».
- **Guide « Joindre un justificatif »** : montrer le bouton « Joindre » et non l'œil.
- **Guide « Régler un fournisseur »** : continuer dans la fenêtre au lieu de se mettre en pause.
- **Liste des tableaux** (Factures) : agréable, claire, raccourcis clavier visibles en pied de page ; garder.
- **Formulaire de ligne d'achat** : colonnes « Destination » et « Déduct. » sont du jargon pour un débutant : mettre « Pour quoi ? (charge / stock / matériel) » et « TVA récupérable ».
- **Paie / guides** : quand un guide démarre, qu'il ouvre lui-même le bon onglet (Aujourd'hui > Congés et absences) ; sinon une bulle qui dit « Clique sur + Congé ou absence » devant un écran sans ce bouton fait croire que c'est moi qui me trompe.
- **Page Paie** : l'écran est très beau (onglets, bandeau des mois, cartes « Une absence prévue / Une avance / Un document / Un départ ») ; garder.
- **Fiche salarié** : « L'arrivée de Karim » avec cases à cocher et à vérifier est parfait pour un débutant ; garder.
- **Guides** : mettre en tête de « Me guider » un seul gros bouton « Continuer : prochain guide conseillé » pour l'utilisateur qui ne sait pas par où commencer.
- **Menu « Au quotidien »** : quand j'ajoute un module, un autre élément disparaît de la liste (Relances, puis Clients, puis Devis). Je perds mes repères ; un bandeau « Clients est passé dans Vendre » ou un menu qui ne bouge pas serait plus rassurant.
- **Support / Aide** : « Tes demandes au support » (fil de discussion, numéro S-0007, e-mail qui prévient) est le meilleur écran que j'aie croisé pour un débutant : garder.
- **Page « Mon comptable »** : trois cartes claires + « Ce que ton comptable peut faire / ne fait jamais » : à montrer en démonstration.
- **Page Abonnement** : beaux tarifs, 30 jours d'essai ; l'offre Essentiel promet « Une caisse au comptoir » alors que la caisse « arrive bientôt » (à corriger ou à dater).
- **Rechercher dans l'Aide** : ajouter des mots de commerçant (« rembourser un client » → avoir, « démission » / « départ » → fin de contrat, « imprimer » → PDF / impression).
- **Visites de page** : donner un titre précis à chaque onglet (Paramètres > Envois s'appelle « Identité de l'entreprise » dans la bulle).
- **Téléphone** : une bulle de visite ne devrait jamais dépasser la moitié de l'écran ni recouvrir ce qu'elle montre ; adapter les phrases (« à droite » n'a pas de sens).
- **Sensation générale** : l'appli est belle, calme, cohérente (même vocabulaire, mêmes cartes, mêmes boutons) ; la DA verte/sarcelle plaît. Les écrans longs (Paramètres, fiche salarié) sont denses mais bien rangés par onglets.
