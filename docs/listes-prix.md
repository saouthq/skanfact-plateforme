# Les listes de prix, par client ou par catégorie de clients

*30/09/2026, brique 93. Le cadrage fait foi : `docs/cadrage/14-fonctions-et-integrations.md` § 3.2 (au lancement :
« Prix par client ou par catégorie ») et `01-modele-de-donnees.md` § 5 (`liste_prix` : « prix par client ou par
catégorie de client, avec dates d'effet »). Décisions prises par délégation, le
30/09/2026.*

## Ce que fait la brique 93

**L1. Une page « Listes de prix »** (famille « Vendre ») : chaque liste a un nom, s'applique à **une catégorie
de clients** ou à **des clients choisis**, vaut **à partir d'une date** (et, si on veut, jusqu'à une autre), et
porte le prix hors taxes de certains articles (en dinars ; le prix du catalogue est rappelé en face).

**L2. La catégorie se saisit sur la fiche du client** (« Catégorie de prix » : revendeur, chantier…), avec les
catégories déjà employées proposées. Elle se reconnaît sans tenir compte des majuscules ni des espaces.

**L3. Le prix d'un article pour un client, à une date** (`prixArticlePour`) : celui de la première liste qui
le porte, parmi celles qui valent ce jour-là, **celles qui nomment le client d'abord**, puis celles de sa
catégorie, la plus récente d'abord ; sinon le palier de sa quantité (brique 92) ; sinon le prix de l'article.
Un article absent d'une liste garde son prix du catalogue.

**L4. Sur un devis ou une facture**, un article choisi prend ce prix ; la quantité le fait suivre (paliers).
**Les lignes déjà faites gardent leur prix** : changer une liste ou la catégorie d'un client ne réécrit aucune
pièce. Une ligne d'avant ces règles, à un autre prix que le leur, ne bouge pas quand on change sa quantité
(le prix qu'elle porte a été choisi).

## Ce qui part au serveur

Une collection de plus dans le dossier (`priceLists` : nom, catégorie ou clients, dates, prix par article) et un
champ sur la fiche du client (`categorieTarif`).

## Les tests

- Le moteur (`tests/v10/listes-prix.test.ts`) : les listes qui valent à une date (commencée, finie, future),
  l'ordre (le client nommé d'abord, même plus ancien ; puis la plus récente), la catégorie écrite autrement, le
  prix d'un article selon la liste, le palier ou le catalogue.
- À la souris (`tests/web/listes-prix.test.ts`) : la liste « Revendeurs » créée, le ciment à 19,500 sur la
  facture d'un revendeur et à 21 sur celle d'un particulier, puis le particulier devenu revendeur : sa nouvelle
  ligne à 19,500, l'ancienne à 21. Deux écrans regardés.
- 9 preuves (`tests/preuves.sh`, brique 93).

## Remplir depuis un fichier (1.390.363)

L'essai du négociant : « les prix artisan et revendeur, négociés article par article, sont perdus » (l'import du catalogue
n'en prend qu'un). « Remplir depuis un fichier… », dans la fiche d'une liste, lit un tableur ou un CSV : l'article par sa
référence, sinon par son nom ; le prix dans la colonne qui nomme les clients de la liste, ou celle qu'on choisit. Un prix
d'achat n'est jamais proposé ; un TTC revient au HT à la TVA de l'article ; trois exemples se relisent avant de remplir.
Ce que le fichier ne dit pas ne change pas, et « Annuler le remplissage » rend l'avant. Tests :
`tests/moteur/prix-et-transfert-1390-363.test.ts`, `tests/web/listeprix-fiche.test.ts` ; preuves V17D, V17E, V17H.

## Le prix se tape hors taxe, ou TTC (1.390.386)

Salma calculait 29,412 à la main pour vendre à 35 DT en promotion. « HT | TTC », en tête des prix, dit comment on les tape :
une promotion pour tout le monde s'ouvre en TTC, une liste de revendeurs en hors taxe. Un prix tapé TTC se garde tel quel sur
la ligne (`prixEtiquette`), et la caisse vend exactement ce prix ; un devis ou une facture en prend le hors taxe au millime. « Tout
le catalogue à … % de remise » baisse le prix qu'on voit. Une colonne TTC d'un fichier se garde aussi.

**« + Promotion »** (1.390.386, S34) ouvre une liste pour tout le monde, prix TTC ; la page en parle, et « promotion » tapé dans la
recherche générale y mène. Elle vivait dans « S'applique à » d'une liste neuve, et la recherche n'ouvrait que « Le vocabulaire ».

## Une promotion finit d'elle-même (1.390.481, constats 84 et 86)

Terminée, elle dit que les prix du catalogue ont repris, et « Dupliquer » la refait. « Préparer la liste suivante, pour un an » n'a de sens que pour une liste de clients, et
« Prochaine fin » ne passe plus à l'ambre pour une promotion. L'ancien prix se lit barré **à la caisse** : l'aide le promettait partout.

## Reste connu

- Une liste ne porte que des prix fixes : pas encore de **remise en pourcentage** sur tout le catalogue pour une
  catégorie.
