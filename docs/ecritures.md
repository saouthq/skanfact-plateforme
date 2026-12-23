# Les écritures comptables tenues par le serveur (briques 32 à 35)

*Conception du 29/09/2026. Ce document dit ce que ces briques font, pourquoi, et ce qui les prouve.*

## Où on en est

- La v10 ne garde **aucune** écriture côté entreprise : elle les recalcule à chaque lecture depuis
  ses pièces (`journalEntries`, `core.js`). Seul le Cabinet garde des écritures validées.
- Le moteur de la plateforme écrit déjà chaque pièce au millime de la v10 (`moteur/ecritures.ts`,
  `reglements.ts`, `achats.ts`, `paie.ts`, comparés pièce par pièce depuis l'étape 1), et lit la TVA
  du mois dans des écritures (`moteur/declarations.ts`). Il n'était branché à rien.
- Le serveur tient maintenant toutes les pièces : factures et avoirs émis, leurs règlements
  (brique 29), les achats et leurs règlements (30), les bulletins (31).

Le cadrage (`VISION-ARCHITECTURE.md`, leçons du `CLAUDE.md`) : une écriture **validée** ne se
modifie jamais, elle se contre-passe ; un **numéro** naît à la validation ; le journal est
inaltérable (chaîne d'empreintes) ; la TVA se lit dans les livres (deux chemins, un chiffre).

## Le découpage

| Brique | Ce qu'elle fait |
|---|---|
| **32** | Les tables de la comptabilité ; les écritures des **ventes** (facture, avoir, encaissements) tenues au fil des pièces ; les livres lus par l'API (journal, balance, grand livre). |
| **33** | Les écritures des **achats** (facture, dépense, avoir, acompte, imputation) et des règlements fournisseurs ; la TVA du mois lue dans les livres du serveur. |
| **34** | La **paie** en totaux du mois, sans un nom de salarié (`03` § 2.1), et les salaires versés. |
| **35** | La **validation** : numéros par journal, chaîne d'empreintes, période close, contre-passation. |

## Brique 32 : les écritures des ventes

### 1. Les tables (migration `0015`)

- `compta.ecriture` : l'entreprise, le **journal** (VT, BQ, CA ; les autres viendront), la date,
  l'**origine** (la facture, l'avoir ou le règlement qui l'a faite), la **famille** (voir 2), la
  pièce qu'elle cite (son numéro), le tiers, un libellé, le **statut** (`brouillard`, puis
  `validee` à la brique 35) et le numéro (vide tant qu'elle n'est pas validée).
- `compta.ligne` : le compte, le libellé, le débit **ou** le crédit (en millimes, jamais les deux,
  jamais zéro), le taux de TVA d'une ligne de TVA ou de vente.
- La base refuse elle-même une écriture **déséquilibrée** (vérifié à la fin de la transaction :
  une écriture s'écrit ligne par ligne), une écriture sans ligne, et **toute** modification d'une
  écriture validée ou de ses lignes (« elle se contre-passe »).
- Qui les voit (`03` § 2.1, « Livres, balance ») : propriétaire, administrateur, comptabilité
  interne ; la lecture en lecture seule. La base le garde elle-même (sécurité par ligne).

### 2. La famille : l'unité qui se réécrit

Une écriture de vente dépend de ses voisines : l'avoir se crédite au cours de **sa facture** et
régularise la retenue des règlements **de sa facture** ; la part de retenue de chaque encaissement
dépend de tous les règlements et avoirs de la facture. L'unité de réécriture est donc la
**famille** : une facture émise, ses avoirs, et tous leurs règlements.

Quand un membre change (la facture s'émet, un avoir s'émet, un règlement s'ajoute, change ou part),
le serveur **réécrit toutes les écritures en brouillard de la famille**, dans la même transaction
que le geste. Jamais une écriture validée (brique 35 : la contre-passation).

### 3. Ce qui s'écrit, comme la v10

- **La facture** (journal VT, à sa date) : D client le TTC ; C ventes la base de chaque taux ; C TVA
  collectée ; C timbre ; l'écart de conversion d'une pièce en devise au change (`ecritureDeVente`).
- **L'avoir** (VT, à sa date) : l'envers, crédité au cours de sa facture (l'écart au change), avec
  la régularisation de la retenue déjà gardée par le client, à sa date (10.14.0).
- **Chaque encaissement** (BQ ou CA, à sa date) : D trésorerie ce que la banque a reçu ; C client ce
  qu'il verse plus la retenue qu'il garde ; D retenue subie sa part (elle **naît** ici) ; l'écart
  entre le cours du jour et celui de la facture au change (`ecritureDEncaissement`).
- Les montants viennent de la pièce **scellée** (ses totaux et sa TVA par taux, gardés à
  l'émission) : l'écriture ne recalcule pas une pièce émise.

### 4. Le plan de l'entreprise

- Les comptes par défaut sont ceux de la v10 (`DEFAULT_ACCOUNTS`) : `moteur/comptes.ts`, qu'un test
  confronte à la v10. Ce sont les numéros du plan comptable, pas des taux.
- Ce que l'entreprise a réglé dans son dossier les remplace (`chartAccounts`) ; les comptes
  auxiliaires (411 + le code du client) quand elle les a demandés (`auxiliaires`).
- Le journal d'un encaissement : celui du compte de trésorerie choisi, sinon du compte par défaut,
  sinon du premier ; sans aucun compte, les espèces vont à la caisse (`journalDeCompte`).
- (1.390.394, M51) **Un flux sans compte écrit ne change jamais de compte.** « Par défaut » voulait dire « celui du moment » :
  créer une banque, ou cocher un autre compte, déplaçait les espèces des mois passés et leurs écritures. Trois règles, les
  mêmes à l'écran, dans les écritures et au serveur (`tests/moteur/compte-par-defaut-1390-394.test.ts` compare les trois) :
  - créer un compte ne prend jamais la place « par défaut » d'un autre ; en cocher un autre à la main laisse les anciens flux
    à celui qui les portait (`sansCompte` sur sa fiche, `poserCompteParDefaut` ; `compteDesSansNom` au serveur). Aucune pièce
    n'est réécrite : ce qui est clôturé, scellé ou validé par le cabinet ne bouge pas ;
  - un règlement qu'on enregistre **écrit son compte** (`compteAEcrire`, core.js et plan.ts) : des espèces à la caisse quand il
    y en a une, le reste à la banque. Le serveur le fait pour ce qu'il écrit (la boutique en ligne) et pour qui ne voit pas
    les comptes (un salaire noté payé par la paie ou par le cabinet : `ecrireLesComptesDeLaPaie`) ;
  - un dossier déjà touché se dit : « 14 mouvements en espèces sont comptés sur « BIAT », pas dans « Caisse » », les deux
    soldes avant et après, et la personne décide (`especesALaBanque`). Clôturé ou pointé sur un relevé : on n'y touche pas.
- Changer le plan, les comptes auxiliaires ou un compte de trésorerie **réécrit toutes les
  écritures en brouillard** de l'entreprise, dans le même enregistrement (elles suivent le plan tant
  qu'elles ne sont pas validées ; une écriture validée garde ses comptes).

### 5. L'API lit les livres

- `GET /v1/entreprises/:e/compta/ecritures?du=&au=&journal=` : le journal, dans l'ordre des dates,
  page après page, chaque écriture avec ses lignes.
- `GET /v1/entreprises/:e/compta/balance?du=&au=` : chaque compte, ses débits, ses crédits, son solde ;
  et les totaux, qui doivent être égaux.
- `GET /v1/entreprises/:e/compta/grand-livre?compte=&du=&au=` : les lignes d'un compte (et de ses
  sous-comptes), le solde avant la période, le solde après chaque ligne, page après page.
- Le geste `compta.livres.voir` : propriétaire, administrateur, comptabilité interne ; la lecture
  le voit ; ni le commercial, ni le caissier, ni la paie.

### Décisions (par délégation, 29/09/2026)

- **D1.** Les écritures sont **tenues** par le serveur (écrites avec la pièce, dans la même
  transaction), pas recalculées à chaque lecture comme dans la v10 : la balance et le grand livre
  se lisent dans la base, et la validation (35) aura des écritures à sceller.
- **D2.** L'unité de réécriture est la **famille** d'une facture (ses avoirs, tous leurs règlements).
- **D3.** Une écriture en brouillard suit le plan de l'entreprise ; changer le plan réécrit tout le
  brouillard ; une écriture validée ne bouge plus.
- **D4.** Le libellé d'une écriture garde le nom du client tel que la pièce émise l'a figé (la copie
  scellée), pas celui du jour.
- **D4 bis** (1.315.0, 07/11/2026). La facture d'un contrat préparée après coup (une période en retard, datée du jour
  où elle part) dit le mois qu'elle couvre : « Facture FAC-2026-001 — Clinique Les Oliviers · période d'août 2026 ».
  Le serveur le lit sur sa pièce du dossier v10 (`periode`, `ventes.periode_de_contrat`, base 0198), l'entreprise sur
  la même pièce (`core-2.js`) : le même libellé des deux côtés, et rien de plus quand la facture est du mois qu'elle
  couvre.
- **D5.** Le lettrage n'est pas encore tenu (il se déduira des soldes, brique 33 ou 35) : la v10 le
  calcule, il n'entre pas dans les montants.

### Ce qui la prouve

- Les factures, avoirs et encaissements de **l'exemple de cinq ans**, émis et réglés par le serveur :
  chaque écriture de chaque famille est celle de la v10 (journal, date, compte, débit, crédit, dans
  l'ordre) ; la balance est équilibrée ; la TVA collectée de chaque mois, lue dans les écritures du
  serveur, est celle que la v10 déclare (avec les timbres et les retenues subies) ; le plan par
  défaut est celui de la v10.
- Un parcours à la main (`tests/compta/livres.test.ts`) : la retenue de chaque encaissement (7,607
  puis 9,128), l'encaissement qui passe de la caisse à la banque quand un compte bancaire arrive, la
  régularisation de l'avoir égale à celle que la lecture de la facture annonce, le solde du client
  dans la balance (29,488 moins cette régularisation), le grand livre page après page ; une famille
  qui a une écriture validée ne se réécrit plus (la contre-passation viendra à la brique 35).
- La famille réécrite à chaque geste (un règlement ajouté, modifié, retiré ; un avoir émis), jamais
  en double ; le plan changé réécrit le brouillard.
- La base refuse une écriture déséquilibrée, une ligne à zéro ou des deux côtés, et toute
  modification d'une écriture validée ; le commercial ne lit pas les livres, même dans la base.
- Chaque test est prouvé en réintroduisant son défaut (`tests/preuves.sh`).

## Brique 33 : les écritures des achats

### 1. La famille d'un achat

Le même principe que les ventes (D2) : une **famille** est une facture d'achat ou une dépense, les
avoirs et acomptes qui y sont **rattachés**, et tous leurs règlements. Un avoir ou un acompte
**libre** est sa propre famille. La part de retenue de chaque règlement dépend de ce que les pièces
rattachées couvrent (un acompte dès l'origine, un avoir à SA date) : toute la famille se réécrit
quand l'une de ses pièces change.

Quand l'écran de la v10 enregistre des achats (`serveur/v10/achats.ts`), le serveur réécrit, dans
la même transaction, chaque famille **touchée** : celle de chaque pièce **avant** l'envoi et celle
d'**après** (un avoir détaché quitte sa facture, un avoir rattaché la rejoint). Une famille qui n'a
plus de tête (pièce retirée, ou rattachée ailleurs) se vide d'abord ; puis chaque famille qui a sa
tête se réécrit : une écriture ne vit que dans une famille. Un fournisseur renommé réécrit les
familles de ses achats (le libellé suit son nom : un achat n'a pas de copie scellée, il se modifie).
Changer le plan réécrit tout le brouillard des achats comme celui des ventes (D3).

### 2. Ce qui s'écrit, comme la v10

- **L'achat** (journal AC, à sa date ; `ecritureDAchat`) : D charges, stock ou immobilisations le HT
  de chaque destination ; D frais accessoires ; D TVA déductible ; la TVA non déductible grossit la
  destination ; C fournisseur le **brut** (la retenue naît au règlement). Un acompte va aux avances
  (409). Un avoir s'écrit à l'envers ; rattaché, il règle le fournisseur au cours de sa facture et
  régularise la retenue déjà opérée, à sa date.
- **L'imputation d'un acompte** (OD, à la date de la facture ; `ecritureDImputationAcompte`) : D
  fournisseur le brut de l'acompte ; C avances et TVA déductible, que l'acompte avait posées.
- **Chaque règlement fournisseur** (BQ ou CA, à sa date ; `ecritureDeReglementFournisseur`) : D
  fournisseur ce qu'on verse plus la retenue qu'on garde ; C trésorerie ; C retenue opérée sa part
  (elle **naît** ici) ; l'écart de cours au change. Porté par un avoir, c'est un remboursement :
  l'argent entre.
- Les montants sont recalculés par le moteur depuis la pièce tenue (`achats.piece`, `achats.ligne`) :
  ce sont les mêmes que l'écran (brique 30, deux chemins). Une pièce dont tout est nul n'écrit rien.

### Décisions (par délégation, 29/09/2026)

- **D6.** L'origine d'une imputation est l'**acompte** imputé (un acompte ne s'impute que sur une
  facture) ; sa famille, celle de la facture.
- **D7.** Une famille d'achat qui a une écriture validée refusait l'enregistrement qui la changerait.
  **Remplacé par la brique 35** (D11) : l'écriture validée se contre-passe.

### Ce qui la prouve

- Les 181 achats de **l'exemple de cinq ans** et leurs règlements, enregistrés par le dossier comme
  l'écran les envoie : chaque écriture d'achat, chaque imputation et chaque règlement est celui de la
  v10 (journal, date, compte, débit, crédit, dans l'ordre), l'achat en euros compris ; la TVA
  déductible et les retenues opérées de chaque mois, lues dans les écritures du serveur, sont celles
  que la v10 déclare.
- **150 familles tirées au hasard** (factures et dépenses en dinars, avoirs posés après des
  règlements, acomptes, remboursements) : les mêmes écritures que la v10. Les familles en devise ont
  leur banc au moteur, qui vérifie un à un les deux écarts tranchés.
- Un parcours à la main : la part de retenue du règlement (9,129, puis 11,453 quand l'acompte
  arrive), l'imputation de l'acompte, la régularisation de l'avoir (0,332) égale à celle que la
  lecture de la facture annonce, l'avoir détaché qui devient sa propre famille, le fournisseur
  renommé, l'avoir retiré, les comptes auxiliaires (401001), la famille validée qui refuse.

## Brique 34 : la paie en totaux du mois

### 1. Pourquoi des totaux

La comptabilité interne lit les livres ; elle ne lit jamais un salaire nommé (`03` § 2.1, « un
total, sans nom », comme la masse salariale). La v10 écrit une écriture **par bulletin**, au nom du
salarié ; le serveur écrit, pour chaque **mois**, sans aucun nom (ni libellé, ni tiers, ni pièce) :

- **la paie du mois** (journal PAIE, au dernier jour du mois) : la somme des bulletins du mois,
  compte par compte (`ecritureDeBulletin` du moteur, sur les totaux) : D salaires bruts, charges
  patronales, taxes sur salaires ; C TFP et FOPROLOS, CNSS, IRPP et contribution sociale, personnel ;
- **les salaires versés** : un total par jour et par compte de trésorerie (D personnel, C banque ou
  caisse), le journal choisi comme pour tout règlement ;
- **les avances sur salaire** versées ce mois-là (le dossier `advances`) : un total par jour et par
  compte de trésorerie (D personnel, C trésorerie).

Chaque compte, chaque jour, chaque journal porte donc exactement la somme de ce que la v10 écrit :
la balance, le grand livre et la TVA sont les mêmes ; seul le détail par salarié n'est pas dans les
livres (il est dans la paie, qui a ses droits).

### 2. Le mois est la famille

Chaque enregistrement qui touche un bulletin réécrit le mois du bulletin **avant** l'envoi (un
bulletin déplacé quitte son mois) et **après** ; une avance, le mois de sa date avant et après. Un
plan changé réécrit toute la paie. L'identifiant d'une famille de paie est tiré du mois (le même
mois donne toujours la même famille).

### Décisions (par délégation, 29/09/2026)

- **D8.** La paie entre dans les livres en **totaux du mois**, sans un nom (`03` § 2.1). Le salaire
  versé et l'avance aussi, par jour et par compte de trésorerie. *Complétée le 03/11/2026 (1.266.6 ;
  16 § 10.1, point 3, migration 0188)* : la **déclaration sociale payée** entre une par déclaration (c'est
  une pièce : la CNSS du trimestre au 4531 ; un mois, la TFP et le FOPROLOS au 4335 selon la part figée au
  paiement, le reste au 4321 ; la banque ou la caisse au crédit), origine `declaration_sociale` ; le
  **versement d'une saisie sur salaire** entre un par un, au 425 contre la trésorerie, pièce `SAISIE-<date>`,
  sans le nom du créancier ni du salarié, origine `saisie_salaire` (« saisie » reste la saisie du
  comptable). L'avance une par une, au nom du salarié (`03` § 2.1, le 16), contredit D8 : À DÉCIDER, avec un
  comptable, pour le lot Personnel (les mois déjà validés seraient contre-passés).
- **D9.** Seul qui voit la paie en réécrit le brouillard (le dossier ne s'ouvre qu'au propriétaire et
  à l'administrateur) : à quelqu'un d'autre, les totaux lus seraient vides et le mois s'effacerait ;
  le serveur refuse plutôt que d'écrire un mois faux.
- **D10.** Une avance sur salaire illisible (sans date, montant négatif ou à plus de trois
  décimales) refuse l'enregistrement ; une avance nulle n'écrit rien (comme la v10).

### Ce qui la prouve

- Les 78 bulletins, les salaires versés et les avances de **l'exemple de cinq ans** : chaque jour,
  chaque journal, chaque compte porte au serveur la somme des écritures de la v10 ; une écriture par
  mois, pas une par bulletin ; aucun nom de salarié dans les livres (la v10, elle, les nomme).
- Un parcours : deux bulletins le même mois (une écriture, leur somme), l'un déplacé en octobre (deux
  mois réécrits), le salaire versé en espèces (la caisse), une avance par virement (la banque), une
  avance illisible refusée sans rien écrire, un bulletin retiré.
- Qui ne voit pas la paie ne peut pas en réécrire le brouillard ; la comptabilité interne lit la paie
  dans les livres, jamais un bulletin.

## Brique 35 : la validation

### 1. Valider une période

`POST /v1/entreprises/:e/compta/valider { jusqua }` (geste `compta.ecritures.valider` :
propriétaire, administrateur, comptabilité interne ; la base le vérifie elle-même) :

- les contrôles passent **avant** le premier numéro : un jour passé (on ne valide pas une période
  qui n'est pas finie), après la période déjà close (jamais à reculons) ;
- chaque écriture en brouillard de la période, dans l'ordre des dates, prend son **numéro** (par
  journal et par année : « AC-2026-000001 ») et devient un **maillon** de la chaîne des livres
  (`socle.sceller`, la même chaîne d'empreintes que les pièces émises) ;
- la période est **close** (`compta.cloture`) : plus rien ne s'y écrit.

`GET /v1/entreprises/:e/compta/cloture` dit jusqu'où les livres sont validés et **contrôle** la
chaîne : chaque maillon suit le précédent, et chaque écriture validée, recalculée aujourd'hui, a le
contenu qui a été scellé (une ligne retouchée par-dessous la base se voit).

### 2. Après la validation : la contre-passation

Une pièce qui change réécrit toujours sa famille, mais le passé validé ne bouge plus :

- une écriture validée que la famille veut **telle quelle** (mêmes comptes, mêmes montants, même
  date) reste ; rien ne s'écrit (changer l'objet d'un achat ne touche pas les livres) ;
- une écriture validée qui ne tient plus se **contre-passe** : l'écriture inverse, en brouillard ;
  la nouvelle s'écrit à côté ; une pièce retirée contre-passe tout ce qui compte encore d'elle ;
- rien ne s'écrit dans la période close : ce qui y tomberait (une contre-passation, une nouvelle
  écriture, une pièce datée d'avant la clôture) s'écrit au **premier jour ouvert**.

### Décisions (par délégation, 29/09/2026)

- **D11.** Une écriture validée ne se corrige que par contre-passation, écrite par le serveur quand
  la pièce change (01 R6). Une écriture déjà contre-passée par une écriture validée ne compte plus.
- **D12.** La correction d'une période close s'écrit au premier jour ouvert (10.14.0 : un fait se
  régularise quand il change, jamais en réécrivant un mois déclaré). À VÉRIFIER avec le comptable.
- **D13.** Numéros par journal et par année, attribués à la validation, dans l'ordre des dates ;
  une seule chaîne d'empreintes pour tous les journaux de l'entreprise.

### Ce qui la prouve

- Un parcours : un achat et son règlement ; valider jusqu'au 5 août (l'achat seul, AC-2026-000001) ;
  jamais à reculons, jamais l'avenir ; l'objet changé n'écrit rien ; le prix corrigé contre-passe au
  6 août et réécrit la retenue du règlement (9,131) ; valider le mois (les numéros se suivent par
  journal) ; un achat daté dans la période close s'écrit au 1er septembre ; l'achat retiré se
  contre-passe entier, et chaque compte revient à zéro.
- La chaîne : une ligne retouchée par-dessous la base (déclencheurs coupés) se voit au contrôle.
- Les droits : ni le commercial ni la lecture ne valident, même dans la base.

## Les mouvements de trésorerie (1.79.0, recette du 20/10/2026)

Trouvé à la souris : les mouvements libres de la Trésorerie (frais bancaires, impôts, apports, retraits, emprunts,
virements entre comptes, salaires réglés sans la Paie) étaient dans le livre de la v10 mais **nulle part** dans les livres
tenus par le serveur : le Cabinet tenait une banque et une caisse fausses de ces montants-là.

- Chaque mouvement est une **famille** (`serveur/compta/mouvements.ts`, origine `mouvement`, migration `0156`) : il
  s'écrit, se réécrit et s'efface seul ; validé puis changé, il se contre-passe (0018).
- Les mêmes comptes que la v10 (`journalEntries`, partie « tresorerie ») : la trésorerie du compte choisi, sinon du compte
  par défaut ; la contrepartie choisie à la main, sinon le rôle de la nature ; un salaire d'un mois sans bulletin (ni le
  mois d'avant) au 640, sinon au 425 ; un virement : l'arrivée est la contrepartie, un départ disparu laisse l'arrivée
  contre le 471, un virement d'un compte vers lui-même n'écrit rien.
- (1.390.394) Un mouvement « Salaires et charges » s'écrit sous sa nature, pas sous le libellé tapé : le livre se lit sous
  un mandat de comptabilité, qui ne comprend pas toujours la paie. Une écriture déjà validée garde le sien (0018).
- (1.357.7) **Un flux daté avant le solde de départ de son compte** (`openingDate`) y est déjà compris : ni la Trésorerie
  ni la banque des livres ne le comptent. Son côté trésorerie va à la contrepartie du solde de départ (le 12 chez le client,
  le 471 sur le serveur, où le solde de départ arrive), en opération diverse (`journalDeCompte` reçoit la date, dans les
  deux moteurs, pour un règlement, un mouvement, un salaire, une avance) ; un virement dont les deux côtés précèdent leurs
  soldes de départ n'écrit rien. Changer la date d'un solde de départ réécrit tout le brouillard (`planChange`).
- (1.357.7) **Une échéance d'emprunt porte ses intérêts** (`interets`, bornés au montant : `interetsDeLEcheance`) : le
  capital à la contrepartie (16), les intérêts au rôle `interets` (651, **À VÉRIFIER**), la banque du montant entier — une
  seule pièce, comme la ligne du relevé. Sans intérêts saisis, l'échéance reste entière au 16.
- **L'écart d'un Z** devient un mouvement de la caisse posé par le serveur qui fige le Z (`serveur/caisse/routes.ts`) :
  un manque sort contre le 658, un excédent entre contre le 758 (**À VÉRIFIER** avec un comptable). Le fond proposé à la
  session suivante (le solde du compte de caisse) dit alors ce que le tiroir contient vraiment.
- Preuve : `tests/compta/mouvements.test.ts` (l'exemple de cinq ans et seize cas pièges, ligne à ligne contre la v10 ;
  rouge si le salaire sans bulletin va au 425), `tests/v10/caisse-session.test.ts` (l'écart du Z, en mouvement puis en
  écriture).

## Les opérations diverses du client (1.303.0, 07/11/2026)

Trouvé en jouant la Comptabilité d'un grossiste et de sa comptable : une opération diverse que le **client** saisit
lui-même (un loyer sans facture, une charge avancée par le gérant, une régularisation ; « Saisir une opération
diverse… » de l'onglet Écritures) était dans le livre de la v10 mais **nulle part** dans les livres tenus par le serveur. Le
cabinet, qui lit ces livres, ne la voyait jamais, alors que l'onglet Écritures du client dit qu'il les lit en direct ; même
l'assurance avancée par le gérant de l'exemple de cinq ans manquait chez lui.

- Chaque opération est une **famille** (`serveur/compta/operations.ts`, origine `operation_diverse`, migration `0194`) :
  elle s'écrit, se réécrit et s'efface seule ; validée puis changée, elle se contre-passe ; dans une période que le cabinet
  a validée, elle s'écrit au premier jour encore ouvert (0018). « saisie » reste la saisie à la main du comptable.
- Les mêmes lignes que la v10 (`journalEntries`, partie « od ») : les comptes, libellés et montants tels que le client les
  a tapés, une ligne sans libellé prend celui de l'opération, une ligne entièrement vide est ignorée, le journal choisi
  (OD par défaut). Le plan ne les change pas : leurs comptes sont ceux du client.
- Le serveur ne fait pas confiance : une opération qui ne tombe pas juste, une ligne au débit ET au crédit, un compte qui
  n'est pas un numéro, un libellé vide ou moins de deux lignes n'entrent pas (l'écran les refuse déjà, `odValide`).
- Pas encore : les opérations saisies avant 1.303.0 n'arrivent chez le cabinet qu'à leur prochaine modification
  (`reecrireLesOperations` les écrirait toutes ; aucune entreprise réelle n'en a encore).
- Preuve : `tests/compta/operations.test.ts` (l'exemple de cinq ans et trois opérations justes, ligne à ligne contre la
  v10 ; cinq fausses refusées ; corrigée, supprimée ; la période validée : au 1er octobre, la corrigée contre-passée).
