# La page Comptabilité de l'entreprise

*1.390.460. Le dessin a été accepté par Skander le 27/12/2026 (« il y a des écrans qui sont un peu nuls ») : la page ouvrait sur un journal des
ventes, et il fallait lire cinq onglets pour savoir quoi verser et pour quand.*

## Les onglets

**Le mois | Échéances | Livres | Immobilisations | Cabinet.** La pastille d'« Échéances » compte les déclarations en retard.

- `comptaState.tab` garde ses anciennes valeurs (une quarantaine de liens les posent : À faire, la recherche, la Trésorerie, les Réglages). Les
  journaux, la TVA, les écritures et les clôtures (`COMPTA_LIVRES`) sont un cran plus bas, sous « Livres » (`#c-sous`), avec l'année et le mois.
- Les Immobilisations gardent leur adresse (`#/immos`) et montrent la même rangée d'onglets à qui lit la Comptabilité ; leurs propres vues
  passent en segment. Une personne qui voit les biens sans voir la comptabilité garde sa page à elle.
- « + Comptabilité complète » vit sous « Livres », et dans « … » du mois.
- L'onglet Cabinet : `docs/cabinet.md`, `compta-cabinet.js`.

## « Le mois » (`compta-mois.js`, chargé à la première ouverture)

Le calcul est dans `core-2.js`, l'écran ne fait que le montrer :

| Fonction | Ce qu'elle rend |
|---|---|
| `moisDeLAnnee(data, company, année, opts)` | les douze mois : leur état, ce qui reste à verser (`verser`), le total de la déclaration (`total`) |
| `moisAOuvrir(data, jour)` | le mois montré d'abord : le dernier fini tant qu'il n'est pas clôturé, sinon celui en cours |
| `leMois(data, company, 'AAAA-MM', opts)` | tout ce que la page dit d'un mois |
| `declarationARecopier(…)` | les rubriques et leurs cases, dans l'ordre du formulaire officiel |
| `numerosManquants(data, du, au)` | les trous dans la suite des factures, série par série |

Ces calculs ouvrent leur propre lot (`enLot`) : appelés d'une fenêtre, hors du dessin de la page, ils ne relisent pas le dossier pour chaque pièce
(3 600 factures : la fenêtre de la déclaration s'ouvrait en 2,3 s, elle s'ouvre en 0,1 s).

**Les règles**

1. **Un seul montant et une seule date en tête.** Dessous, une ligne par impôt ; leur somme est ce montant, au millime (`juste`). Quand le cabinet
   n'a écrit que son total, l'écran montre ce total et rien d'autre.
2. **Les chiffres sont ceux de « À faire », des Échéances et de « TVA à payer »** : `versementDuMois`, `tvaEchue`, `calendrierFiscal`. Deux écrans
   qui montrent la même chose lisent la même fonction.
3. **Un seul bouton vert : l'étape qui suit.** « Préparer la déclaration », puis « Clôturer novembre », puis rien.
4. **Une déclaration due passe avant la clôture.** Clôturé sans être déclaré, un mois reste « en retard » tant que « À faire » le réclame (95 jours).
   Plus ancien, il se dit « clos » : on ne sait pas s'il a été déposé, l'étape le dit (« pas notée déposée ») sans l'alarmer.
5. **Rien ne se dit fait que l'écran ne sache** : la coche d'une étape vient d'une pièce, d'un dépôt noté, d'une clôture.
6. **Ce que le cabinet dépose ne se prépare pas ici** : l'écran dit où il en est, et offre de lui écrire quand il est en retard. Il est en retard sur
   ses mois à lui, jamais sur ceux dont le jour limite tombait avant son mandat.
7. **Clôturer dit d'avance ce qui reste** : les mois clos en même temps, ceux qui ne sont pas encore déclarés, puis les contrôles de `closureChecks`.
   Rien de tout cela ne bloque.
8. **Une seule période pour toute la page** : « Livres » s'ouvre sur le mois que « Le mois » montre, et un mois choisi dans un livre reste au retour.
9. **Ce que la page fait payer se montre au comptable.** Quand l'entreprise déclare elle-même, la phrase « Montre cette page à ton comptable avant de
   déposer » est en bas, et la fenêtre de la déclaration le rappelle. Quand le cabinet dépose, rien de tel.

**La déclaration à recopier.** Les cases suivent le formulaire (retenues, TFP, FOPROLOS, TVA, FODEC, timbre), chacune avec sa base et son taux.
Toucher un chiffre le copie comme le site le veut (`525.073`) et lui laisse une coche : on sait où on en est. SkanFact ne dépose rien et n'ouvre
aucune connexion avec le site des impôts. *À VÉRIFIER avec un comptable : le numéro des lignes.*

**Le paiement.** Une déclaration, un paiement : la TVA et ses voisines font un mouvement de trésorerie contre la dette du mois (4365, `tvaPeriode`),
la part de la paie se note où la Paie la lit (`dm-AAAA-MM`, par le point d'extension `declarations-sociales`, `noterPaiement`). Même jour, même
compte ; « Annuler » défait les deux. Une pénalité de retard se note à part.

## « Échéances » (1.390.462 ; `compta-mois.js`, avec « Le mois »)

*Le dessin a été montré à Skander le 28/12/2026.* La page disait « Marquer déposée » à chaque ligne sans montant, le réglage était en bas, et quatre
retards se notaient un par un.

Le calcul est `pageDesEcheances(data, opts)` (`core-paie.js`) : `{ retards, avant, aVenir, faites, regles }`, **une ligne par déclaration**. `opts` :
`{ company, today, jours, cabinet, debut, creditDepose }`, comme `leMois`. « Ce qui arrive » du mois lit les mêmes lignes.

1. **La plus ancienne en retard d'abord**, avec son montant ; leur somme est celle du bandeau du « Mois ». Le nombre de l'onglet compte la même liste.
2. **Le geste est sur la ligne** : « Préparer » ouvre la fenêtre de recopie sur CE mois ; la CNSS et la déclaration d'employeur s'ouvrent dans la Paie
   (`declarations-sociales`, `preparer(limite)`), sur leur trimestre, leur année. Ce qui n'a pas d'écran à lui (l'acompte, la déclaration annuelle)
   se note « C'est payé », « C'est fait ».
3. **Noter plusieurs déclarations d'un coup** : « Les marquer déposées… », une coche par déclaration, et « Annuler » les remet toutes.
4. **Un mois ou un trimestre pas fini ne se note pas déposé.** Il dit son montant du jour, « pour l'instant », et « Voir » mène là où il se remplit.
5. **Un dépôt noté après la date limite se dit « notée déposée le … »** : la page ne sait pas quel jour il a eu lieu.
6. **Chez un cabinet qui dépose** : ses retards à lui ont leur carte et ne comptent pas dans l'onglet ; un mois dû avant qu'il prenne le dossier
   (`avant`) n'est pas son retard, et ne disparaît pas ; « Je l'ai déposée moi-même » vaut partout (« Le mois », l'onglet Cabinet).
7. **Le réglage s'ouvre dans une fenêtre et n'écrit que ce qui a changé** : un jour jamais touché suit toujours la forme juridique.
8. **Au téléphone, la ligne entière se touche** ; une fenêtre dit d'abord ce qui va se noter quand la ligne n'a pas d'écran à elle.

*À VÉRIFIER avec un comptable* : l'acompte d'une entreprise dont l'impôt de l'an dernier est nul (la ligne dit « seulement si tu as payé de l'impôt
l'an dernier »).

## « Livres » (1.390.463 ; `app-2.js`)

Six livres, un par question : **Ventes | Achats | TVA à payer | Résultat | Écritures | Clôtures** ; avec la Comptabilité complète, Grand livre,
Balance et États financiers. Avant, le journal des ventes venait après quatre taux de TVA à zéro et quatre boutons d'export, le résultat se cachait
au bas de « TVA à payer », et une pièce s'écrivait en lignes détachées dans un tableau de neuf colonnes.

1. **Un livre est SA liste.** Son nom, combien de lignes, la recherche et « Exporter » sur une seule ligne (`teteLivre`) ; les chiffres de la période
   au-dessus, le total en bas du tableau (`totaux`), le reste après.
2. **Les chiffres du haut sont ceux de la période, toujours.** Une recherche ne change que les listes et leur total, et la page le dit.
3. **Rien que des zéros ne s'affiche pas** : un taux de TVA qui ne sert pas, une colonne (FODEC, retenue, timbre, catégorie, crédit) que rien ne
   remplit, le classement d'une seule catégorie, les attestations quand il n'en manque aucune. Dans l'année de la TVA, un mois où il ne s'est rien
   passé a des tirets, et rien ne le colore.
4. **Les colonnes refont le montant** : hors taxes, plus la TVA, plus le timbre et les frais, moins la retenue, font « À payer », ligne par ligne et
   en bas (l'essai les additionne).
5. **Une seule sortie : « Exporter »**, un menu qui dit ce que chaque fichier contient. Le geste qui saisit (« + Opération diverse ») reste en haut.
6. **« TVA à payer » a deux cartes** : le calcul, et ce que la déclaration fait verser en tout (`versementDuMois`, comme « Le mois », où « Voir le
   mois » mène). Le crédit de l'an passé se reporte sous l'année.
7. **« Résultat » se lit de haut en bas**, une ligne par morceau ; leur somme est le résultat, et c'est celui du « Mois ».
8. **Une écriture ne se coupe pas** : une pièce et ses comptes dessous, dans l'ordre des numéros ; la recherche garde des pièces entières, une page
   aussi. Son titre est ce que l'écriture dit : le geste (« Règlement »), la pièce, le tiers, et en petit ce qui suit (la période d'un contrat, la
   référence d'un virement). Une lettre ne se lit que sur la ligne du client ou du fournisseur. « Par compte » et « Par journal » lisent les mêmes lignes ;
   le centralisateur porte sur l'année, et s'exporte même un mois sans écriture.
9. **Au téléphone, une pièce tient en trois lignes** (`data-sans-cartes`, classes `k-*` : le numéro et le montant, le nom et l'état, la date et ses
   montants) ; à la tablette debout, ce qui se replie se dit sous son voisin (`docs/telephone.md`).
10. **« avant de déposer » ne se dit que là où une déclaration se prépare** : « Le mois », « Échéances », « TVA à payer » (`seDepose`,
    `montrer-comptable.js`). Un résultat, un journal ou une clôture se montrent au comptable, ils ne se déposent pas.

## Sur un écran étroit

Sous 1 350 px, les mois font deux rangées de six (« en retard » ne tient plus dans un douzième de la page). Au téléphone, la bande défile, l'année
épinglée à gauche ; « ⋯ » est en haut à droite et le bouton vert au-dessus des onglets du bas. La page y paraît en fondu, sans glisser : un bouton
posé au bas de l'écran suivait le bloc qui glissait, et se voyait en haut un tiers de seconde à chaque arrivée (toutes les pages qui en ont un).
Sous le doigt, tablette comprise, chaque lien et chaque flèche répond sur 44 points. Dans la déclaration, le nom et son montant sont sur
une ligne, la base et le taux dessous.

## Les essais

`tests/moteur/le-mois-1390-460.test.ts` (le calcul, au millime), `tests/web/compta-mois-1390-460.test.ts` (l'écran), `tests/web/atelier-mois.ts` (le
studio et ses douze mois), `tests/web/livres.ts` (`ouvrirOnglet` et `ouvrirLivre`, pour tout essai qui va dans un livre),
`tests/web/livres-1390-463.test.ts` et son atelier `atelier-livres.ts` (une quincaillerie : deux taux, une retenue, des frais, une TVA perdue).
