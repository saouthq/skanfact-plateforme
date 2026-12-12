# Essai C, jour 1 : Walid installe, Si Mokhtar essaie au téléphone

*Quincaillerie Ennour SARL (inventée), Sfax. Joué sur `dev.skanfact.tn`, à l'écran (Playwright), ordinateur 1440×900 pour Walid, iPhone 13 pour Si Mokhtar. Durée réelle : environ 1 h 20.*

## Ce qui a été fait, dans l'ordre

| Quoi | Temps | Résultat |
|---|---|---|
| Walid : compte (nom, e-mail, mot de passe), code reçu par e-mail | 4 min (dont 3 d'attente : voir défaut 1) | compte vérifié |
| Création de l'entreprise : nom, matricule inventé, ville, adresse, société SARL, activité « Commerce », TVA réel, menu | 3 min | entreprise ouverte |
| Connexion par application d'authentification (clé affichée, codes calculés à la main, 10 codes de secours) | 2 min | actif |
| Trois dépôts (Magasin, Entrepôt route de Gabès, Dépôt Sakiet Ezzit) | 1 min | **simple, bien** |
| Fichier Excel « ancien logiciel » fabriqué : 1 545 lignes d'articles (45 doublons, codes vides, prix « 12,500 » en texte, « 4,020 DT », TVA « 19 », « 19% », « 0,19 », familles mal écrites, stock « -2 », dépôts écrits de 5 façons) + 190 clients | — | |
| Import des articles | **~25 min** (3 essais) | 1 464 articles entrés (10 s pour l'import lui-même) |
| Listes de prix « Revendeurs » (−15 %) et « Artisans » (−7 %) | 6 min | en vigueur |
| Import des clients (collé, car le fichier a deux onglets) | 8 min | 164 clients |
| Fiche d'une société de BTP : retenue 1,5 %, délai 60 j, plafond de crédit 20 000, catégorie « Revendeur » | 3 min | liste « Revendeurs » reconnue sur la fiche |
| Walid invite son père (administrateur) | 1 min | e-mail arrivé |
| Si Mokhtar, au téléphone : lien d'invitation, compte, code, vente « client de passage » d'un robinet, émission, essai de paiement par chèque | 6 min | facture FAC-2026-001 émise, **paiement non enregistré** (pas de caisse créée) |

## Les dix premières minutes (Walid, qui ne connaît pas le logiciel)

- **Ce qu'on comprend tout de suite** : la page d'accueil dit « Ta gestion, juste au millime » et montre une vraie facture. Deux boutons clairs, « entreprise » et « comptable ». Trois étapes annoncées avant de commencer, et c'est exact. Le dessin de la facture qui se remplit pendant qu'on tape la raison sociale donne confiance.
- **Ce qui donne envie** : l'entreprise est ouverte en 3 minutes sans carte bancaire, avec un panneau « Tes premiers pas » où chaque ligne propose « Ta liste est dans un tableur ? Importe-la d'un coup ». C'est exactement la question de Walid.
- **Où l'on hésite** : à « Ton activité », la liste des métiers n'a ni grossiste, ni quincaillerie, ni sanitaire. Walid prend « Commerce et vente de produits », qui propose « Produit, Livraison, Installation / mise en service » (à 80 DT). Il décoche les articles d'exemple. Un grossiste se sent « pas pour moi » ici.
- **Ce qui est inattendu** : l'adresse « Stock » du menu ne parle de dépôts qu'au bouton « Dépôts… » en haut à droite, discret ; Walid l'a trouvé, un client pressé le chercherait.
- **Verdict des dix minutes** : Walid continue. Si Mokhtar, lui, n'aurait pas lu l'écran d'accueil.

## Les défauts

Gravité : **bloquant** / **gênant** / **détail**.

### Entrée et compte
1. *Écran « Vérifie ton e-mail »* : le premier code n'est pas arrivé (la boîte de lecture reçoit sur une autre adresse que celle donnée). « La corriger » a fonctionné du premier coup et renvoie un code : **bonne surprise**. (Contournement de l'essai, pas un défaut du produit.)
2. *Activité* : aucun métier de gros ni de quincaillerie ; le catalogue d'exemple n'a pas de sens pour eux. **détail**
3. *Accueil de Si Mokhtar (invité administrateur)* : il reçoit l'écran « Prends ta gestion en main, découverte de 12 minutes, 10 étapes » comme un débutant, avec « Ton premier client : à faire » alors que 164 clients existent déjà (c'est coché, mais « Ton premier achat À faire maintenant » domine). Pour quelqu'un qui rejoint une entreprise déjà tenue, c'est du bruit. **détail**

### Import des articles (le gros morceau de la journée)
4. *Catalogue › Importer*, première ligne du fichier = « EXPORT GESTCOM 2019 - … - le 08/12/2026 » (la ligne de titre de l'ancien logiciel, très courante) : tout le fichier est lu comme **une seule colonne**. Rien ne dit « ignorer les N premières lignes ». Contournement : Walid efface les deux premières lignes à la main dans la case de texte. **gênant**
5. *Même écran, rapprochement des colonnes* : il se fait **par la position, pas par le titre**. Après avoir coché « La première ligne donne les titres », « Réf. » reste « Désignation » et **« P.A HT » (prix d'achat) devient « Prix unitaire HT » (prix de vente)**. Walid a dû régler les douze menus à la main. Si on ne regarde pas, tout le catalogue se vend au prix d'achat. **gênant (risque de prix faux)**
6. *Prix multiples* : l'ancien logiciel a quatre prix (passant, artisan, revendeur, achat). L'import n'accepte qu'**un** prix de vente. Les prix artisan et revendeur négociés article par article sont perdus ; Walid les remplace par « −15 % / −7 % sur tout le catalogue », ce qui n'est **pas** ce que Si Mokhtar pratique. **gênant**
7. *Dépôt* : la colonne « Dépôt » du fichier (Magasin / Entrepôt Gabès / Sakiet) n'est pas importable : **tout le stock entre dans le premier dépôt** (vérifié sur la facture : « Dépôt : Magasin », en stock 5 pour un article du fichier censé être à l'entrepôt). Il faudra tout répartir à la main par transferts. **gênant**
8. *Stock négatif* (« -2 » : courant chez un commerçant qui vend avant de réceptionner) : **137 lignes refusées** avec le message « un stock de départ négatif n'existe pas ». Le message est clair, mais on ne peut pas corriger dans l'écran : il faut modifier Excel, recharger, et **refaire tous les réglages de colonnes** (ils se remettent à zéro au rechargement). **gênant**
9. *Doublons* : 82 lignes écartées comme doublons (45 vrais doublons du fichier, plus 37 articles de codes différents mais de même désignation, qui sont probablement de vrais articles distincts). Le texte dit « même **prestation** que la ligne … » : le mot est faux pour de la marchandise. Je ne peux pas affirmer que SkanFact a tort pour les 37 (À VÉRIFIER : sur quoi repose le « même article »). **gênant / détail**
10. *Résultat* : 1 464 articles dont 955 suivis en stock, valeur du stock calculée tout de suite (5,06 millions de DT) : **c'est impressionnant et c'est rapide** (10 s). Prix « 18,199 DT », TVA « 0,19 » et « 19% », unités mal écrites, tout est lu correctement ; les familles mal écrites ne sont pas importées du tout (pas de colonne « famille » ni de catégorie). **gênant** pour la recherche d'un client qui vend par famille.
11. Unités : « ml », « kg » restent telles quelles sur des articles qui n'en ont pas (c'est mon fichier qui est faux, pas SkanFact). Rien à signaler.

### Import des clients
12. *Clients › Importer* ne lit que le **premier onglet** du fichier Excel : il propose « 1 503 nouveaux clients » (ce sont les articles). Walid doit copier l'onglet client et le coller. **gênant**
13. Seuls huit champs existent à l'import (nom, contact, matricule, téléphone, e-mail, adresse, ville, notes). **Type de client, plafond de crédit, remise habituelle et solde dû ne se reprennent pas.** Conséquence directe : « Te doivent : 0 » pour tous ; les listes de prix par catégorie ne touchent **personne** tant qu'on n'a pas ouvert chaque fiche pour écrire « Revendeur » (ou « Artisan »). Pour Si Mokhtar, **le carnet de crédit (qui me doit quoi) ne peut pas être repris** : il faudra saisir 190 soldes d'ouverture. **gênant, proche de bloquant pour le but de l'essai**
14. Les clients « doublons » (26) sont repérés par le nom seul : deux « Taoufik Masmoudi » de villes différentes seraient fusionnés. À VÉRIFIER avec des données réelles.
15. Ville : « Sfax » est collée à la fin de l'adresse, le champ « Ville » reste vide sur la fiche. **détail**

### Listes de prix
16. *Nouvelle liste*, bouton « Remplir » avec une remise : la liste prend les **1 463 articles** et l'écran devient très lourd (chaque ligne a une liste déroulante de 1 464 articles). Enregistrer : **10 secondes**. Si Mokhtar attend un prix par client, pas −15 % partout. **gênant**
17. La fiche du client affiche bien « catégorie Revendeur : la liste "Revendeurs" remplace les prix du catalogue » : **c'est clair et rassurant**.

### Fiche client et conditions
18. Retenue à la source : liste 0,5 / 1 / 1,5 / 2,5 / 3 / 5 / 10 / 15 / 20 / 25 %. Quel taux pour une société de BTP, une administration ? À VÉRIFIER (je n'ai pas tranché ; je mets 1,5 % pour l'essai). L'écran ne guide pas : pas de « marché public / BTP ». **détail**

### Téléphone, vente au comptoir
19. *Facture, « Client de passage »* : très bien, une facture sans fiche pour un particulier, avec la phrase sur le matricule. Mais **l'écran d'avertissement « La facture imprime "paiement par virement" sans RIB »** coupe l'émission : il faut taper « Émettre quand même » **à chaque vente** tant qu'il n'y a pas de RIB. Au comptoir, c'est un blocage de plus. **gênant**
20. *Après l'émission, le paiement est une étape à part* : « Enregistrer un paiement » puis choisir Chèque / Espèces / Traite… puis **« Aucun compte de trésorerie : ce paiement ne sera rattaché à aucun compte »** (il faut créer une caisse ou un compte bancaire). Pour une vente payée tout de suite, ça fait 3 écrans après l'émission. Je n'ai pas encore pu encaisser. **gênant**
21. *Timbre fiscal de 1,000 DT* ajouté à une facture de passage payée comptant : À VÉRIFIER (règle du timbre sur les ventes au détail).
22. L'ajout d'une ligne ouvre directement une liste de 1 464 articles : sans mémoire de « ce que je vends le plus » ni recherche visible sur mobile, c'est long. (À confirmer en jour 2 avec la recherche.) **détail**

## L'ergonomie

- **Clics pour une vente au comptoir sur le téléphone**, de l'accueil à « émise » : `+` → Facture → Client de passage → Ajouter une ligne → choisir l'article → Valider → Émettre → « Émettre quand même » = **8 gestes**, environ 40 secondes à la main sans chercher l'article. Si Mokhtar ne trouve pas encore ça trop long, mais l'encaissement vient en plus (3 gestes). Limite de la minute : atteinte si l'article se cherche.
- Le menu « Tout le reste » (Vendre, Acheter, Articles et stock, Argent, Piloter) cache les pages derrière des cases qui s'ouvrent au clic : **les listes de prix sont à 2 clics, introuvables si on ne sait pas qu'elles sont sous « Articles et stock »**.
- Les petits « i » partout expliquent bien les mots (retenue, encours) : **bon**.
- Mot incompris : « timbre », « encours », « effet » (« Échéance de l'effet », pour un chèque, déroute).

## L'envie

- **À garder, à montrer** : l'import (10 secondes pour 1 464 articles, valeur du stock tout de suite), la phrase claire de chaque ligne refusée, « catégorie Revendeur → la liste remplace les prix », la vue stock par dépôt, l'ouverture en 3 minutes sans carte.
- **Ce qui ferait lâcher Si Mokhtar** dès aujourd'hui : « mon carnet de crédit ne passe pas » (n° 13), « mes quatre prix ne passent pas » (n° 6), « mes trois dépôts sont vides sauf un » (n° 7).
- Walid, lui, dirait : « ça marche, mais je passe ma soirée à corriger Excel au lieu de le donner tel quel ».

## À faire demain

Jour 2 : encaisser (créer caisse et compte bancaire), novembre au comptoir, crédit, remises, chèques post-datés, traites, bons de livraison, client sans matricule, retenue à la source.
