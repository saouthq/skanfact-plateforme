# La scannette partout (1.390.400, demande de Skander)

Une scannette tape comme un clavier, plus vite qu'une main, puis Entrée. Elle ne servait qu'à la caisse, à la barre d'ajout d'une pièce, à la
réception et à l'inventaire ; ailleurs, son code s'écrivait là où était le curseur. Un seul écouteur pour toute l'application
(`modules/socle/ecrans/entreprise/app-1.js`, « LA SCANNETTE »), et une seule question : **où suis-je ?**

| Où | Ce que fait un code scanné |
|---|---|
| Une fenêtre est ouverte | Rien ne se valide, aucun nombre ne change, sauf dans les deux qui attendent un code (le mouvement, le transfert, plus bas) ; une case qui attend un code (`data-attend-code`) le garde. `docs/caisse.md`, « La douchette hors de la vente » |
| Un mouvement de stock, un transfert (leur fenêtre) | Il choisit l'article ; le même code en compte un de plus, sur sa ligne pour un transfert |
| Une réception, un inventaire | Il compte l'article (`ecouterLaDouchette`), où que soit le curseur |
| Une pièce qu'on écrit : facture, devis, bon, avoir libre, achat, commande au fournisseur | L'article s'ajoute, ou un de plus sur **sa** ligne, où qu'elle soit (`scanSurUnePiece`). La case où était le curseur garde ce qu'elle disait |
| La caisse | Il vend l'article : son écran a sa douchette |
| **Partout ailleurs**, une pièce émise comprise | **La fiche compacte s'ouvre**, recherche de page comprise : la case reprend ce qu'elle disait |

Une rafale se reconnaît à moins de 50 ms entre deux touches ; une touche tenue n'en est pas une. **Un accroc n'y change rien** (1.390.452) : une
scannette sans fil, un poste chargé, en laissent parfois passer davantage. Le code entier se suit donc aussi, à moins de 400 ms entre deux touches, la
moitié au moins sous 50 ms : coupé, sa première moitié restait dans la case et le code suivant se collait au bout. Ce qu'une main tape juste avant n'en
est pas : la dernière rafale est prise quand c'est elle qu'on connaît (`ceQuiEstLu`). Hors d'une page qui compte, il faut en plus que
ce soit un code : connu, ou qui y ressemble (8 à 14 chiffres ; des capitales et des chiffres). Un mot tapé vite n'ouvre rien.

## Sur une pièce qu'on écrit

Le même chemin que la liste de la pièce : le prix du client, le palier qui suit la quantité, le poids d'une étiquette de balance, le prix d'achat sur
un achat. Une ligne partie avec un bon de livraison ne se touche pas : l'article prend une ligne neuve. Un article archivé se dit, avec « Le remettre et
l'ajouter » ; un code inconnu, avec « Créer l'article » ; un ticket n'est pas un article. Entrée, Tab et l'ordre des champs ne changent pas.

**Un numéro de série**, sur une facture ou un bon de livraison, pour qui choisit les numéros (`peutChoisirSeries`, le commercial compris ;
`docs/droits-dossier.md`, « Le numéro de série d'une vente ») : l'article s'ajoute et cette unité-là part avec la pièce.

- Une ligne attend déjà un numéro : l'unité prend cette place, la quantité ne bouge pas. Sinon, la ligne en compte un de plus.
- Déjà sur la pièce, prise par une autre, retournée ou hors service : la phrase le dit, rien ne s'ajoute.
- Elle sort **avec l'enregistrement de la pièce** (`unitesScannees`, puis `suivreLesSeries`), par la même écriture que « Attribuer » (`sortirLUnite`) : le
  serveur n'accepte la sortie d'une unité que par une pièce qui existe. Prise ailleurs entre-temps, elle se dit et la ligne la réclame.
- Un devis, un avoir, un achat : l'article seul.

## Au téléphone : l'appareil photo (dessin validé par Skander le 24/12/2026)

L'appareil photo remplace la douchette, et rien d'autre : **chaque page donne à l'écran « Scanner » la fonction qu'elle a déjà pour une douchette**
(`mode.lire`). `modules/socle/ecrans/entreprise/scanner-photo.js` et `web/public/plateforme/scanner-photo.css` n'ont donc aucune règle de facture, de
stock ou de droits. Le lecteur est `docs/lire-codes.md`. Aucune image ne quitte la page, ni ne se garde.

**À la tablette aussi** (1.390.435) : le bouton se montre à qui touche son écran (`auDoigt`, `.doigt-seul`), dans la barre de gauche et sur les mêmes
pages ; ses phrases disent « cette tablette » (`cetAppareil`). À la souris, la douchette suffit. Sur le téléphone couché, la barre n'a pas la place.

**Où il s'ouvre**

| Bouton | Ce que fait une lecture |
|---|---|
| L'icône de la barre du haut, pour qui lit le catalogue ou le stock ; « Chercher, ou scanner » ; la page Stock | La fiche : l'article, son prix, son stock, et deux gestes (le reste sous « ⋯ »). Une page qui a son bouton « Scanner » cache l'icône |
| Une facture, un devis, un bon, un avoir libre, un achat, une commande | « À la suite » : l'article s'ajoute, ou un de plus sur sa ligne |
| Une réception | « À la suite » : la quantité monte, avec « sur 20 à recevoir ». Au premier code, celles de la commande repartent de zéro, et c'est dit avant |
| Un inventaire | « À la suite » : combien il y en a en rayon. Ce que l'application croit avoir ne se montre pas : compter, c'est regarder le rayon |
| L'ajout de numéros de série | « À la suite » : chaque étiquette ajoute son numéro à la liste |
| La fiche d'un article, un mouvement de stock, un transfert (leur fenêtre) | Une lecture, et l'écran se ferme : la case ou la fenêtre prend le code. Un code qu'elle ne peut pas prendre se dit, et l'appareil attend le suivant |

**Les deux dessins.** L'image couvre l'écran ; le cadre et le panneau du bas ne bougent pas. Seul ce qui est dans le cadre se lit. *La fiche* montre
l'article ; la lecture suivante la remplace. *« À la suite »* montre l'article qu'on vient de compter, son nombre, « − » et « + », puis les autres, les
derniers comptés en premier ; en toucher un le ramène.

- **Une lecture ajoute un.** Le même code tenu devant l'appareil ne recompte pas : « Encore le même ? Éloigne-le, puis remontre-le ».
- **Un refus n'arrête pas le compte** : il se lit sur la ligne d'état, en orange, avec le geste qui débloque (créer l'article, le remettre au
  catalogue). Ce que la page dirait dans un message y vient aussi (`toast`, `duScanner`).
- **« Annuler »** remet tout comme avant la dernière lecture (`mode.photo`), numéro de série compris.
- **La lecture attend** pendant qu'un doigt est sur le panneau, qu'on tape un nombre, ou qu'une fenêtre s'ouvre par-dessus. Les boutons du panneau
  sont sourds une demi-seconde après un changement d'article : ce toucher-là visait celui d'avant.
- **« Taper le code »** est là partout, sans autorisation à donner : un code abîmé, ses derniers chiffres, une référence ou un nom. Un article sans code
  choisi par son nom ne compte pas tout seul : on tape combien.
- **En pause** après deux minutes sans lecture, un appel, ou une autre application : l'appareil photo se coupe, le compte reste.
- **L'appareil photo refusé, occupé ou absent** : ce qui se passe, les étapes du téléphone, « Réessayer » et « Taper le code ». L'autorisation s'explique
  une fois, avant que le téléphone ne la demande.
- **Une période clôturée se dit avant** : l'appareil photo ne s'ouvre pas pour un inventaire ou une pièce qui ne s'enregistrerait pas.
- Un bip aigu et une vibration : lu. Deux graves : rien n'a changé. Un iPhone ne vibre pas depuis une page.

**Le comptage se garde sur ce téléphone** (`compteGarde`), une réception ou un dépôt à la fois, à chaque lecture : une page fermée, une batterie vide, et
on reprend où l'on en était (« Comptage commencé à 10 h 42, gardé sur ce téléphone »). Il est chiffré comme le brouillon d'une pièce, ne se garde jamais sur un poste partagé,
s'efface quand on enregistre, et au bout de deux mois. Un comptage commencé un autre jour demande avant : « Le reprendre » ou « Repartir de zéro » ;
fermer la question le reprend, rien ne se perd. Une réception enregistrée entre-temps depuis un autre poste garde ses quantités : le comptage du téléphone
se propose à côté, d'un geste. Un inventaire sans écart se termine aussi (« Terminer : aucun écart »).

**Le bas de l'écran** : sur une réception et un inventaire, « Scanner » et le geste qui finit (« Valider la réception », « Enregistrer ») restent à
portée du pouce ; les gestes rares passent sous « ⋯ » (`menuDuTelephone`, qui appuie sur le bouton de l'ordinateur). Ils s'effacent pendant qu'on tape.

L'écran, ses feuilles de style et la page du lecteur arrivent d'avance, sans rien dire, quand on ouvre une page où l'on scanne ; le programme de lecture
(322 Ko) attend le premier scan, et le service des écrans le garde ensuite.

**À VÉRIFIER sur de vrais téléphones** : le chemin des réglages quand l'appareil photo est refusé (il change d'une version à l'autre), le son en mode
silencieux, la lampe, et l'application installée.

## Ce que porte un code

`C.lireUnCode` (moteur), dans cet ordre : un article en vente ; l'étiquette d'une balance (le poids, et ce qu'il coûte) ; un numéro de série (l'unité
en stock d'abord) ; un ticket, par son numéro (il s'ouvre) ; un article archivé (« Le remettre au catalogue ») ; sinon « Aucun article ne porte ce
code », avec deux gestes : créer l'article avec ce code, ou le donner à un article qui n'en a pas.

## La fiche compacte

`modules/socle/ecrans/entreprise/scannette.js` et `web/public/plateforme/scannette.css`, chargés au premier scan.

- **Elle ne quitte pas la page.** Le scan suivant la remplace (la seule fenêtre qui attend un article) ; Échap la ferme et rend la page telle quelle.
  Le curseur est sur « Fermer » : l'Entrée d'une scannette ne déclenche aucun geste.
- **Un article** : sa photo (ou ses initiales), son nom, son code, sa famille ; le prix TTC au comptoir, promotion comprise, et le hors taxe ; le
  stock et son seuil, par dépôt quand il y en a deux, ce qui est réservé (des numéros de série choisis sur un brouillon), ce qui est attendu en
  commande, les numéros de série disponibles. Ni coût ni marge, à personne.
- **Un numéro de série** : quand il est entré, à qui il est vendu et sur quelle pièce, sa garantie. En stock, « Facturer cet appareil » ouvre une facture
  avec l'article et cette unité (`#/doc/new/facture/article/<article>/serie/<unité>`), pour qui choisit les numéros.
- **Les gestes** : facturer (la facture naît avec l'article), commander (ce qui manque, chez son dernier fournisseur), mouvement de stock, imprimer
  l'étiquette, ouvrir la fiche. Un seul est principal : « Commander 14 paires » sous le seuil, sinon « Facturer ». Le nombre est celui de la page des
  alertes (`C.stockAlerts`), et la ligne « À commander » dit d'où il vient : pour en avoir 40, avec 14 en stock et 12 déjà en commande.
- **Selon le rôle** : chaque ligne et chaque geste suivent les droits de leur page (`pageCachee`, `peutEcrireDossier`), pas d'autres. Qui ne lit pas le
  stock n'en voit que la quantité, comme sur une tuile de la caisse.

## L'étiquette d'un article

Son nom, son prix TTC, son code-barres : EAN-13 ou EAN-8 quand la clé de contrôle est juste, sinon Code 128, pour qu'une référence maison se scanne
aussi. Deux papiers : le rouleau de 50 × 30 mm, une étiquette par page, et la feuille A4 de 24 (70 × 37 mm) ; le choix se garde sur le poste. À VÉRIFIER
sur de vraies imprimantes d'étiquettes.

Le prix est celui de la caisse ce jour-là, promotion comprise. Ce qui se vend à la mesure (`C.seMesure` : au kilo, au litre, au mètre…) porte le prix d'un
kilo, d'un litre : « 28,000 DT / kg ». Sans prix de vente, l'étiquette sort sans prix, jamais avec 0,000.

## Les étiquettes d'un arrivage (1.390.409)

Vingt-quatre jus, douze biscuits, cinq kilos de café arrivent : trente-sept étiquettes en une fois, au lieu d'un article à la fois.

- **D'où** : la réception, dès qu'elle est validée (le bouton du message, l'étape « En stock », le menu ⋯) ; un achat entré en stock sans réception (son
  menu ⋯) ; Stock › Mouvements, « Étiqueter un arrivage… », pour qui n'ouvre ni l'une ni l'autre. Le bouton n'apparaît que s'il y a un prix ou un code.
- **Combien** (`C.etiquettesDeLArrivage`) : une par pièce **entrée en stock**, lue dans les mouvements, jamais dans les lignes. Une facture tirée d'une
  réception n'étiquette donc rien une seconde fois. Une pièce entamée compte pour une ; ce qui se vend à la mesure n'a qu'une étiquette, pour son bac.
- **La fenêtre** : une ligne par article, décochée ou ajustée ; ce qui manquera sur l'étiquette (le prix, le code) et la promotion qui la fera refaire se
  lisent avant d'imprimer. Une feuille A4 entamée se reprend à sa première étiquette libre : le poste retient où la dernière s'est arrêtée. Deux mille
  étiquettes au plus d'un coup, chaque code n'étant dessiné qu'une fois.
- **Le magasinier** imprime le même prix que la caisse. Il ne lit pas les listes de prix : le serveur lui envoie les seules promotions ouvertes à tous,
  réduites à leurs dates et à leurs prix (`pourLEtiquette`, `serveur/v10/droits.ts`), sans leur nom ; des prix négociés, rien. Une promotion qui devient
  la liste d'un client quitte la copie de son poste. Il reconnaît son arrivage au jour et aux articles, sans fournisseur ni numéro.

**Reste connu.** Le numéro de série d'un appareil ne s'imprime pas sur son étiquette. SkanFact ne dit pas encore quelles étiquettes refaire quand un prix
change. L'impression sur un rouleau depuis un iPhone est À VÉRIFIER, comme l'obligation d'afficher le prix au kilo ou au litre d'un produit emballé.

## La recherche générale (Ctrl K)

Un code entier, de quatre signes au moins, tapé ou scanné : l'article ou le numéro de série qui le porte vient en premier, et s'ouvre dans la fiche
compacte (`trouveParCode`). Un ticket s'y trouvait déjà par son numéro.

Tests : `tests/moteur/lire-un-code-1390-400.test.ts` (l'ordre, et les barres relues comme une douchette les lit), et `tests/web/` :
`scannette-1390-400` (la fiche), `scan-sur-une-piece-1390-400`, `scan-numero-de-serie-1390-400` (l'unité, et ce que chaque rôle lit),
`scan-stock-et-recherche-1390-400` ; au téléphone, `scanner-photo-1390-400` (l'écran), `scanner-photo-pages-1390-400` (chaque page) et
`telephone-relecture-1390-391`, avec un faux appareil photo qui montre de vrais codes (`outils-camera.ts`), et `scanner-photo-retours-1390-400` (ce que
la relecture a trouvé). Les étiquettes d'un arrivage : `etiquettes-arrivage-1390-409` (`tests/moteur/`, `tests/web/`) et
`tests/v10/promotions-magasinier-1390-409`, preuves V63. Preuves V47A et suivantes, V54B à V54ZK (`scanner-photo.js`, et ce que les écrans en font).
