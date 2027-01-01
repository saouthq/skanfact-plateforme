# Léger sur une connexion lente

*01/10/2026, brique 118. Demandé par Skander : « que tout notre projet ne soit pas lourd à charger et à afficher, la
connexion internet en Tunisie est un peu lente ». Règle du projet (`VISION-ARCHITECTURE.md` § 6) : les seuils
s'écrivent **avant** de mesurer ; une mesure qui dépasse change le plan, pas le seuil.*

## Les seuils (écrits le 01/10/2026, avant la mesure ; journal du cadrage)

La connexion lente de référence : **1 Mbit/s** descendant, **300 ms** d'aller-retour, partagés par toutes les
connexions du navigateur.

| | Seuil | Avant (mesuré) | Après (mesuré) |
|---|---|---|---|
| **S1** première ouverture de l'entreprise, rien de gardé | ≤ 1 300 Ko par le fil, utilisable en moins de 15 s | 10 727 Ko, 87 s | **947 Ko, 9,9 s** (copie pour le hors-ligne comprise : 949 Ko ; 05/10/2026, après L6. Le 01/10 : 1 242 Ko, 12,1 s ; le 05/10 avant L6 : 1 302 Ko) |
| **S2** ouverture suivante | ≤ 30 Ko par le fil, utilisable en moins de 2 s | 4 199 Ko, 43 s | **5 Ko, 1,5 s** (13/10/2026 ; le 01/10 : 4 Ko, 1,8 s ; le 13/10 avant : 1,93 à 2,08 s, 2,23 s sur GitHub) |
| **S3** tout envoi de plus de 1 Ko compressé | écrans et réponses de l'API | rien de compressé | brotli, sinon gzip |
| **S4** le dossier ne se relit que pour ce qui a changé | sur « mon ordinateur » | tout le dossier à chaque ouverture | **fait** (brique 119) : 1 500 pièces, 695 Ko en entier, **1,2 Ko** après une pièce de plus (avant compression) |

Mesuré par `tests/web/leger.test.ts` : un vrai navigateur (profil sur le disque), derrière un relais qui bride le fil
(`tests/lien-lent.ts` : chaque paquet retardé d'un demi aller-retour, un seul débit partagé par toutes les connexions),
compte les octets reçus et le temps jusqu'à l'écran utilisable. Les chiffres du dernier passage :
`dist/mesures/leger.txt`.

## Ce qui pesait (constaté le 01/10/2026)

1. **Les écrans de la v10 partaient « à ne jamais garder »** : leur adresse (`/v10/…`) commence comme celle de l'API
   (`/v1`), et la règle « une réponse de l'API ne se garde dans aucun cache » (brique 113 bis) les prenait pour elle.
   Chaque ouverture retéléchargeait 4 Mo. Corrigé : `/v1` seul ou `/v1/…`, jamais `/v10/…` (`serveur/app.ts`).
2. **Rien n'était compressé** : 4,1 Mo de scripts et de styles, environ 1 Mo en brotli.
3. **Le service des écrans retéléchargeait tout** à son installation (sans réutiliser ce que la page venait de
   recevoir), et gardait aussi le Cabinet chez qui ne l'ouvre jamais (450 Ko de plus).
4. **Les scripts arrivaient un par un** : Chrome ne demande les scripts du bas de la page qu'un à la fois tant que ceux
   du haut ne sont pas arrivés ; chacun coûtait un aller-retour de plus.

## Ce que fait la brique 118

- **L1. La compression** (`serveur/compression.ts`) : brotli quand le navigateur le connaît, sinon gzip, sinon tel
  quel ; un envoi de 1 Ko ou moins part tel quel. Les écrans sont compressés une fois (brotli 9) puis gardés en
  mémoire ; une réponse de l'API, à chaque fois (brotli 4, rapide).
- **L2. L'empreinte** (`serveur/ecrans.ts`) : chaque fichier a son empreinte (le début de son SHA-256). Le serveur
  l'écrit dans chaque page HTML sur les fichiers qu'elle charge (`app.js?v=3f9c…`) : à cette adresse, le navigateur
  garde le fichier **un an sans redemander** ; une nouvelle version a une nouvelle adresse, donc jamais d'écran
  périmé. Sans empreinte, le fichier se revalide (« ETag » : une réponse vide, 304, s'il n'a pas changé). La page
  elle-même se revalide à chaque ouverture (une réponse vide si elle n'a pas changé).
- **L3. Les scripts s'annoncent** dès le début de la page (`<link rel="preload">`) : le navigateur les demande
  ensemble.
- **L4. Le service des écrans** (`web/public/sw.js`) garde, à son installation, l'entrée et **la page qui l'installe**
  (l'entreprise ; jamais le Cabinet chez qui ne l'ouvre pas) ; il réutilise ce que le navigateur vient de recevoir
  (rien ne repart) ; l'ancienne version d'un fichier s'efface de sa copie.
- **L5. Les écrans de la v10 ne sont pas l'API** : ils se gardent ; les réponses de l'API, jamais (`no-store`).

## L6 : les écrans partent sans leurs commentaires (05/10/2026)

Le 05/10/2026, GitHub a mesuré S1 à **1 302 Ko** pour un seuil de 1 300 : l'exemple rempli et la visite « Faire une
facture » avaient fait grossir les écrans (1 244 Ko le 01/10). Une mesure qui dépasse change le plan, pas le seuil.
Trois leviers pesés, mesurés sur les fichiers du jour :

| Levier | Gain sur S1 | Ce qu'il coûte |
|---|---|---|
| Brotli 11 au lieu de 9 | environ 80 Ko | 7 s de calcul pour compresser les écrans (à chaque démarrage du programme, ou à chaque construction) |
| Les visites guidées à la demande | environ 110 Ko (`visite.js`, `visites.js` ; `guide.js` porte aussi les bulles « i » de chaque champ, il reste) | réécrire la façon dont la v10 lance ses visites et dessine « Guide-moi » sur chaque page |
| **Les écrans sans leurs commentaires** | **environ 355 Ko** | rien de réécrit ; 0,6 s de plus à la construction (37 fichiers, 6,0 Mo → 4,5 Mo avant compression) |

Retenu : le troisième. Le code de la v10 et de la plateforme est écrit pour être relu : compressé, plus d'un tiers de
son poids est fait de commentaires en français, dont le navigateur n'a que faire.

- **Comment** (`web/alleger.ts`, branché sur la construction par `web/vite.config.ts`) : Vite copie `public/` tel
  quel, les gros fichiers y sont **assemblés** de leurs morceaux (1.266.8 ; `commun/assemblage.ts`, `17` § 4.1 : avant
  l'allègement, dans la même étape, les octets servis inchangés), puis chaque script et chaque feuille de style de nos écrans (`v10`, `plateforme`, `espace`) perd ses
  commentaires, **et rien d'autre** : ni code réécrit, ni noms raccourcis. Les commentaires d'un script, c'est
  l'analyseur que Vite embarque qui les trouve (oxc, par rolldown) : un « // » dans une chaîne, un gabarit ou une
  expression régulière n'en est pas un. Ceux d'une feuille de style, une lecture qui saute les chaînes, les adresses
  sans guillemets et les caractères échappés.
- **Chaque ligne reste à sa place** : un commentaire de plusieurs lignes laisse autant de lignes vides ; une erreur
  signalée depuis un poste pointe donc la ligne du dépôt (et, en JavaScript, un « return » suivi d'un tel commentaire
  rend toujours « undefined »). Un commentaire au milieu d'une ligne laisse une espace : deux mots ne se collent pas.
- **Un script que l'analyseur ne sait pas lire arrête la construction** : il ne part pas à moitié.
- **Le code d'un tiers** (`tiers/`, le dessin des codes QR) part tel quel, avec sa licence ; les pages HTML aussi
  (petites, refaites à chaque demande).
- **Mesuré** : S1 **947 Ko en 9,9 s** (949 Ko avec la copie gardée pour le hors-ligne) ; S2 inchangé (4 Ko, 1,8 s).
  Les deux autres leviers restent en réserve.

## La seconde ouverture qui frôlait son seuil (13/10/2026)

Le 13/10/2026, GitHub a mesuré S2 à **2,23 s** pour un seuil de 2 s. Mesuré sur un poste, trois fois chacun : 1,93 à
2,00 s avant la console de l'équipe, 1,98 à 2,08 s après elle. La console n'y était pour rien : S2 avait glissé de
1,8 s à près de 2 s au fil des lots, et une machine un peu plus lente passait au-dessus. Le plan a changé, pas le seuil.

La chronologie de l'ouverture suivante (le relais note désormais chaque demande, `tests/lien-lent.ts`) : un aller-retour
pour revalider la page, puis le dossier ; puis, **l'une après l'autre**, les questions du cabinet, les remises des
appareils retirés, l'état de l'abonnement. Aucune des trois ne dépend du dossier, et chacune coûtait un aller-retour :
0,3 s sur la connexion de référence.

- **Ce que la page attend avant son premier dessin sans dépendre du dossier part avec lui** (`plateforme/pont.js`) :
  les questions dans la même attente que le dossier (`relire`), les remises et l'état de l'abonnement dès le début du
  chargement (`loadData`).
- **L'état de l'abonnement lu au chargement sert la première lecture de la v10**, juste avant son premier dessin, au lieu
  d'être redemandé : une fois, et s'il a moins de quinze secondes (l'assistant d'une première ouverture peut durer) ;
  resté sans réponse, il se redemande. Les lectures suivantes (chaque heure, au retour au premier plan) redemandent
  toujours.
- **Mesuré** : S2 **1,47 à 1,55 s** (5 Ko), S1 11,3 s (11,9 à 12,4 s avant). Ce qui reste de S2 est la page elle-même :
  la revalider (un aller-retour), lancer ses scripts, dessiner.

Le test le vérifie demande par demande, en plus du seuil : dans `tests/web/leger.test.ts`, aucune de ces demandes ne
part après la réponse du dossier ; dans `tests/v10/pont-ouverture.test.ts`, sans navigateur, les quatre partent avant la
moindre réponse, et l'état lu au chargement ne sert qu'une fois, frais, et seulement s'il a eu sa réponse.

**Ce qui part en même temps que le dossier peut échouer après lui.** Sans réseau, sur l'ordinateur d'un autre, le
dossier échoue, et la page dit pourquoi elle reste vide (« rien n'est gardé sur le poste ») ; puis une des lectures
parties avec lui échouait à son tour, et son « Hors ligne depuis… » recouvrait la raison par « ce que tu vois reste à
l'écran », sur un écran vide (vu par GitHub le 13/10/2026, `tests/web/hors-ligne.test.ts`). La page close par un message
qui l'explique (`sansCopie`, `conclure`, dans `plateforme/poste.js`) ne se fait plus recouvrir.

## L7 : les écrans compressés d'avance, au plus fort (28/10/2026)

Le 28/10/2026, GitHub a mesuré S1 à **1 329 Ko** pour un seuil de 1 300 (rouge depuis la 1.159 : la facture, le devis,
l'achat et l'accueil des maquettes avaient fait grossir les écrans, 4,5 Mo → 5,6 Mo avant compression). Une mesure qui
dépasse change le plan, pas le seuil : on prend le premier levier gardé en réserve depuis L6, brotli 11.

| Fichier | brotli 9 | brotli 11 | calcul au niveau 11 |
|---|---|---|---|
| `v10/app.js` | 402 Ko | 368 Ko | 3,9 s |
| `v10/core.js` | 123 Ko | 113 Ko | 1,2 s |
| `v10/guide.js` | 97 Ko | 90 Ko | 0,7 s |
| la page v10 entière | 1 040 Ko | 960 Ko | |

Ce calcul ne se fait pas à la première demande (le premier visiteur attendrait ces secondes) : il se fait **une fois, à la
construction de la production** (`exploitation/suivre.ts`, `SKANFACT_PRECOMPRESSER=1`). Chaque script, feuille de style
et dessin de nos écrans reçoit à côté de lui « nom.br » (`web/alleger.ts`) ; le serveur l'envoie tel quel s'il est plus
récent que son fichier, sinon il compresse au niveau 9 comme avant (`serveur/ecrans.ts`) ; un « nom.br » demandé seul ne
part jamais. Les constructions des tests s'en passent (chacune coûterait ces secondes), sauf `leger.test.ts`, qui
construit comme la production puisqu'il mesure ce qu'elle envoie.

- **Mesuré** : S1 **1 249 Ko en 13,7 s** (1 328 Ko en 14,7 s avant) ; S2 inchangé (6 Ko, 1,9 s).
- **Reste en réserve** : les visites guidées à la demande (`visite.js` et `visites.js`, environ 80 Ko). La marge est
  de 50 Ko : la prochaine page refaite sur sa maquette se mesure avant d'être envoyée.

## L8 : ce que la page ne lit pas ne part plus avec elle (02/11/2026, 1.239.0)

Le 01/11/2026, GitHub a mesuré S1 à **1 329 Ko** pour un seuil de 1 300 (rouge depuis la paie refaite sur sa maquette,
1.222 à 1.234). Une mesure qui dépasse change le plan, pas le seuil. Les visites guidées (le levier gardé depuis L7) se
lisent dans l'en-tête de chaque page (« Guide-moi ») : les différer demande de revoir leur moteur. Deux scripts, eux, ne
servaient pas à la première ouverture :

- **`demo.js`** (22 Ko compressés) : l'exemple est versé par le serveur (`bridge.exemple`, `serveur/v10/exemple.ts`
  lit `demo.js` de son côté) ; la page ne l'exécutait jamais. Il ne se charge plus.
- **`plateforme/messagerie.js`** (48 Ko) : il se charge à la première conversation (« Mon comptable ») ou au premier
  fichier envoyé au cabinet (`pont.js`, `laMessagerie`), deux gestes qui demandent le réseau de toute façon. Sans
  empreinte, le serveur le sert « no-cache » (revalidé, jamais une copie d'hier). Sans réseau, la page dit ce que dit la
  messagerie (« Pas de réseau : la messagerie attend la connexion… ») et se rouvre seule au retour du réseau.

- **Mesuré** : S1 **1 276 Ko en 13,5 s** (1 279 Ko avec la copie gardée ; 1 329 Ko avant) ; S2 inchangé (7 Ko, 1,8 s).
- **Reste en réserve** : les visites guidées (environ 100 Ko compressés), à différer avec leur moteur ; la marge est de
  24 Ko : la prochaine page refaite se mesure avant d'être envoyée.

## L9 : les visites et l'aide à la demande (04/11/2026, 1.273.0)

Le 04/11/2026, GitHub a mesuré S1 à **1 399 Ko** pour un seuil de 1 300. La paie refaite pour le quotidien (1.267 à
1.271) et le menu à six familles l'avaient fait grossir. Une mesure qui dépasse change le plan, pas le seuil. On prend le
levier gardé depuis L7, comme décidé au cadrage (17 § 9, décision 3).

Mesuré fichier par fichier sur la connexion lente (`tests/lien-lent.ts` compte désormais les octets de chaque demande) :
`guide.js` pesait 94 Ko, dont 61 Ko pour l'explication des bulles « i » et 38 Ko pour le corps des articles d'Aide ;
`visites.js` et `visite.js` pesaient ensemble 75 Ko.

- **Les visites guidées** (`visite.js`, `visites.js`) ne sont plus dans la page. Elles se chargent au premier geste qui
  les demande : « Guide-moi », la page « Me guider », la recherche, une visite lancée d'un bouton, ou l'invitation
  « Première fois sur cette page ? » quand elle peut encore se montrer. L'accueil et la porte du premier jour disent
  avant cela la durée et les chapitres de la découverte grâce à un résumé (`RESUME_VISITES`, dans `app-2.js`). Un test
  le confronte aux visites elles-mêmes (`tests/v10/visites-en-ligne.test.ts`).
- **Le texte de l'aide** est coupé de `guide.js` à la construction (`web/decouper-guide.ts`, sur l'arbre du script,
  comme pour les commentaires). Il part dans `guide-textes.js`. La page garde le titre de chaque bulle (la bulle se
  pose et se nomme) et le titre de chaque article. Le texte arrive à la première bulle ouverte, à l'Aide ou à la
  recherche. Le fichier du dépôt reste un seul fichier ; Node et le développement le lisent entier.
- (1.390.455) **La recherche ouverte avant le dossier** (Ctrl K dès la page vue, une connexion lente) dit « Ton dossier arrive… »,
  prend déjà ce qu'on tape, et se remplit toute seule une fois le dossier là (`relirePalette`). Elle restait vide, sans un mot.
- Un fichier chargé ainsi est gardé par le service des écrans au passage, pour le hors-ligne. Sans réseau et jamais
  chargé, la page le dit (« … le réseau manque : elles se chargent dès qu'il revient ») et se redessine au retour du réseau.
- **Mesuré** : S1 **1 243 Ko en 13,9 s** (1 243 Ko avec la copie gardée ; 1 397 Ko avant) ; S2 inchangé (6 Ko, 1,8 s).
  La marge est de 57 Ko.

## L10 : la maquette de la paie à la première page du Personnel (09/11/2026, 1.334.1)

GitHub a mesuré S1 à **1 302 Ko** pour un seuil de 1 300 (rouge depuis la 1.333.0). Une mesure qui dépasse change le plan, pas le seuil. On prend le levier gardé
depuis L9 pour la paie, mais pas en entier :

- **`plateforme/paie-maquette.css`** (148 Ko, 18 Ko compressés) est toute sous `.pm` : la page de la Paie
  (`<div class="pm">`) et ses fenêtres (`modal()` pose `.pm` sur `#/paie` et `#/salarie`). Elle ne part plus avec la
  page. Les deux pages du Personnel l'attendent (`chargerPaie` dans `arrivee.js` depuis L23, la même porte que l'Aide et les visites :
  « Un instant… », puis la page). Elle se pose juste après `paie.css`, à sa place dans la cascade (`chargerFeuille`
  compare les chemins, la page servie portant l'empreinte « ?v= »). Sans réseau et jamais chargée, la Paie le dit
  (« La paie n'est pas encore sur ce poste… ») et se dessine seule au retour du réseau. Une fois chargée, le service des
  écrans la garde pour le hors-ligne.
- **`plateforme/paie.css` reste** : `.pa-seg` et quelques classes servent au Catalogue, aux Commandes, aux Marges, au
  Stock et aux Autres pièces.
- **Mesuré** : S1 **1 284 Ko en 14,5 s** (1 284 Ko avec la copie gardée ; 1 302 Ko avant) ; S2 inchangé (6 Ko, 1,6 s).
  La marge est de 16 Ko : la prochaine page refaite se mesure avant d'être envoyée. Le temps suit les octets (environ
  11 ms par Ko sur la connexion lente) : le seuil de 15 s tombe vers 1 330 Ko, celui des octets reste le premier atteint.
- Mesure fichier par fichier (Brotli de la construction) : `app.js` 527 Ko, `core.js` 135, `compta.js` 75, `pont.js` 35,
  `style.css` 22, `piece.css` 18, `barre.js` 15, `abonnement.js` 14.

## L11 : la feuille de la caisse à la première ouverture de la Caisse (13/11/2026, 1.357.9)

La 1.357.9 (payer la TVA déclarée) a fait passer S1 à **1 301 Ko** pour un seuil de 1 300, mesuré avant l'envoi. On prend
le plus petit levier gardé en réserve, celui dont les lecteurs se comptent sur une main :

- **`plateforme/caisse.css`** (5 Ko compressés) ne sert qu'à la page de la Caisse. Elle ne part plus avec la page :
  `routes.caisse` l'attend (`attendreAvant`, la même porte que la Paie en L10 : « Un instant… », puis la page), et se
  pose juste après `telephone.css`, à la place qu'elle avait dans la cascade. Le mode caisse (`body.mode-caisse`, qui
  efface les barres) ne se pose qu'une fois la feuille là : la page d'attente garde ses barres, on peut en sortir. Sans réseau et jamais chargée, la Caisse
  le dit (« La caisse n'est pas encore sur ce poste… ») et s'ouvre dès que le réseau revient ; une fois chargée, le
  service des écrans la garde pour le hors-ligne (la caisse sert justement quand le réseau manque : la première
  ouverture se fait en ligne, au premier jour).
- **Mesuré** : S1 **1 295 Ko en 14,4 s** (1 295 Ko avec la copie gardée ; 1 301 Ko avant) ; S2 7 Ko en 1,7 s. Les quinze
  tests qui ouvrent la Caisse passent tels quels.
- **La marge n'est plus que de 5 Ko** : la prochaine version qui ajoute du code au premier écran se mesure avant d'être
  envoyée, et le levier suivant est déjà choisi (la messagerie, ci-dessous).

## L12 : la feuille du fil de la messagerie, avec messagerie.js (13/11/2026, 1.362.1)

GitHub a mesuré S1 à **1 301 Ko** sur la 1.360.1, et la 1.361.0 et la 1.362.0 ajoutent encore du code au premier écran :
**1 302 Ko** mesurés avant l'envoi. On prend le levier choisi après L11, coupé en deux comme prévu :

- **`plateforme/messagerie-fil.css`** porte les règles `msg-*` de la conversation, de la boîte des messages et de leurs
  fenêtres (728 règles sur 824). Elle part avec `messagerie.js`, à la première conversation : `laMessagerie` (pont.js)
  attend les deux, et la pose juste après `messagerie.css`, à la place qu'avaient ses règles dans la cascade. Sans
  réseau, aucun des deux ne vient, et la page de secours le dit.
- **`plateforme/messagerie.css` reste** avec la page (12 Ko non compressés) : « Mon comptable » sans cabinet
  (`cpt-*`), la page de secours sans réseau (`msg-page`, `msg-tete`, `msg-zone`, `msg-vide`), les polices du titre et les
  couleurs du sombre. La coupe garde l'ordre : les règles de chaque feuille sont dans l'ordre d'avant, et un contrôle a
  cherché, pour chaque règle restée après une règle partie, une règle partie qui viserait le même élément avec la même
  spécificité et la même propriété : aucune ne vise un élément que les deux familles partagent.
- **Le Cabinet** charge les deux feuilles avec sa page (il charge aussi `messagerie.js` avec elle).
- **Mesuré** : S1 **1 292 Ko en 14,3 s** (1 293 Ko avec la copie gardée ; 1 302 Ko avant) ; S2 7 Ko en 1,7 s.
- **La marge est de 8 Ko** : la prochaine version qui ajoute du code au premier écran se mesure avant d'être envoyée.

## L13 : le dessin des codes QR à la demande (17/11/2026, 1.379.6)

GitHub a mesuré S1 à **1 301 Ko** sur la 1.379.5 (1 303 Ko avec la 1.379.6). On prend le levier gardé en réserve :

- **`tiers/qrcode.js`** (10 Ko) ne part plus avec la page de l'entreprise. `qr.js` le charge (`SkanQr.charger`) dans deux
  cas : une pièce du dossier porte un QR de la TTN (à l'ouverture, ou quand sa réponse arrive page ouverte), ou l'on pose une application d'authentification
  (`compte.js`, le QR paraît dès que le dessin est là ; la clé à taper est toujours affichée).
- Le Cabinet et l'espace client le chargent encore avec leur page.

## L14 : « Ton compte » à la première ouverture des Paramètres (22/11/2026, 1.388.22)

S1 mesurait **1 304 Ko** après la 1.388.21 (les articles d'aide du Cabinet ne comptent pas ici : c'est la page de
l'entreprise qui avait grossi au fil des lots). Le levier pris :

- **`plateforme/compte.js`** (45 Ko, 10 Ko en brotli) ne part plus avec la page de l'entreprise. Il ne sert qu'aux
  Paramètres (« Ton compte », « Tes appareils ») et aux bulles de « L'équipe » (`equipe.js` lit `SkanCompte.aides`).
  `app-1.js` le charge par `SkanChargerCompte(el)`, le même contrat que la messagerie (L8) : une fois, au premier dessin
  de l'onglet ; sans réseau, le panneau le DIT (« « Ton compte » ne s'est pas chargé : vérifie la connexion, puis
  réessaie. ») et le prochain dessin réessaie. Le pont (`pont.js`) l'attend avant de dessiner les trois panneaux.
- **Ce qui reste dans la page, et pourquoi** : `compte.css` (« Mon comptable » et deux fenêtres du pont portent ses
  cartes `cpt-*`), et `equipe.js` (la barre latérale lit `SkanEquipe.ROLES` pour écrire le rôle de la personne, dès
  l'ouverture).
- Mesuré : **1 294 Ko** (S1), 1 297 Ko avec la copie gardée. Le Cabinet charge encore `compte.js` avec sa page.

## L15 : l'assistant de démarrage à sa première ouverture (23/11/2026, 1.388.33)

S1 mesurait **1 303 Ko** après la 1.388.32 (les lots de l'entreprise avaient regagné les 9 Ko pris par L14). Le levier :

- **`plateforme/assistant.js`** (11,5 Ko en brotli) et **`assistant.css`** ne partent plus avec la page de l'entreprise :
  l'assistant ne s'ouvre qu'une fois, au premier jour (ou quand on rejoue « Choisir mon activité »). `runSetup` les
  charge par `chargerAssistant()` (`chargerScript` + `chargerFeuille`, la feuille posée juste après `acces.css`, la place
  qu'elle avait dans la page). Sans réseau, l'ancien assistant prend le relais : rien n'est bloqué, et l'appel suivant
  réessaie.

## L16 : la facture électronique à la demande (30/11/2026, 1.390.71)

GitHub a mesuré S1 à **1 301 Ko** sur la 1.390.70. Le levier :

- **`v10/teif.js`** (12 Ko en brotli) ne part plus avec la page de l'entreprise : la facture électronique est
  « Prochainement » pour presque tous, et le module ne sert qu'à lire ou écrire un fichier El Fatoora. `app-1.js` le
  charge par `chargerTeif()` (`chargerScript`, le contrat de L8) : à l'aperçu d'un XML joint, à la lecture d'une facture
  reçue, à l'export du fichier, et dès l'ouverture d'une facture ou d'un avoir d'une entreprise soumise. Le contrôle avant
  émission ne laisse jamais passer une pièce sans être vérifiée : s'il n'est pas encore là, il le dit et l'émission attend.
- Le dossier du mois pour le comptable (1.390.71, `plateforme/dossier-du-mois.js`) naît chargé à la demande, pour la même
  raison : il ne sert qu'une fois par mois.

## L17 : les conversions de fichiers et « L'équipe » à la demande (17/12/2026, 1.390.329 et 1.390.331)

S1 mesurait **1 301 Ko**, puis **1 302 Ko** (les lots « tous les formats » et « Demander l'accès »). Les leviers :

- **`plateforme/convertir.js`** (1.390.329) porte tout ce qui convertit un fichier (HEIC, TIFF, PDF trop lourd, ZIP), la
  réduction de la copie lue par l'IA (`allegerPourIA`, venue de `pont.js`) et le choix ou le glisser d'un dossier : il ne se
  charge qu'au premier fichier qui en a besoin, ou à l'ouverture de « Un dossier entier ». Ses décodeurs (`tiers/libheif`,
  `tiers/utif`, `tiers/pdfjs`) ne se chargent qu'à leur tour. Le lecteur de codes-barres (`plateforme/lire-codes.js`, `tiers/zxing-wasm`)
  ne part pas avec la page : 12 Ko en ouvrant une page où l'on scanne, au téléphone, et 322 au premier scan (1.390.400 ; `docs/lire-codes.md`).
- **`plateforme/equipe.js`** (1.390.331) ne part plus avec la page : il ne sert qu'à l'onglet « L'équipe » des Réglages.
  `app-1.js` le charge par `SkanChargerEquipe()` (le contrat de L8) ; sans réseau, l'onglet le dit. Les noms des rôles,
  que la barre et l'accueil lisent dès l'ouverture, vivent désormais dans `plateforme/barre.js` (`SkanRoles`).

## L18 : la page du support et la feuille de « L'équipe » à la demande (21/12/2026, 1.390.351)

GitHub a mesuré S1 à **1 302 Ko** sur la 1.390.349 (les lots de l'essai comptable : comptes de charges, attestations de
retenue, déclaration annuelle) ; **1 303 Ko** mesurés ici. Les leviers :

- **`plateforme/support.js`** ne garde que ce qui se pose dès l'ouverture : le bandeau « l'équipe a répondu » et la
  pastille de l'Aide (5,7 Ko au lieu de 23 Ko). La page « Tes demandes au support » vit dans **`support-page.js`** et sa
  feuille dans **`support-page.css`** : `SkanSupport.page` les charge à côté de `support.js` (l'entreprise et le Cabinet),
  et la page attend les deux. Sans réseau, la page le dit ; la suivante réessaie.
- **`plateforme/equipe.css`** ne part plus avec la page : `SkanChargerEquipe()` la charge avec `equipe.js`, juste après
  `compte.css`.
- Mesuré : **1 296 Ko** (S1), 1 297 Ko avec la copie gardée. `tests/web/leger.test.ts` refuse que ces trois fichiers
  reviennent avant le premier dessin (preuve V15M).

## L19 : la page de l'abonnement à la demande (22/12/2026, 1.390.361)

GitHub a mesuré S1 à **1 301 Ko** sur la 1.390.360 (l'essai du négociant : le transfert à plusieurs articles,
l'import d'un comptage, les frais d'approche). Le levier :

- **`plateforme/abonnement.js`** ne garde que ce qui se pose dès l'ouverture : la pastille, le bandeau de l'accueil, la
  porte de création, l'état en clair et les nouveautés en avant-première (13,3 Ko compressés au lieu de 25,8 Ko). La page
  « Ton abonnement » (les offres, les factures, les modules) vit dans **`abonnement-page.js`** : `SkanAbonnement.dessiner`
  la charge à côté d'`abonnement.js` à son ouverture. Ce qu'elles partagent (les mots, les montants, les offres) vit dans
  `abonnement.js`, une seule fois (`SkanAbonnement._`). Sans réseau, la page le dit ; la suivante réessaie.
- Mesuré : **1 294 Ko** (S1). `tests/web/leger.test.ts` refuse qu'`abonnement-page.js` revienne avant le premier dessin.

## L20 : l'écran de la caisse à la demande (22/12/2026, 1.390.369)

Le tiroir et le relevé portaient S1 à **1 301 Ko**. Le levier : l'écran de la caisse (126 Ko, environ 25 Ko compressés sans ses
commentaires) quitte `app-2.js` pour son module, **`modules/caisse/ecrans/entreprise/caisse.js`**, servi en `v10/caisse.js`. La
Caisse l'attend avec sa feuille (L11), une fois ; l'application lui passe ses outils (`chargerCaisse`). L'imprimante de tickets
et le tiroir de l'application de bureau quittent `pont.js` pour `modules/caisse/pont/entreprise.js`. Hors ligne, rien ne
change : le service des écrans garde les deux fichiers dès la première ouverture de la Caisse. `tests/web/leger.test.ts` refuse
que `caisse.js` revienne avant le premier dessin (V18E).

## L21 : l'écran de la lecture d'une pièce à la demande (23/12/2026, 1.390.387)

La lecture vérifiée (docs/achats.md, « Le modèle lit, le code calcule ») portait S1 à **1 298 Ko** (1 299 avec la copie gardée),
au ras du seuil. Le levier : ce qui ne sert qu'après une lecture par l'IA quitte la première ouverture.

- **`modules/socle/ecrans/entreprise/lecture.js`** (« Vérifier en série », « Vérifier case par case », les cases à revoir) est servi
  en `v10/lecture.js` au lieu d'être assemblé dans `app.js` ; l'application lui passe ses outils (`chargerLecture`). Depuis la
  1.390.390, « Ce que SkanFact a compris » et « Ce que dit le fichier El Fatoora » y vivent aussi : la page de l'achat leur prête
  ses gestes (`pageLue`).
- **`modules/socle/moteur/lecture-piece.js`** (le calcul) est servi en `v10/lecture-piece.js` au lieu d'être assemblé dans
  `core.js` ; il s'ajoute au moteur en se chargeant (`C.brancherLecture`). Le serveur le charge d'emblée.
- Ce qui les attend : la photo (avant de partir : sans l'écran qui la montre, elle n'est pas envoyée), le fichier El Fatoora, la pile
  « Vérifier en série », et un achat lu gardé sur l'appareil. Hors ligne, rien ne change après la première lecture : le service des
  écrans garde les deux fichiers.
- Mesuré : 1 290 Ko (S1) au lieu de 1 298 ; la caisse et les ventes réunies le ramenaient à 1 299, les deux pages d'une pièce lue
  à **1 292 Ko** (1.390.390), 1 293 Ko avec la copie gardée. `tests/web/leger.test.ts` refuse qu'ils reviennent avant le premier dessin (preuve « L21 a »).

## L22 : le lecteur des tableurs et l'état des sauvegardes à la demande (23/12/2026, 1.390.391)

Le téléphone et la lecture réunis portaient S1 à 1 299 Ko, et à **1 300** avec la copie gardée : plus un octet de marge, et la
relecture du téléphone la dépassait d'un. Deux scripts de la page de l'entreprise ne servent qu'à un geste rare :

- **`plateforme/tableur.js`** attend la première liste qu'on importe (`SkanChargerTableur`, app-1.js ; `openText` et
  `ocrTexteTableur` dans le pont) ;
- **`plateforme/sauvegardes.js`** attend le panneau des sauvegardes, qui lit déjà le serveur (`SkanChargerSauvegardes`).

Mesuré : **1 296 Ko**, 1 298 avec la copie gardée. Le levier suivant est toujours la paie (« En réserve », plus bas), puis sa
feuille (`paie.css`, 9 Ko), dont les autres pages ne prennent que la bascule `.pa-seg`.

Sans réseau, un premier import se refuse en le disant ; ensuite, le service des écrans garde les deux. Le Cabinet les garde
dans sa page. `tests/web/leger.test.ts` refuse qu'ils reviennent avant le premier dessin (preuve V35M).

## L23 : l'écran de la paie à la demande (23/12/2026, 1.390.391)

Les cinq chantiers réunis remettaient S1 au ras du seuil (1 292 Ko, puis 1 300 et plus) : il fallait une marge, pas quelques Ko.
Le levier : le plus gros morceau que l'arrivée ne montre pas, l'écran de la paie (environ 100 Ko compressés sur les 560 d'`app.js`).

- **`modules/personnel/ecrans/entreprise/paie.js`** (les pages et les fenêtres de la paie) est servi en `v10/paie.js` au lieu
  d'être assemblé dans `app.js`. L'application lui passe ses outils (`window.SkanPaie`), comme à la caisse et à la lecture.
- **`modules/personnel/ecrans/entreprise/arrivee.js`** reste dans `app.js` : ce que l'accueil, la palette, « Créer », la Trésorerie
  et la Comptabilité lisent de la paie sans l'attendre (ses entrées dans les registres du socle, le mois montré, ses icônes), et
  la porte qui charge le reste (`chargerPaie`).
- Ce qui l'attend : les deux pages du Personnel, déjà derrière la feuille de L10 (« Un instant… », puis la page), et les gestes
  venus d'ailleurs (« Nouveau salarié », « Combien coûte une embauche ? », un bulletin ouvert depuis la Trésorerie, une déclaration
  dite « pas déposée »). Sans réseau et jamais chargé, chacun le dit. Une fois chargé, le service des écrans le garde : la Paie
  s'ouvre hors ligne, comme avant.
- Quand une fusion remplace les données, le socle l'annonce (`donnees-remplacees`) : une fenêtre de la paie ouverte à ce moment
  écrit dans les nouvelles.
- **Mesuré**, L22 compris : S1 **1 196 Ko en 13,0 s** (1 197 Ko avec la copie gardée) ; S2 inchangé (7 Ko, 1,7 s). La marge est de 104 Ko.
  `tests/web/leger.test.ts` refuse que `paie.js` revienne avant le premier dessin ; `tests/web/paie-maquette-1334.test.ts` joue
  la palette, la fusion et le hors-ligne (preuves V34H à V34K).

## L24 : l'entrée sans les phrases du serveur (25/12/2026, 1.390.435)

En deux jours, `app.js`, `core.js` et `compta.js` ont pris 88 Ko, et S1 a repassé les 1 300 Ko. Le poids en trop n'était pas là :
la page d'entrée (se connecter, choisir son entreprise) importait le catalogue entier par `textes/index.ts`, avec les phrases que
la base et le socle du serveur disent (`textes/base.ts`, `textes/socle.ts`), qu'elle ne lit jamais : le serveur les rend déjà écrites.

- `web/src/api.ts`, `langue.ts` et `textes.ts` prennent leurs outils dans `textes/textes.ts` ; `index.ts` reste au serveur.
- Mesuré : le script de l'entrée passe de 180 à 89 Ko. Il part à la première visite et se garde pour le hors-ligne : S1 le paie.
- `tests/web/leger.test.ts` lit le script que la page d'entrée demande et refuse d'y trouver une phrase de la base (preuve V86F).
- En réserve : les Réglages de l'entreprise à la demande (113 Ko de source dans `app.js`), et la console, qui porte le même poids en trop.

### La mesure pesait un React que personne ne reçoit (28/12/2026, 1.390.458)

« La semaine » avait porté S1 à **1 304 Ko** pour un seuil de 1 300. Mesuré fichier par fichier, le script de l'entrée pesait
149 Ko par le fil, quand la production en envoie **98** (vérifié ce jour sur app.skanfact.tn : 98 865 octets en brotli). vitest pose
`NODE_ENV` à « test », et Vite y construisait la page avec le React de **développement** (ses messages pour le programmeur) ; la
construction de la production ne le fait pas. Ni le seuil ni le plan ne changent : `tests/web/leger.test.ts` construit désormais
comme la production, et refuse une page qui porterait la phrase du React de développement.

- Mesuré : S1 **1 251 Ko en 13,0 s** (1 252 Ko avec la copie gardée) ; S2 8 Ko en 1,7 s. Les mesures d'avant ce jour comptent donc une cinquantaine de Ko de trop.
- En réserve aussi : compresser d'avance `assets/` au plus fort, comme les autres dossiers (L7) : 7 Ko (98,9 → 91,8).

## L25 : les commandes fournisseurs et les réceptions à la demande (31/12/2026, 1.390.512)

Les lots de l'importateur (dernier prix, marchandise en route, estimation avant de commander) avaient porté S1 à **1 293 Ko**, à 7 Ko du seuil. Les pages d'une commande fournisseur, de
sa liste et d'une réception pesaient dans `app.js` pour tout le monde, alors qu'un artisan n'en ouvre jamais.

- `modules/achats/ecrans/entreprise/commandes.js` porte ces trois pages, chargé à leur ouverture ; il se garde sur le poste dès que l'entreprise a une commande ou une réception
  (`garderLesEcrans`). Restent dans `app-1.js` ce que d'autres pages lisent : l'état d'une commande, la facturation de réceptions, les écarts d'une facture.
- Mesuré : `app.js` passe de 534 à 519 Ko par le fil, et l'écran en pèse 24. S1 redescend à **1 282 Ko en 13,3 s**, les photos du fichier de l'usine (513) et les dépôts à l'import (514)
  compris ; S2 : 8 Ko en 1,6 s.
- Du code qui change de fichier rend muet l'essai qui le lisait dans l'ancien : trois essais lisent maintenant le nouvel écran, et leurs preuves ont été rejouées.
- Depuis, le 01/01/2027, ce que l'autre poste enregistre, le réseau qui se tait et les refus mis à part (hors-ligne.md, H19 à H21) : S1 **1 290 Ko en 13,4 s**, S2 8 Ko en 1,6 s.

## Une page d'avant, un écran d'après (23/12/2026, 1.390.393)

Une page ouverte avant une mise en ligne chargeait un écran à la demande d'après : le nouveau `caisse.js` appelait un outil que
l'ancien `app.js` n'a pas, et la caisse s'ouvrait vide, sans rien dire. La même chose attendait chaque écran sorti de la page
(L8 à L23, et les suivants). Une seule règle, une seule porte : **`web/public/plateforme/version-ecrans.js`** (`SkanEcrans.charger`),
pour l'entreprise (`chargerScript`) et le Cabinet.

- **La page sait ce qu'elle attend.** Elle nomme les dossiers de ses écrans à la demande (`<meta name="skanfact-ecrans"
  content="./ ../plateforme/">`) ; le serveur y met l'empreinte entière de chacun de leurs scripts (`serveur/ecrans.ts`). Un écran
  ajouté demain y est sans rien écrire. Le navigateur vérifie l'empreinte en chargeant (`integrity`) : un autre contenu ne se joue
  jamais. Un écran que la mise en ligne n'a pas changé s'ouvre donc sans rechargement.
- **En ligne, rien en saisie** : la page se recharge d'elle-même, une fois, et revient où l'on allait ; pour un geste (« Nouveau
  salarié »), elle dit de le refaire. D'abord, ce qui vient d'être fait finit de partir au serveur (`__rechargeable`, app-1.js).
- **Une saisie en cours** (une pièce, une fenêtre, une case où l'on écrit, un lot que l'IA lit, une photo qui attend le réseau) :
  « SkanFact a été mis à jour : recharge pour ouvrir la caisse », avec le bouton, qui pose la question de toute sortie.
- **Sans réseau** : l'écran gardé sert, comme avant. En ligne aussi, une page d'avant retrouve le SIEN s'il est gardé sur ce poste :
  le service des écrans fait la même demande, empreinte comprise, et rend sa copie quand le serveur en donne une autre.
- **Jamais sur ce qui ne vit que dans la page** (1.390.397) : l'inventaire qu'on compte et le comptage du tiroir ne passaient par
  aucun garde-fou, et la page se rechargeait dessus, sans un mot. L'écran qui tient quelque chose le dit, en une phrase :
  `SkanEcrans.enMemoire('inventaire', () => … && 'les quantités que tu as comptées à l'inventaire')`. **Un écran neuf qui compte,
  coche ou essaie sans enregistrer pose sa ligne là.** Aujourd'hui, dans l'entreprise : l'inventaire (chaque dépôt), le tiroir, le
  montant reçu, les pièces cochées, les dates essayées en trésorerie, les photos qui attendent le réseau, le dossier à importer, les
  corrections d'une série de factures lues, une réponse commencée à son cabinet ou au support ; au Cabinet : les relances, les
  dossiers et les pièces cochés, le relevé qu'on importe, ce qu'on coche à la banque, les réglages changés, la ligne « Au kilomètre »
  laissée chez un autre client. Une case où l'on vient d'écrire se voit toute seule tant qu'elle est à l'écran (sauf une recherche).
- **Le bouton « Recharger » demande** : « Recharger maintenant efface les quantités que tu as comptées à l'inventaire. » Partout où
  SkanFact le propose : le bandeau, « Mise à jour prête » dans la barre, le message d'une version imposée. Un geste pas encore parti au serveur se dit aussi, et la personne choisit.
- **Jamais deux rechargements de suite** (dix minutes, `sessionStorage`) : un intermédiaire qui rendrait la page d'avant tournerait
  en rond ; la page le dit alors, avec le bouton. La marque garde l'écran refusé, et lui seul l'efface en se chargeant : un écran
  inchangé, chargé avec lui, l'effaçait, et la page tournait quand même (1.390.397).
- **Ce que personne n'a demandé** (l'invitation d'une visite, le contrôle d'avance d'une facture) ne recharge rien et ne dit rien.
  Un geste qui tombe pendant ce temps repart pour lui-même, avec son rechargement ou son message (1.390.397).
- **Une page qui attend son écran** porte `data-attente-page` : rechargée, elle se rouvre seule et ne demande pas de refaire un geste
  (1.390.397 : les demandes au support, l'abonnement, les panneaux des Réglages, « Mon comptable »).
- La protection vaut pour les pages ouvertes à partir de cette version : une page plus ancienne a l'ancien `chargerScript`.
- Pas couvert : la page ouverte avant la 1.390.397 qui va à la Caisse ou à la Paie se recharge par leur petite garde, qui ne voit pas
  l'inventaire ; une feuille de style seule d'une autre version se pose quand même (son script, inchangé, est aussi celui de la
  nouvelle version) ; le dessin des QR et le lecteur de TIFF (code de tiers) ne passent pas par cette porte.

Prouvé par `tests/web/version-ecrans-1390-393.test.ts` (une page d'une version, un serveur de la suivante : la caisse et la paie),
`tests/web/version-ecrans-saisies-1390-397.test.ts` (ce qui ne vit que dans la page, la marque, le chargement de fond, les pages qui
se rouvrent seules), `tests/commun/version-ecrans.test.ts` (les empreintes servies, la porte unique) ; preuves V34L à V34V et V34ZZD à
V34ZZU.

## Ce qui reste (et pourquoi)

- **S4 sur l'ordinateur d'un autre** : sans copie gardée (la session ne vit que dans l'onglet), tout le dossier repart à
  chaque ouverture (compressé). Voulu : rien ne reste sur un poste partagé.
- **Les traces de retrait** (`socle.dossier_v10_retire`) ne se purgent pas encore ; à purger après un délai (un poste
  dont la marque est plus ancienne relirait alors tout), quand leur volume le demandera.
- **Le Cabinet** ne s'installe pas encore pour s'ouvrir sans réseau (il n'enregistre pas le service des écrans) ; il
  profite de la compression et des empreintes.
- **HTTP/2** : en production, derrière HTTPS, le serveur parlera HTTP/2 (plusieurs fichiers sur une seule connexion) ;
  la mesure se fait en HTTP/1.1, le cas le plus lent.
- **Brotli 11 à la construction** : environ 8 % de moins encore (mesuré avant L6 : 80 Ko de S1, pour 7 s de calcul) ;
  quand on préparera la mise en production.
- **En réserve** (la paie, le plus gros levier, est prise par L23) : `tiers/qrcode.js` (10 Ko, lu par `compte.js` et `qr.js`), ses
  lecteurs à vérifier un par un. `teif.js` (8 Ko) reste : le contrôle d'émission le lit sans attendre (`controleTeif`).

## Ce que fait la brique 119 : relire le dossier par différence (S4, 01/10/2026)

- **R1. La marque d'une lecture** est le « xmin » de son instantané : la plus petite transaction encore en cours.
  Chaque objet du dossier porte la transaction qui l'a écrit en dernier (`xid`, 0059). La lecture suivante redemande
  ce qu'une transaction au moins aussi récente a écrit : une écriture encore en cours pendant une lecture a un numéro
  au moins égal à la marque, elle repart la fois suivante, **jamais perdue** (un numéro de séquence ne le garantirait
  pas : il se prend avant le « commit », dans le désordre). Relire deux fois un objet ne coûte que lui.
- **R2. Ce qui a été retiré** laisse une trace (`socle.dossier_v10_retire`, écrite par la base elle-même) ; un objet
  recréé efface sa trace.
- **R3. La différence ne complète que la copie qu'elle peut compléter** : la lecture rend son « profil » (l'identité de
  la base, `socle.instance`, et les rôles) ; une autre base (une entreprise restaurée ailleurs), d'autres rôles, une
  marque « de l'avenir » : tout repart. Un numéro « de l'avenir » (une entreprise restaurée garde les numéros de sa base
  d'origine, pour se ré-exporter à l'identique) n'entre pas dans une différence.
- **R4. Ce qu'un rôle ne voit pas** ne repart pas plus par différence : ni ses objets, ni ses retraits.
- **R5. Le poste** (`pont.js`, « mon ordinateur ») garde la marque et le profil dans sa copie chiffrée ; à l'ouverture,
  il demande `?depuis=…&profil=…`, applique les retraits puis les objets à sa copie, et l'écran s'ouvre dessus.
- Ce qui part au serveur : la marque et le profil que le serveur a lui-même donnés ; rien de plus.

## Les tests

`tests/web/leger.test.ts` : S3 (compression des écrans et de l'API, un petit envoi tel quel, l'empreinte et sa
garde d'un an, la revalidation à vide, l'annonce des scripts) ; S1 et S2 sur la connexion lente, et ce que le poste
garde dès la première visite (l'entreprise, pas le Cabinet). 15 preuves (`tests/preuves.sh`, brique 118), dont les
trois du hors-ligne reciblées. Depuis le 13/10/2026, S2 vérifie aussi qu'aucune demande que la page attend avant son
premier dessin ne part après la réponse du dossier ; `tests/v10/pont-ouverture.test.ts` le vérifie sans navigateur
(7 preuves, section « La seconde ouverture tenue sur une connexion lente » ; deux plus anciennes reciblées sur le code déplacé).

L6 (05/10/2026), dans le même fichier : un commentaire part, rien d'autre (un script joué avant et après rend la même
chose : ce qui ressemble à un commentaire dans une chaîne, une expression régulière ou un gabarit en reste, « typeof/* */u »
ne colle pas ses deux mots, un « return » suivi d'un bloc de deux lignes rend toujours « undefined » ; une feuille de
style et ses pièges ; un script illisible arrête la construction) ; nos écrans construits n'ont plus un commentaire,
chaque ligne à sa place, le même arbre de syntaxe que le dépôt nœud pour nœud, la même feuille de style relue par un
autre analyseur (lightningcss), et le code d'un tiers intact. 11 preuves (`tests/preuves.sh`, « Les écrans sans leurs
commentaires »).

Brique 119 : `tests/v10/relecture.test.ts` (rien de changé, rien ne repart ; un client noté, retiré, recréé ; l'écriture
en cours pendant une lecture, rendue à la suivante ; une autre base, une marque de l'avenir ; Karim, commercial, qui ne
reçoit ni la paie ni ses retraits ; un numéro d'une autre base ; 1 500 pièces : 695 Ko en entier, 1,2 Ko de différence),
`tests/web/relecture.test.ts` (sur « mon ordinateur », un client ajouté et un autre retiré d'un autre poste : rouvrir ne
fait repartir qu'eux, et l'écran les montre). 13 preuves.
