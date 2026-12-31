# Avant SkanFact : ce qu'on te devait, et ce que tu devais

Une entreprise commence rarement à zéro : le jour où elle ouvre SkanFact, des clients lui doivent déjà de l'argent, et elle en doit à ses fournisseurs. Ces factures-là ont été
faites ailleurs, déclarées ailleurs, et il faut pourtant les encaisser, les relancer, les payer. Ce fichier dit où elles vivent, comment elles entrent, et où elles comptent :
les clients d'abord, puis les fournisseurs (1.390.498).

## Où elles vivent

Dans une liste à part du dossier, `ventesAvant`, jamais dans `documents` (décision du 16/12/2026) : une facture d'avant garde son numéro d'origine. Elle n'est ni renumérotée,
ni réémise, ni scellée, ni dans le journal des ventes, ni dans la TVA. Seuls ses **règlements** s'écrivent : l'argent entre en banque ou en caisse, au crédit du 411 du client
(`serveur/compta/avant.ts`) ; le solde d'ouverture du 411 vient du bilan repris (À VÉRIFIER avec le comptable).

## Comment elles entrent (1.390.497)

- **Une à une** : fiche du client, « ⋯ » → « Une facture d'avant SkanFact… ». L'échéance se propose (date de la facture, plus le délai du client, sinon celui des réglages).
- **Une liste entière, sans l'IA** : « Reprendre mes impayés ». La page Factures le propose tant qu'elle est vide ; ensuite, la recherche, « Te doivent » de la page Clients,
  la fenêtre des factures à encaisser et « Reprendre ton bilan d'ouverture » y mènent. On colle un tableau, ou on ouvre un fichier Excel ou CSV ; un modèle à remplir existe.
- **Une photo, un PDF, un registre entier** : « Importer avec l'IA ». Ce qui est payé entre aussi, pour l'histoire du client.

La fenêtre dit tout avant d'écrire : combien de factures, le total, ce qui est déjà en retard, et si c'est bien le total écrit dans le tableau. Chaque ligne refusée dit pourquoi.

### Ce que la reprise comprend

| Dans le tableau | Ce qu'elle en fait |
|---|---|
| « Reste à payer », « Solde », « Impayé » | ce qu'il reste à encaisser |
| « Payé » en sommes | le reste : le montant moins la somme |
| « Payée : oui / non », « Réglée le 12/11 », « En partie » | payée, ou due en entier ; « en partie » sans dire combien est refusée |
| rien de tout cela | chaque facture entre pour tout son montant, et la fenêtre le dit |
| pas de numéro de facture | une ligne par client : « Solde au 30/12/2026 », à la date qu'on donne |
| un relevé rangé par client (son nom seul au-dessus de ses factures) | chaque facture va au bon client |
| une ligne « Total » | elle n'entre pas ; elle sert à vérifier ce qui a été lu |
| le même numéro deux fois | un doublon, sauf une autre échéance : « F-118 (2e échéance) » |
| un avoir, un trop-perçu | laissé de côté, en le disant |
| une facture en euros | refusée : elle se reprend convertie |
| une échéance absente ou impossible | date plus délai du client ; la fenêtre dit combien |

Recommencer avec le même fichier ne double rien : une facture déjà reprise est reconnue à son client et à son numéro.

### Ce que l'IA lit

Le registre part chez l'IA, avec l'accord de la personne ; elle désigne les colonnes, SkanFact prend les montants dans les cases (`serveur/achats/import-ia.ts`). Jusqu'à la 1.390.496
elle ignorait « Reste à payer », et la fenêtre proposait « elles sont toutes payées » : l'argent à recevoir disparaissait. Depuis, `reste` se lit, et ce que le fichier tait **se
demande** : rien n'est choisi d'avance. Un achat réglé en partie entre de même, avec son règlement et ce qu'il en reste.

## Où elles comptent (constat 171)

Partout où l'on regarde ce que les clients doivent : l'accueil (« On te doit », « À faire »), la page Factures (une ligne au-dessus de la liste), Clients (« Te doivent », « En
retard », la colonne « Te doit »), la fiche du client, son relevé de compte, Relances et « Bientôt échues », l'encours et les plafonds, la caisse (l'ardoise), les prévisions de
trésorerie, la recherche, l'état des impayés du comptable. **Elles ne comptent pas** dans le chiffre d'affaires, la TVA, ni le journal des ventes. Leur hors taxes n'est connu que
si le fichier le disait : sinon l'état du comptable laisse la case vide, jamais zéro, et la provision se tape.

Une seule fonction dit qui est en retard, `C.retardsClients` : les factures d'ici (`overdueInvoices`) et celles d'avant (`relancesAvant`). Un écran qui lirait l'une sans l'autre
redirait « 0 client en retard » à côté d'une relance.

## Les corriger

Toucher une ligne (fiche du client, ou fenêtre des factures à encaisser) ouvre la facture : numéro, date, échéance, montant, reste, et ses règlements, qui se retirent. Elle se
supprime tant qu'aucun règlement n'est noté. Un paiement daté d'un mois clôturé est refusé, comme partout.

## La retenue à la source que le client garde (1.390.498)

Un client qui retient 1 % verse moins que ce qu'il doit, et la facture est pourtant soldée. « Encaisser » a sa case : « Retenue à la source gardée ». Elle se remplit au taux de sa
fiche, au-dessus du seuil de la règle `retenue.seuil` ; et quand la somme reçue laisse un petit reste (15 % au plus), un geste le dit : « C'est la retenue qu'il a gardée ». Le
règlement la porte (`rs`) : le 411 baisse de ce qu'il a versé **et** de ce qu'il a gardé, la retenue subie se lit avec les autres, et l'attestation qu'il te doit
rejoint « Attestations à recevoir ». Sans cette case, la facture restait due de quelques dinars pour toujours, et le client se faisait relancer.

# Ce que tu devais à tes fournisseurs (1.390.498)

## Où elles vivent

Dans `achatsAvant`, jamais dans `purchases`. Chacune a pourtant **la forme d'un achat** : une seule ligne, « Facture d'avant SkanFact », qui porte ce qu'il en restait à payer le jour
où on l'a reprise. C'est ce qui fait qu'elle se règle comme un achat, par les mêmes fenêtres (un règlement, plusieurs d'un coup, un ordre de virement, une traite, la caisse), avec
la même retenue. Ce qu'elle valait (`ttc`) est à côté, pour mémoire.

**Elle ne compte ni dans les charges ni dans la TVA que tu récupères** : elle y est déjà, dans les comptes d'avant. Au serveur, la pièce porte `achats.piece.avant` (`0334`) : elle n'a
pas d'écriture à elle, seuls ses règlements s'écrivent, au débit du 401 (`serveur/compta/achats.ts`). Le solde d'ouverture du 401 vient du bilan repris (À VÉRIFIER avec le comptable).

## Comment elles entrent

- **Une à une** : fiche du fournisseur, « ⋯ » → « Une facture d'avant SkanFact… ». Son délai, sa monnaie et son taux de retenue se proposent.
- **Une liste entière, sans l'IA** : « Reprendre ce que je dois », depuis la page Achats vide, « Tu leur dois » de la page Fournisseurs, la recherche et « Reprendre ton bilan
  d'ouverture ». La lecture est celle des clients (tableau du dessus), dite pour un fournisseur. Un modèle à remplir existe, avec une colonne « Devise ».
- Une liste collée au mauvais endroit (le catalogue, les clients, les fournisseurs) se reconnaît : la fenêtre propose de passer ici (`sontMesDettes`, `app-1.js`).

Ce qui change des clients :

| Dans le tableau | Ce qu'elle en fait |
|---|---|
| une facture en dollars, en euros, en yuans | elle entre dans sa monnaie ; la fenêtre demande **une fois** ce que vaut un dollar, et l'attend avant de compter la facture |
| une monnaie que SkanFact ne tient pas (le franc CFA) | refusée en la nommant : elle se reprend convertie (elle passait pour des dinars) |
| au compte d'un fournisseur, « Débit » et « Crédit » | le débit est ce qu'on a payé, le crédit ce qu'il a facturé |
| une facture au-dessus du seuil, chez qui la fiche dit un taux | la retenue du jour où on la paiera ; la fenêtre dit combien tu garderas en tout |

## La retenue à la source

Elle naît au paiement, comme sur un achat : celle d'une ancienne facture est donc à déclarer ici, au mois où tu paies. Sa base est le TTC sans le timbre ; le certificat demande aussi le
hors taxes et la TVA, d'où les deux cases « TVA de la facture » et « Dont timbre fiscal », montrées seulement quand il y a une retenue. Cette TVA sert au certificat et à rien
d'autre : la ligne n'est pas déductible (`deductible: false`). Un règlement noté fige la monnaie et le taux.

## Un avoir, un acompte

Un **avoir** reçu depuis peut viser une ancienne facture : il s'en déduit, avec sa part de retenue, et compte normalement dans les charges et la TVA du mois. Un **acompte** non : il
aurait été versé avant elle. Le serveur le refuse et dit quoi faire (`v10.achat_lie_avant`) : baisser ce qu'il en reste à payer.

## Où elles comptent

« Tu dois » à l'accueil, « À payer » (page Achats), la liste et la fiche des fournisseurs, les échéances de la semaine, les prévisions de trésorerie, l'ordre de virement, la recherche.
Au téléphone, une pièce à payer est une carte de la liste des achats ; une ancienne n'y est pas : « À payer » la montre donc elle-même, cinq d'abord, puis toutes.

Une seule fonction les ajoute aux achats, `C.achatsEtAvant` : un calcul de ce qu'on doit ou de ce qu'on a payé la lit, jamais `purchases` seul. Un calcul de charges, de TVA ou de
stock lit `purchases` seul, jamais elle.

# Les fichiers

- `modules/ventes/ecrans/entreprise/avant.js` : le calcul (`plan`, `reprendre`, `defaire`) et les fenêtres, chargé au premier geste (et gardé pour le hors-ligne dès qu'une facture
  d'avant existe, `docs/hors-ligne.md` H17).
- `modules/socle/moteur/core-2.js` : `montantImport`, `jourImport`, `estTotalImport` (lire un montant, un jour, une ligne de total : les biens repris d'un tableau s'en servent aussi, 1.390.515), `lireVenteAvant`, `modifierVenteAvant`, `retirerVenteAvant`, `retardsClients`, `planImportVentesAvant` ; `clientSummary` est dans `core-1.js`.
- Pour les fournisseurs : `achatsEtAvant` (`core-1.js`), `etatAchatAvant`, `ajouterAchatAvant`, `modifierAchatAvant`, `retirerAchatAvant` (`core-2.js`) ; dans `avant.js`, la même
  lecture avec `sens: 'dois'`, et la fenêtre `dette`. Au serveur : `serveur/v10/achats.ts`, `serveur/compta/achats.ts`, `serveur/compta/avant.ts` (la retenue du client),
  `serveur/caisse/fond.ts` et `sortie.ts` (le tiroir).
- Tests : `tests/moteur/fournisseurs-avant-1390-498.test.ts`, `tests/moteur/reprendre-dettes-1390-498.test.ts`, `tests/compta/fournisseurs-avant-1390-498.test.ts` (les livres du
  serveur et ceux de la v10 disent la même chose), `tests/web/fournisseurs-avant-1390-498.test.ts` ; et `tests/moteur/avant-skanfact-1390-497.test.ts`, `tests/moteur/reprendre-impayes-1390-497.test.ts`, `tests/achats/reste-a-payer-1390-497.test.ts`,
  `tests/web/avant-skanfact-1390-497.test.ts`.

Pas fait : seule la première feuille d'un classeur se lit ; un registre d'anciennes factures de **fournisseurs** donné à l'IA entre encore comme de vrais achats ; la nature de la
retenue (`natureRS`) se demandera avec l'écran TEJ.
