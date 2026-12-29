# Les détails de la facture

*Lot du 05/10/2026 (méthode par lot : le parcours entier d'un commerçant en notant chaque problème, puis tout le lot
corrigé, puis les tests et leurs preuves, un seul envoi). Ce document dit ce qui n'allait pas, ce qui se passe
maintenant, pourquoi, et ce qui le prouve.*

## Le parcours

Samia tient une pâtisserie à Sfax. Elle a créé son entreprise sans matricule ni RIB (« je les mettrai plus tard ») et
fait sa première facture à un hôtel de Sousse, payable par virement, avec une retenue à la source de 1 % : l'aperçu,
l'émission, le PDF, le lien envoyé au client, un premier paiement, un avoir, le paiement du reste ; puis elle complète
sa fiche et refait une facture.

## Ce qui n'allait pas

- **F1.** La pièce imprimait « MF » suivi de rien sous le nom de l'entreprise (brouillon comme pièce émise) quand le
  matricule manquait, et une ligne vide quand l'adresse manquait.
- **F2.** « Paiement par virement bancaire » s'imprimait sans RIB : le client ne savait pas où virer. La fenêtre
  d'émission le disait (« Aucun RIB n'est renseigné… »), sans le geste qui règle.
- **F3.** Le tampon « Brouillon » (ou « Payée », « Annulée ») était posé à 62 mm du haut de la page : il couvrait
  l'objet de la pièce.
- **F4.** L'avertissement avant d'émettre disait « Ta fiche société est incomplète (raison sociale ou matricule
  fiscal) » à qui avait sa raison sociale, renvoyait à Paramètres → Mon entreprise (on quittait la pièce), et n'offrait
  aucun bouton.
- **F5.** Un matricule mal formé (« 1234567 », sans lettres ni codes) passait partout sans un mot.
- **F6.** Un refus du serveur à l'émission (« Le timbre fiscal n'est pas renseigné… ») passait dans un bandeau de trois
  secondes : on n'avait pas le temps de le lire, ni de savoir si la facture était émise.
- **F7.** La fiche complétée ne changeait rien au serveur : l'entreprise gardait le nom de sa création et aucun
  matricule. La copie figée des factures suivantes, la liste des entreprises et le portefeuille du cabinet lisaient
  cette identité-là : une facture émise après avoir complété la fiche était scellée **sans** matricule.
- **F8.** Après l'émission d'une facture avec une retenue choisie dans la liste, **plus aucun enregistrement du dossier
  ne passait** (« La facture FAC-2026-001 est émise ») : ni la fiche, ni un paiement. La liste écrit le taux en texte
  (« 1 ») ; la v10 le relit en nombre (1) à chaque chargement de la page ; le serveur y voyait un champ scellé changé.
- **F9.** « une retenue subie de octobre 2026 », « de août » : le mois ne s'élidait pas.
- **F10.** Le menu d'une ligne promettait « Le PDF est joint au message » (un navigateur ne joint rien) et proposait de
  « modifier » une pièce émise.
- **F11.** L'espace client ne disait que le reste à payer : le client ne voyait ni ce qu'il avait déjà payé, ni l'avoir.

## Ce qui se passe maintenant

- **D1. Rien de vide ne s'imprime** (`web/v10/facture-details.txt`, `documentHtml`) : sans matricule, pas de « MF » ;
  sans adresse, pas de ligne vide.
- **D2. Le tampon comme une encre** : grand, pâle (16 %), en travers du milieu de la première page, il se multiplie avec
  ce qu'il couvre (un texte noir reste noir, le blanc prend sa couleur) ; il se voit sans rien cacher.
- **D3. Ce qui manque se nomme, et se règle dans la fenêtre même.** Trois avertissements précis (la raison sociale,
  le matricule absent, le matricule mal formé, en citant ce qui est écrit), et le RIB pour une facture qui attend un
  virement ; sous eux, **« Compléter ma fiche… »** ouvre les seuls champs qui manquent (raison sociale, matricule,
  banque et RIB), les enregistre, puis la fenêtre d'émission se relit : plus rien ne manque, le bouton redevient
  « Émettre » (au lieu d'« Émettre quand même »). Un refus du serveur se lit dans la fenêtre, sous son champ marqué en
  rouge, et la fiche reprend ce qu'elle avait ; le rouge part dès qu'on retouche le champ. « Exporter en PDF » d'un
  brouillon passe par la même fenêtre.
- **D4. Un matricule mal formé manque autant qu'un matricule absent**, à l'écran comme au serveur, avec **la même
  forme** : sept chiffres, la lettre-clé, le code TVA, la catégorie et l'établissement (1234567A/A/M/000) ; les
  séparateurs ne comptent pas (« 1234567 a / b / m / 000 » est bien formé). La fiche le nomme (accueil, Paramètres,
  avant l'émission : « un matricule fiscal valide »). **Seule la forme se vérifie, jamais la lettre** (1.390.386, S17) :
  aucun calcul de la lettre-clé n'existe dans SkanFact, quoi qu'en dise un commentaire de la première migration ; la porte
  dit donc « matricule complet : relis-le sur ta carte ». Le calcul couramment cité (les sept chiffres multipliés par 7, 6,
  5, 4, 3, 2, 1, la somme modulo 23, l'alphabet sans I, O ni U) est **À VÉRIFIER** sur de vraies cartes ; confirmé, il
  donnera un avertissement, jamais un refus.
- **D5. Un refus du serveur à l'émission se lit dans une fenêtre qui reste** : « La facture n'est pas émise », le
  motif du serveur en entier, puis « Rien n'a été émis : elle reste en brouillon, sans numéro » (sans le répéter quand
  le motif le dit déjà).
- **D6. L'identité de l'entreprise suit sa fiche** (`serveur/v10/identite.ts`, migration `0071`,
  `socle.porter_identite`). La raison sociale et le matricule que la fiche porte **sont** ceux de l'entreprise : quand
  un enregistrement de la fiche les change, le serveur les porte à l'entreprise dans la même transaction, et la trace
  le dit (`socle.entreprise.identite`, avant et après). Le matricule se garde sous sa forme lisible
  (1234567A/A/M/000). Un matricule mal formé ne se porte pas (l'entreprise garde le sien, l'écran le dit). Un matricule
  déjà porté par une autre entreprise se refuse en le disant (« relis-le sur ta carte d'identification fiscale. Rien
  n'a été enregistré ») ; le refus du cabinet (brique 57) parle de mandat, celui-ci parle à un commerçant. Seuls le
  propriétaire et un administrateur les changent (la base le redit). **Ne suivent pas** : l'entreprise d'essai (l'exemple
  y écrit une fiche inventée) et un dossier tenu par un cabinet (son associé les corrige, brique 57).
- **D7. Le taux de retenue d'une pièce émise se compare tel que la v10 le relit** (`serveur/v10/dossier.ts`,
  `scellee`) : « 1 », 1 et { "~n": "1" } sont le même taux ; un autre taux reste refusé. Et la page émet désormais le
  taux en nombre (`issue`), comme elle le relira.
- **Les détails** : « d'octobre », « d'avril », « d'août » ; le menu d'une ligne dit ce que fait son geste ici (« Voir
  la facture émise et ses paiements » ; une facture ou un avoir émis part avec son lien ; le reste part sans pièce
  jointe, le PDF s'enregistre à part ; l'application de bureau garde ses phrases) ; l'espace client écrit « Reste à
  payer : 128,373 DT · Payé : 100,000 DT » (et les avoirs).

## Vérifié sur le serveur d'essai (05/10/2026)

Le lot installé sur app.skanfact.tn (données fictives), le parcours refait à la souris : l'exemple versé puis la visite,
« Faire une facture », la sortie vers une vraie entreprise, les avertissements précis, « Compléter ma fiche… », la
facture émise avec son RIB. Trois défauts de plus, corrigés dans l'envoi suivant :

- **E1. Une réponse qui ne vient pas du serveur s'affichait telle quelle.** Le versement de l'exemple prend une minute ;
  un relais sur le chemin (celui de notre poste de travail ; demain le proxy d'une entreprise, un opérateur mobile)
  a coupé la demande et renvoyé « upstream request timeout ». La page l'a lu comme du JSON et a affiché « Unexpected
  token 'u', "upstream r"… is not valid JSON ». Maintenant, aux trois portes (l'entreprise, `plateforme/pont.js` ; le
  Cabinet, `plateforme/pont-cabinet.js` ; les écrans d'entrée, `web/src/api.ts`), une réponse qui n'est pas du serveur
  (un texte, une page HTML, un 502, 503 ou 504 vide) se dit « Le serveur n'a pas répondu à temps : réessaie dans un
  instant. » (aux écrans d'entrée : « le serveur ne répond pas »), jamais par son texte. L'exemple, lui, redemande
  (jusqu'à quatre fois, une seconde et demie d'écart) : le serveur va au bout du versement, la demande suivante attend
  sa fin puis le trouve fait, et la page s'ouvre sur la visite ; coupé à chaque fois, il le dit : « La connexion au
  serveur a coupé avant la fin : rouvre la page dans une minute ; si l'exemple n'y est pas, recommence. »
- **E2. Le matricule s'imprimait tel qu'il avait été tapé** (« 1357913 b / a / m / 000 »), en tête de la facture comme
  au pied. Chaque pièce imprimée l'écrit désormais sous la forme que le serveur garde (1357913B/A/M/000) : la facture,
  le devis et l'avoir (en tête, au pied, et le matricule du client), le ticket de caisse, le bulletin de paie,
  l'attestation et le certificat de travail, le solde de tout compte, le relevé de compte, la page de garde du paquet.
  Ce qui n'est pas un matricule (une carte d'identité, un identifiant étranger) reste tel quel. La fenêtre « Compléter
  ma fiche » enregistre aussi la forme lisible.
- **E3. La lettre-clé I, O ou U passait à l'écran et au serveur**, puis le fichier El Fatoora la refusait (la règle de
  `teif.js`). L'écran (`core.js`), le serveur (`serveur/v10/identite.ts`) et le fichier disent maintenant la même chose,
  et les messages le disent : « sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et
  établissement ».

Et le rouge de GitHub sur cet envoi : deux preuves anciennes (la ligne lue sous les champs d'une facture photographiée,
la case du lien d'un e-mail) posaient un défaut qui cassait la syntaxe de l'écran ; elles « prouvaient » en faisant
tomber la page entière. Depuis que la construction lit chaque écran (L6, `web/alleger.ts`), elle refuse le fichier et
le test ne tourne plus : la preuve restait verte. Les deux sont réécrites en vrais défauts, et le contrôle éclair
(`tests/verif-preuves.sh`) refuse désormais toute preuve dont le défaut casse la syntaxe d'un écran (« SYNTAXE
CASSÉE ») : il relit, comme le navigateur, la plus petite fonction qui contient le défaut (cinq secondes pour les
2 363 preuves).

## E4 : la même règle à toutes les entrées du matricule (05/10/2026)

Vu en corrigeant E3, puis refait à la souris sur le serveur d'essai : à la porte (« Créer mon entreprise »), un matricule
recopié en minuscules ou avec des espaces (« 2357111 b a m 000 ») donnait « Le serveur a rencontré une erreur :
réessaie dans un instant. » dans un bandeau de trois secondes, comme un matricule déjà pris ; le même matricule écrit sans
barres (« 1593574CAM000 ») passait, et deux entreprises actives portaient alors un seul matricule ; la lettre-clé O
passait. Au Cabinet, un dossier tenu acceptait la lettre-clé O, et refusait un matricule recopié avec des espaces par
« Le champ « matriculeFiscal » ne va pas ». La reprise d'un portefeuille de la v10 faisait de même.

Maintenant, **une seule règle** (`serveur/matricule.ts`), à chaque entrée d'un matricule : la porte, la fiche société
(D6), le dossier tenu (création, correction), la reprise d'un portefeuille, et la liste collée du Cabinet (contrôlée sur
le poste avant d'écrire, avec la même règle). Le matricule s'écrit comme on le recopie et se garde sous sa forme lisible
(1234567A/A/M/000) : écrit autrement, c'est le même, et l'unicité le reconnaît. Mal formé, il se refuse sur son champ en
disant pourquoi : « Le matricule fiscal « 1234567O/A/M/000 » n'a pas la bonne forme : sept chiffres, une lettre autre que
I, O ou U, puis code TVA, catégorie et établissement (1234567A/A/M/000), tels qu'ils figurent sur la carte
d'identification fiscale. » Déjà celui d'une autre entreprise, la porte le dit comme la fiche (« … relis-le sur ta carte
d'identification fiscale. ») : la base le refuse avant d'écrire (0072). Le champ de la porte montre la forme attendue.
(La phrase finissait par « Rien n'a été enregistré » : E5 l'a ôté, la fiche enregistrant désormais le reste.)

Ce qui le prouve : `tests/socle/api.test.ts` (la porte : la forme lisible gardée, cinq écritures fausses refusées sur
leur champ, un matricule pris refusé sous trois écritures, rien n'est créé), `tests/cabinet/mandats.test.ts` (le dossier
tenu : une autre écriture du même matricule refusée, la forme lisible gardée, la lettre-clé O refusée en le disant),
`tests/web/parcours.test.ts` et `tests/web/cabinet-liste.test.ts` (à la souris : la porte, la liste collée). Les
preuves de `tests/preuves.sh`, section « E4 » (et onze preuves reciblées sur la règle commune).

## E5 : le refus d'un matricule montre sa case, et n'en bloque pas d'autres (06/10/2026)

Vu sur le serveur d'essai en vérifiant E4, à la souris :
- à la porte, « Ce matricule fiscal est déjà celui d'une autre entreprise… » ne vivait que 2,6 secondes en bas de
  l'écran, et la case n'était pas marquée ;
- au Cabinet, la case d'un nouveau dossier (et de la fiche d'un dossier tenu) contrôlait encore l'ancienne règle (« sept
  chiffres, trois lettres, trois chiffres ») : la lettre-clé O passait, et le serveur la refusait ensuite avec une autre
  phrase ; un matricule déjà celui d'une entreprise sur SkanFact ne se disait qu'en bas de l'écran ;
- au Cabinet, dans une liste collée, un matricule déjà pris arrêtait la liste au milieu : les lignes d'avant étaient
  entrées, et le refus ne nommait pas la ligne ;
- **le plus grave**, dans Paramètres → Mon entreprise : un matricule déjà celui d'une autre entreprise faisait refuser
  tout l'envoi, et la page le gardait. Chaque enregistrement suivant (un client, un devis…) repartait avec lui et se
  faisait refuser à son tour : « Rien n'a été enregistré », avec la phrase du matricule, et « Réessayer » ne pouvait que
  redonner le même refus. Plus rien ne s'enregistrait, et tout se perdait à la fermeture de la page.

Maintenant :
- un refus de la base qui tient à un champ **le nomme** (`serveur/erreurs.ts`, `champDuRefus`) : le matricule déjà pris,
  à la porte comme au Cabinet. La porte marque sa case, qui prend le focus ;
- au Cabinet, la case tient **la règle du serveur**, dite avec ses mots (« Le matricule fiscal s'écrit comme sur la carte
  d'identification fiscale : sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et établissement
  (1234567A/A/M/000). Laisse la case vide si tu ne l'as pas. »), et un refus du serveur sur le matricule se dit sur la
  case ;
- une liste collée qui bute sur un matricule déjà pris **nomme la ligne et dit ce qui est entré** (« Le client d'avant
  est ajouté ; retire ou corrige cette ligne, puis ajoute la liste de nouveau : les clients déjà dans ton portefeuille
  seront ignorés ») ;
- dans la fiche société, **le matricule est seul refusé** : le point de contact (`web/public/plateforme/pont.js`,
  `garderLeMatricule`) remet celui que le serveur a et renvoie le reste. Une fenêtre dit « Ton matricule fiscal n'a pas
  changé » (ce qui a été tapé, pourquoi, ce que la fiche garde, « tout le reste est enregistré ») et mène à la case
  (« Corriger mon matricule ») ; l'enregistrement suivant passe. « Compléter ma fiche… » le dit sur sa case, sans autre
  fenêtre (`web/v10/matricule-refus.txt`, `web/v10/facture-details.txt`) ;
- la phrase du refus ne dit plus « Rien n'a été enregistré » : sur la fiche, le reste l'est.

Ce qui le prouve : `tests/socle/api.test.ts`, `tests/cabinet/mandats.test.ts` et `tests/v10/identite.test.ts` (le refus
nomme le champ, à la porte, au Cabinet, sur la fiche) ; à la souris, `tests/web/parcours.test.ts` (la porte : la phrase,
la case marquée qui a le focus), `tests/web/cabinet-liste.test.ts` (la lettre-clé O refusée par la case avec la phrase de
la règle ; un matricule déjà pris, écrit autrement, sur sa case ; la ligne nommée, ce qui est entré, la liste reprise),
`tests/web/cabinet-nom-dossier.test.ts` (la phrase de la règle), `tests/web/facture-details.test.ts` (« Compléter ma
fiche » : la case marquée, pas d'autre fenêtre ; Paramètres : la fenêtre, la case qui montre ce que la fiche garde, le
téléphone enregistré, le serveur qui garde le bon matricule, « Corriger mon matricule », puis un client qui
s'enregistre). Les preuves de `tests/preuves.sh`, section « E5 ».

## 1.390.388 : les mêmes chiffres partout (une agence web qui facture à Tunis, à Lyon et à Berlin)

- **Les règles du jour vivent dans le calcul, pas dans l'éditeur.** Le seuil de la retenue (`retenue.seuil`) et le taux de la
  FODEC (`fodec.taux`) n'étaient posés que par l'éditeur, sur sa copie : le brouillon d'un contrat, une facture de bons, une
  commande transformée, une proforma annonçaient 485,806 dans la liste, à l'accueil, au PDF et dans la prévision, pour
  500,800 à l'émission. La page donne au moteur les règles qu'elle a lues (`poserReglesDuJour`), et `computeTotals` les prend
  pour ce qui n'est **pas encore émis** et n'en porte pas ; une pièce émise garde ce qu'elle a scellé, un avoir suit sa
  facture. Le serveur n'appelle jamais cette porte : il lit la règle à la date de la pièce. Arrivées après le premier
  dessin, ou au retour du réseau, elles redessinent les pages qui en dépendent. À VÉRIFIER : le seuil lui-même.
- **La facture d'un contrat émis seul garde le taux de FODEC** que le serveur vient d'appliquer (la migration 0288 le rend à
  celles d'avant), et le brouillon d'un contrat se calcule à la même règle d'arrondi (`calcul: 2`). La prévision de trésorerie
  l'attend à l'échéance de la fiche du client, et s'arrête avec le contrat.
- **Le coût d'une prestation reste en dinars** (`coutBase` sur la ligne d'une pièce en devise, posé avec l'article, figé à
  l'émission) : passé par l'euro, 1 900,000 DT devenaient 1 903,930. Les marges, les affaires et les contrats lisent
  `lineCostBase` ; une ligne d'avant, qui n'a que son coût en devise, se convertit comme avant.
- **Le total de la fiche client** ne compte que les factures et avoirs émis, comme « Facturé » en haut de la fiche.
- **Un seul résultat à ce jour** : l'amortissement de l'année en cours s'arrête à aujourd'hui (`simpleResult`), et le seuil de
  rentabilité par mois se compte sur les mois terminés et leurs charges (1.390.390 : rapporté aux mois commencés, il
  annonçait la moitié du salaire à couvrir un 1er février). En janvier, il ne se dit pas.
- **La phrase du 411** (Comptabilité › Ventes) se recompte avec la balance : la retenue à venir en plus, les trop-perçus et
  les avoirs libres en moins (`compteClients`).

Preuves : `V27A` à `V27P` ; essais `tests/moteur/*-1390-388.test.ts` et `tests/web/ventes-1390-388.test.ts`.

## 1.390.388 : une pièce pour un client à l'étranger

- **La ville et le pays s'impriment.** « Ville », sur la fiche d'un client, ne servait qu'à la liste ; aucune pièce ne la disait.
  `adresseImprimee` (`core-2.js`) écrit l'adresse, puis la ville et le pays de leurs cases, sans les redire s'ils y sont déjà
  (1.390.391 : la ville aussi quand un quartier ou le pays la suit, « 1002 Tunis Belvédère »), et
  met la ville à côté d'un code postal laissé au bout de l'adresse (ce que fait l'import d'un tableur). La pièce, le bon de
  commande, le relevé, l'attestation de retenue, la fiche du client, le fichier El Fatoora et la fiche scellée du serveur la
  lisent tous. « Pays » est une case neuve, facultative (vide : la Tunisie, qui ne s'écrit pas), que l'import remplit aussi ;
  elle fait dire « N° fiscal » au numéro d'un client étranger facturé en dinars. **À VÉRIFIER** avec la TTN : le code de pays
  d'un client étranger dans le fichier El Fatoora ; il reste « TN », et la fenêtre le dit.
- **Une pièce en anglais parle anglais** : ses unités (`uniteAnglaise` : « 1 flat fee », « 2 days » ; une unité inconnue
  s'imprime telle qu'écrite, et le dossier garde la française), le dinar « TND » (au cours, au total, au capital, au relevé),
  la « Invoice » qu'un avoir corrige. Le slogan et le pied ont leur version anglaise dans Réglages › Modèle de facture, sous
  « J'ai des clients étrangers » ; vide, la française s'imprime.
- **Un devis en devise passe en vente à l'exportation**, comme une facture : « Avant d'envoyer » pose la question, et la case
  est dans la puce « Devise » (la proforma aussi). La facture, l'acompte, le solde, l'avoir et le contrat qu'on en tire le
  restent. Elle ne se propose pas quand un acompte est déjà facturé avec sa TVA : le solde à 0 % ne rendrait pas cette TVA au
  client (2 152,00 € payés pour un devis de 2 000) ; l'écran dit de l'annuler d'abord par un avoir. Un client d'ici, le retour
  au dinar ou la case décochée rendent la TVA (`quitterExport`), et l'écran le dit. (1.390.391) Chaque ligne reprend le taux
  qu'elle avait, gardé en passant en export (`vatAvantExport`, qui ne passe pas aux pièces qu'on en tire) : une ligne tapée à
  7 % revenait à 19 %. Sans taux gardé (une copie, une pièce d'avant), celui de l'article, sinon celui de l'entreprise, et
  l'écran compte ces dernières lignes à vérifier. **À VÉRIFIER** avec un comptable : un site web fait pour un client de Berlin est-il une exportation, et avec quelle
  mention exacte ? Rien ne se coche tout seul.

Essais : `tests/moteur/adresse-imprimee-1390-388`, `tests/moteur/piece-en-anglais-1390-388`, `tests/web/ventes-export-1390-388`.

## 1.390.388 : une facture émise toute seule reste à envoyer

- **L'accueil le dit** : un contrat « Émise seule » numérote sa facture à sa date et ne l'envoie à personne. « À faire
  maintenant » nomme ces factures (`facturesSeulesAEnvoyer`, `core-2.js`) et mène à la plus ancienne, dont le geste
  principal est « L'envoyer au client… ». Un envoi noté, un paiement, un avoir ou « Je l'ai déjà remise » (`remiseLe`) la
  retirent ; après 60 jours, c'est une relance. L'envoi sans personne reste à décider (`docs/a-decider.md`). (1.390.391) La
  copie d'une facture remise n'a, elle, été remise à personne : `remiseLe` ne se copie pas.
- **Un avoir n'annonce plus « part à El Fatoora »** : il prend son numéro, et ne se modifie plus.

- **L'aperçu du modèle** (Réglages › Modèle de facture) suit la langue et la devise choisies avant d'enregistrer ; « Voir en
  grand » est plus large que l'aperçu de la page. Il ne promet que la mise en page : le PDF du serveur n'a pas les polices
  du poste (la police commune reste à décider, `docs/a-decider.md`).

- **Une ligne posée avant le taux de change prend son prix quand il arrive** (`prixApresTaux`) : à la fermeture de la bulle
  « Devise », ou quand on quitte la case du taux (achat, commande fournisseur, contrat). Un prix tapé, recopié ou déjà posé ne
  bouge pas. La bulle propose le taux de la dernière pièce de vente dans cette devise, avec sa pièce et son jour ; elle ne le
  pose jamais seule. SkanFact ne va chercher aucun cours. Une commande fournisseur passée en euros **avant** de choisir
  l'article convertit son coût en dinars ; passée en euros après, elle garde le nombre déjà posé (220 DT se lit 220 €) : à
  relire, ce cas-là n'est pas encore corrigé.
- **Un contrat récurrent propose le catalogue** sous la désignation, au prix de son client et au palier de la quantité.
  (1.390.391) Comme sur une facture, la ligne encore au prix du catalogue suit ensuite la quantité, le client et la devise
  (sans taux, elle l'attend) ; un prix tapé ne bouge plus. La promotion du moment n'y entre pas (`prixDuClientPour`), même
  quand le contrat part d'une facture qui l'avait : elle a une fin, le contrat la recopierait à chaque échéance. La
  ligne garde son article (sa nature, son coût, sa FODEC, son stock) quand on complète son nom (« — {mois} »). Un article à
  numéros de série se dit avant « Émise seule ». L'export décoché rend la TVA des lignes.

Essais : `tests/web/catalogue-et-taux-1390-388`, `tests/moteur/factures-seules-1390-388`, `tests/web/contrat-a-envoyer-1390-388`, `tests/web/phrases-justes-1390-388`.

## 1.390.390 : la relecture du lot des ventes

- **Un avoir fournisseur suit la retenue de sa facture**, quel que soit son montant (`poserSeuilAchat`, une seule règle pour
  tout achat qui naît : l'éditeur, la série lue, la copie). Le seuil du jour l'effaçait : 595,000 TTC sur une facture de
  5 950,000 ne rendait pas ses 5,950, et 59,500 restaient à verser au lieu de 53,550. Un avoir libre garde le seuil du jour, et
  le perd quand on le rattache. Un avoir déjà enregistré ne change pas tout seul.
- **Le coût en dinars d'un article s'en va avec lui** quand on en choisit un autre sur la même ligne (`coutBase`).
- **La phrase du 411 se lit dans les écritures** (`compteClients`) : en euros, elles convertissent la facture et chaque
  règlement à part, et le reste converti d'un coup tombait un millime à côté.
- **La page des immobilisations** dit, l'année en cours, la part de la dotation déjà comptée dans le résultat.
- **La retenue d'un achat en euros** ne se convertit qu'une fois (l'accueil, la fiche du fournisseur) et se dit en euros sur la
  pièce (`retenueAOperer` rend des dinars).
- **La migration 0290** réaligne le taux de FODEC d'une pièce émise sur celui que l'émission a scellé ; la 0288 relisait la
  règle du jour.

Essais : `tests/web/relecture-1390-390`, `tests/moteur/compte-clients-1390-388`, `tests/v10/contrats-seuls`,
`tests/web/lecture-verifiee-1390-387`. Preuves : `V28ZO` à `V28ZY`.

## 1.390.392 : « Droit de timbre payé sur déclaration »

Le code des droits d'enregistrement et de timbre (édition 2025, relue le 23/12/2026) :

- **art. 124** : payer le timbre des factures sur déclaration est obligatoire pour les personnes morales soumises à l'impôt sur
  les sociétés, « même en cas de leur exonération » ; l'administration peut y autoriser d'autres personnes ;
- **art. 125** : quand ce paiement est facultatif, il demande cette autorisation ;
- **art. 127** : qui paie sur déclaration mentionne sur ses factures « droit de timbre payé sur déclaration », et « le numéro et
  la date de l'autorisation » le cas échéant.

Ce que SkanFact imprime (`mentionTimbre`, `core-2.js`), sous la ligne du timbre, en petit :

- **sur une facture ou un avoir qui porte un timbre, d'une société** (`formeJuridique` : la forme choisie dans Réglages ›
  Entreprise, sinon la raison sociale). Rien en nom propre ni sans forme dite, rien pour une société de personnes (SNC,
  commandite simple) ou un GIE, qui ne sont pas soumis à cet impôt, que la raison sociale dise le sigle, le sigle avec ses points
  (« S.N.C. », 1.390.396) ou le nom entier ; une société civile n'est pas tranchée (`docs/a-decider.md`) ; rien sans timbre (l'export compris), rien sur un devis, une
  proforma, un bon, une commande, un contrat ou un ticket ;
- en anglais, « Stamp duty paid on declaration », et la phrase française dessous ;
- **l'autorisation**, seulement si elle est remplie (Réglages › Règles de facturation, un champ que seule une société voit, de
  quarante signes au plus) ;
- la feuille ne bouge pas : la mention prend sa hauteur sur les marges du total. (1.390.396) L'autorisation a sa ligne à elle, et
  ses 2,4 mm sont repris aussi : elle passait à la ligne toute seule, et une facture de 19 lignes prenait une deuxième page.
  L'essai compare la même facture sans mention, avec, et avec son numéro, de 1 à 40 lignes, dans les trois serrages ;
- **une pièce émise avant cette version la porte aussi** : elle lit la forme juridique de la fiche à l'impression. Celle émise
  depuis lit la forme et l'autorisation du jour de son émission (plus bas). Ni l'empreinte ni le fichier El Fatoora n'en gardent
  rien. La même feuille sert l'aperçu, le PDF du serveur, l'espace du client et l'impression.

« Avant d'émettre » n'a pas de liste de mentions : rien ne s'y ajoute. **À VÉRIFIER** avec un comptable : la mention exacte sur
un avoir, et le cas d'une personne en nom propre autorisée (`docs/a-decider.md`).

Essais : `tests/moteur/timbre-declare-1390-392`, `tests/web/timbre-declare-1390-392`, `tests/v10/espace-client`. Preuves : `V37A` à
`V37N`.

## 1.390.392 : une pièce émise garde l'identité du jour de son émission (Y28)

Une facture émise se réimprimait avec la fiche du client et les réglages du jour : le client changeait de nom, ou l'entreprise de
banque, et FAC-2026-001 disait autre chose que la feuille partie. « Un numéro ne désigne jamais deux contenus » vaut aussi pour
ce qui est écrit autour des lignes.

- **Ce qui est figé** (`IDENTITE_SOCIETE`, `IDENTITE_CLIENT`, `core-2.js`) : tout ce qui s'écrit. De l'entreprise : nom, forme
  juridique, matricule, RC, capital, adresse, téléphone, e-mail, site, banque, RIB et BIC, slogan, pied de page et conditions de
  paiement (français et anglais), métier, régime de TVA, devise, langue, autorisation du timbre. Du client : nom, identifiant,
  contact, e-mail, téléphone, devise, pays, et l'adresse telle qu'elle se lit (l'adresse, la ville, le pays).
- **Ce qui suit le jour** : l'allure (logo, cachet, couleurs, modèle, écriture, colonne des remises ; le logo ne se recopie pas
  dans chaque pièce), le tampon « Payée », les règlements et le reste dû, l'en-tête « Espace de… » de l'espace du client.
- **Qui l'écrit** : le serveur, en émettant (`identiteALEmission`, `serveur/v10/dossier.ts`), d'après les fiches qu'il garde,
  jamais d'après l'écran ; une pièce préparée sans réseau la reçoit à son émission, au retour. Ensuite personne ne la change : ce
  qu'un écran enregistre ne la pose, ne la modifie ni ne la retire. Elle vit dans la pièce du dossier (`identite`), pas dans la
  copie scellée, qui sort par l'API des partenaires : rien de plus n'y part.
- **Qui la lit** : `documentHtml`, en un seul endroit (`identiteDeLaPiece`). Le PDF, l'aperçu, l'e-mail, l'espace du client, le
  lien du comptable et le dossier du mois impriment donc la même pièce, et une fiche client effacée ne la vide pas.
- **Une case vide à l'émission reste vide** : le téléphone ajouté en mars ne paraît pas sur la facture de janvier. « Avant
  d'émettre » dit ce qui manque, avant le numéro ; le PDF d'une pièce émise ne propose pas de compléter la fiche, ce qui n'y
  changerait rien.
- **Un brouillon, un devis, une proforma, un bon** lisent les fiches du jour. Une pièce tirée d'une autre naît sans identité.
  Un ticket de caisse n'en a pas : il s'imprime à la caisse. La facture tirée d'un ticket a la sienne, et l'avoir d'un ticket
  facturé porte le client de la facture qu'il cite (1.390.396).
- **Les pièces émises avant** (migration 0296) reprennent ce que leur copie scellée sait : le nom, l'identifiant et l'adresse du
  client, le nom et le matricule de l'entreprise. Le reste n'a été gardé nulle part et suit la fiche du jour. Avant la 1.390.388,
  une pièce n'imprimait que la case « adresse » : partie sans la ville ni le pays de leurs cases, elle se réimprime sans eux. Pour une entreprise
  d'essai, dont le nom scellé est celui de son ouverture, seul le client est repris. Ni la pièce scellée ni son empreinte ne
  bougent.
- **Le fichier El Fatoora** s'écrit à l'émission, avec ces mêmes fiches, et ne se réécrit jamais. Celui d'une pièce qui n'en
  avait pas, fait après coup, lit l'identité figée, complétée de la fiche du jour pour ce qui manquait (un matricule absent, ou
  mal écrit et corrigé depuis).

**La ville en double** (suite de Y1) : une case « Ville » qui portait aussi le code postal et le pays (« 10119 Berlin, Germany »)
s'imprimait sous une adresse qui les disait déjà. Chaque morceau se cherche à part, et seul celui que l'adresse ne dit pas
s'ajoute.

Essais : `tests/moteur/identite-figee-1390-392` (dont un garde : un champ imprimé demain est figé, ou dit pourquoi),
`tests/v10/identite-figee-1390-392`, `tests/web/identite-figee-1390-392` (les quatre chemins, avant et après),
`tests/v10/espace-client`, `tests/moteur/adresse-imprimee-1390-388`. Preuves : `V38A` à `V38P`.

## 1.390.394 : le millime qui reste après un paiement (M52), et le prix rond qui ne tombe pas juste (M15)

Le hors taxe et la TVA s'arrondissent chacun au millime. À 19 %, un prix TTC rond sur six n'a aucun hors taxe qui le redonne : 85
fait 86,001 avec le timbre, le client donne 86, et il « devait 0,001 DT » pour toujours. Les calculs sont justes ; ce qui
manquait, c'est de le dire et de pouvoir le solder.

**L'écart de règlement.** À l'encaissement (une facture, ou un paiement pour plusieurs), quand ce qui reste tient dans dix
millimes, une case « Solder les 0,001 DT qui restent » paraît, cochée d'avance ; « Garder les 0,001 DT donnés en trop » dans
l'autre sens. Au-delà, elle ne paraît jamais : c'est une remise, donc un avoir. Sa place est gardée quand le reste finit par un
millime, pour que rien ne bouge sous le doigt.

- **C'est un règlement de plus, sans argent** (`reglementEcart`, `core-1.js`) : son compte est `ECART`, il désigne le paiement
  qu'il complète (`ecartDe`) et part avec lui, qu'on le retire, qu'on le corrige ou que la banque rende le chèque. La facture, sa
  TVA, son empreinte et son fichier El Fatoora ne bougent pas.
- **Ce qui le compte** : le reste dû (à l'écran, au serveur, dans l'espace du client). **Ce qui ne le compte pas** : la caisse, la
  banque, « Encaissé », ce que la fiche du client dit reçu, le jour où il a payé, l'avis `reglement.enregistre` de l'API.
- **L'écriture** : une opération diverse, 63 au débit (ce qu'on n'aura pas) ou 73 au crédit (ce qu'on garde), contre le client ; le
  résultat simplifié le compte comme les écritures, et la retenue du client reste entière.
- **Une facture déjà restée à un millime** porte le geste à la place de « Relancer… », et dans « Paiements et situation ».
- **Le serveur vérifie** (`verifierEcarts`, `serveur/v10/lecture.ts`) : sur une facture en dinars, un écart par vrai paiement, dix
  millimes au plus par facture, tous écarts ensemble (avec leurs signes, 1.390.399). Ni sur un achat, ni en devise, ni sur un ticket.
- **La limite et les comptes** sont À VÉRIFIER (`docs/a-decider.md`) et se changent chacun à un seul endroit : `LIMITE_ECART`
  (`core-1.js`, que le serveur lit), et les rôles « Écarts de règlement » du plan de comptes (`ecartsPerte`, `ecartsGain`).

**Le prix TTC qui ne tombe pas juste** (`ttcNonTenu`). Taper 650 laissait « 650,000 » au-dessus d'une ligne à 649,999, sans un mot.
Sous la ligne (et dans la feuille du téléphone) : « 650,000 TTC ne tombe pas juste hors taxe : la ligne fait 649,999 », et « Prendre
650,001 », l'autre prix voisin, qui tombe juste. Rien ne change tout seul : deux à 650 font bien 1 300,000, et le millime d'une
seule se solde à l'encaissement. Extraire la TVA du TTC, comme la caisse, attend la réponse de la TTN (`docs/a-decider.md`).

Essais : `tests/moteur/ecart-reglement-1390-394`, `tests/v10/ecart-reglement-1390-394`, `tests/web/ecart-reglement-1390-394`.
Preuves : `V39A` à `V39T`.

## 1.390.395 : des papiers irréprochables chez le client (Youssef : Y8, Y41, Y43, Y48)

**Un contrat en anglais a ses clauses en anglais (Y43).** Il se signait à Berlin avec sept clauses en français. Les textes
proposés existent dans les deux langues, titres compris (`clausesProposees`, `core-2.js`), et la clause de paiement suit ce que le
contrat vend : « facturées mensuellement » dès qu'une ligne se vend au mois, « annuellement » à l'année, sinon « au prix indiqué
ci-dessus, déduction faite des sommes déjà versées ».

- **Tant qu'il est en brouillon**, un texte proposé suit la langue et les lignes, même enregistré avant (`clausesDuContrat`) ; une
  clause réécrite ou vidée reste celle de la personne. Sur un contrat en anglais, elle se dit « Restée en français » sous son titre
  et dans « Avant d'envoyer », qui y mène.
- **Envoyé ou signé**, plus rien ne change : il garde le texte qu'il imprimait (`marquerPartie`), et ses titres avec.
- Les textes, dans les deux langues, sont des formulations courantes : À FAIRE RELIRE par un juriste. La durée de douze mois et sa
  reconduction restent proposées aussi pour un forfait : **à décider** (`docs/a-decider.md`).

**Une pièce en anglais ne garde pas un mot français (Y8).** L'objet et les cinq motifs proposés d'un avoir, la ligne d'un acompte ou
de son solde, le mois d'une facture de contrat, « client de passage » : ces phrases que SkanFact écrit lui-même restent en français
dans le dossier, comme les unités, et `dansSaLangue` les traduit en les imprimant. Le relevé et le reçu d'un compte réglé à la caisse
suivent la langue du client. Ce qu'une personne a tapé ne se traduit jamais. Un essai fabrique toutes les pièces avec un contenu tapé
en anglais et y cherche le moindre accent ou mot français : il en reste une phrase, celle du timbre, que la loi donne en français.

**La proforma qu'on joint, et celle qui est finie (Y41).** « PDF » sur une proforma ou un bon en brouillon demande s'il part : prêt,
le PDF n'a pas de tampon ; « Pas encore », il porte « BROUILLON ». Le statut, lui, change avec l'envoi. Une proforma dont la facture
est émise (tirée d'elle ou de son bon de livraison, `factureDeLaProforma`) se dit « Facturée » partout : la liste, son filtre, ses
tuiles, sa page. Une facture annulée la rend à son statut.

**Le nom d'un fichier téléchargé (Y48).** Un Chrome dont la machine n'est pas réglée en UTF-8 (un Linux sans langue choisie) remplace
tout nom accentué par « download », sans numéro ni « .pdf » : reproduit, puis tenu par un essai qui lance ce Chrome-là. Tous les
fichiers que SkanFact nomme passent par `nomDeFichier` (`compta-1.js`) : `FAC-2026-001_Patisserie_Nesrine.pdf`. Une pièce jointe
garde le nom que son auteur lui a donné.

Essais : `tests/moteur/papiers-en-anglais-1390-395`, `tests/web/papiers-1390-395`. Preuves : `V40A` à `V40R` (la dernière,
1.390.397 : dans l'espace du client, le mois d'une facture de contrat s'écrit en anglais comme sur le PDF).

## 1.390.397 : « Total voulu », ou « fais-moi 600 tout rond » (M58)

Un prix se convient souvent sur le total. Un pour cent n'y mène qu'à tâtons (sur 530,000 hors taxe, 5,03 % donne 599,976), et passé
1 000 DT ses quatre décimales sautent des millimes. « Total voulu… », sous le net à payer d'une facture, d'un devis ou d'une proforma
en brouillon, prend le total TTC convenu et trouve la remise.

- **La remise se garde en montant** : `discountAmount`, donné pour une base de `discountOn` (le hors taxe remisable du jour) ; elle
  remplace `discountRate`. Sur cette base, elle vaut son montant au millime ; sur une autre (un avoir partiel, une ligne changée
  ensuite), sa part, comme un pour cent. L'écran (`computeTotals`, `core-1.js`) et le serveur (`remiseGlobale`, `moteur/piece.ts`)
  font le même calcul : 3 000 pièces tirées au hasard, au millime. En base, deux colonnes (0297) ; l'empreinte d'une pièce ne les
  porte que lorsqu'elles existent : celles d'avant ne changent pas.
- **La fenêtre ne montre jamais un total qu'elle ne tient pas.** À 19 %, un total sur six n'a aucun hors taxe qui le redonne : elle
  dit « 651,000 DT ne tombe pas juste avec la TVA », donne le plus proche (à un millime ; à égalité, le plus bas), et son bouton porte
  ce total-là, « Prendre 650,999 DT ». En dinars, elle ajoute que le millime se solde à l'encaissement (§ 1.390.394). Plus haut que
  les lignes, ou plus bas que le timbre : elle le dit, et ne pose rien.
- **Ce que le client versera** se dit quand ce n'est pas ce total : le timbre que la facture ajoute au devis, la retenue du client.
  Un devis ou une proforma déjà facturés n'ont plus ce geste : leur facture ne bougerait pas.
- **La pièce imprime « Remise − 26,639 »**, sans pour cent à rallonge. L'éditeur montre le pour cent équivalent (« soit 5,0262 % »),
  la case de la remise aussi ; un pour cent tapé remplace le montant, et « Annuler » le rend.
- **Là où il faut un pour cent**, c'est l'équivalent (`tauxDeRemise`) : la limite au-delà de laquelle un responsable donne son accord,
  un modèle, un contrat qui se répète, le fichier El Fatoora (le montant de chaque ligne y reste exact), une pièce qui change de devise.
- **Ce que le serveur refuse** : un montant négatif, plus grand que sa base, ou plus fin que la devise. Un ticket de caisse ne se remise
  qu'en pour cent, que la limite du caissier et la fidélité relisent.

Essais : `tests/moteur/total-voulu-1390-397`, `tests/v10/total-voulu-1390-397`, `tests/web/total-voulu-1390-397`. Preuves : `V41A` à
`V41S`.

## 1.390.399 : ce qui suit un total convenu, un arrondi soldé, un contrat retouché

- **Le fichier El Fatoora** d'une remise de 10 % et plus passe le schéma, celui d'une ligne à FODEC aussi
  (`docs/facture-electronique.md`, F2).
- **Un avoir neuf qui choisit une facture en devise** garde sa remise en montant : elle est déjà dans cette devise. Un montant ne
  redevient un pour cent que s'il vient d'une autre. Et il ne demande plus de « vérifier ses montants » : ce sont ceux de la facture.
- **On ne rend que ce que le client a donné.** 86 reçus pour 86,001, l'arrondi soldé, puis un avoir de tout : 86,000 à rendre, partout
  (la facture, la fenêtre d'émission de l'avoir, la fiche, le relevé). `invoiceBalance` laisse tomber l'écart (`ecartSansObjet`,
  `core-1.js`) quand il ferait rendre plus que l'argent reçu, quand il laisserait des millimes à rendre (un avoir sans le timbre :
  85,000, pas 85,001), ou quand il ne reste plus que lui ; un avoir partiel de 10,000 rend 10,000. Le remboursement qui vide la
  facture porte l'**écart inverse** : le compte du client retombe à zéro, sans toucher au mois de l'encaissement ; retiré, il
  l'emporte. La limite de dix millimes se compte donc avec les signes, et chaque écart s'y tient, à l'écran comme au serveur.
  L'espace du client, lui, relisait les règlements tels quels et disait 86,001 : corrigé en 1.390.400.
- **Une clause de contrat tapée à la main reste** (`clausesTapees`), même quand elle redit mot pour mot une autre variante de SkanFact
  (« annuellement » sur un contrat au mois). Retapée comme le texte proposé, ou après « Revenir aux textes proposés », elle le suit
  de nouveau. Un brouillon enregistré avant n'a pas cette marque : son texte continue de décider.
- **« Total voulu » sur une proforma** qui ne porte pas le timbre dit ce que la facture fera : « Sur la facture, ton client paiera
  601,000 DT, avec le timbre (1,000 DT) ».
- **Un paiement pour plusieurs factures** solde l'arrondi de chacune (`repartirEnsemble`, `core-1.js`), jamais tout sur la dernière
  cochée. Une facture qui ne reçoit rien de ce paiement accroche le sien à son paiement d'avant ; si l'une d'elles resterait due
  pour de bon, la case ne se propose pas.

Essais : `tests/moteur/total-convenu-partout-1390-399`, `tests/moteur/ecart-rendu-1390-399`,
`tests/web/total-convenu-suites-1390-399`, `tests/v10/ecart-reglement-1390-394`. Preuves : `V49A` à `V49O`.

## 1.390.481 : une date en anglais s'écrit (constats 87 et 88)

« 08/04/2027 » se lit le 4 août aux États-Unis : un client payait quatre mois plus tard. Sur une pièce en anglais, chaque date écrit son mois (`C.fmtDateLangue` : « 8 April
2027 ») : la pièce, le relevé et ses relances, le reçu, le numéro de série, l'espace du client. En français, rien ne change. L'essai qui cherche un mot français dans chaque papier
anglais refuse aussi une date en chiffres (`tests/moteur/papiers-en-anglais-1390-395.test.ts`).

Le relevé n'a plus de cadre dans un cadre (« Échu », « À échoir », constat 78).

## Ce qui reste (À FAIRE)

- **Les matricules gardés tels qu'écrits avant E4** (sur le serveur d'essai seulement : des entreprises fictives
  créées à la porte avec « 2357111BAM000 », ou une lettre-clé O) restent tels quels ; ils s'impriment sous leur forme
  lisible (E2), et la fiche les nomme s'ils sont mal formés. Aucun n'existe ailleurs : le serveur de production n'a pas
  encore de données.

- **Un devis envoyé part sans pièce jointe** : il n'a pas de lien dans l'espace client (seules les factures et les
  avoirs émis en ont). À faire avec la brique « les devis dans l'espace client » (déjà proposée à Skander).
- **Les PDF faits par le serveur** : un navigateur ne joint pas de PDF à un e-mail ; le serveur devra fabriquer le PDF
  d'une pièce pour l'envoyer lui-même.
- **Une facture émise avant la fiche complétée** garde l'identité du jour de son émission (sans matricule), et se réimprime
  ainsi depuis la 1.390.392. **À VÉRIFIER avec un comptable** : faut-il annuler une facture émise sans matricule par un
  avoir et la refaire ?
- **Un refus du serveur sur un autre objet du dossier emporte encore tout l'envoi** (il est d'un seul tenant) : l'écran
  prévient chacun de ces refus avant d'écrire (les droits, une pièce émise, l'accord d'un responsable), et le matricule
  déjà pris était le seul qu'il ne pouvait pas prévoir (E5). Un autre qui apparaîtrait bloquerait les enregistrements
  suivants de la même façon, et « Réessayer » ne le débloquerait pas : à surveiller.
- **Un matricule déjà pris, gardé hors ligne puis refusé à la reprise** (à l'ouverture) se dit au premier enregistrement
  qui suit, pas à l'ouverture.
- **La forme du matricule** (sept chiffres, une lettre, trois codes) est celle de la carte d'identification fiscale ;
  les valeurs permises de chaque code (TVA, catégorie) ne sont pas contrôlées : **À VÉRIFIER**.

## Ce qui le prouve

- `tests/v10/identite.test.ts` : le nom et le matricule écrits dans la fiche deviennent ceux de l'entreprise, sous leur
  forme lisible (« 2718281 a / b / m / 000 » → 2718281A/B/M/000), la trace le dit, et la facture suivante les fige ;
  un matricule mal formé ne se porte pas ; celui d'une autre entreprise se refuse en le disant, et rien n'est écrit ;
  l'entreprise d'essai garde les siens.
- `tests/v10/matricule.test.ts` : l'écran (`matriculeBienForme`) et le serveur (`matriculeCanonique`) disent la même
  chose de dix-neuf matricules écrits comme on les recopie (dont la lettre-clé I, O ou U), et les écrivent pareil sous
  leur forme lisible ; la fiche nomme un matricule mal formé comme un matricule absent ; chaque pièce imprimée (facture,
  ticket, bulletin, attestation, certificat, solde de tout compte, relevé, page de garde du paquet) porte les
  matricules sous leur forme lisible, nulle part tels qu'ils ont été tapés (E2).
- `tests/v10/pont-exemple.test.ts` et `tests/v10/reponse-coupee.test.ts` (E1) : une réponse coupée en route, l'exemple
  redemande et s'ouvre sur la visite ; coupée à chaque fois, une phrase qui dit quoi faire ; aux trois portes, une
  réponse qui ne vient pas du serveur (504 « upstream request timeout », une page HTML, un 503 vide) ne s'affiche
  jamais telle quelle, et un vrai refus garde sa phrase.
- `tests/v10/dossier.test.ts` : une facture émise avec la retenue en texte reste la même une fois relue en nombre (ses
  règlements s'enregistrent), un autre taux non.
- `tests/web/facture-details.test.ts` (à la souris) : Samia, sans matricule ni RIB : l'aperçu sans « MF » et le tampon
  qui ne couvre ni l'en-tête, ni le client et l'objet (pâle, multiplié) ; les avertissements et « Compléter ma fiche… » ; un matricule mal formé, puis
  celui d'une autre entreprise, refusés sous leur champ sans rien écrire ; la fiche complétée, la fenêtre qui se relit ;
  la facture émise avec son matricule (tapé « 1357913 b a m 000 », imprimé 1357913B/A/M/000 en tête et au pied, gardé
  ainsi dans la fiche) et son RIB, son taux en nombre ; « d'août », « d'octobre » ; le menu ; l'espace client ; un refus
  du serveur qui reste à l'écran. Photos : `dist/photos/facture-details-*.png`.
- Les preuves de `tests/preuves.sh`, sections « Le lot facture », « Vu sur le serveur d'essai après le lot facture »,
  « E4 » et « E5 » : chaque correction, défaut remis, fait tomber son test.
- **Les tests partagent une base** : depuis D6, un matricule n'y est celui que d'une entreprise à la fois. Un test qui
  donne un matricule à son entreprise en prend un à lui ; celui que lui impose ce qu'il rejoue (celui de Nadia, imprimé
  sur les factures photographiées et connu de la TTN simulée ; celui de la quincaillerie) se reprend d'abord à
  l'entreprise d'un test précédent (`tests/matricule-libre.ts`). Vu en rejouant toute la suite dans une seule base :
  sept fichiers tombaient (six qui écrivent une fiche société, un qui crée un dossier avec le matricule de Nadia).

## Les numéros de série choisis sur un brouillon (1.390.397, Skander, 23/12/2026)

- « Choisir celui qui manque… » travaille sur la facture telle qu'elle est à l'écran, et l'enregistre avec ses numéros. Sur une
  facture jamais rouverte, la page va ensuite à son adresse (`#/doc/<id>`) : elle se redessinait à celle d'une facture neuve, vide.
  Sans client ni ligne, elle dit ce qui manque avant d'ouvrir le choix.
- Un numéro choisi sur un brouillon est **réservé** : il ne se propose plus ailleurs, mais rien n'a quitté l'entrepôt. L'accueil, la
  page Stock et le contrôle de clôture ne parlent d'écart qu'une fois la pièce émise (`numerosReserves`, `core-2.js`).
- Un brouillon supprimé, ou « Ne pas la garder », rend ses numéros au stock (`rendreLesSeries`) ; « Annuler » la suppression
  les lui remet, même passés à la facture d'un bon, sauf ceux qu'une autre pièce a pris entre-temps (`seriesARemettre`, V40DI, V40DJ).
- (1.390.398) Le numéro suit sa pièce : le client et la date changés jusqu'à l'émission changent les siens. Réservé, il n'est ni au parc
  du client ni sous garantie. La facture tirée d'un bon tient les numéros du bon ; un bon facturé qu'on supprime les lui laisse.
- (1.390.398) Trop de numéros pour les unités vendues, ou un numéro pas choisi, se disent avant d'émettre et dans la fenêtre d'émission.
- (1.390.398) Une fiche créée par « Créer » pendant une pièce ouverte ne redessine plus la page (`redessinerSansPerdre`) ; ce qu'on envoie
  s'enregistre d'abord, et une pièce neuve prend son adresse avant de partir.
- (1.390.399, Skander, 23/12/2026) Un commercial choisit les numéros de ce qu'il vend, sur une facture ou un bon de livraison ; sur une
  facture émise, il ajoute celui qui manque, sans en retirer. La fiche de l'unité reste au stock (`docs/droits-dossier.md`).
- (1.390.399) L'unité suit sa pièce au serveur, d'où que vienne le changement : une ligne retirée ou une pièce supprimée la rend au stock.
- `tests/moteur/numeros-reserves-1390-397.test.ts`, `tests/web/series-facture-neuve-1390-397.test.ts`,
  `tests/web/stock-remarques-1390-398.test.ts` (les quatorze remarques de Skander sur le Stock) ; preuves V44A à V44ZC.

## 1.390.400 : l'argent à rendre après un avoir

- **La facture le dit avant tout le reste.** Payée puis annulée par son avoir, elle affichait « Annulée : plus rien n'est dû », coche
  verte, pendant que le client attendait son argent. `finieHtml` (`app-1.js`) est la seule phrase d'une facture finie : « Annulée par
  AVO-… après son paiement : 86,000 DT à rendre au client », la même dans le résumé, le panneau et la frise.
- **La page du client** (`web/public/espace`) dit « À vous rendre 86,000 DT », jamais « Reste à payer −86,001 DT ». « Vous devez » ne
  retranche plus en silence ce crédit : il se lit à côté (« 86,000 DT à votre crédit »). La base lui donne les écarts d'arrondi à part
  (migration 0303) et le serveur applique la règle de l'écran (`ecartSansObjet`, `moteur/reglements.ts`) : deux moteurs, un chiffre.
- **Un avoir neuf qui prend sa facture prend son client** : sa carte s'affiche, et la liste ne propose plus que ses factures.

Essais : `tests/moteur/ecart-espace-1390-400`, `tests/web/avoir-a-rendre-1390-400`. Preuves : `V51A` à `V51J`.
