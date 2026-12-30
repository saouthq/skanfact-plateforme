# Ce que tes clients te devaient avant SkanFact

Une entreprise commence rarement à zéro : le jour où elle ouvre SkanFact, des clients lui doivent déjà de l'argent. Ces factures-là ont été faites ailleurs, déclarées
ailleurs, et il faut pourtant les encaisser et les relancer. Ce fichier dit où elles vivent, comment elles entrent, et où elles comptent.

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

## Les fichiers

- `modules/ventes/ecrans/entreprise/avant.js` : le calcul (`plan`, `reprendre`, `defaire`) et les fenêtres, chargé au premier geste (et gardé pour le hors-ligne dès qu'une facture
  d'avant existe, `docs/hors-ligne.md` H17).
- `modules/socle/moteur/core-2.js` : `lireVenteAvant`, `modifierVenteAvant`, `retirerVenteAvant`, `retardsClients`, `planImportVentesAvant` ; `clientSummary` est dans `core-1.js`.
- Tests : `tests/moteur/avant-skanfact-1390-497.test.ts`, `tests/moteur/reprendre-impayes-1390-497.test.ts`, `tests/achats/reste-a-payer-1390-497.test.ts`,
  `tests/web/avant-skanfact-1390-497.test.ts`.

Pas fait : ce qu'on devait à ses **fournisseurs** avant SkanFact ; seule la première feuille d'un classeur se lit.
