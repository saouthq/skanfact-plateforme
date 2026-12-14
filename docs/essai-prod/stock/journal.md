# Journal de Hatem (mission « Stock »), production, 14/12/2026

*Format : où / ce que j'ai fait / ce que j'ai vu / ce que j'attendais / gravité.*

## 1. Connexion et accueil
- **Connexion** (page d'accueil `app.skanfact.tn`) : e-mail + mot de passe, 1 clic « Se connecter ». Connexion directe, sans code. Environ 4 s jusqu'à l'écran suivant.
- **Écran d'accueil après connexion** : trois cartes (« Découvrir avec une entreprise d'essai » recommandé / « Commencer avec mon entreprise » / « Tenir les dossiers de mes clients »). Clair, joli, le haut de page montre 3 étapes (Ton compte / Ton entreprise / Ton activité). *À garder : très lisible.*

## 2. Création de la première entreprise (Ben Salah Négoce SARL)
- **« Créer mon entreprise »** (3 écrans : entreprise / coordonnées / activité+TVA+modules) : très guidé, 7 clics et une dizaine de champs, environ 3 minutes. L'aperçu « le haut de ta facture » qui se dessine pendant la saisie donne envie. *À garder pour la démo.*
- **Écran « Ton catalogue de départ »** : après un clic sur « Commerce et vente de produits », la proposition (3 articles : Produit, Livraison, Installation) apparaît **sous la ligne de flottaison** sans qu'on te le dise ; il faut défiler. Détail. J'ai décoché « Ajouter ces 3 articles » ; l'aperçu de facture de l'écran suivant montre pourtant « Livraison » (exemple, mais déroutant). Détail.
- **Écran « De quoi as-tu besoin ? »** : la **Caisse est marquée « À venir »** (« Vendre au comptoir… »). Donc pas de vente au comptoir avec ticket : à noter pour ma mission (ventes au comptoir). Le menu d'aperçu à droite se met à jour en direct quand je coche « Proforma/bons » et « Salariés et paie » : très bien. J'ai activé Proforma, Salariés et paie ; laissé Immobilisations éteint.
- Le choix « Une société » demande Registre de commerce et capital : bien.
- Après « Ouvrir mon entreprise » : accueil avec « Tes premiers pas » (3 sur 10 faits). Beau et clair. Le menu a 5 entrées au quotidien + « Tout le reste » avec des menus déroulants (Vendre, Acheter, Articles et stock, Personnel, Argent, Piloter).

## 3. Import du catalogue (105 articles, fichier Excel que j'ai fabriqué)
Colonnes : Réf., Désignation, Famille, Unité, Prix achat HT, Prix vente HT, TVA, Stock initial, Seuil d'alerte, Code barres.
- **Où** : Catalogue > « Importer… » > « Ouvrir un fichier Excel ou CSV… » (le fichier .xlsx est accepté). 3 clics + choix du fichier, ~3 s.
- **Vu** : aperçu avec « 105 nouveaux articles », colonnes reconnues toutes seules (Désignation, Unité, Coût de revient, Prix unitaire HT, TVA, Stock de départ), les colonnes inconnues sont proposées en « — Ignorer — ». Import en 1 clic, bouton « Annuler » pendant quelques secondes : *très bien*.
- **Gênant** : **pas de colonne « Famille/Catégorie »** ni « Seuil d'alerte » dans les choix de l'import : je perds ma classification en 6 familles et mes seuils de réapprovisionnement. À confirmer plus bas s'il existe des catégories dans l'application.
- **Gênant** : deux colonnes (Réf. et Code barres) se sont toutes deux proposées « Code-barres ou référence » ; une seule peut vivre, aucun avertissement vu.
- **Gênant** : les articles dont le stock initial est **0** deviennent « non suivis en stock » (« dont 102 suivis en stock » sur 105, stock affiché « — »). Un article à 0 en stock reste un article suivi.
- **Bien** : les marges et le coût moyen sont calculés tout de suite (marge moyenne 20,8 %).

## 4. Dépôts, transfert, fournisseurs, première facture d'achat
- **Stock > « Dépôts… »** : fenêtre simple, on renomme le dépôt principal et on ajoute des dépôts avec « + Dépôt » ; « Enregistrer ». 3 dépôts en 4 clics. Le texte dit « Tant qu'il n'y en a qu'un, SkanFact n'en parle pas » : malin. Le stock importé est tombé dans le premier dépôt. Après création, le bouton « Transférer… » apparaît en haut.
- **Transférer** : la fenêtre ne traite **qu'un seul article à la fois** (article, de, vers, quantité, date, note). Pour approvisionner un magasin avec 15 références, 15 fois la fenêtre. **Gênant** pour un négociant : il faudrait une liste de lignes / un « bon de transfert » imprimable. De plus la fenêtre n'affiche pas le stock disponible dans le dépôt de départ. Le message de confirmation dit « Transféré : 20 de Entrepôt Sfax Centre vers Magasin Route de Tunis » : il manque le nom de l'article et l'unité, et on lit « de Entrepôt » (élision). Détail.
- **État du stock** : un filtre « Tous les dépôts » ajoute une colonne par dépôt + « Tous dépôts » : clair. Pluriel faux repéré : « 50 panneaus » (panneaux). Détail.
- **Fournisseurs > Importer** (6 fournisseurs depuis un .xlsx) : colonnes reconnues (nom, matricule, adresse, ville, téléphone, délai de paiement). Très rapide (5 clics). Le champ « Catégorie » du fichier est ignoré.
- **Achats > Nouvelle facture d'achat** : choix « Lire une e-facture / Lire avec l'IA / Saisir à la main / Confier au cabinet ». En « Saisir à la main » : fournisseur (recherche), numéro, date, échéance calculée toute seule d'après la fiche fournisseur (60 jours), dépôt de destination, lignes ajoutées depuis le catalogue avec le coût d'achat proposé, « en stock : 73 → 113 » avant même d'enregistrer. Colonne « Destination » (Charge / Stock / Immobilisation) et « Déduct. » (TVA déductible). Panneau « Avant d'enregistrer » avec coches. Justificatif PDF joint par « Joindre ». Brouillon sauvegardé à chaque frappe. **Enregistré en 1 clic, ~3 s.** Page de la pièce avec frise Reçue → Saisie → Justificatif → Réglée. *Excellent, à garder en démo.*
- **Réception** : il n'y a pas de « bon de réception » séparé dans ce parcours : la facture d'achat fait entrer le stock directement (« entré en stock : + 40 »). À comparer avec une commande fournisseur (voir plus bas).
- Une case « Déduct. » de la 3e ligne était décochée sans que je l'aie touchée (peut-être un effet de ma saisie automatisée : à NE PAS retenir sans confirmation).
