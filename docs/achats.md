# Brique 30 : les achats et les règlements fournisseurs par le serveur

*Conception du 29/09/2026. Ce document dit ce que la brique fait, pourquoi, et ce qui la prouve.*

## Où on en est avant la brique

- La v10 sur la plateforme saisit ses achats (facture fournisseur, dépense, avoir, acompte) et ses
  fournisseurs dans son dossier (`purchases`, `suppliers`). Le serveur les garde **sans rien en
  vérifier ni en calculer** : pour lui, ce ne sont que des objets.
- Le moteur des achats existe depuis l'étape 1 (`moteur/achats.ts` : le calcul, l'imputation d'un
  avoir ou d'un acompte, le reste, le statut, les écritures), comparé à la v10 sur l'exemple de cinq
  ans et sur 20 000 achats tirés au hasard. Il n'était branché à rien.

## Ce que la brique fait

### 1. Les tables des achats (migration `0013`)

- `achats.piece` : la nature, le fournisseur (`socle.tiers`), **son** numéro (l'entreprise ne
  numérote rien : c'est la pièce du fournisseur), la date, l'échéance, la devise et son cours, le taux
  de retenue, les frais, « récupérer la TVA », la pièce à laquelle un avoir ou un acompte est
  rattaché (`lie`), et les montants calculés par le moteur, **en entiers dans l'unité de la devise
  de la pièce**.
- `achats.ligne` : désignation, quantité (millièmes), prix (six décimales), taux de TVA,
  destination (charge, stock, immobilisation), TVA non déductible, et le HT, la TVA et le TTC de la
  ligne.
- `achats.reglement` : le jumeau de `ventes.reglement` (0012).
- Sécurité par ligne forcée sur les trois ; la base refuse elle-même un fournisseur d'une autre
  entreprise, un rattachement à autre chose qu'une facture ou une dépense de la même entreprise, un
  règlement qui change de pièce. Les trois tables partent avec l'export d'une entreprise.

### 2. Chaque enregistrement du dossier tient les achats au même état

Une fois **tout** l'envoi écrit (une facture et son avoir, un achat et son fournisseur arrivent
souvent ensemble), `serveur/v10/achats.ts` :

1. tient la fiche de chaque fournisseur changé (rôle « fournisseur ») ;
2. lit et vérifie chaque achat **qui a vraiment changé** (une pièce qui n'a fait que changer de
   place dans la liste ne se recalcule pas et ne laisse pas de trace), le calcule par le moteur, et
   tient sa pièce, ses lignes et ses règlements, chaque geste avec sa trace
   (`achats.piece.enregistrer`, `modifier`, `supprimer`, `achats.reglement.*`) ;
3. pose les rattachements quand toutes les pièces de l'envoi existent ;
4. supprime ce qui a été retiré, sauf une pièce à laquelle une autre reste rattachée (D2) ;
5. vérifie que chaque rattachement touché relie une pièce à une facture ou une dépense de **sa**
   devise (D3).

Un seul refus, et rien de l'envoi n'est écrit. La tenue des règlements (`serveur/reglements.ts`) et
la lecture des paiements (`serveur/v10/lecture.ts`) sont **partagées** avec les ventes : une seule
façon de faire, deux côtés.

### 3. L'API lit un achat comme l'écran

- `GET /v1/entreprises/:e/achats` : la liste, la plus récente d'abord, page après page (`nature`
  pour n'en voir qu'une sorte), avec le reste et le statut de chacun.
- `GET /v1/entreprises/:e/achats/:piece` : les lignes, les montants dans la devise de la pièce et
  **en dinars** (signés : un avoir retire), ce qu'il doit encore, ce que ses pièces rattachées en
  couvrent, son statut, la retenue due, celle déjà opérée, et **la retenue née de chaque règlement**.
- Un seul calcul pour les deux (`serveur/achats/etat.ts`, en lot pour une page entière) : la liste
  et la lecture disent le même chiffre.
- Le geste `achats.pieces.voir` : propriétaire, administrateur, comptabilité interne ; la lecture le
  voit ; le commercial non (`03` § 2.1).

### 4. Dans l'écran de la v10 (trois adaptations)

- Un règlement fournisseur plus précis que sa devise se refuse **sur son champ**, avant
  d'enregistrer (comme le paiement d'une vente, brique 29).
- Des frais d'achat plus précis que leur devise, de même.
- « Supprimer » un achat auquel un avoir ou un acompte est rattaché le dit **avant** la question
  « Supprimer ? », avec ce qu'il faut faire.

### 5. Au passage : la liste des factures de vente

Elle annonçait « reste = net à payer » : une phrase que rien ne tenait depuis que les règlements
existent (brique 29). Elle retranche maintenant les règlements et les avoirs, par la même fonction
que la lecture d'une facture.

## Décisions (par délégation, 29/09/2026)

- **D1.** Un achat se modifie et se supprime comme dans la v10 (tant que sa période n'est pas
  close) ; chaque geste laisse sa trace. Quand les écritures seront tenues par le serveur, une
  modification passera par une contre-passation.
- **D2.** Un achat auquel un avoir ou un acompte est rattaché ne se supprime pas : on le détache
  d'abord. *Écart avec la v10*, qui le laissait faire : l'avoir restait « imputé » à une facture
  qui n'existait plus, et ne se déduisait plus de rien.
- **D3.** Un avoir ou un acompte se rattache à une facture ou une dépense **de sa devise** (l'éditeur
  de la v10 le refuse déjà depuis la 10.2.0 ; le serveur le garantit).
- **D4.** Les nombres au format du moteur : quantité à trois décimales, prix à six, taux à quatre ;
  frais et règlements à l'unité de la devise (le centime pour l'euro). *Écart avec la v10*, qui
  acceptait le millième d'euro.
- **D5.** Un achat en devise porte son taux de change (l'éditeur de la v10 l'exige déjà) : sans lui,
  la TVA déductible et les charges compteraient une unité de la devise pour un dinar.
  (1.266.1, 03/11/2026 : depuis la nouvelle page de l'achat, ce refus levait une erreur — il visait un nom de la page
  des factures — et ne s'affichait plus ; il s'affiche et montre le champ du taux. Test : `achat-ecarts`, étape 5.)
- **D6.** « Récupérer la TVA » : la valeur de la pièce ; sans elle, le régime de l'entreprise le jour
  de l'enregistrement (forfaitaire et exonéré ne la récupèrent pas). La pièce le garde : un
  changement de régime ne réécrit pas les achats d'avant.
- **D7.** Un fournisseur retiré du dossier garde sa fiche au serveur (la v10 ne retire qu'un
  fournisseur sans achat, et la trace peut encore le nommer).

## Ce qui reste hors de la brique

Les écritures des achats et des règlements tenues par le serveur (étape suivante) ; les routes pour
enregistrer un achat ou régler un fournisseur par l'API (les gestes du tableau `03` § 2.1 viendront
avec elles) ; le certificat de retenue ; la comptabilité interne qui ouvre la v10 (le dossier entier
ne s'ouvre qu'au propriétaire et à l'administrateur) ; un premier enregistrement de plus de 500 objets,
qui part en plusieurs paquets (un achat pourrait arriver avant son fournisseur : il se refuserait,
avec sa phrase) ; un achat enregistré dans un dossier AVANT la brique n'est repris par le serveur qu'à
son prochain changement (la plateforme n'a pas encore de données réelles).

## Ce qui la prouve

- `tests/v10/achats.test.ts` :
  - les **181 achats de l'exemple de cinq ans** (176 règlements, dont des retenues), envoyés au
    serveur, s'y calculent au millime de l'écran de la v10 : montants dans leur devise et en dinars,
    reste, statut, retenue de chaque règlement ;
  - **200 achats tirés au hasard** (devises, TVA non déductible, destinations, frais, retenue) : les
    mêmes montants qu'à l'écran ;
  - modifier, supprimer, la trace de chaque geste, une pièce seulement déplacée qui ne se recalcule
    pas ; le régime de l'entreprise quand la pièce ne dit rien, gardé sur la pièce ;
  - un avoir et un acompte rattachés, calculés à la main (reste 421,927) ; la suppression refusée ;
    une autre devise refusée ; détacher puis supprimer dans le même envoi ;
  - chaque refus (taux manquant, frais trop précis, ligne illisible, date, fournisseur absent,
    règlement trop précis ou nul) sans rien écrire ;
  - la liste page après page, le même reste que la lecture ; le commercial ne la voit pas ;
  - la base refuse elle-même ce qui mélangerait deux entreprises.
- `tests/web/parcours.test.ts` : à la souris, une facture fournisseur (des frais trop précis refusés
  sur leur champ), un règlement (trop précis, refusé sur son champ), un avoir depuis la liste ; le
  reste de l'écran (221,927 DT) égale celui du serveur ; la facture ne se supprime pas sous son avoir.
- Chaque test est prouvé en réintroduisant son défaut (`tests/preuves.sh`).

---

# Brique 84 : lire une facture d'achat en photo ou en PDF, sur nos serveurs (retirée le 27/10/2026)

> **Retirée le 27/10/2026** : seule l'IA de Claude lit les pièces (« Seule l'IA lit », plus bas). Ce qui suit est
> l'histoire de la lecture par Tesseract, gardée pour le pourquoi ; son code, ses tests, son banc et ses preuves sont partis.

*Conception du 30/09/2026 (par délégation ; cadrage `14` § 2.3, `12` § 3 et § 10 point 7, `03` § 2.3).*

La v10 envoyait la photo d'une facture à un service à l'étranger, avec une clé saisie dans les Paramètres ;
cette lecture était en pause depuis la 8.7.0. Sur la plateforme, **le serveur de SkanFact lit lui-même**, en
Tunisie : aucune image ne sort.

## Ce que fait la brique

**L1. Le moteur, sur nos serveurs** (`serveur/achats/lecteur.ts`). Un PDF écrit par un logiciel porte son
texte : Poppler le lit tel quel (`pdftotext`, rien n'est deviné). Une photo (JPEG, PNG, WEBP), ou un PDF
scanné page par page (`pdftoppm`, trois pages au plus), passe à **Tesseract en français** (5.3.4). Le type
d'un fichier se lit sur ses premiers octets, jamais sur son nom. Le fichier vit dans un dossier temporaire le
temps de la lecture, puis s'efface : il n'est **ni gardé, ni écrit dans le journal**. Chaque programme est
lancé sans interpréteur de commandes, avec sa limite de temps (60 secondes).

**L2. La file de la lecture.** Au plus deux lectures à la fois par serveur (`SKANFACT_LECTURES`), les suivantes
attendent leur tour (huit au plus, 90 secondes au plus) ; au-delà : « le lecteur de factures est occupé :
réessaie dans une minute ». Un serveur sans Tesseract (avec le français) ou sans Poppler n'a pas la lecture,
et le dit (le bouton ne paraît pas ; l'API répond « pas branchée »). À la mise en service, la lecture tournera
sur son propre serveur, sans accès à la base (`09` § 4).

**L3. Une proposition, jamais un enregistrement** (`POST /entreprises/:e/achats/lecture`, geste
`achats.facture.lire` : propriétaire, administrateur, comptabilité interne, `03` § 2.3). La réponse dit le
fournisseur, son matricule, le numéro, la date, l'échéance, l'objet, la devise, le timbre (et le FODEC), le
hors-taxes, le total et les lignes (quantité, prix, taux) ; les montants en **texte exact** (01 R3). Rien n'entre
dans les données : la fenêtre de la v10 (« Ce que SkanFact a lu ») les fait relire, puis « Utiliser ces
informations » pré-remplit l'achat, qui ne s'enregistre qu'à « Enregistrer ».

**L4. Chaque champ dit où il a été lu** (`ou`) : sous chaque champ de la fenêtre, « Lu : « … » », la ligne de la
pièce (et celle des étiquettes, quand les valeurs sont écrites sous elles) ; sous le total des lignes, la ligne
du hors-taxes. Elle se lit en entier, même sur un téléphone.

**L5. Deux chemins, un chiffre** (`serveur/achats/lecture-facture.ts`). Le total se **recompte** depuis les
montants lus (hors taxes, TVA taux par taux, timbre, FODEC) : s'il tombe sur le total lu (le TTC, ou le net à
payer retenue rajoutée), la fenêtre le dit ; sinon, elle dit les deux chiffres et « SkanFact ne choisit pas :
vérifie ces montants sur la pièce » — le total lu reste celui de la pièce, rien n'est « corrigé ». Chaque TVA
se recompte aussi sur sa base ; un total illisible, ou seul lisible, se dit.

**L6. Aucun taux supposé.** Un taux se lit sur la pièce, tel qu'elle l'imprime (aucun taux n'est écrit dans le
code du serveur). Une ligne sans taux lisible le reçoit :
- de la seule répartition des lignes qui refait EXACTEMENT les bases annoncées par la pièce (plusieurs
  répartitions possibles, ou aucune : rien n'est choisi) ;
- sinon, la remarque le dit, avec les bases que la pièce annonce ; la fenêtre de la v10 met alors la ligne
  au taux d'une ligne neuve, et le dit (un taux non lu n'est **jamais** une TVA à 0 % : défaut de la v10,
  corrigé en passant) ;
- un taux lu que SkanFact ne propose pas se dit aussi.
Sans détail de lignes lisible, un seul hors-taxes et une TVA qui tombe juste sur un nombre entier de
pour-cent donnent une ligne à ce taux, et la remarque le dit.

**L7. Les lignes de la pièce.** Le tableau se reconnaît à son en-tête (même coupé sur deux lignes) ; chaque
rangée se lit par « quantité × prix = total » : les traits du tableau (« | ») ne sont pas des mots, une unité
(« kg ») reste dans la désignation, une remise par ligne donne le prix net, une colonne « Remise 0 % » n'est
pas une TVA à 0 %, « 1 500,000 » est mille cinq cents. Une quantité que le moteur n'a pas lue se retrouve quand
un vrai prix (écrit avec ses décimales) divise exactement le total. Si les lignes lues ne refont pas le
hors-taxes, la proposition est **une ligne par taux**, depuis les bases lues, et la remarque le dit.

**L8. Le fournisseur.** Son matricule : le premier de la pièce qui **n'est pas celui de l'entreprise** (la fiche
de l'entreprise le donne au serveur) ; la v10 reconnaît le fournisseur par ce matricule, sinon par son nom,
et ne crée jamais une fiche toute seule. Une pièce qui porte un autre matricule que le nôtre (et pas le nôtre)
se dit : « vérifie qu'elle t'est bien adressée ».

**L9. Dans l'écran de la v10** (`web/v10/lecture-photo.txt`, huit adaptations ; `web/public/plateforme/pont.js`).
« Lire une photo… » paraît sur un **achat neuf** quand le serveur sait lire (une pièce saisie ne se relit pas
par-dessus, comme la facture électronique) ; le sélecteur propose l'appareil photo sur un téléphone. Pas de
question avant la lecture (elle existait pour un service à l'étranger) ; le bouton attend la réponse. Un échec
se dit avec la phrase du serveur, sans proposer de joindre la photo (les pièces jointes ne sont pas encore en
ligne ; la lecture n'essaie pas non plus de l'y ranger). Les Paramètres de la clé d'un service étranger
restent cachés.

**L10. Sur un téléphone** (`telephone.css`). Photographier une facture est un écran du quotidien (`14` § 2.6) :
l'écran d'achat entre dans l'instrument des écrans du téléphone (`tests/web/rendu.test.ts`) ; le tableau des
lignes d'un achat défile dans son cadre, jamais la page, et ses cases font la taille d'un doigt.

## Le seuil, et le banc qui le mesure

Le cadrage fixe le seuil d'avance : le moteur est retenu s'il lit juste **le matricule, la date et le total sur
au moins 9 factures sur 10** d'un lot de vraies factures tunisiennes, prêtées avec l'accord de leurs
propriétaires. Le banc est prêt : `npm run banc:lecture -- /chemin/du/lot [matricule de l'acheteur]`
(`banc/lecture/mesurer.ts`), avec un `attendu.json` écrit à la main ; il dit, facture par facture, ce qui est
juste et ce qui ne l'est pas, puis le verdict (code 0 si le seuil est atteint). Un lot vide ne passe pas. **Le
lot ne vient jamais dans le dépôt** (une vraie facture ne s'y met pas).

Sur nos six pièces d'essai (inventées : `tests/donnees/lecture`, fabriquées par `fabriquer.mjs` — une facture
de la v10 en PDF, photographiée de travers et floue, scannée ; un fournisseur de matériaux ; un bureau
d'études avec retenue ; un fournisseur étranger en euros) : **6 sur 6**.

**À VÉRIFIER** : la mesure sur le vrai lot (tant qu'elle n'est pas faite, la lecture de photo ne s'annonce
pas : ni sur le site, ni dans les offres) ; PaddleOCR contre Tesseract sur ce même lot (`12` § 10, point 7) ;
les mentions de TVA propres à certains fournisseurs (FODEC compté avec le timbre, comme la lecture d'une
facture TEIF, À VÉRIFIER avec un comptable).

## Ce qui reste hors de la brique

Les pièces jointes en ligne (le fichier lu ne se range pas encore avec l'achat) ; le serveur de lecture à
part ; les factures en arabe (arabe abandonné, 28/09/2026) ; les tickets de caisse ; un modèle de facture
appris par fournisseur (la lecture d'une deuxième facture du même fournisseur ne profite pas de la première).

## Ce qui la prouve

- `tests/achats/lecture-facture.test.ts` : les cinq textes d'essai lus JUSTE, champ par champ, ligne par ligne,
  taux compris (la photo : deux quantités et deux taux perdus, retrouvés) ; et chaque règle sur un texte écrit
  pour elle (notre matricule lu le premier, un total faux, une TVA fausse, un total seul ou illisible, des lignes
  illisibles, un taux déduit ou jamais supposé, une répartition ambiguë, les étiquettes au-dessus des valeurs,
  une date de livraison, une pièce adressée à un autre, le FODEC, un texte qui n'est pas une facture).
- `tests/achats/lecture.test.ts` : le VRAI moteur sur la photo, le PDF et le scan ; rien ne reste sur le
  serveur, rien n'est enregistré ; le matricule de l'acheteur vient de la fiche ; un fichier qui n'est ni
  une photo ni un PDF (quel que soit son nom), ou de 11 Mo, se refuse avec sa phrase ; un serveur sans
  moteur le dit ; au-delà de la file, « occupé », et le créneau se rend ; un commercial ne lit pas.
- `tests/achats/banc-lecture.test.ts` : le banc lit les six pièces justes, et il sait dire non.
- `tests/v10/lecture-v10.test.ts` : dans la v10, un taux non lu n'est pas une TVA à 0 %.
- `tests/web/lecture-photo.test.ts` : à la souris, Nadia photographie la facture ; la fenêtre dit ce qui a
  été lu, où, et le total recompté ; enregistré, l'achat calculé par le serveur tombe **au millime** sur le
  total lu (332,222 DT) ; un fichier qui n'est pas une facture se refuse ; sur un téléphone, tout tient dans
  l'écran et le parcours va jusqu'à l'achat pré-rempli. Photos dans `dist/photos/lecture-*.png`.
- `tests/web/rendu.test.ts` : l'écran d'achat, au téléphone et à l'ordinateur.
- 44 preuves (`tests/preuves.sh`, brique 84) : chaque défaut remis fait tomber son test.

## Le parcours du 05/10/2026 : un commerçant à la souris, puis le lot corrigé

La méthode de Skander (05/10/2026) : faire soi-même le parcours entier d'un domaine, comme un commerçant tunisien,
noter chaque défaut, puis corriger le lot d'un seul envoi, avec ses tests et ses preuves. Nadia (Boulangerie Ben
Youssef), sur son portable (1366 × 768) : le fournisseur, la facture d'achat, la TVA, la retenue, le règlement, la
commande puis la réception en deux fois, la facture depuis les réceptions, l'avoir, la photo d'une facture, la demande
de prix. Trente et un constats (A1 à A31). Le code : `web/v10/achats-lot.txt` (les écrans), `web/public/plateforme/ecrans.css`
(une feuille chargée après les autres, pour ce qui se corrige à toutes les largeurs), `serveur/v10/accords.ts` (la règle
de la réception).

**Corrigé dans le lot :**

- **Le bouton retour mort** (A17) : dessiné mais jamais branché sur quatre pages (commande fournisseur, réception, liste
  de prix, groupe). Un bouton retour que sa page n'a pas branché répond maintenant, avec ce qu'il affiche ; un bouton
  branché garde son geste.
- **L'unité « Autre… » d'une commande** (A13, A12) : rien ne s'ouvrait, la ligne gardait « __autre__ », imprimé tel quel
  sur le bon de commande (« 40 __autre__ »). « Autre… » ouvre la saisie libre comme sur une facture ; pendant une
  recherche, il reste proposé avec ce qu'on a tapé (« Autre : « ballot » »), et la saisie arrive préremplie ; une unité
  tapée rejoint la liste des autres lignes ; une ligne d'avant enregistrée avec « __autre__ » se relit sans unité.
- **La recherche des listes** (A19) : ce qui commence par la frappe vient d'abord, puis ce dont un mot commence par
  elle, puis le reste ; un mot tapé en entier passe devant un mot qui le contient (« 118 » choisit FA-2026/118, pas
  FA-2026/1187). « Mati » puis Entrée choisissait « Formation ».
- **La catégorie créée depuis un achat** (A5) : elle était retenue, mais le champ restait sur « — Choisir une catégorie
  — ». Elle paraît maintenant dans le champ et dans la liste. Et **« Achats de matières premières »** rejoint les
  catégories de départ (A4) : celle d'une boulangerie, d'un restaurant, d'un atelier. Une catégorie classe la dépense,
  elle ne choisit aucun compte (le rattachement comptable : **À VÉRIFIER** avec un comptable).
- **Ce qu'une réception fait entrer en stock** (A16, A16 bis) : « la marchandise suivie est entrée en stock » se disait
  même quand rien n'était suivi. Le message et le bandeau de la facture comptent maintenant sur les mouvements de stock
  eux-mêmes (la fonction de la page Stock) : rien (« le stock ne bouge pas », et comment suivre un article), une ligne,
  ou une partie des lignes.
- **Une commande en brouillon qui reçoit** (A18) : « Recevoir » la fait partir (« envoyée ») au même geste, avec
  l'accord qu'il lui faut au-delà du montant permis (brique 114) ; une commande qui a reçu ne se remet plus en
  brouillon ni en demande de prix. **Et le serveur le tient, quoi que l'écran envoie** : une réception ne se valide pas
  sur une commande en brouillon ni sur une demande de prix, pour personne, propriétaire compris ; le refus dit la
  commande et le geste qui débloque, et rien n'est enregistré. La commande qui part dans le même envoi que sa réception
  (le geste « Recevoir ») reçoit.
- **L'invitation « Première fois sur cette page ? »** (A1, A2, A27) : posée sous « Guide-moi », elle couvrait le premier
  champ de la page (le fournisseur d'un achat, le texte d'une page vide, les colonnes d'une liste), et le clic donné pour
  écrire tombait sur elle. Elle se pose dans le coin bas droit de l'écran (au téléphone, en bas, toute la largeur), et
  « Guide-moi » s'allume tant qu'elle est là. La caisse tactile garde la place d'avant (ses tuiles et son ticket
  remplissent l'écran).
- **La fiche d'un fournisseur à 1366 px** (A28) : la page défilait de côté et « Coordonnées » sortait de l'écran, coupée.
  Une colonne de la grille ne grandit plus avec son contenu ; en dessous de 1620 px d'écran, la liste de ses achats
  prend toute la largeur (le net à payer et le reste sont ses dernières colonnes) et les coordonnées passent dessous.
  L'instrument des écrans (`tests/web/rendu.test.ts`) passe désormais par une fiche fournisseur et une fiche client
  remplies.
- **Le règlement** (A7, A9) : « la déclaration d'août » (l'élision), et la phrase dit où s'établit l'attestation de
  retenue qu'on remet au fournisseur : sur TEJ, la plateforme du ministère des Finances (**À VÉRIFIER** avec un
  comptable). SkanFact ne l'établit pas : une phrase qui promettait sans dire où. (Depuis la 1.390.416, il prépare le fichier à déposer : « Les
  retenues sur TEJ », plus bas.)
- **« Joindre un justificatif »** (A26) : visible partout, il refusait toujours (« pas encore dans la version en ligne »).
  Il se cache, et avec lui ce qui réclamait un justificatif qu'on ne peut pas joindre : le contrôle de clôture
  « n achats sans justificatif », le filtre « Sans justificatif », l'étape de la visite « Saisir une facture d'achat »
  (elle se saute, la visite passe au fournisseur). Ils reviendront avec la brique « pièces jointes en ligne »
  (proposée à Skander).
- **L'avoir d'un fournisseur** (A20, A21) : son objet invite à dire ce qu'il corrige ; il n'a pas d'échéance de paiement
  (le champ se cache) ; rattaché depuis la liste, il reprend la facture qu'il corrige (devise, catégorie, lignes,
  affaire, retenue), tant qu'aucune ligne n'est saisie ; « Tu as modifié cet avoir sans enregistrer » le nomme.
- **Une facture lue en photo sans échéance** (A25) : l'échéance se calcule comme pour un achat neuf, avec le délai du
  fournisseur.
- **« Enregistrer » d'un long achat** (A6) : une barre « Modifications non enregistrées · Enregistrer » suit la saisie en
  bas de la page, quand une modification attend et que le bouton du haut n'est plus à l'écran (un seul bouton principal
  en vue).
- **La commande fournisseur** (A10, A11, A14) : la désignation prend la place que laissent les autres colonnes, qui
  gardent leur largeur quand le total grandit ; la date et la référence portent leur bulle « i ».
- **La demande de prix** (A29 à A31) : sans prix, pas de « Total TTC 0,000 » (une phrase dit que les prix se saisissent
  à la réponse du fournisseur) ; la colonne dit « Prix répondu HT » ; l'étape suivante (le bouton principal) est
  d'envoyer la demande (PDF), et « Commander » le devient quand les prix sont là ; le message nomme la demande de prix.

**Pas corrigé ici, et pourquoi :**

- A3 (« 0.000 » avec un point dans un champ de nombre) : le navigateur de l'environnement de test était en anglais ;
  en français, il écrit « 0,000 ». Rien à corriger.
- A8 (le chèque à échéance, courant chez les fournisseurs) et A22 (saisir le TTC d'une dépense : STEG, SONEDE, un
  ticket) : deux propositions à Skander, pas des défauts.
- A15 (« MF » vide sous le nom de l'entreprise, sur le bon de commande comme sur les factures) : le lot « détails des
  factures », qui le règle pour toutes les pièces.
- A23 (l'échéance vide d'une dépense) : voulu (un ticket est payé sur le moment).
- A24 (le téléphone et l'adresse lus sur la photo, pas repris dans la fiche créée ; un point final parasite dans une
  désignation) : à faire avec la lecture des factures.
- Un avoir créé depuis une facture d'achat reprend ses lignes avec leur marque « reçue » (comportement de la v10) : à
  regarder avec le lot des réceptions.

**Ce qui le prouve :**

- `tests/web/achats-lot.test.ts` : le parcours de Nadia, à 1366 px (la commande, l'unité « ballot », la réception en
  deux fois, la facture depuis les réceptions, la catégorie, « Enregistrer » en bas, le règlement d'août, l'avoir, la
  photo, la liste des achats et sa visite, la clôture, la fiche du fournisseur), et la demande de prix (avec une commande
  d'avant enregistrée avec « __autre__ »). Les données discriminent : 500 sacs à 0,095 ; 12 sacs à 38,750 (7 %) ;
  45 jours chez le fournisseur d'emballages (le délai par défaut est 30) ; « Mati » avec une catégorie à soi rangée en
  dernier ; deux factures FA-2026/118 et FA-2026/1187.
- `tests/v10/reception-commande.test.ts` : la règle du serveur (brouillon, demande de prix, envoi commun, commande
  partie).
- `tests/web/rendu.test.ts` : la fiche fournisseur et la fiche client, au téléphone et à l'ordinateur.
- 47 preuves (`tests/preuves.sh`, « Le lot achats ») : chaque défaut remis fait tomber son test.

## La lecture par l'IA de Claude (1.158.0, 27/10/2026)

*Décidée par Skander le 24/10/2026, branchée le 27/10/2026 (`docs/cadrage/README.md`, `05` § 4.3).*

**Où elle vit.** `serveur/achats/lecture-ia.ts` : l'appel à l'API d'Anthropic (la bibliothèque officielle
`@anthropic-ai/sdk`), la consigne, la forme imposée de la réponse (sortie structurée, relue par zod), et la
proposition rendue à la relecture de la v10 sous la même forme que la lecture sur nos serveurs. La route est la même
(`POST /entreprises/:e/achats/lecture`), avec `ia: true` quand la personne a dit oui pour ce fichier.

**Quand elle sert.** Les trois à la fois : le serveur a la clé (`ANTHROPIC_API_KEY` dans son environnement), l'entreprise
ne l'a pas coupée (`company.lectureIA`, Paramètres › Données et sécurité › « Lecture des factures d'achat »), et la
personne a répondu « Lire avec l'IA » à la question posée avant l'envoi. Sinon, la photo se lit sur nos serveurs
(Tesseract), comme avant. Si l'IA ne répond pas (panne, refus, réponse hors forme), la photo se lit sur nos serveurs et
la première remarque le dit ; sans lecteur sur le serveur, rien n'est lu et la phrase le dit.

**Ce qui part, compté.** L'image ou le PDF de la pièce, la consigne (`CONSIGNE`) et la phrase « Lis cette pièce
d'achat. ». Les clés du corps envoyé sont fixées par un test (`model`, `max_tokens`, `system`, `messages`,
`output_config`, `fallbacks`) ; la bibliothèque ajoute ses en-têtes techniques (sa version, le système et la version de
Node de notre serveur). Rien de l'entreprise : notre matricule se reconnaît au retour, ici.

**Les réglages.** `ANTHROPIC_API_KEY` (la clé, créée sur console.anthropic.com) ; `SKANFACT_IA_MODELE` (le modèle,
`claude-opus-5-5` par défaut). Les refus de sûreté passent au modèle de secours d'Anthropic (`fallbacks: "default"`).

**Les garde-fous.** Rien ne se devine (une case illisible revient vide ; un nombre ou une date hors de la forme
demandée est refusé) ; chaque doute revient avec ses valeurs possibles, et se tranche d'un clic sur « Ce que SkanFact a
compris » ; une quantité ou un prix douteux se départage par le recomptage du hors-taxes (« avec 6, les lignes tombent
juste » ; « ce n'est donc pas 8 : choisis 6 ») ; le total est recompté au millime (deux chemins, un chiffre). La pièce
remplie dit en ambre ce qui reste à comparer avec la photo, ou, tout tranché, que tout l'a été (et « au millime »
seulement si les totaux tombent juste).

**Les factures écrites à la main** (1.159.0, demande de Skander : « ça arrive en Tunisie ») : la consigne dit que la
pièce peut être un carnet à souches, un bon rempli au stylo, des chiffres ajoutés à la main, en français ou en arabe,
photographiée de travers ; l'écriture se lit comme l'imprimé, et un chiffre douteux revient en doute à trancher. La
lecture sur nos serveurs (Tesseract) ne lit pas l'écriture à la main : pour ces pièces, l'IA est le seul chemin.

**Les limites de l'API, tenues** (1.159.0). La sortie structurée n'admet que 16 champs « union » (un type en liste comme
`["string", "null"]`) et 24 facultatifs par requête, sinon l'appel est refusé (erreur 400). La 1.158.0 en avait 19 :
chaque lecture par l'IA partait en erreur et repassait sur nos serveurs, sans que rien ne l'écrive (essai de Skander
sur `dev.skanfact.tn`, 27/10/2026). Une case absente revient donc vide (`""`), le rang d'un doute hors des lignes vaut
0, et le serveur les range en `null` ; un test compte les unions et les facultatifs de ce qui part. Une image de plus
de 5 Mo est refusée : la copie envoyée à l'IA d'une photo lourde est réduite à 2 400 points au plus long côté, en JPEG
(le justificatif joint reste l'original). Un échec de l'IA s'écrit dans le journal du serveur (la raison et le message
de l'API, jamais la pièce ni la clé) : `journalctl -u skanfact-dev | grep "lecture par l'IA"`.

**Le parcours de la maquette** (1.160.0, `docs/maquettes/achat.html`, états « Lecture intelligente · en cours »,
« · à vérifier », « Lue par l'IA · pièce remplie »). Pendant la lecture : la photo (ou la première page du PDF) avec la
raie qui la balaie, et les étapes qui se cochent, une fois la réponse reçue, avec ce qui a VRAIMENT été lu (le fournisseur
reconnu et comment, les lignes comparées au catalogue, le total recompté) ; la page ne prétend pas savoir où en est le
serveur avant. « Ce que SkanFact a compris » : chaque doute que l'IA sait situer porte un numéro (« zone 1 ») posé sur la
photo (`zone`, en millièmes de l'image, vérifiée au serveur ; rien pour un PDF) ; un fournisseur inconnu se crée sur place
(« + Créer « … » », avec son matricule) ; la catégorie se choisit dans la page ; le contrôle dit le TTC avec la bonne valeur
(« avec 6 × « Cartouches d'encre », le total tombe juste : 647,646 ») ; « Justificatif » en haut montre la pièce en grand.
La pièce remplie : la pastille « Lue par l'IA · à vérifier », les cases douteuses en ambre jusqu'à ce qu'on les touche, le
bandeau qui nomme chaque doute avec ses valeurs (« 6 ou 8 ? »), « N cases lues sur la photo à vérifier » dans « Avant
d'enregistrer », et le justificatif montré à droite (la photo, ses zones, ou la première page du PDF). Le toast compte ce que
le bandeau compte, et nomme le fournisseur à choisir. **Écarts assumés** : la maquette dit « Tu peux quitter cet écran : la
lecture continue, et la pièce t'attend dans tes brouillons » ; quitter arrête la lecture, et garde la photo dans le brouillon de
l'appareil (1.390.387, « Le modèle lit, le code calcule »). Le bouton « Annuler la dernière modification » (↶) de la maquette n'est pas
encore sur l'achat.

**Avant la production.** La clé ne se pose sur `app.skanfact.tn` qu'après l'autorisation de transfert de l'INPDP ;
d'ici là, `dev.skanfact.tn` seulement, avec des pièces d'essai. **À VÉRIFIER** : ce qu'Anthropic garde des images, et
le coût par lecture (`09` § 4).

**Ce qui le prouve :** `tests/achats/lecture-ia.test.ts` (ce qui part, la forme, les refus, le recomptage, quand l'IA
sert et quand elle ne sert pas) et `tests/web/lecture-ia.test.ts` (à la souris : la question, les doutes tranchés, le
bandeau, le réglage coupé, la photo lourde réduite) ; 25 preuves (`tests/preuves.sh`, « ia 1 » à « ia 25 »).

## Seule l'IA lit (1.160.0, 27/10/2026)

Skander, après un essai sur `dev.skanfact.tn` : « dans la lecture de la photo on fait que lecture ia, et pas avec le
serveur, car celle du serveur est nulle et se trompe ». La lecture sur nos serveurs (Tesseract et Poppler,
`serveur/achats/lecteur.ts`, `serveur/achats/lecture-facture.ts`, `banc/lecture/`, ses pièces d'essai et leurs 30 preuves)
est **retirée**. Elle servait encore de repli quand l'IA ne répondait pas : une lecture fausse qu'on croit juste coûte plus
cher qu'une case vide.

- **La route** (`POST …/achats/lecture`) ne lit que par l'IA : sans clé sur ce serveur, « la lecture par l'IA n'est pas
  branchée » (503) ; coupée par l'entreprise, « coupée dans les paramètres… Rallume-la dans Paramètres › Lecture des
  factures d'achat » (409) ; sans l'accord de la personne pour CE fichier, rien ne part (409). Une panne ou un refus de
  l'IA ne se rattrape plus : rien n'est lu, la phrase le dit (503 se réessaie, 422 non). Le format et le poids se
  contrôlent toujours avant l'envoi ; un commercial ne lit pas.
- **L'écran** : la carte s'appelle « Lire avec l'IA » (✨, la maquette) ; coupée, elle reste et dit « coupée dans tes
  paramètres : un clic pour la rallumer », et mène au réglage. Sans l'IA, une photo glissée se joint et la pièce se saisit
  à la main. Un échec ouvre « La photo n'a pas pu être lue » : « Réessayer » (une panne) ou « Joindre et saisir à la main ».
  Le réglage montre deux voies : « Lire avec l'IA de Claude » et « Saisir à la main · toujours là ».
- **Le fournisseur lu qui n'est pas dans la liste se crée d'un clic** (Skander : « proposer créer directement si le
  fournisseur n'y est pas, pas que dans la liste ») : « + Créer « … » » à côté de la liste, avec le nom et le matricule
  lus ; la ligne dit ensuite « nouveau · fiche créée depuis la pièce », et le toast offre « Annuler » (la fiche s'en va tant
  qu'aucun achat ne la porte). Dessiné d'abord : maquette achat, état « Lecture intelligente · fournisseur nouveau » ; le
  réglage, maquette `complements.html`.
- **Ce qui reste à Poppler** : relire dans les tests les PDF que fait le serveur (`tests/socle/pdf.test.ts`). Tesseract
  n'est plus installé (installateur, GitHub, sessions) ; les anciennes tâches d'entretien `0002` et `0006` restent telles
  quelles (déjà jouées sur le VPS ; le paquet peut y rester sans gêne).

**Ce qui le prouve :** `tests/achats/lecture-ia.test.ts` (l'accord, la coupure, sans clé, la panne sans repli, le format
et le poids, les droits) ; `tests/web/lecture-ia.test.ts` (« Créer » d'un clic et « Annuler », la carte coupée qui mène au
réglage et revient « facultatif » une fois rallumée) ; les parcours J2 et téléphone lisent la facture d'essai de la
quincaillerie par l'IA jouée (`tests/donnees/lecture/ia-quincaillerie.ts`). Preuves : les cinq de la route (début du bloc
« Brique 84 »), « ia 1 », « ia 2 », « ia 8 » retournées, et « ia 26 » à « ia 31 ».

## Le modèle lit, le code calcule (1.390.387, 23/12/2026)

Deux essais comptables ont trouvé des chiffres faux que rien ne redemandait : un ticket de quincaillerie dont les prix sont
TTC enregistré 19 % trop cher (93,000 DT devenus 110,670), une facture allemande et une facture au forfait, sans TVA, remplies
à « 19 % · lue », coche verte. L'écart se voyait à la lecture, puis se perdait : le bandeau disait « aucune case douteuse ».

**La règle.** L'IA rend les faits tels qu'ils sont écrits ; `modules/socle/moteur/lecture-piece.js` calcule et vérifie, le
même code à l'écran et au serveur. Ce qui est lu ne se corrige jamais en silence.

- **Hors taxes ou TTC.** Les deux se calculent ; les prix sont TTC quand c'est ainsi qu'ils retombent sur TOUS les totaux
  imprimés (hors taxes, TVA, TVA de chaque taux, total). Ce que l'IA croit (`prixLignes`) ne sert qu'à départager. La remise en
  pied, le timbre et la FODEC s'essaient de même. L'écart admis pour choisir est celui d'un arrondi **qui a pu se faire**
  (1.390.390) : un demi-millime (un demi-centime en devise) par ligne dont quantité × prix ne tombe pas juste, rien pour une ligne
  exacte ; plus, pour une quantité à deux décimales ou plus (22,68 L), le demi-pas de sa dernière décimale fois le prix, vingt
  millimes au plus ; la TVA, comptée par taux ou ligne par ligne, à un pas près. Un prix mal lu de cinq centimes n'est pas un
  arrondi : il ne s'étale pas sur les autres lignes.
- **Des montants négatifs font un avoir**, à confirmer, quoi que l'IA en dise (1.390.390) ; dite « facture », la pièce garde sa
  case ouverte. Un avoir aux lignes négatives se compte en positif, que ses totaux le soient ou non.
- **Le timbre se compte une fois** (1.390.390) : lu aussi comme une ligne, la ligne s'écarte ; écrit à part du « Total TTC », il ne
  s'y ajoute que si la pièce le prouve (son net à payer, ou son hors taxes et sa TVA qui font ce total). Sinon le total imprimé
  reste, l'écart se dit, et vider « Timbre et frais » l'éteint.
- **Un seul taux au pied qui ne couvre pas toute la pièce** (une ligne exonérée qui ne le dit pas ; 1.390.390) : la base imprimée
  désigne les lignes taxées, proposées ; chacune se tranche. Une FODEC avec plusieurs taux entre dans la base que la pièce imprime.
- **Le total de l'achat se compare au millime**, au total TTC ET au net à payer ; le hors taxes et la TVA de chaque taux, à
  l'arrondi près des lignes qui s'arrondissent. Quand le total ne PEUT pas tomber au millime (un prix unitaire tenu à six décimales sur plus de 1 600
  unités, une TVA au centime en devise), le bandeau dit de combien, sans question.
- **Un reste se répartit à la plus petite unité de la monnaie** (1.390.488) : une usine imprime parfois des dollars au millième,
  l'achat se compte au centime. Ce qui est en dessous n'est à aucune ligne : il se dit dans l'arrondi (« à 0,006 près »).
- **Un taux que la pièce n'écrit pas** se propose, et se tranche ; il ne se dit jamais « lu ». Une pièce sans aucune TVA
  propose 0 %.
- **Une ligne dont le TTC fait foi** (`ttcTicket`, `ttcLu`) garde le total payé quand on change son taux.
- **Un avoir** en photo se lit avoir, en montants positifs, rattaché à la facture qu'il nomme, et se confirme.
- **La retenue à la source** (1.390.391) suit une seule règle (`poserRetenueLue`, app-1.js) par les trois portes, la photo, le
  fichier El Fatoora et la série : le taux de la fiche du fournisseur à la date de la pièce (0 le jour d'une attestation), celui de
  la facture visée pour un avoir rattaché, puis le seuil. Un taux choisi à la main reste. La page annonce la retenue de l'achat
  qu'elle remplira ; en devise, le seuil (en dinars) attend le taux de change, et elle le dit. Avant, la photo seule et le fichier
  perdaient la retenue que la série gardait : un achat déjà enregistré ainsi ne change pas tout seul.

**Le doute reste jusqu'à l'enregistrement.** Une seule liste de cases à revoir (`resteDeLecture`,
`modules/socle/ecrans/entreprise/lecture.js`) sert le titre, le bouton, le bandeau, « Avant d'enregistrer », « Vérifier case par
case » et « Vérifier en série ». Ce qui ne retombe pas se recompare à chaque frappe, et l'enregistrement le redemande : « Corriger »
d'abord, « L'enregistrer quand même » reste possible (la pièce peut se tromper). « Tout a été vérifié » ne se lit que quand les
totaux tombent juste, net à payer compris. La même facture déjà saisie (même fournisseur, même numéro) se dit dès la lecture. Et la
même facture photographiée deux fois dans la série (02/01/2027) : la seconde se dit « En double ? », nomme l'autre photo, et n'est
jamais dans « Enregistrer les N sans doute » (les deux partaient, et la TVA se comptait deux fois). La règle est celle de la saisie
(`C.achatDoublon`). Essai : `tests/web/serie-en-double-1390-530.test.ts` ; preuves V257K à V257P.

**Un achat lu ne se perd pas.** La photo choisie, l'écran « Ce que SkanFact a compris » et la pièce remplie se gardent comme un
achat tapé : sur « mon ordinateur », dans le brouillon de l'appareil, avec sa photo et ses doutes ; sur un poste partagé, la
question se pose avant de quitter. Une facture de la pile saisie à la main aussi (1.390.390) ; enregistrée, elle garde sa photo.

**Ce qui part ne change pas** : la même image, la même demande, à la même IA. La consigne demande de lire plus de choses sur
cette pièce : la nature (facture, ticket, avoir), la facture qu'un avoir corrige, si les prix des lignes sont écrits TTC, la TVA de
chaque taux au pied, la remise en pied, et le montant de chaque ligne tel qu'écrit.

**L'import avec l'IA.** Un classeur sans colonne de TVA n'est pas une facture sans TVA : le TTC écrit dans le fichier donne la TVA
(TTC moins hors taxes moins timbre) ; sans lui (`ttcEcrit` faux : le serveur l'a refait du hors taxes), la ligne dit « choisis le
taux » et ne se coche pas. **Sauf chez qui ne récupère pas la TVA** (au forfait, exonéré) : son registre n'a que des montants payés,
rien n'est à choisir, la ligne se coche. L'achat qu'une ligne ferait se compare au TTC du fichier.

**À VÉRIFIER avec un comptable** : la TVA d'un simple ticket se récupère-t-elle ? la FODEC entre-t-elle dans la base de la TVA
d'un achat (les deux façons de l'écrire se rencontrent, SkanFact suit celle qui retombe sur la pièce) ? la colonne d'un classeur vraiment
intitulée « hors taxes », chez une entreprise au forfait, donne-t-elle le montant payé ? **Une lecture faite avant
la 1.390.387** et déjà dans la pile se recalcule comme une neuve ; un achat déjà enregistré ne change pas tout seul.

**Ce qui le prouve** : `tests/achats/lecture-calcul-1390-387.test.ts` (le calcul, six mille pièces au hasard, les deux moteurs
comparés), `tests/web/lecture-verifiee-1390-387.test.ts` (à la souris et au téléphone), `tests/moteur/import-achats-ia-1390-295` ;
preuves V26A à V26K, V26ZA à V26ZR (la relecture du 23/12/2026, 1.390.390), et V34A à V34G (la retenue, 1.390.391).

## La revue des écarts de la maquette (1.161.0, 27/10/2026)

Skander : « vérifie que tu n'as rien oublié de la maquette achat, fais une revue sur les écarts ». Les 21 états de
`docs/maquettes/achat.html`, ses fenêtres « Ouvrir » et son tableau « Rien de perdu » ont été posés à côté de l'écran,
texte et capture. Ce qui manquait, et ce qui est fait :

| Écart | Ce que fait l'écran maintenant |
|---|---|
| La carte du fournisseur | « paie à réception » (plus « paie à 0 jour ») ; « exonéré de retenue jusqu'au … (attestation n° …) » ; « factures électroniques : oui (El Fatoora) » quand une de ses pièces est arrivée avec son fichier XML (ce qu'on sait, jamais supposé) ; la retenue dit « aucune · exonéré » |
| L'échéance | « Échéance », et dans la case « à réception » ou « · de sa fiche » |
| La dépense | « Référence du ticket » (facultatif) ; « Payée » à la place de l'échéance : **à la caisse, le jour même** (par défaut), par carte, ou pas encore ; sans fournisseur, la carte « Dépenses diverses · sans fournisseur : un ticket, un reçu » ; la phrase du montant payé de la maquette |
| La devise | une seule puce : « Devise Euro · 1 € = … DT » |
| Les règlements | le compte de chaque règlement, « + … retenus » sous le montant, « Enregistrer un règlement » dans le titre, le menu « ⋯ » de la ligne, l'attestation qui se coche et **s'imprime** d'ici |
| La fenêtre d'un règlement | la retenue en titre (« Ce règlement retient … (1,5 %) : tu les reverses avec la déclaration de … »), puis ce que le fournisseur reçoit |
| L'avoir | « Remboursement » : montant de l'avoir, déduit d'une facture, remboursé, à récupérer ; le conseil « il vient en moins » ne se montre plus que sur un avoir neuf |
| La frise | « Saisie · 24/10 · par Sarra » (le prénom de l'auteur, lu au serveur pour les seuls achats que la personne lit) ; le justificatif dit ce qu'il est (le fichier signé, le PDF, la photo) ; la dépense dit ce qu'elle a payé ; « attend le ticket » |
| La facture électronique | **le fichier XML se joint à l'achat**, gardé dix ans (base `0178`) ; la pièce remplie le dit (pilule « Lue depuis El Fatoora », bandeau de la maquette) ; le justificatif se montre comme la feuille qu'il décrit, relue du fichier lui-même |
| La réception | « Voir la réception » à côté de la phrase « Saisie depuis la réception … » |
| La demande du cabinet | le bandeau « Aucun justificatif » dit « Hatem, de ton cabinet, te l'a demandé le 22/10 dans votre fil » quand une demande non reçue cite le numéro ou la référence de la pièce |
| ↶ Annuler | le bouton de la maquette et Ctrl Z (Ctrl Maj Z ou Ctrl Y pour rétablir), jamais pendant qu'on tape dans une case ; « Rétablir » dans le toast ; les justificatifs et les règlements ne se défont pas ainsi (ils ont leurs gestes) |
| Brouillon gardé à chaque frappe | voir ci-dessous |

**Trois décisions (27/10/2026, en appliquant la maquette validée par Skander).**

1. **Une dépense neuve s'enregistre réglée.** Un ticket se paie sur le moment : « à la caisse, le jour même » (espèces) par
   défaut, « par carte », ou « pas encore : à régler plus tard ». Le règlement porte la date et le montant de la dépense, dans
   sa devise ; il se voit, se corrige et se supprime dans « Règlements » comme tout autre. Avant, une dépense neuve restait
   « à payer » et demandait un second geste.
2. **Le XML d'une facture électronique est un justificatif.** Une pièce jointe peut être une photo, un PDF ou ce fichier. Le
   serveur ne prend qu'un vrai fichier El Fatoora : un en-tête XML, l'élément principal `TEIF`, et rien qu'un navigateur
   exécuterait (ni script, ni SVG, ni XHTML, ni entité) ; il s'ouvre en texte brut.
3. **Le brouillon d'un achat neuf vit sur l'appareil, pas parmi les achats.** Un achat enregistré compte (TVA, stock,
   écritures) : un brouillon ne peut pas s'y ranger comme celui d'une facture. Sur « mon ordinateur » (la session gardée), il
   se garde chiffré, comme la copie hors ligne, 1,5 s après la dernière frappe ; l'onglet fermé, la pièce neuve propose
   « Reprendre » ou « Le jeter » (une semaine au plus). Il s'efface quand l'achat s'enregistre ou se jette, à la
   déconnexion, et avec l'entreprise. Sur l'ordinateur d'un autre, rien ne se garde, et « brouillon gardé » ne se dit pas.

**Écarts assumés.** « paie à 30 jours fin de mois » : la fiche d'un fournisseur ne connaît pas « fin de mois », la puce dit
« paie à 30 jours ». « Reçue · papier » : rien ne dit qu'un PDF est le scan d'un papier, la frise dit « PDF ». « Signature
électronique vérifiée · TTN » : SkanFact voit qu'un fichier est signé, il ne vérifie pas la signature, il ne le dit donc pas
(la feuille dit « chaque montant recompté au millime »). « Ce qu'on te doit de la fiche d'InfoTech » : la fiche d'un
fournisseur n'a pas cette rubrique, la phrase dit « … te le doit ». « elle le verra » (Amel) : SkanFact ne devine pas le
genre d'une personne, la phrase garde « ton cabinet le verra ».

**Ce qui le prouve.** `tests/web/achat-ecarts.test.ts` (la carte du fournisseur, les règlements, le remboursement, la frise,
la demande du cabinet ; ↶ et « Rétablir », Ctrl Z ; le brouillon repris sur « mon ordinateur »), `tests/web/debutant.test.ts`
(la dépense payée à la caisse, vue au serveur), `tests/web/complements.test.ts` (le XML joint, vu au serveur sous son type),
`tests/socle/pieces-jointes.test.ts` (un TEIF se joint ; un SVG, un autre XML, un script, une entité, non),
`tests/web/achats-lot.test.ts` (la retenue en titre de la fenêtre du règlement) ; leurs preuves dans `tests/preuves.sh`.

## 1.390.388 : le seuil dès la naissance, la devise du ticket

- Un achat **neuf** porte le seuil de la retenue dès qu'il naît (`newPurchase`, `duplicatePurchase`), et plus seulement quand
  l'éditeur s'ouvre : une facture rangée depuis la pile, depuis des réceptions, ou copiée d'une pièce ancienne retenait 1 %
  sous 1 000 DT. Un achat déjà enregistré ne change pas.
- « Montant payé (TTC) » d'une dépense dit **sa** devise et se compte au centime en euros ; la note dit combien cela fait en
  dinars au taux tapé (89,40 EUR, soit 304,854 DT).

## La douchette dans les achats (1.390.386, 23/12/2026)

La liste « Ajouter un article du catalogue » cherchait le nom et la description : un code scanné ne trouvait rien, et « + Nouvel
article » en faisait la désignation. La facture de vente et la caisse, elles, connaissaient le code.

- **Le code et la famille se cherchent** dans la facture d'achat, la commande fournisseur, les modèles, le transfert, le mouvement de
  stock, les numéros de série, l'état du stock, l'inventaire et la recherche générale (`choixArticles`, un seul fabricant). Le code
  exact passe en tête.
- **On scanne à la suite.** Après un code, la liste se rouvre, le curseur dedans (achat et commande). Le même code relu ajoute 1 à sa
  ligne.
- **Un code inconnu** (8 à 14 chiffres) n'ajoute rien : la liste le dit, et le suivant l'efface. « + Nouvel article » le met dans la
  case du code, le nom reste à donner ; l'article créé, la liste le connaît et se rouvre.
- **Un article archivé ne se propose plus sur une pièce** ; ce qu'il en reste se sort, se transfère et se compte encore, dit « archivé ».
  Son code scanné le nomme (1.390.391) : « « Tong corail » est archivé », avec « Le remettre au catalogue » dans la liste, « Le remettre et l'ajouter »
  quand le code est scanné ailleurs sur la pièce (1.390.400).
- Recevoir une commande en scannant est fait (1.390.399 à la douchette, 1.390.400 au téléphone ; `docs/scannette.md`). Sur un achat déjà enregistré,
  seule la case Désignation trouve le code.

Test : `tests/web/achat-douchette-1390-386.test.ts`.

## Les frais d'approche (1.390.360, repris en 1.390.401)

Une facture de frais (transitaire, quittance de douane, transport) se rattache à l'achat de marchandises qu'elle concerne
(`approchePour`). Son écriture ne change pas : elle va au compte de sa catégorie de dépense, sinon au 606.

- **Ce qui se répartit** : ses charges et ses frais, hors TVA récupérable, au prorata de la valeur des lignes « stock » de l'achat,
  saisies directement ou entrées par une réception. La part d'un article non suivi en stock reste une charge ; si aucun ne l'est,
  rien ne se répartit et l'écran le dit.
- **À partir de quand** : la date de la facture de frais. Le coût moyen monte ce jour-là ; la part des articles déjà vendus compte
  au mois de la facture de frais, jamais au mois de la vente.
- **Un mois clôturé ne bouge plus.** Une facture de frais d'un mois clôturé se rattache encore : elle compte au premier jour ouvert
  (`approcheDepuis`, posé par `rattacherFrais`), et la phrase le dit. Une fois comptée dans un mois clôturé, elle ne se détache plus.
- **Au résultat simplifié**, ces frais restent dans « Charges » ; ce qui est passé dans le coût des articles se retranche à part
  (« Frais d'approche passés au stock »), et compte à la vente.
- Exemple : 100 lampes à 10,40 dollars (3,15) et 600 DT de transit : 32,760 puis 38,760 l'unité.
- **Le même coût pour tous ceux qui voient les coûts** : le commercial et le caissier ne lisent pas les achats, mais reçoivent ce qui fait ce
  coût (les frais, l'achat qu'ils concernent, la réception que la facture couvre), sans fournisseur ni numéro (`SOURCES_DU_STOCK`,
  `serveur/v10/droits.ts`). Le magasinier, aucun montant.
- **Un achat qui porte des frais ne se supprime pas** : l'écran nomme la facture de frais et l'ouvre, le serveur refuse aussi. Détachée, il part.
- **Reste ouvert** : la part d'une machine (immobilisation) n'est pas retirée, toute la douane va aux marchandises de l'achat ; la
  répartition au poids ou au volume n'existe pas ; une seule case par facture de frais, donc un seul achat.

## Les retenues sur TEJ (1.390.416)

TEJ est la plateforme de l'administration fiscale où toute entreprise dépose, avant la fin du mois qui suit, un certificat par retenue
qu'elle a faite (obligatoire pour toutes depuis le 01/01/2026). Elle lit un fichier XML. SkanFact le prépare à partir des achats ; il ne dépose
rien : la personne prend le fichier, le dépose elle-même, puis le note.

*Sources, lues le 24/12/2026 : le cahier des charges « Retenues à la source » (septembre 2026, format V2.0) et ses schémas. Là où les deux se
contredisent, le schéma gagne. **À VÉRIFIER** au premier dépôt réel.*

- **Un certificat par règlement** (`moteur/tej.ts`) : la retenue naît quand on paie. Une facture réglée en deux fois a deux certificats, dans deux
  fichiers si les mois diffèrent. Sa référence (`SF-…`) vient du règlement : elle ne bouge plus, même si on le retire puis le remet (« Annuler »).
- **La retenue du livre, au millime** : elle n'est jamais recalculée (`retenueAuFil`) ; le hors taxes et la TVA la suivent, pour que chaque ligne
  tombe juste comme le cahier le demande. Certificats + « hors du fichier » = la retenue du mois.
- **Rien ne se tait** : un fournisseur étranger, une facture en devise, un remboursement, une régularisation d'avoir se déposent à la main sur
  TEJ ; ils sortent à part, avec leur montant.
- **La nature** de ce qu'on paie (honoraires, loyer, achat…) donne le code de TEJ : la règle `retenue.natures` (douze natures, codes et taux du
  cahier ; commissions, courtages et autres activités non commerciales y ont chacun la leur depuis la 1.390.417, que la déclaration de l'employeur
  range ailleurs). L'achat porte la sienne (`natureRS`, colonne `nature_rs`). Un taux différent de celui de sa nature se signale, il ne bloque pas.
- **Ce qui manque retient le fichier** et se nomme à son certificat : la nature, l'adresse, l'e-mail, le téléphone, le matricule ou la carte
  d'identité avec la date de naissance. La fiche du fournisseur les garde (`cin`, `naissance`, `resident` ; `serveur/v10/fiche-tiers.ts`).
- **Un premier dépôt, puis des rectificatifs** (`serveur/achats/tej.ts`, table `achats.tej_depot`, 0305) : un fichier se prépare, puis se note
  « déposé » (avec son jour), « refusé » (avec son motif) ou « finalement pas déposé ». Une fois déposé, le suivant ne porte que ce qui a
  changé : les certificats ajoutés, modifiés, annulés. Un fichier déposé ne se modifie ni ne s'efface, la base elle-même le refuse.
- **Qui** : lire suit la comptabilité ; préparer et noter suivent les déclarations (propriétaire, administrateur, comptabilité interne, ou le
  cabinet qui les a). L'entreprise ne voit pas le nom des personnes de son cabinet : « par le cabinet comptable ».
- **Les adresses** : `GET /achats/tej/:mois` (le mois, ce qui manque, les fichiers, ce qui a changé depuis le dépôt),
  `POST /achats/tej/:mois/preparer`, `GET` et `POST /achats/tej/depots/:depot` (le fichier ; ce qui lui est arrivé).
- **Reste à faire** : les écrans (la nature sur l'achat, les champs de la fiche, la fenêtre « Retenues (TEJ) »), dessinés et montrés avant d'être
  construits. **À VÉRIFIER** : le seuil de 1 000 DT selon la nature, société ou personne lue dans la lettre du matricule, l'arrondi que TEJ
  tolère, les honoraires d'une société à 3 %.

Tests : `tests/moteur/tej-1390-416.test.ts` (dont le fichier passé aux schémas officiels, `tests/donnees/tej/`), `tests/achats/tej-1390-416.test.ts`.

## L'acompte oublié, et un seul « Reste à payer » (1.390.422 ; constats 105 et 106)

On verse un acompte à un fournisseur, puis on saisit sa facture sans les rapprocher : la facture se payait en entier, une
seconde fois pour la part déjà versée.

- **L'acompte encore libre se dit** (`acomptesLibres`, le moteur) : du même fournisseur, dans la même devise, pas encore déduit
  d'une facture. Une ligne dans « Avant d'enregistrer », un bandeau sur la facture enregistrée, et le même rappel dans la
  fenêtre du paiement et dans le règlement groupé. « Le déduire » le rattache en un clic (« Annuler » le rend libre) ; plusieurs
  acomptes se choisissent dans une petite fenêtre. **Rien ne se déduit tout seul** : l'acompte peut être pour une autre commande.
- **Un seul chiffre** : la fiche d'un achat disait à la fois le net et le reste. La case verte dit « Reste à payer au
  fournisseur », et dessous d'où elle vient (net, moins l'acompte, moins ce qui est réglé). Pareil sur une facture de vente :
  « Reste à payer » avec les paiements et les avoirs en moins (`lignesDuReste`).
- **Le même rappel à la vente** (`acomptesASolder`) : une facture neuve pour un client dont un devis a déjà sa facture d'acompte le
  dit, et mène à la facture de solde. Sinon l'acompte se facture deux fois.
- **Le brouillon d'un acompte dit « Avance »** dès qu'on en change la nature (constat 107), et non « Charge » jusqu'à l'enregistrement.

Tests : `tests/moteur/acompte-libre-1390-422.test.ts`, `tests/web/acompte-oublie-1390-422.test.ts`, `tests/web/reste-facture-1390-422.test.ts`,
`tests/web/constats-103-112-1390-422.test.ts`.

## Les lignes d'une facture depuis un tableur (1.390.442 à 1.390.444)

Premier vrai essai d'un importateur, le 26/12/2026 : la facture de son fournisseur chinois a plus de cent lignes, en dollars, et il les
retapait une à une. « Importer des lignes… », sous les lignes d'un achat, ouvre son fichier Excel ou CSV, ou lit un tableau collé. Le même
fichier se dépose aussi sur « Comment arrive cette pièce ? ».

- **Tout se passe sur le poste** (`modules/achats/ecrans/entreprise/lignes-achat.js`, chargé au premier import) : pas d'IA, rien au serveur,
  rien à accepter. L'import de plusieurs factures par l'IA (1.158.0) reste à part : une rangée y est une facture, ici une rangée est une ligne.
- **La fenêtre montre avant d'écrire** : le nombre de lignes, leur total comparé à celui du tableau, ce que chaque colonne contient (à
  corriger d'un choix), les lignes refusées avec leur raison, ce qui reste de côté. Rien n'entre avant « Ajouter N lignes », et un seul
  « Annuler » reprend les lignes, la devise et les articles créés.
- **Ses photos vont sur leurs articles** (1.390.513) : `docs/catalogue.md`, « Les photos du fichier de l'usine ».
- **Le fichier se lit tel que l'usine l'envoie** (1.390.443) : l'Excel d'aujourd'hui (.xlsx), l'ancien (.xls, le plus courant), LibreOffice
  (.ods), un CSV, et la page web que beaucoup de logiciels nomment « .xls ». Voir « Les formats de tableur » dans `docs/pont-v10.md`.
- **Les colonnes se reconnaissent à leur titre** (français, anglais, chinois) **puis à leurs chiffres** : la quantité, le prix et le montant
  sont les colonnes où l'une fois l'autre fait la troisième. C'est ce calcul qui dit aussi si « 1,250 » vaut mille deux cent cinquante. Un prix de
  vente, une remise, un poids, un TTC ne passent jamais pour un prix d'achat. Dans un classeur, la feuille qui porte des prix s'ouvre
  (la liste de colisage est souvent devant).
- **Prix affiché arrondi** : quand quantité × prix ne redonne pas le montant écrit, l'écran demande lequel garder ; il propose celui qui
  retombe sur le total du fichier. Un prix garde ses décimales (0,0125 dollar la vis).
- **La devise** : celle du fichier se dit, et « Passer la facture en dollars » la pose avec son cours. Une facture en devise étrangère n'a ni
  TVA d'ici ni matricule tunisien, même si la fiche du fournisseur ne dit pas sa devise. Le yuan est tenu depuis la 1.390.504.
- **Les articles** : reconnus à la référence, sinon au nom (un nom que deux articles portent n'en désigne aucun). Les autres se créent d'un
  coup, suivis en stock ou non, avec leur coût en dinars ; leur prix de vente reste à donner. Un rôle qui ne tient pas le catalogue
  (le comptable interne) importe ses lignes sans créer d'article, et l'écran dit qui peut les ajouter.
  (1.390.450) Une ligne entrée sans article garde sa référence, écrite devant son nom (« SR-7 Disque ») : l'article créé ensuite la prend pour
  code. Des références qui se suivent (0012, 0013) restent des références ; 1, 2, 3 sont des numéros de ligne.
- **Des lignes déjà là, sans article** (tapées, ou lues par l'IA sur un PDF) : « Créer les articles » les crée d'un coup (à partir de trois
  lignes sur une facture de marchandises, de quatre dans « Avant d'enregistrer »).
- **Les frais d'approche** d'un achat de plus de six articles se lisent en tableau : payé, frais, revient à, par unité.
- **Une facture déjà enregistrée se complète** (1.390.444) : « Modifier » donne la même barre que sur une facture neuve (le catalogue, « + Ligne
  libre », l'import), à l'ordinateur comme au téléphone. Une facture qu'on lit, ou d'une période close, ne la montre pas.
- **À mille lignes**, la facture se saisit encore : les calculs de l'écran se font une fois par frappe, pas une fois par ligne, et une case ne
  se récrit que si elle change.
- **Reste ouvert** : pas de réduction par ligne. Ce que l'importateur répondra (frais sans facture, facture à deux devises) décidera de la
  suite. (Le fret écrit sur la facture elle-même : fait, 1.390.499 ; la clé de répartition : faite, 1.390.502 ; plus bas.)

Tests : `tests/moteur/lignes-achat-1390-442.test.ts`, `tests/web/lignes-achat-1390-442.test.ts`, `tests/moteur/classeurs-anciens-1390-443.test.ts`,
`tests/web/classeurs-anciens-1390-443.test.ts`, `tests/web/achat-lignes-oubliees-1390-444.test.ts`.

## SkanFact comprend quel fichier on lui donne (1.390.486)

Le même importateur, le 29/12/2026 : il a donné la facture de son fournisseur (254 lignes) à « Importer avec l'IA », sur la page Achats. Cette porte lit une
**liste de factures**, une rangée par pièce : elle en a fait un seul achat d'une ligne, au bon total. Il l'a redonnée depuis le Catalogue : 248 articles du
même nom, sans prix, leur référence écrite en petit. La bonne porte existait (« Importer des lignes… »), rien ne l'y menait.

- **Un tableur se lit d'abord sur le poste, sans IA** (`reconnaitre`, `lignes-achat.js`). C'est UNE facture quand il a au moins trois lignes avec une
  quantité, un prix et un nom ou une référence, et que la quantité fois le prix fait le montant (ou qu'un en-tête dit « invoice », « facture »). Une date,
  un fournisseur ou un numéro de pièce qui change d'une rangée à l'autre en fait un registre : l'IA prend la suite, comme avant.
- **Une liste de factures n'est pas une facture** (constat 170 de la session des vidéos, 1.390.492). « N° facture ; Date ; Client ; Montant TTC ; Reste à payer ; Échéance » n'a
  aucun titre de ligne : ses colonnes se devinaient, et six ventes d'un ancien logiciel devenaient « une facture de 6 lignes », un montant fois un reste dû. Sans titres reconnus,
  le mot « facture » écrit en tête ne suffit plus, il faut que le calcul tombe juste. Deux titres de registre de sortes différentes (un numéro de facture, un client ou un
  fournisseur, une date, un reste dû) font une liste de factures (`titresDeRegistre`, `core-2.js`) : elle part à la question de l'IA. Dans « Importer des lignes… », ses colonnes
  restent sur « Ignorer » tant que la personne n'a rien dit ; et un tableau de lignes où le fournisseur, le client ou le numéro de facture change dit qu'il porte plusieurs factures.
- **Des titres dans une langue que SkanFact ne connaît pas** (une usine turque) : le tableau commence à la première rangée qui porte deux nombres. Avant, l'adresse et la date
  écrites au-dessus faussaient le compte de ses colonnes, et le total avec.
- **La fenêtre dit ce qu'elle a vu et propose** : « C'est une facture de 254 lignes », son total, puis « Ouvrir l'achat avec ses lignes » (la fenêtre de
  l'import des lignes, déjà remplie). Depuis le Catalogue, « Seulement ses articles » les range sans créer d'achat, pour qui l'a déjà enregistré. « Ce n'est
  pas une facture : la lire avec l'IA » reste. Rien n'est parti tant qu'on n'a pas choisi l'IA.
- **Elle est peut-être déjà là** : c'était son cas, la facture entrée par son seul total. SkanFact la retrouve à son montant hors taxes (`achatDeCetteFacture`), quelle
  que soit la monnaie, parce qu'un registre importé entre en dinars même quand il est en dollars. « Y mettre ses 254 lignes » ouvre cet achat à la modification, la
  ligne du total laisse sa place (`memeMontant` : la garder compterait la facture deux fois) et la fenêtre propose de le passer en dollars. Si l'achat a déjà ses
  lignes, on le montre. « Ce n'est pas la même facture : en faire un nouvel achat » reste.
- **Un achat qui porte un règlement garde sa devise.** Un règlement et une pièce qui se déduit (avoir, acompte) se comptent dans la devise de l'achat : la
  changer ferait de 10 000 DT payés 10 000 dollars. « Enregistrer » le refuse et dit quoi faire (supprimer le règlement, changer la devise, le noter de
  nouveau au taux du jour) ; l'import le dit avant d'ouvrir, pour ne pas relire cent lignes en vain.
- **Des titres chinois** (« 型号 », « 数量 », « 单价 ») se reconnaissent aussi, sans l'IA. **Un fichier qui n'écrit pas sa monnaie n'en a pas** (1.390.487) : la fenêtre
  donne le total sans devise et le dit ; elle se choisit avec les lignes (1.390.492) ; un achat déjà là en dollars n'est jamais proposé en dinars.
- **Une photo ou un PDF** ne se lit pas sur le poste : la question se pose avec l'accord, « Une facture, avec ses lignes » (elle s'ouvre comme un achat et
  l'IA la lit ligne par ligne) ou « Un tableau ».
- **Un seul achat dans une longue feuille se demande** : quand l'IA n'y voit qu'un achat alors que le fichier a plus de sept lignes (`rangees`), ou sur une
  photo, SkanFact propose d'ouvrir la facture avec ses lignes plutôt que de n'en garder que le total.
- **Un catalogue** : voir `docs/reprise-fiches.md`, « Un catalogue donné à l'IA ».

Tests : `tests/moteur/facture-reconnue-1390-486.test.ts`, `tests/achats/import-ia.test.ts`, `tests/web/import-comprend-1390-486.test.ts`.

## La liste d'arrivage d'un importateur (1.390.492)

Un importateur tient ses arrivages dans un tableau à lui : « CODE ARTICLE ; DESIGNATION ; REFERANCE ; PRIX ; Qut ; N COMMANDE ». Ses titres sont tapés vite, ses articles ne
portent que leur type (« Lanterne », cent fois), son code à lui est à côté de la référence de l'usine, sa commande se répète sur chaque ligne, et rien n'écrit la monnaie.
« REFERANCE » et « Qut » restaient de côté : chaque article entrait en un seul exemplaire, sans la seule chose qui le distingue, et le total ne voulait plus rien dire. Dans le
Catalogue, le prix de l'usine devenait un prix de vente en dinars. Les essais jouent un tableau inventé.

- **Un titre tapé vite se lit** (`sansFaute`, `core-2.js`) : une lettre de travers dans un mot long (« REFERANCE », « Desigantion »), un raccourci connu (« Qut », « Px », « Cde »).
  Sur la ligne des titres seulement, jamais sur les données : « Paille » n'est pas une taille. Pour les clients et les fournisseurs aussi (« Telephonne »).
- **Deux colonnes de code** (`deQuelCode`) : « Code article » est le sien, il fait le code de l'article ; « Référence » est celle de l'usine, elle entre dans le nom quand plusieurs
  articles portent le même. La colonne le dit (« Réf. fournisseur »). Choisie à la main, elle s'ajoute à tous les noms. Un code que la moitié des lignes partagent est celui
  d'une famille.
- **Une liste nommée par types** range tout le monde : l'article seul de son type prend lui aussi sa référence et sa famille (`nomsDistincts`).
- **Une commande répétée fait un achat** (`commandeDuTableau`) : son numéro, son conteneur ou son contrat sur chaque ligne suffit à le reconnaître, même sans « Montant » ni
  « Facture ». Elle devient l'objet de l'achat (« Commande C2207 »). Un numéro différent à chaque ligne, une quantité commandée ou la commande d'un client n'en sont pas une. Donné
  depuis la page Achats, un tableau aux titres sûrs se demande aussi, avant de partir chez l'IA.
- **La monnaie que le fichier n'écrit pas se demande** (`monnaieTue`) : une liste dans la fenêtre des lignes, avec son cours. « HT », « TVA » ou « DT » dans les titres disent un
  tableau d'ici : rien ne se demande. Dans le Catalogue, un arrivage ou des titres anglais entrent sans prix tant que rien n'est dit ; une facture en français entre en dinars, et
  une ligne le dit avec de quoi le corriger.
- **La facture suivante de l'usine** n'écrit que sa référence : « Lanterne » et LT-201 retrouvent l'article « Lanterne LT-201 », même sous le code de l'entreprise (`articlesLus`, le
  plan des lignes, le plan du catalogue).
- **Le nombre de pièces** se lit à côté du nombre de lignes, quand ce sont des pièces : c'est ce qu'on compte en ouvrant les cartons.
- **Le nom d'une ligne se lit en entier** : sur un écran de 1 280 points, la case de la désignation n'en avait que cent et coupait le nom juste avant sa référence. Les autres
  colonnes se serrent, et un nom encore trop long se redit dessous (`data-nom`), mesuré quand les lignes se dessinent, jamais pendant la frappe.

Reste ouvert : garder la référence de l'usine dans sa propre case sur la fiche de l'article (le chantier « Une fiche article plus riche »).

Tests : `tests/moteur/arrivage-importe-1390-492.test.ts`, `tests/web/arrivage-importe-1390-492.test.ts`.

## Un article acheté se suit en stock (1.390.488)

Le parcours entier d'un importateur, rejoué le 29/12/2026 : son catalogue sans prix importé d'abord, la facture de son fournisseur ensuite. Quarante lignes sur
quarante-cinq entraient en **charge**, sans un mot : leurs articles étaient au catalogue sans être **suivis en stock**. Rien n'entrait en rayon, et « Coût de revient de
l'arrivage » n'en voyait que cinq (les autres se disaient « hors articles (transport, emballage…) »). Une facture en photo faisait pire : ces quarante articles se
créaient une seconde fois, sans leur référence.

- **La règle, dans le moteur** (`peutSeSuivre`, `articlesHorsStock`, `mettreEnStock`) : une ligne d'achat dont l'article est au catalogue, et qui n'entre pourtant pas en
  stock. Il n'est pas suivi, ou on l'a suivi depuis (la page Stock le fait pour tout un catalogue) et sa ligne est restée en charge. Pas un service, ni un kit, ni un
  article archivé, ni un frais écrit en ligne (« Ocean freight »), ni un bien à immobiliser. Le geste met la ligne « en stock » et fait suivre l'article ; il se compte à
  partir de cette facture, et son coût de revient se calcule.
- **« Importer les lignes »** le propose avant d'écrire : une case, cochée. Décochée, les lignes restent en charge, et la phrase le dit.
- **La page de l'achat** porte la même invite sous ses lignes et dans « Avant d'enregistrer » : créer ce qui manque, suivre ce qui est là, un seul bouton. Chez qui revend,
  ou sur une marchandise venue de l'étranger, quel que soit le métier.
- **Une photo ou un PDF** : la lecture dit « dans ton catalogue, pas encore suivi en stock » (`articlesLus(…, true)`), et le même bouton les suit au lieu de les recréer.
- **« Coût de revient de l'arrivage »** s'ouvre aussi quand aucun article n'est suivi. Il compte ceux qui manquent, leur montant, et « Les suivre en stock » les fait entrer
  sans perdre ce qui est déjà tapé. Un mois clôturé ne bouge plus, et la page le dit. Une écriture déjà validée se demande, comme pour les frais (`accordDuComptable`).
- **Avant tout achat** : l'import du catalogue peut suivre ses articles (une case, décochée), et la page Stock encore vide peut suivre tout le catalogue d'un coup. Les
  articles naissent à zéro : on les compte dans l'inventaire. Un article à zéro sans seuil ne déclenche aucune alerte.
- « Annuler » rend tout : les lignes, et les articles tels qu'ils étaient.
- **Reste ouvert** : un article déjà vendu sans être suivi garde ses ventes passées, son stock peut naître négatif ; l'inventaire le remet d'aplomb.

Tests : `tests/moteur/achat-suit-en-stock-1390-488.test.ts`, `tests/web/achat-suit-en-stock-1390-488.test.ts`.

## Un fournisseur à l'étranger, une somme par monnaie (1.390.445)

Le même importateur a « un fournisseur qui fait dollar et euro ». Chaque facture portait déjà sa devise et son cours ; sa fiche, la liste et
le formulaire, eux, le traitaient comme une société d'ici.

- **Ce qu'on lui doit se dit monnaie par monnaie** (`resteParDevise`, le moteur) : « 52 734,50 USD et 15 000,00 EUR, soit 214 476,950 DT ». Une
  part en dinars : le total d'abord, puis « dont 200,00 EUR ». Quand un avoir laisse une monnaie en notre faveur, seul le total se dit.
- **Sa fiche apprend sa devise** (`apprendreDevise`) à sa première facture en devise, saisie, importée ou lue par l'IA, et « Enregistré » le
  dit. Jamais chez une société qui a un matricule tunisien (elle peut facturer en euros), ni si une de ses pièces est en dinars, ni pour une
  dépense isolée. L'achat suivant s'ouvre dans cette devise ; chacun peut en changer.
- **À l'étranger, ni matricule d'ici ni RIB** : la liste ne les réclame plus et ne compte plus la fiche dans « À compléter ». Son compte
  s'écrit tel quel (`verifRib(valeur, etranger)`), sauf un IBAN, dont la clé se vérifie toujours.
- **Reste ouvert** : une seule facture à deux devises se saisit en deux pièces ; un règlement en euros d'une facture en dollars attend la
  réponse de l'importateur. Un client à deux devises lit encore son solde en dinars seulement.

Tests : `tests/moteur/fournisseur-devises-1390-445.test.ts`, `tests/web/fournisseur-devises-1390-445.test.ts`.
- **La devise de la pièce suffit** (1.390.448) : une facture ou une commande tapée en dollars propose 0 % de TVA, même quand la fiche du
  fournisseur ne dit rien (`vendeurDUnePiece`) ; une société d'ici, son matricule le dit, garde sa TVA en euros. Le taux proposé suit la
  devise et le fournisseur, dans les deux sens ; un taux tapé reste, et « Avant d'enregistrer » le signale.
- **« Le taux de change manque » porte son geste** (1.390.449) : « Le saisir » mène à la case du taux, sur un achat, une commande et une
  facture (là, dans la bulle « Devise »).

## Une facture de l'étranger lue par l'IA (1.390.446)

Essayé avec la vraie IA, sur le serveur d'essai et des factures inventées (26/12/2026) : 120 lignes sur 4 pages en 73 secondes, 250 lignes sur 8 pages en deux
minutes, 110 lignes scannées en 70 secondes ; toutes les lignes et tous les totaux exacts. La lecture tenait ; ce qu'elle demandait ensuite, non.

- **Aucune TVA à trancher** (`calcul.etranger`, `lecture-piece.js`) : une pièce en devise, sans matricule tunisien, sans timbre, sans FODEC et
  sans un mot de TVA est à 0 %, et l'écran dit pourquoi. Un seul de ces indices suffit à redemander le taux comme avant ; le matricule que la
  personne corrige compte. Au Cabinet, la fiche ne le demande pas non plus.
- **La référence se lit à part** (`reference` dans la réponse de l'IA, `ref` sur la ligne) ; la désignation la dit devant, une fois. « Créer les
  articles » en fait le code, et le reste fait le nom.
- **L'article d'une ligne** (`articlesLus(data, lignes)`, le moteur, une seule règle pour la lecture, l'écran et la création) : son code et son
  nom ensemble, puis son nom, puis son code seul s'il est assez long pour ne pas tomber par hasard sur un code maison (« 12 »). **Deux
  références font deux articles, même s'ils portent le même nom** (aussi dans un fichier Excel) ; une référence donnée à plusieurs couleurs ne
  désigne personne toute seule. Deux articles du même nom disent leur référence sous la ligne.
- **Le transport et l'assurance écrits en ligne** (`ligneDeFrais`) ne se proposent jamais comme articles.
- **Une marchandise encore inconnue** se lit « pas encore dans tes articles » : dite « en charge », cent fois, elle faisait croire à une erreur.
  La page et l'offre « Les créer d'un coup » lisent la même règle (`lignesSansArticle`). Seule une catégorie de charge l'éteint
  (`C.categorieDeCharge` : loyer, assurances…) ; « Achats de marchandises » et une catégorie à soi, non.
- **La pièce demande moins que son total** (« Balance due », un tiers payé d'avance) : c'est un acompte (`ecart.acompte`), pas une lecture
  fausse. Il faut que tout le reste tombe juste, et que l'écart fasse au moins cinq pour cent. En dinars, la phrase dit aussi « ou une retenue à
  la source ». L'achat s'enregistre en entier.
- **Une monnaie que SkanFact ne tient pas** (le franc CFA, par exemple) se dit, au lieu d'entrer en dinars avec 19 %. Choisir une autre devise ne
  convertit rien : seule la personne dit « Ses prix sont convertis ». Le yuan, la livre turque et les autres entrent dans leur monnaie (1.390.504).

Tests : `tests/achats/facture-etrangere-1390-446.test.ts`, `tests/moteur/article-lu-1390-446.test.ts`, `tests/web/facture-etrangere-1390-446.test.ts`.

## Un achat sans numéro, et les dates du calendrier fiscal (1.390.451)

Deux captures du premier importateur, le 27/12/2026 : « J'ai pas compris » devant « sans numéro · réf. SN-20261223 · sans justificatif », et
« Mars, c'est pas juin » devant la déclaration annuelle de résultat.

- **La ligne dit ce qui n'est pas fait** : « numéro non saisi », « justificatif à joindre » ; au survol, ce que c'est et où l'ajouter.
- **Un achat sans numéro se nomme par ce qu'il est et son jour** (`nomAchat`) : « Facture du 23/12/2026 », sur la fiche du fournisseur, « À
  payer », la recherche, un virement, l'ordre remis à la banque. `referenceAchat` (« SN-AAAAMMJJ ») reste le nom de la pièce dans les
  écritures, où deux pièces ne portent jamais le même : elle se lit « en compta : SN-… » sur la pièce, dans les écrans de comptabilité, et dans
  une liste quand c'est elle qu'on a cherchée.
- **Le tableau des achats tient sur un petit portable** : entre 1101 et 1340 px environ, la date perdait son dernier chiffre et « ⋯ » sortait du
  tableau. L'échéance cède sa place, comme à la tablette.
- **Les échéances suivent la forme juridique** (`fiscalDeadlines`), telles que le code de l'IRPP et de l'IS les écrit (art. 60 et art. 51, IV) :

| | Société | En nom propre |
|---|---|---|
| Déclaration du mois (TVA, retenues, TCL) | le 28 ; le 20 si elle déclare et paie en ligne | le 15 |
| Acomptes provisionnels | 28 juin, septembre, décembre | 25 juin, septembre, décembre |
| Déclaration annuelle de résultat | 25 mars (exercice arrêté au 31 décembre) | 25 avril (commerce), 25 mai (services, industrie, profession libérale, plusieurs activités), 25 juillet (artisan) |

  Juin existe, mais pour la seule société qui a un commissaire aux comptes : sa déclaration de mars est provisoire et se corrige jusqu'au 25
  juin. Forme non dite : mars, la date la plus proche. Le mois et le jour se changent dans le réglage des échéances.
- **Un dernier jour férié ou un dimanche** : le lendemain est accepté (agenda de l'administration). Le calendrier garde la date de la loi et le dit.

Tests : `tests/moteur/calendrier-annuel-1390-451.test.ts`, `tests/web/achat-sans-numero-1390-451.test.ts`.

## Le coût de revient d'un arrivage, sur un seul écran (1.390.453)

L'importateur tient ce calcul sur un tableur : la facture en euros, le cours, chaque frais, et « combien me coûte un euro d'achat ».
L'écran s'ouvre depuis l'achat (« Coût de revient », `#/arrivage/<achat>`, `arrivage.js`). Dessin validé par Skander le 27/12/2026.

- **Une seule saisie, des vraies pièces.** L'écran écrit **une facture d'achat par personne payée** (la douane, le transporteur, le
  transitaire…), rattachée à l'achat (`approchePour`). Deux frais à la même personne font une pièce à deux lignes. Retaper un montant corrige
  la pièce ; vider sa case l'enlève ; une pièce réglée, d'un mois clôturé ou couverte par un avoir ne se touche plus d'ici, elle se lit avec son
  lien. Un frais sans personne ne s'enregistre pas, et l'écran montre la case. « Annuler » rend tout, d'un geste.
- **« 1 € te revient à 4,917 DT »** : le coût total divisé par le montant de la facture. En dinars, « 1 DT d'achat te revient à… ». Le mot
  « coefficient » n'est écrit nulle part.
- **Le cours est celui de la déclaration en douane** ; il devient le taux de change de l'achat (À VÉRIFIER : celui de la facture, pour les
  livres ?). Un mois clôturé garde le sien.
- **Tout est hors taxe.** La TVA de chaque frais se lit à côté et n'entre jamais dans le coût, sauf quand l'entreprise ne la récupère pas.
- **Ce qui se paie à la douane sans être un coût** (migration 0310) :
  - la **TVA** se recopie de la déclaration (`tvaDouane` sur sa ligne) : elle se compte sur la valeur en douane, que la pièce ne dit pas, donc
    elle ne se recalcule jamais. « TVA à payer » dit la part payée à la douane, son écriture aussi (« TVA payée à la douane … ») ;
  - l'**avance d'impôt** (`avanceImpot` sur la pièce) va au compte des acomptes d'impôt, 434 (À VÉRIFIER). Une case la compte dans le coût
    **pour ses prix de vente seulement** : ni le stock, ni les livres ne la prennent, et l'écran le dit ;
  - ni l'une ni l'autre, ni les droits, n'entrent dans l'assiette de la **retenue à la source**, même quand le transitaire les facture avec
    son travail (À VÉRIFIER). La douane se paie en dinars : le serveur refuse une telle pièce en devise.
- **Les prix de vente** : une marge en pour cent **du coût**, pour tous ou par article, ou un prix tapé ; le TTC s'arrondit vers le haut. Rien ne
  change dans le catalogue avant « Appliquer ces prix ».
- Exemple : 12 000 € à 3,400, 18 200 DT de frais : 59 000 DT, soit 4,917 DT l'euro.
- **À la tablette couchée** (01/01/2027, `arrivage.css`) : une seule colonne jusqu'à 1 279 points, 1 340 au doigt, ce qui se tape d'abord. Un montant et
  une date s'y lisent en entier ; un long nom de transitaire se coupe, au lieu de pousser le tableau hors de sa carte.
- **Reste ouvert** : un total sans prix par ligne ; deux devises sur une même facture. (Plusieurs factures dans un arrivage : 1.390.503, plus bas.)

Tests : `tests/moteur/arrivage-1390-453.test.ts`, `tests/moteur/douane-1390-453.test.ts`, `tests/v10/douane-1390-453.test.ts`,
`tests/web/arrivage-1390-453.test.ts`, `tests/web/arrivage-voisins-1390-453.test.ts` (la pièce de la douane sur sa page, au téléphone, au
journal, sur « TVA à payer » et au Cabinet).

## Le transport écrit sur la facture de l'usine (1.390.499)

Beaucoup d'usines écrivent le fret, l'assurance ou l'emballage sur la facture de la marchandise. Ces lignes entraient en charge : l'article
paraissait moins cher qu'il ne coûte. Une ligne de charge peut maintenant compter **dans le coût des articles de la même facture**
(`approche: true` sur la ligne), au prorata de leur valeur, comme une facture de frais rattachée.

- **La facture ne bouge pas** : ni son total, ni ce qu'on doit, ni sa TVA, ni son écriture (le compte de sa catégorie, sinon le 606). Seuls le
  coût moyen, la valeur du stock et la marge changent. À VÉRIFIER avec un comptable, comme les autres frais d'approche.
- **Rien ne se fait tout seul.** « Destination » offre une quatrième réponse, « Dans le coût », dès qu'une ligne de la facture va au stock ; sous
  les lignes, SkanFact cite les frais qu'il reconnaît (`fraisACompter`) et offre de les compter, d'un geste qui s'annule. Au-delà de huit
  lignes, « Avant d'enregistrer » le dit aussi. Dans la fenêtre qui lit un fichier de l'usine, une case, cochée d'avance.
- **Deux chemins, un chiffre** : écrit sur la facture ou facturé à part et rattaché, le même transport donne le même stock, le même résultat et
  la même affaire. Un article non suivi en stock garde sa part en charge.
- **Un avoir rattaché le rend**, à la date de l'avoir. Une facture de frais rattachée part déjà tout entière dans le coût : la marque n'y ajoute
  rien. Un acompte ne porte aucun coût. Un mois clôturé ne se propose pas.
- **« Coût de revient de l'arrivage »** montre ces lignes avec les autres frais, à leur cours, avec un bouton pour les compter ou les retirer ;
  « 1 $ te revient à… » divise par la seule marchandise (`arrivage.js`).
- **Ceux qui voient les coûts sans voir les achats** reçoivent la marque de la ligne et rien de plus (`SOURCES_DU_STOCK`, `serveur/v10/droits.ts`).

Tests : `tests/moteur/fret-facture-1390-499.test.ts`, `tests/web/fret-facture-1390-499.test.ts`, `tests/v10/stock-par-role-1390-241.test.ts`.

## Selon quoi chaque frais se partage (1.390.502)

Un transporteur facture au volume ou au poids, la douane au taux de chaque article. Tout se partageait selon la valeur : un article cher et léger
payait le transport d'un article lourd. Chaque frais d'un arrivage choisit maintenant sa clé : **la valeur** (sans rien choisir), **la quantité**,
**le poids**, **le volume**, et pour les droits **le taux de douane** de chaque article.

- **La clé est sur la ligne du frais** (`repartir`, absente pour la valeur) : une facture de transitaire en porte plusieurs, et le timbre de pied
  suit la clé unique de la pièce, ou la valeur. Elle ne touche ni un montant, ni une écriture, ni un règlement : elle se change donc aussi sur une
  pièce payée, en devise, ou saisie sur sa page. Un mois clôturé ne bouge pas.
- **Le poids, le volume et le taux sont sur la ligne de l'article** (`poids` en kilos et `volume` en mètres cubes, pour UNE unité, comme le prix ;
  `tauxDouane` en pour cent). L'écran les demande pour toute la ligne, comme les donne la liste de colisage ; une quantité corrigée ensuite garde le
  bon poids. Le prochain arrivage du même article part de ce qu'on a dit la dernière fois, et chaque frais, de sa dernière clé.
- **Un poids qui manque ne se devine pas** : tant qu'un article n'a pas dit le sien, ce frais-là se partage selon la valeur, et la page nomme ce qui
  manque. Zéro est une réponse : un article exonéré de droits n'en porte pas.
- **Aucun taux n'est proposé par SkanFact** : c'est celui de la déclaration, recopié. Il partage les droits, il ne les calcule pas.
- **La somme des parts est le frais, au millime.** « 1 $ te revient en moyenne à… » dès qu'un frais ne suit pas la valeur : chaque article a le sien.
- À l'écran, « Répartir autrement… » sous les frais ouvre le choix ; il s'ouvre seul dès qu'un frais s'en sert. Une colonne copiée d'un tableur se
  colle d'un coup ; « Le même taux pour » le pose sur tous les articles, ou sur une famille.
- **Reste ouvert** : lire le poids et le volume dans le fichier de l'usine.

Tests : `tests/moteur/repartir-frais-1390-502.test.ts`, `tests/web/repartir-frais-1390-502.test.ts`, `tests/v10/stock-par-role-1390-241.test.ts`.

## Un arrivage de plusieurs factures (1.390.503)

Un conteneur porte souvent la marchandise de deux ou trois usines : une facture en dollars, une en euros, un seul bateau, une seule déclaration.
Chaque facture avait son écran, et il fallait couper chaque frais à la main. Elles se réunissent maintenant : « + Une autre facture dans cet
arrivage ».

- **La donnée** : `arrivageDe` sur les autres factures nomme la première, qui porte l'écran (la déclaration, la date, les marges, les prix). Aucun
  montant, aucune écriture, aucune dette ne change : seul le partage des frais suit. Chaque facture garde sa monnaie et son cours.
- **Ce qui est commun** : une facture de frais rattachée à n'importe laquelle se partage entre les articles de toutes. **Ce qui reste à une
  facture** : le transport écrit sur elle (1.390.499).
- **La valeur se compare en dinars** : deux monnaies ne s'additionnent pas. Deux factures de la même monnaie donnent, au millime, ce que
  donnerait une seule qui aurait toutes leurs lignes.
- **À une date, on ne lit que ce qui est daté jusqu'à elle** : une facture de janvier n'allège pas le coût de décembre, déjà clôturé. Une facture
  d'un mois clôturé n'entre plus dans un arrivage et n'en sort plus.
- **Elles restent ensemble** quand la première est supprimée, ou quand deux appareils les ont rangées en même temps (une chaîne, une boucle) :
  la plus ancienne passe en tête (`arrivages`, `core-1.js`).
- **À l'écran** : l'adresse de n'importe laquelle ouvre le même arrivage. Une rangée par facture, son cours, ses dinars, et ✕ pour la sortir ;
  les deux gestes s'annulent. Un cours tapé vaut pour les factures de la même monnaie qui avaient le même, ou aucun. À droite, « 1 $ te revient
  à… » et « 1 € te revient à… ». Un même numéro de déclaration sur deux arrivages offre de les réunir.
- **Une facture entre avec ses propres frais, et sort avec eux.** L'écran relit donc les pièces de frais avant d'enregistrer (`accorder`) : un frais
  saisi entre-temps sur un autre appareil aurait été effacé par « Enregistrer », et recopié dans l'autre sens. Il se montre, puis on enregistre.
- La page d'un achat dit sa part, et avec qui elle partage.
- **Reste ouvert** : le cours de chaque facture est-il bien celui de la déclaration (À VÉRIFIER) ?

Tests : `tests/moteur/arrivage-plusieurs-factures-1390-503.test.ts`, `tests/web/arrivage-plusieurs-factures-1390-503.test.ts`,
`tests/v10/stock-par-role-1390-241.test.ts`.

## Les monnaies (1.390.504)

L'écran en proposait sept, la base en connaissait trois (le dinar, l'euro, le dollar). Un achat ou une facture en livres sterling, en francs
suisses, en dirhams ou en dinars algériens se tapait jusqu'au bout, puis se refusait. Et le yuan, la monnaie d'un importateur, ne se choisissait
nulle part.

- **La liste** : les sept d'origine, puis le yuan, la livre turque et le reste de ce que la Banque centrale de Tunisie cote en dinars (sa table du
  29/12/2026, bct.gov.tn), la livre égyptienne en plus. Vingt-trois. Le franc CFA n'y est pas : la Banque centrale ne le cote pas.
- **Une seule table**, `MONNAIES` (`core-1.js`) : le nom et son pluriel, les mots d'un montant en lettres, les décimales, la quantité cotée. L'écran,
  la lecture par l'IA (`serveur/devises.ts`), la base (`socle.devise`, migration 0337) et la facture électronique (`deviseIso`) ont la même liste ;
  `tests/v10/monnaies-1390-504.test.ts` les compare, et enregistre un achat et une facture dans chacune.
- **Les décimales** (ISO 4217) : trois pour les dinars libyen, koweïtien, de Bahreïn et le rial omanais, aucune pour le yen, deux ailleurs.
  `decimalsFor`, `arrondiDevise` et `auPlusPres` les disent ; plus rien n'écrit « trois si c'est le dinar, deux sinon ».
- **Un cours pour dix** : la Banque centrale donne le cours de 10 dirhams marocains, de 1 000 yens. Recopié pour un, il compterait dix ou mille fois
  trop : `noteDuCours` le dit à côté de la case, tant qu'elle est vide, et dans la bulle « Devise » d'une facture.
- **Un fichier dit sa monnaie** (`devisesDans`) : un code, un nom, un signe. La plus précise l'emporte : « 1 200 dinars algériens » n'est pas en
  dinars d'ici, « CA$ 40 » pas en dollars américains. « ¥ » seul est du yuan ; à côté de « JPY » ou de « yen », du yen.
- **Un tarif à deux prix** (le sien en dinars, celui de l'usine en yuans) : le sien entre au catalogue, celui de l'usine attend son cours et devient un
  coût. La fenêtre disait « les articles entrent sans prix ».
- **En toutes lettres** : « mille deux cents dinars algériens », jamais « mille deux cents dinars » tout court, qui sont d'ici.
- **Une pièce lue avant** (sa monnaie gardée dans `deviseInconnue`) entre maintenant dans la sienne.
- **Reste ouvert** : proposer le cours de la Banque centrale du jour, au lieu de le faire taper. Un compte en banque en devise (constat 90).

Tests : `tests/v10/monnaies-1390-504.test.ts`, `tests/moteur/monnaies-1390-504.test.ts`, `tests/web/monnaies-1390-504.test.ts`,
`tests/achats/facture-etrangere-1390-446.test.ts`, `tests/web/facture-etrangere-1390-446.test.ts`. Preuves V183D à V185K (V185H à V185J : le contrôle des
frontières lit aussi les écrans ouverts à la demande, `docs/cadrage/17-rangement.md` § 4.2).

## Le dernier prix payé (1.390.506)

Un fournisseur qui monte ses prix, une virgule mal placée (95 pour 9,5) : rien ne le disait. Il fallait rouvrir l'achat d'avant pour comparer.

- **Un prix payé** (`prixPayes`, `core-1.js`) est ce qui est écrit sur la ligne d'un achat, hors taxes, dans la monnaie de la pièce, que l'article soit
  suivi en stock ou non. Un avoir, un acompte, une ligne sans prix n'en sont pas un ; une réception non plus, elle porte le prix de la commande. Un
  article deux fois sur la même pièce y est une fois, au prix de sa plus grosse ligne.
- **La fois d'avant** (`prixDAvant`) est avant la pièce qu'on regarde, jamais elle-même ni une plus récente ; le même jour, celle qui a été saisie avant.
- **L'écart** (`ecartDePrix`) est en pour cent, à la décimale sous 1 %, et seulement dans la même monnaie : entre deux monnaies, c'est le cours qui
  aurait bougé.
- **Sur un achat** : sous le prix, « avant 9,50 (+7 %) ». Le même prix ne dit rien, mais sa place est gardée : la ligne ne bouge pas pendant la frappe. La
  phrase entière (la date, l'autre fournisseur) est au survol, et sur la ligne au téléphone.
- **« Avant d'enregistrer »** compte ce qui a bougé d'1 % ou plus (« 5 articles plus chers, jusqu'à +900 % ») ; « Les voir » les range du plus fort au plus faible, et un
  nom mène à son prix. Elle prévient, elle ne bloque pas : un tarif a le droit de monter.
- **Sur la page d'un article**, « Prix d'achat » garde chaque achat dès le deuxième : son prix, son écart, et ce qu'il est revenu en stock, frais compris.
  Sur sa fiche, le dernier prix payé se lit sous « Coût de revient HT ».
- Les achats se lisent une fois par dessin des lignes, jamais à la frappe (90 000 lignes : 121 ms, mesuré le 31/12/2026).

Tests : `tests/moteur/dernier-prix-1390-506.test.ts`, `tests/web/dernier-prix-1390-506.test.ts`. Preuves V186R à V188I.

## La marchandise pas encore arrivée (1.390.508)

La facture de l'usine arrive des semaines avant le conteneur. Enregistrée à sa date, comme il le faut pour la dette et la TVA, elle faisait entrer tout
de suite ses articles en stock : on vendait ce qui était en mer. Elle se dit maintenant « Pas encore arrivée », puis « Elle est arrivée ».

- **La donnée** : `enRoute` et `attendueLe` (facultatif) sur l'achat. Une arrivée est une réception ordinaire qui nomme son achat (`achat`, et `ligneAchat` sur chaque
  ligne) : sa page la compte, la scanne, l'étiquette et l'annule. Il peut y en avoir plusieurs (deux conteneurs). `soldeLe`, sur l'arrivée ou sur l'achat, dit
  le jour où l'on a su que le reste ne viendrait pas.
- **Le stock entre à l'arrivée**, au prix de la facture et avec sa part des frais ; la charge, la TVA et la dette restent à la date de la facture. Où elle en est
  se lit partout au même endroit (`arriveeDeLAchat`, `core-1.js`).
- **Ce qui manque** se demande en validant : il arrive plus tard, ou il ne viendra pas. S'il ne vient pas, ce qui est là porte tous les frais (98 reçues pour
  100 facturées). L'avoir du fournisseur, saisi depuis cette facture, vient avec les seules quantités manquantes et ne sort rien du stock (`sansRetour`).
- **En route au 31 décembre**, elle compte dans le stock du bilan, avec les frais déjà facturés (`docs/comptabilite.md`).
- **À l'écran** : la puce « Pas encore arrivée » se propose d'elle-même quand la facture vient de l'étranger (la monnaie de la pièce ou du fournisseur), et le menu
  « ⋯ » l'offre pour les autres. Enregistrée, un bandeau dit ce qui est attendu et offre « Elle est arrivée… » (« Tout est là », ou « Compter d'abord… ») ; sur
  l'arrivage de plusieurs factures, toutes entrent d'un geste. « En route » se lit aussi dans la liste des achats, l'onglet Réceptions, le Stock, l'article, la
  scannette ; « À faire » rappelle celles dont le jour est passé.
- **Une facture déjà enregistrée se met en route après coup** : ses articles sortent du stock, et la fenêtre nomme ceux qui sont déjà vendus. Pas dans un mois clôturé.
- **Supprimer la facture emporte ses arrivées**, « Revenir sur un import » aussi ; un mois clôturé qui en porte une la retient.
- **Sans réseau**, l'arrivée se note au dépôt : la fenêtre se garde sur l'appareil dès qu'une marchandise est attendue (`docs/hors-ligne.md`, H17).
- **Le même stock pour tous** : le magasinier et le commercial reçoivent ce qui dit qu'elle est en route (`SOURCES_DU_STOCK`), sans fournisseur ni montant de trop.
- **Avec sa commande** (1.390.509) : la facture se remplit depuis elle, ou s'y rattache après coup, et la marchandise ne s'attend plus deux fois (`docs/commandes-fournisseurs.md`, C12).
- **Reste ouvert** : les fenêtres d'import ne demandent pas encore si elle est arrivée ; l'Incoterm (à qui elle est pendant le voyage) n'est pas demandé, **À VÉRIFIER**.

Tests : `tests/moteur/en-route-1390-508.test.ts`, `tests/web/en-route-1390-508.test.ts`, `tests/v10/stock-par-role-1390-241.test.ts`. Preuves V189K à V193F.
