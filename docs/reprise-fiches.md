# Les fiches de l'entreprise reprises d'un autre logiciel

*Fait le 19/10/2026 (1.51.0), par délégation (Skander : « go pour la reprise des données d'autre logiciel »). Suit
`docs/cadrage/08-reprise-de-l-existant.md` § 3.1 (les fiches d'abord) et l'étude des formats
`docs/etudes/FORMATS-REPRISE.md`. Les adaptations : `web/v10/reprise-fiches.txt`.*

## En bref (pour Skander)

Une entreprise qui arrive d'un autre logiciel (Hesabi, Sage, Odoo, un tableur) colle ou ouvre sa liste : SkanFact
reconnaissait déjà ses **clients** et son **catalogue** ; il reprend maintenant ses **fournisseurs** (avec leur
banque et leur RIB), la **référence** de chaque article (le code que la douchette lit à la caisse), et les titres de
colonnes qu'Odoo et Sage écrivent. Même fenêtre, mêmes règles : on voit tout avant de cliquer, rien de ce qui est
déjà rempli ne change, et « Annuler » rend tout.

## Les règles

**F1. Une liste de fournisseurs se reprend comme une liste de clients.** Ses colonnes se reconnaissent à leur titre
(celles d'un client, sans celles qui ne nomment qu'un client — « Client », « Customer » —, plus « Fournisseur »,
« Supplier », « Vendor ») ou, sans titres, à leur contenu (un email, un matricule, un RIB à ses vingt chiffres) ;
s'y ajoutent la **banque** et le **RIB**. Un fournisseur se reconnaît à son matricule, sinon à son nom (la règle des
clients, `memeClient`) : un doublon de la liste ne passe pas deux fois ; une fiche qui existe déjà se **complète**
(ses cases vides seulement, la banque et le RIB compris) ; une ligne sans nom se refuse, nommée. Un RIB qui n'a pas
les vingt chiffres d'un RIB tunisien se garde tel quel (un IBAN étranger) et se dit **avant** le clic. Un tarif
collé dans la fenêtre des fournisseurs se reconnaît, comme dans celle des clients. Le fournisseur importé naît du
même modèle vierge que sa fiche (`fournisseurVierge`).

**F2. Une référence d'article se reprend, et décide.** « Référence », « Référence interne », « Code article »,
« SKU », « Code-barres », « EAN »… (titre exact seulement : « Code TVA » n'en est pas une). Deux articles qui ont
chacun une référence sont le même **si et seulement si** elle est la même — deux « T-shirt » M et L restent deux
articles, et une même référence est le même article quelle que soit sa désignation ; sans référence d'un côté, la
désignation décide (comme avant). Un article qui n'avait pas de référence prend celle de la liste.

**F3. Les titres d'autres logiciels se reconnaissent.** Odoo en anglais : « Display Name », « Street2 » (en français,
« Nom affiché » et « Rue 2 » se lisaient déjà par leurs mots) ; « Unité de mesure », « Quantité disponible » ; Sage : « N° identifiant » ; un coût moyen pondéré (« PMP », « CUMP ») est un coût de
revient. Ces titres viennent de la documentation des logiciels, pas encore d'un fichier réel (**À VÉRIFIER** sur
l'export d'un pilote). Les exports de Hesabi, Swiver et des logiciels tunisiens installés attendent des fichiers réels des
pilotes (**À VÉRIFIER**, 08 § 3.2).

**F4. Le geste se refuse avant, pour qui ne peut pas écrire.** Un rôle qui lit seulement les fournisseurs (ou les
clients, ou le catalogue) voit l'import refusé au clic, avec la phrase de la brique 102, au lieu d'un « importé »
que le serveur n'aurait pas reçu ; un nouveau fournisseur passe par le garde-fou de l'offre, comme sur sa fiche.

**Ce qui part au serveur** : rien de neuf — les fiches, comme si elles avaient été tapées (`suppliers`, `catalog`,
`clients` du dossier).

**Ce qui reste** : les factures encore ouvertes d'un autre logiciel (un impayé repris sans être réémis, hors
numérotation et hors TVA : un modèle à décider avec un comptable, **À VÉRIFIER**) ; l'historique d'un FEC dans le
livre du Cabinet (R2).

**Les tests** : `tests/v10/reprise-fiches.test.ts` (fournisseurs, RIB sans titres, tarif dans la mauvaise fenêtre,
références, titres d'Odoo et de Sage) ; à la souris `tests/web/fournisseurs-tableur.test.ts` (la page vide, l'aperçu,
l'import, le serveur champ par champ, « Annuler »).

## Les tailles et les couleurs (1.390.386, 23/12/2026)

Une boutique de robes a une ligne par taille et par couleur. L'import annonçait que tout entrait, et douze articles portaient le même
nom.

- **« Taille » (pointure, size) et « Couleur » (coloris, teinte)** se reconnaissent à leur titre exact et **s'ajoutent au nom** : « Robe
  longue Yasmine M Noir », sans redire ce qui le termine déjà (`nomDecline`). Elles se gardent aussi à part sur l'article (`taille`,
  `couleur`), pour un modèle à venir (`a-decider.md`, ENTACHATS-20). Chaque taille reste un article, avec son code et son stock.
- **Ce qui reste de côté se dit** : les colonnes titrées que l'import ne prend pas, et les articles qui porteront un nom déjà pris.
- **Une ligne de titres à moitié connue** (« Désignation ; Marque ; Saison ; Prix TTC ») est une ligne de titres : deux titres exacts et
  aucun nombre suffisent. Elle créait un article nommé « Désignation » et perdait le prix.
- **Le comptage d'inventaire et la liste de prix** lisent le même fichier de la même façon. Un nom que plusieurs articles portent n'en
  désigne aucun : la ligne se refuse et demande la référence (3, 4 et 5 robes comptées en faisaient 12 sur une seule).
- **Le coût d'une ligne est celui de son article**, pas du premier du même nom. « Dupliquer » ne recopie plus le code-barres.
- Un catalogue déjà importé sans ses tailles : recollé avec elles, un article à code-barres est reconnu et garde son nom ; sans code,
  « Robe M Noir » entre à côté de l'ancienne « Robe ».

Test : `tests/moteur/import-tailles-1390-386.test.ts`.

## Des articles du même nom (1.390.486, 29/12/2026)

Un tarif d'usine nomme ses articles par leur type et les distingue par leur référence. Importé tel quel, il donnait deux cents « Lanterne » : sur une facture,
un ticket ou dans une recherche, rien ne dit laquelle.

- **La référence entre dans le nom** (`nomsDistincts`, le moteur, une seule règle pour l'import du catalogue, la création depuis un achat et un catalogue déjà
  là) : « Lanterne L-204 ». Seulement pour les noms que plusieurs références se partagent ; un nom seul ne change pas. Un article sans référence garde le sien,
  et l'import dit encore ceux qui se confondent.
- **Le type devient la famille**, quand au moins trois articles le partagent et qu'aucun n'en a : le Catalogue se range tout seul.
- **Ça se refuse** : la case est cochée dans la fenêtre d'import, avec un exemple ; décochée, les noms restent ceux du fichier.
- **Le code-barres garde sa place** : quand le fichier porte une référence et un code-barres, le code-barres reste le code de l'article (la douchette le lit) et
  c'est la référence qui distingue.
- **Le même fichier importé deux fois** ne crée rien : les articles se reconnaissent à leur code.
- **Un catalogue déjà importé** : à partir de trois articles qui portent le nom d'un autre, un bandeau le dit au Catalogue et « Ajouter leur référence au nom… »
  montre le nom de chacun avant et après, puis « Annuler ». Les pièces déjà faites ne changent pas.

## Un catalogue donné à l'IA (1.390.486)

L'IA voyait bien « un catalogue » et rendait la grille telle quelle : l'import devait deviner des titres d'usine, et l'essentiel restait de côté.

- **Elle dit la colonne de chaque champ** (`colonnesArticles` : désignation, référence, code-barres, famille, couleur, taille, prix…) ; un nom peut tenir en
  plusieurs colonnes, un prix jamais. Les valeurs se prennent toujours dans les cases, jamais dans sa réponse (`catalogueDuPlan`, `serveur/achats/import-ia.ts`).
- **Une ligne qui ne porte que le nom d'un groupe** (« LUMINAIRES ») donne la famille des articles qu'elle range ; à défaut, l'onglet, quand le classeur en a
  plusieurs (« Feuil2 » n'en est pas une). La première est souvent au-dessus de la première ligne que l'IA annonce : elle compte quand même, et ne passe pas pour les
  titres des colonnes (1.390.487).
- **Un prix d'achat en dollars, ou un prix dont on ne sait pas s'il est d'achat ou de vente, ne se met nulle part** : l'IA le dit, et l'écran le montre. Un
  catalogue sans prix est normal.
- **Une photo ou un PDF de catalogue** rend ses articles : les champs qu'il porte, puis une rangée par article (nommer quinze champs à chacun des trois cents
  articles ne tenait pas dans une réponse).
- **La fenêtre montre ses colonnes d'abord**, et le texte lu se replie. La personne change une colonne comme pour un tableau collé.

Essayé avec la vraie IA, sur le serveur d'essai et des fichiers inventés (29/12/2026) : un tarif de 30 articles aux titres d'usine et un catalogue de 30 articles en
PDF, lus chacun en 16 secondes ; la couleur et la taille d'une même colonne partagées, le prix en dollars laissé de côté et dit.

Tests : `tests/moteur/noms-distincts-1390-486.test.ts`, `tests/achats/import-ia.test.ts`, `tests/web/import-comprend-1390-486.test.ts`.
