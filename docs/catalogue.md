# Le catalogue : ce que l'entreprise vend

Un article (ou une prestation) se décrit une fois : son nom, son prix, sa TVA, son unité, et s'il y a lieu son coût, son stock, sa famille,
sa photo. Les devis, les factures et la caisse le reprennent. La page vit dans `modules/socle/ecrans/entreprise/catalogue.js` et
`modules/socle/styles/catalogue.css`, chargés à la première ouverture, et d'avance en
arrière-plan pour se lire sans réseau (`docs/hors-ligne.md`, H17) ; la fiche d'un article (`catalogForm`) reste dans
`modules/socle/ecrans/entreprise/app-1.js`, parce qu'on l'ouvre aussi depuis une facture, un achat, le stock et la caisse.

## La page (1.390.468)

Avant, la page montrait sept colonnes de texte à l'ordinateur et une carte par article au téléphone (6 600 points pour vingt-cinq articles). Un
article ne se reconnaissait qu'à son nom, le prix qu'on annonce au client n'y était pas, et « Sans prix » se comptait sans se montrer. Elle
prend maintenant la forme de la liste des Clients et des Fournisseurs (`web/public/plateforme/liste.css`).

**Un article se reconnaît d'un coup d'œil.** Sa photo, sinon ses initiales sur la couleur de sa famille : la même pastille que sa tuile à la
caisse. Dessous, sa famille, sa référence et sa description, sur une ligne.

**Le prix d'abord est celui qu'on annonce** : TVA comprise chez qui tient une caisse (le module, la même réponse pour toute l'équipe), hors
taxes ailleurs ; l'autre est juste dessous, avec le taux. Le prix TVA comprise est celui que la caisse vend (`C.prixAuComptoir`, hors promotion) ; un produit fabriqué compte la FODEC, comme
sa facture. Une entreprise qui ne facture pas de TVA n'a qu'un prix.

**Le coût** est celui de `C.coutDeLArticle` : le coût moyen du stock, sinon celui de la fiche. La marge est le prix hors taxes moins ce coût ;
un article vendu au prix de son coût ou dessous dit « à perte ». Qui ne voit pas les coûts n'a ni l'un ni l'autre, ni la valeur du stock.

**Ce qui demande un geste se montre d'un clic**, et ne se dit que s'il y en a : « Sans prix », « À perte », « À recommander » (la liste des
alertes du Stock, `C.stockAlerts`), « Exemples » (les fiches proposées au démarrage), « Archivés ». Le nombre et la liste sortent de la même
fonction (`passe`).

**Les familles** sont celles de la caisse. Une pastille par famille, avec son nombre, dès qu'il y en a deux.

**Une colonne qui n'a rien à dire ne se montre pas** : ni coût ni marge quand aucun article n'a de coût, pas de stock quand rien ne se suit.

**Le pied porte sur toute la sélection**, jamais sur la page affichée : combien d'articles, combien suivis en stock, la marge en moyenne et ce
que vaut ce stock.

**Chercher ne relit pas le dossier** : la page lit ses articles une fois (`lireTout`), puis cherche, trie et choisit dans ce qu'elle a lu ; une
fiche enregistrée ou la page redessinée la font relire. Dans un lot, `C.stockOf` ne calcule un article qu'une fois, pour sa ligne, son coût
et les alertes : les pages Stock et Accueil y gagnent aussi.

**Au clavier**, comme aux Clients : `/` cherche, `↑` `↓` passent d'un article à l'autre, `Entrée` ouvre sa fiche.

**Modèles de documents** : le nom, ce qu'il contient, son total hors taxes remise déduite, et un bouton qui en fait un brouillon (« Nouveau
devis », « Nouvelle facture »). **Textes prédéfinis** : le nom et le début du texte. Une ligne s'ouvre au clic ; au-delà de huit, une
recherche.

**Au téléphone** : une ligne par article, son image, son nom, son prix et ce qu'il en reste (3 100 points pour les mêmes vingt-cinq). Ce qui
demande un geste se touche au-dessus de la recherche ; les familles se glissent du doigt. Le coût et la marge sont sur la fiche.

## La photo

`c.photo` est l'identifiant de la pièce jointe. Le serveur ne la donne qu'à qui voit la caisse (`GET /caisse/photos`, geste `caisse.voir`,
soixante à la fois) : le champ « Photo » de la fiche ne paraît que là, et chez les autres les initiales tiennent la place. Une photo refusée
ne se redemande pas de la visite.

Tests : `tests/web/catalogue-1390-468.test.ts`, et ceux d'avant qui passent par la page (`catalogue-da`, `catalogue-1318`,
`etiquettes-1390-399`, `caisse-photos-1390-370`, `couts-par-role-1390-222`, `kits`, `pagination-entreprise-1352`).

## Reste connu

- À huit mille articles, ouvrir la page relit encore tous les mouvements de stock : 0,6 à 0,9 s mesurées le 28/12/2026 sur une machine déjà
  occupée (six mille factures, mille cinq cents achats), contre 1,7 à 2 s avant. À revoir avec les tailles et couleurs.
- Un vendeur qui n'a pas la caisse ne voit pas les photos : le droit de les lire est celui de la caisse.
