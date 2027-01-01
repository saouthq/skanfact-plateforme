# L'accord d'un responsable au-delà de l'encours

*30/09/2026, brique 98. Le cadrage fait foi : `docs/cadrage/03-droits.md` D11 et § 2.3 (« Vendre au-delà de
l'encours autorisé d'un client : P, A ; C et K : accord »), `docs/cadrage/14-fonctions-et-integrations.md` § 3.2. Décisions prises par délégation, le 30/09/2026.*

## Ce que fait la brique 98 (le serveur)

**A1. Le réglage.** L'entreprise choisit ce qui se passe au-delà de l'encours autorisé d'un client
(`creditLimit`, brique 91) : avertir seulement (par défaut : la valeur qui ne change rien, D11), ou **demander
l'accord d'un responsable** (`encoursAccord` sur sa fiche).

**A2. Le serveur calcule lui-même.** À l'émission d'une facture, le serveur recalcule le dépassement avec **le
même code que l'écran** (`depassementEncours` de `core.js`, chargé comme `teif.js`), sur le dossier qu'il lit en
base : la fiche du client, ses factures, ses bons. Seule la pièce à émettre vient de la demande, et son net à
payer est de toute façon vérifié à l'émission. Deux chemins, une règle.

**A3. Sans accord, pas d'émission au-delà** pour qui n'est ni propriétaire ni administrateur. Le refus dit ses
chiffres (« Chantier Ennasr dépasserait son encours autorisé de 156,680 DT (799,680 DT déjà en cours, 357,000 DT
pour cette facture, 1 000,000 DT autorisés) ») et le geste qui débloque (`ventes.accord.demander`). Le
propriétaire et l'administrateur émettent sans accord.

**A4. L'accord se demande, se donne ou se refuse** (`ventes.accord`) : la demande garde les chiffres du serveur ;
redemander le même montant ne la double pas ; seul un responsable décide (geste `ventes.accord.donner`), jamais
sa propre demande, et une demande décidée ne change plus. Un accord couvre **un montant** : la pièce grossie
après l'accord redemande l'accord. La dernière décision prise sur la pièce compte (un refus après un accord
l'annule).

**A5. La pièce porte les deux noms** (`accordEncours` : qui a demandé, qui a accordé, quand), et la table garde
la trace de chaque demande (qui, quand, pourquoi le refus).

**A6. Les seuils se règlent par un responsable, jusque dans la base.** Le plafond d'un client et le réglage de
l'entreprise ne changent que par le propriétaire ou un administrateur : un déclencheur de la base le refuse à
toute autre personne, même en écrivant par-dessus les routes.

## Ce qui part au serveur

Une demande d'accord : la pièce (sa clé), son client (sa clé), trois montants calculés par le serveur (la pièce,
l'encours sans elle, le plafond), qui demande, qui décide, quand, le motif d'un refus.

## Les tests

- `tests/v10/accords.test.ts` : le refus avec ses chiffres, la demande (sans doublon), le commercial qui ne décide
  pas, le refus puis l'accord, l'accord qui ne couvre pas un montant plus grand, les deux noms sur la pièce, la base
  qui refuse de réécrire une décision ou de faire naître un accord ; le propriétaire qui émet sans accord, sa propre
  demande qu'il ne décide pas, l'entreprise sans le réglage, le plafond et le réglage refusés à un commercial en base.
- 15 preuves (`tests/preuves.sh`, brique 98).

## Ce que fait la brique 100 (les écrans, 30/09/2026)

`web/v10/accords.txt`, par délégation :

**E1. Le réglage** : Paramètres → Documents → Règles de facturation, « Au-delà de l'encours d'un client : l'accord
d'un responsable » (oui ou non ; non par défaut). La case est grisée pour qui n'est ni propriétaire ni
administrateur (le dossier le dit à l'écran : `droits.responsable`), comme l'encours autorisé sur la fiche d'un
client : l'écran ne propose pas ce que la base refuserait.

**E2. Avant le geste** : l'avertissement de l'encours dit au commercial qu'au-delà une facture demande l'accord (et
non plus « émets quand même »), ou que l'accord est déjà donné.

**E3. Le refus propose le geste qui débloque** : quand le serveur refuse l'émission (`ventes.accord.demander`), une
question reprend ses chiffres et propose « Demander l'accord ». La facture reste en brouillon (enregistrée).

**E4. La facture dit où en est sa demande** (bandeau) : en attente, accordée (qui, quand, pour combien), refusée
(qui, quand, son mot). Le responsable y trouve ses deux gestes : « Accorder », « Refuser… » (avec un mot, facultatif).

**E5. L'accueil le dit** : au responsable, les demandes qui attendent sa décision (en premier sur la page) ; à qui a
demandé, la décision de la semaine tant que la facture est encore en brouillon, avec « Ouvrir la facture ».

**E6. La page « Demandes d'accord »** (`#/accords`) : celles qui attendent d'abord, puis les 50 dernières décidées ;
une pièce faite sur un autre poste depuis l'ouverture de celui-ci le dit (« pas encore sur ce poste ») avec
« Recharger ».

Rien de plus ne part au serveur : la demande envoie la pièce, comme l'émission.

Tests : `tests/web/accords.test.ts` (Nadia règle, Karim demande, Nadia refuse depuis la facture, Karim redemande,
Nadia accorde depuis la page, Karim émet ; la pièce porte les deux noms), `tests/v10/droits-dossier.test.ts`
(`responsable`). 9 preuves (`tests/preuves.sh`, brique 100).

## Ce que fait la brique 103 : l'accord au-delà d'une remise (01/10/2026)

D11 (`03`) : « une remise, une vente au-delà de l'encours d'un client, une commande fournisseur, un retour ». Par
délégation :

**R1. Le réglage** : Paramètres → Documents, « Remise permise sans accord (%) » ; vide, pas de seuil (la valeur qui ne
change rien). La base le réserve au propriétaire et à l'administrateur (`0054`, comme l'encours autorisé).

**R2. Le serveur lit le seuil en base** et compare la remise globale de la facture (`discountRate`) ; au-delà, sans
accord, un commercial n'émet pas : « Café El Walima : la remise de 15 % dépasse les 10 % permis sans accord… », avec
le même geste qui débloque. Au seuil même, rien à demander. Le propriétaire et l'administrateur remisent sans accord.

**R3. La demande porte sur la remise** (`ventes.accord`, geste `remise`, taux et seuil en centièmes de pour cent,
figés comme le reste de la demande) ; un accord couvre **ce taux**, pas plus. Une facture qui dépasse à la fois la
remise et l'encours demande la remise d'abord, puis l'encours. La pièce émise porte `accordRemise` (les deux noms).

**R4. Les écrans** : l'avertissement le dit avant d'émettre ; la facture, l'accueil et la page « Demandes d'accord »
disent « une remise de 15 % (10 % permis sans accord) » à côté des demandes d'encours.

Tests : `tests/v10/accords.test.ts` (la remise), `tests/web/accords.test.ts` (Nadia règle, Karim demande, Nadia accorde
depuis la facture, Karim émet). 12 preuves.

**R5. Un prix baissé est une remise aussi** (brique 104, 01/10/2026) : la remise d'une pièce est la plus forte de sa
remise globale et de ce que chaque ligne d'un article du catalogue fait sous le prix que SkanFact proposerait à ce
client (sa liste de prix, le palier de sa quantité, converti dans la devise de la pièce), remise globale comprise
(`remiseEffective` de `core.js`, le même code au serveur). Sinon le seuil se contournait en baissant le prix. Le refus
nomme la ligne : « « Ciment gris 50 kg » est vendu 20 % sous son prix, au-delà des 10 % permis sans accord ». Tests :
`tests/v10/remise-effective.test.ts` (palier, liste, euros, remise combinée, ligne hors remise), les deux tests
d'accord. 8 preuves. Depuis la 1.390.401, la remise de la colonne « Remise » d'une **ligne** compte aussi (elle se cumule
avec les deux autres), même sur une ligne écrite à la main : 50 % sur une ligne partaient sans accord.

## Ce que fait la brique 114 : l'accord au-delà d'une commande fournisseur (01/10/2026)

D11 (`03`) : « … une commande fournisseur … ». Par délégation :

**K1. Le réglage** : Paramètres → Documents, « Commande fournisseur permise sans accord (HT, DT) » : un montant hors
taxes, dans la devise de l'entreprise (`commandeAccordAuDela`) ; vide, pas de seuil (la valeur qui ne change rien). La
base le réserve au propriétaire et à l'administrateur (`0055`, comme la remise et l'encours).

**K2. Ce qui compte** : le total hors taxes de la commande, **ramené dans la devise de l'entreprise** à son taux
(`montantCommandeFournisseur` de `core.js`, le même code au serveur et à l'écran) : 300 € à 3,4 font 1 020 DT.

**K3. Le geste qui engage, c'est « Envoyée »** : une commande en brouillon ou une demande de prix ne demande rien.
Au-delà du seuil, sans accord, qui n'est ni propriétaire ni administrateur (la comptable interne, qui écrit les
commandes) ne l'envoie pas : le serveur refuse l'enregistrement (« La commande BCF-… chez Béton du Nord fait 1 025,750
DT hors taxes, au-delà des 1 000,000 DT permis sans accord… »), avec le geste qui débloque. Une commande déjà partie
qui ne grossit pas se modifie encore (partie avant le seuil, ou avec son accord) ; qui grossit redemande l'accord.

**K4. La demande** (`POST …/dossier-v10/accord-commande`, geste `achats.pieces.modifier`) : le serveur recalcule le
montant (jamais celui de l'écran) et garde la demande (`ventes.accord`, geste `commande` : `client_v10` est la clé du
fournisseur, `plafond` le montant permis ce jour-là, figé comme le reste). Redemander le même montant ne la double pas.
L'accord couvre **ce montant**.

**K5. Les écrans** : sous les totaux, la page le dit avant le geste (« Cette commande fait … au-delà des … permis sans
accord ») ; « Envoyée » puis Enregistrer : la commande s'enregistre telle qu'elle était (brouillon) et une question
propose « Demander l'accord » ; de même « Commander chez … » depuis une demande de prix. La commande dit où en est sa
demande (bandeau : en attente ; pour le responsable, « Accorder », « Refuser… » ; accordée, « Marquer envoyée » ;
refusée, son mot). L'accueil du responsable et la page « Demandes d'accord » la montrent à côté des factures (« Ines
voudrait envoyer à Béton du Nord une commande de … »), avec le lien vers la commande.

Ce qui part au serveur : la commande (comme son enregistrement) ; la demande garde sa clé, celle du fournisseur, son
montant et le seuil.

Tests : `tests/v10/accord-commande.test.ts` (sans seuil rien ne change ; le seuil réservé en base ; la commande partie
avant le seuil ; le refus et ses chiffres ; la demande sans doublon ; refusée puis accordée ; grossie ; en euros à son
taux ; sous le seuil ; le propriétaire), `tests/web/accord-commande.test.ts` (Nadia règle, Ines demande, Nadia accorde
depuis son accueil et la commande, Ines envoie ; quatre écrans regardés). 13 preuves.

## La demande suit la pièce (1.328.0)

Joué à deux (une boulangerie : la propriétaire, un commercial), le module laissait trois chemins mentir :

- **L'accord se sait AVANT d'émettre.** L'écran calcule ce que le serveur refusera (`accordAttendu`, la remise d'abord
  puis l'encours, la règle d'`accords.ts`) : le bouton vert dit « Demander l'accord », et le clic le demande en une
  question, avec les chiffres. Avant, « Émettre la facture FAC-… ? » se confirmait, puis le serveur refusait, puis une
  seconde question proposait la demande (un refus se dit avant la question).
- **Une demande couvre son montant, pas la pièce.** La facture qui grossit après la demande est « accord à
  redemander » (bouton, pastille, bandeau, et pendant la frappe, sans perdre le curseur) ; celle qui redescend sous le
  plafond s'émet, et le bandeau dit « Plus d'accord à attendre ». Avant, « Accord demandé » restait affiché sur l'ancien
  montant, et une facture redescendue restait bloquée.
- **Le responsable ne décide que ce qui couvre.** La fenêtre de la demande dit le montant d'aujourd'hui quand la
  facture a changé, et propose de l'ouvrir au lieu d'accorder l'ancien montant ; une pièce faite sur un autre poste
  depuis l'ouverture entre dans la page avec sa demande. Le serveur ne montre que la dernière demande d'une pièce
  (une plus récente la remplace) et seulement tant que la pièce attend (brouillon, commande pas partie) ; décider une
  demande remplacée, ou sans objet, se refuse (`ventes.accord_remplacee`, `ventes.accord_sans_objet`).
- La page d'une facture qui attend relit les demandes toutes les trente secondes et au retour sur l'onglet : la réponse
  du responsable arrive sans recharger. Un accord donné n'est plus un avertissement du récapitulatif d'émission.
- Une facture qui attend son accord s'exporte en PDF de brouillon, sans proposer « Émettre et exporter ».

Tests : `tests/web/accords-1328.test.ts` (la facture grossit, se redemande, redescend et s'émet ; l'ancienne demande
refusée au serveur), et `tests/web/accords.test.ts` suit le nouveau geste. Preuves « accords 1.328.0 ».

## La page dit de quoi décider (1.390.466)

« Demandes d'accord » était un tableau : la date, le montant, « 5 000,000 DT », deux boutons. Pour répondre, il fallait ouvrir la
facture, puis la fiche du client. La page (`accords.js` et `accords.css`, chargés à la demande) se lit maintenant de haut en bas :

- **« À décider »**, la plus ancienne d'abord, une phrase par demande (« Karim voudrait faire 22 % de remise à Café El Walima ») et trois
  chiffres : pour une **remise**, ce qui est permis, ce qu'elle retire, ce qu'il reste à gagner (seulement si le coût de tous les articles
  est connu) ; pour un **encours**, ce qui est autorisé, ce qui court déjà et ce qui est en retard, le total avec cette facture ; pour une
  **commande**, ce qui est permis, ce qui dépasse, ce qu'on doit déjà au fournisseur. Un seul bouton vert, sur la première.
- **« Tes demandes »**, pour qui en a fait : la réponse, ce qu'elle permet (« tu peux l'émettre »), et le bouton qui mène à la pièce.
- **« Déjà décidées »** : qui a dit oui ou non, quand, et son mot ; une recherche et des pages au-delà de huit.
- **« Ce qui demande ton accord »** : les trois seuils se lisent en bas, et « Modifier… » les règle sur place, avec « Annuler » (ils restent
  aussi dans les Réglages, sous « Règles de facturation »). Sans seuil ni demande, la page l'explique et propose de les choisir.

**Ce qui ne s'accorde pas depuis la page.** Une pièce qui a changé depuis la demande : « Voir la facture » devient le geste vert, parce que
l'accord couvrirait un ancien montant. Une pièce revenue dans ce qui est permis : « Sans objet », elle quitte « À décider », et l'accueil ne
la compte plus (une seule fonction pour les deux, `accordsADecider`). Une pièce faite sur un autre poste
entre avec sa demande (`lireAccords`) ; « Recharger pour la lire » ne reste que si elle n'a pas pu venir.

L'accueil montre la même demande dans une fenêtre (« Décider »), avec les mêmes chiffres. La recherche (Ctrl K) trouve la page. Sans réseau,
la page le dit et propose « Réessayer ». Au téléphone, un chiffre par ligne, les deux réponses côte à côte.

**Au serveur** : une demande qui porte sur une commande fournisseur se lit par qui voit les achats, ou par qui l'a faite. Rien de plus ne part :
les chiffres se calculent sur le poste, à partir du dossier qu'il a déjà.

**Sur la facture** (1.390.480) : l'historique d'une pièce émise dit « Remise de 22 % accordée », par qui et à quelle heure, « demandée par Karim » dessous ; pour
un encours, « Encours dépassé avec un accord ». Un brouillon ne le dit pas encore : la demande se suit sur cette page.

Tests : `tests/web/accords-1390-466.test.ts` (7), `tests/v10/accord-commande.test.ts` ; preuves V117A à V117X.

## Reste connu (les briques suivantes)

- **Le retour** (D11) : un avoir ne s'émet aujourd'hui que par le propriétaire ou l'administrateur (`ventes.avoir.emettre`,
  03 § 2.1 : le commercial le prépare) ; plus strict qu'un seuil. Le retour à la caisse (le caissier) viendra avec la
  caisse et le « code d'un responsable » (étape 4).

- **Brique 99, les droits geste par geste dans le dossier** : faite (`docs/droits-dossier.md`).
- Les autres postes ne se mettent pas à jour tout seuls, sauf la page d'une facture qui attend son accord (relue
  toutes les trente secondes depuis la 1.328.0) : une demande faite ailleurs se voit en rouvrant la page (ou
  « Recharger »). La notification à distance viendra avec les avis (étape suivante).
- Le « code d'un responsable » sur le même poste (la caisse, étape 4) et la notification à distance.
