# Le catalogue : ce que l'entreprise vend

Un article (ou une prestation) se décrit une fois : son nom, son prix, sa TVA, son unité, et s'il y a lieu son coût, son stock, sa famille,
son image. Les devis, les factures et la caisse le reprennent. La page vit dans `modules/socle/ecrans/entreprise/catalogue.js` et
`modules/socle/styles/catalogue.css`, chargés à la première ouverture, et d'avance en
arrière-plan pour se lire sans réseau (`docs/hors-ligne.md`, H17) ; la fiche d'un article (`catalogForm`) reste dans
`modules/socle/ecrans/entreprise/app-1.js`, parce qu'on l'ouvre aussi depuis une facture, un achat, le stock et la caisse.

## La page (1.390.468)

Avant, la page montrait sept colonnes de texte à l'ordinateur et une carte par article au téléphone (6 600 points pour vingt-cinq articles). Un
article ne se reconnaissait qu'à son nom, le prix qu'on annonce au client n'y était pas, et « Sans prix » se comptait sans se montrer. Elle
prend maintenant la forme de la liste des Clients et des Fournisseurs (`web/public/plateforme/liste.css`).

**Un article se reconnaît d'un coup d'œil.** Sa photo ou son icône, sinon ses initiales sur la couleur de sa famille : la même pastille que sa
tuile à la caisse. Dessous, sa famille, sa référence et sa description, sur une ligne.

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

**Un catalogue presque entièrement sans prix ne le crie pas** (1.390.486) : celui d'un importateur naît sans prix, et « sans prix, à donner avant de le vendre »
en orange sur deux cents lignes ne montrait plus rien. Au-delà de dix articles et du quart du catalogue, le mot reste, en gris ; « Sans prix » les compte et les
montre. Une référence déjà écrite dans le nom ne se redit pas dessous. Des articles du même nom : `docs/reprise-fiches.md`.

**L'onglet compte ce que sa liste montre** (1.390.484) : un import, un archivage, un texte ajouté, un modèle supprimé changent son chiffre tout
de suite. Il fallait recharger la page.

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

## L'image d'un article (1.390.482)

Skander, le 29/12/2026 : « Comment tu as pu mettre des icônes ou des images ? J'arrive pas à retrouver où les mettre. » Le champ « Photo » et la
route qui la donne suivaient le droit de voir la caisse, qui n'est pas ouverte en production : personne n'avait le champ. Et une prestation n'a rien
à photographier.

**Une photo, ou une icône, jamais les deux.** `c.photo` est l'identifiant de la pièce jointe, `c.icone` le nom d'un dessin. Choisir l'une retire
l'autre. Sans image, l'article garde ses initiales ; elles sautent les petits mots (« Hébergement et supervision » : HS).

**Trois endroits où la mettre** :

- en haut de la fiche de l'article : « Ajouter une photo », « Choisir une icône », et l'image qu'il aura. Elle s'enregistre avec la fiche ;
- dans le menu de sa ligne au Catalogue, « Photo ou icône… » : elle s'enregistre tout de suite, et « Annuler » rend celle d'avant ;
- sous la liste, « N articles n'ont pas d'image. Leur proposer une icône… » : une icône proposée à chacun d'après son nom et sa famille (jamais sa
  description, qui parle d'autre chose), à décocher, deux cents à la fois, et un seul « Annuler » les retire toutes. Un nom qui ne propose rien
  n'est pas dans la liste.

**La photo** se recadre en carré et se réduit à 240 points sur le poste avant de partir. Le serveur la donne à qui peut lire le catalogue
(`GET /catalogue/photos`, soixante à la fois, `serveur/v10/droits.ts` : `catalog`), et rien d'autre qu'une photo d'article. Une photo refusée ne se
redemande pas de la visite. Le Catalogue, la caisse et la recherche au scanner montrent la même image (`imageArticle` et `poserImages`, `app-1.js`).

**Les icônes** : cent huit dessins en sept groupes, un nom français et des mots proches pour chacun (« wifi » trouve le Réseau). Ils viennent de
Lucide (licence dans `web/public/tiers/lucide`), sont recopiés dans `modules/socle/ecrans/entreprise/images-articles.js`, et ne se chargent que là où un
article en porte une ou quand on en choisit une. Rien ne se demande ailleurs. Le premier mot du nom compte le plus : « Audit de sécurité » propose
l'audit avant la sécurité. Une icône que SkanFact ne connaît plus laisse les initiales.

Les articles de l'exemple portent déjà leur icône (`web/public/v10/demo.js`).

Tests : `tests/web/image-article-1390-482.test.ts` (sur un serveur **réglé comme la production**), `tests/web/catalogue-1390-468.test.ts`, et ceux
d'avant qui passent par la page (`catalogue-da`, `catalogue-1318`, `etiquettes-1390-399`, `caisse-photos-1390-370`, `couts-par-role-1390-222`, `kits`,
`pagination-entreprise-1352`). Preuves : V18F à V18H, V142D à V142Q.

## Les photos du fichier de l'usine (1.390.513)

Manque n° 9 de la liste de la session vidéos (30/12/2026) : l'usine envoie un fichier Excel où chaque article a sa photo, et les photos restaient dans le
fichier. Ce fichier était même refusé dès qu'il passait cinq mégaoctets (« ce n'est probablement pas le bon fichier »), et ce sont ses photos qui pèsent.

**Ce qui se lit** (`SkanTableur.photos`, `web/public/plateforme/tableur.js`), sur le poste, sans rien envoyer : une photo par rangée.

- posée par-dessus la feuille (Excel, LibreOffice, les logiciels qui exportent), dans un `.xlsx` comme dans un ancien `.xls` ;
- mise dans la cellule par WPS Office, le tableur de beaucoup d'usines (`DISPIMG`), ou par Excel 365. Ce que ces logiciels laissent à la place de l'image
  (« #VALUE! », la formule) ne se lit plus comme un texte (`compta-1.js`, `texteDeClasseur`).

**À quelle rangée.** Celle que la photo couvre le plus, la première à égalité : une photo posée à la souris déborde souvent de quelques points. Des cellules
fusionnées donnent la leur à toutes leurs rangées (les tailles d'un même article), sauf à celle qui en a une. Deux photos sur une rangée : la plus à gauche.
Rien d'autre ne se devine, une photo sur le mauvais article ferait vendre l'un pour l'autre ; et l'aperçu montre chacune devant sa ligne, avant d'importer.

**Où elles se proposent**, d'une case cochée d'avance (`modules/socle/ecrans/entreprise/photos-fichier.js`, chargé quand un classeur en porte) :

- « Importer les lignes » d'une facture, d'une commande ou d'une demande de prix (`docs/achats.md`) : sur les articles créés, et sur ceux du catalogue ;
- « Importer mon catalogue », et « Seulement ses articles » quand on donne une facture à « Importer avec l'IA ». Un catalogue déjà là et sans photos : le même
  fichier donné une seconde fois ne met qu'elles (« Mettre 171 photos »).

**Trois règles.** Une photo ou une icône déjà choisie ne se remplace jamais. Les photos partent avant que l'import ne s'écrive, la fenêtre encore ouverte
(« Photos : 40 sur 171… ») : un article naît avec la sienne, « Annuler » dans la fenêtre retire ce qui est parti, « Annuler » du message défait tout d'un coup.
Et ce qui ne part pas (le réseau coupé, une image illisible) ne retient rien : les lignes entrent, le message dit combien de photos manquent et où redonner
le fichier. Une image partagée par plusieurs articles ne part qu'une fois.

Le bouton attend ses photos (« Lecture des photos… »), même si on change une colonne pendant ce temps : un clic trop rapide importait sans elles, et sans le
dire. Un fichier sans photo ne redessine pas son aperçu à la fin de cette lecture : seul le bouton change, sinon un clic donné à ce moment-là se perdait.
Pendant qu'elles partent, « Annuler » arrête tout de suite, sans demander : la question laissait l'import finir derrière elle.

La photo tient en entier dans son carré, sur fond blanc : recadrée comme une photo de téléphone, un article tout en longueur perdait ses deux bouts.

**Le poids** : soixante mégaoctets pour un classeur, cinq pour une liste sans image (`SkanTableur.tropLourd`, une seule règle pour les quatre portes d'un
tableur). Au-delà, la phrase dit quoi faire dans Excel (« Compresser les images »).

Ne se lisent pas : un dessin vectoriel (`.emf`, `.wmf`), qu'aucun navigateur n'affiche, les photos d'un classeur LibreOffice `.ods`, et celles d'un fichier que
seule l'IA sait lire (elle rend un tableau à elle, sans dire de quelle rangée vient chaque ligne). Leurs articles gardent leurs initiales.

Tests : `tests/moteur/photos-classeur-1390-513.test.ts` (quatre fichiers écrits par de vrais logiciels, `tests/donnees/classeurs/photos*`, et les cas qu'ils
n'ont pas), `tests/web/photos-fichier-1390-513.test.ts`. Preuves : V197W à V199M.

## Reste connu

- À huit mille articles, ouvrir la page relit encore tous les mouvements de stock : 0,6 à 0,9 s mesurées le 28/12/2026 sur une machine déjà
  occupée (six mille factures, mille cinq cents achats), contre 1,7 à 2 s avant. À revoir avec les tailles et couleurs.
- L'image n'est ni sur le devis ni sur la facture : elle sert à s'y retrouver sur l'écran.
