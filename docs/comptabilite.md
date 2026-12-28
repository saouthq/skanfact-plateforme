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

**Ce que la page ne fait pas encore** : marquer plusieurs retards d'un coup et dire d'un mois d'avant le mandat qu'il n'est pas en retard (lot
« Échéances »), refaire les tableaux des livres (lot « Livres »).

## Sur un écran étroit

Sous 1 350 px, les mois font deux rangées de six (« en retard » ne tient plus dans un douzième de la page). Au téléphone, la bande défile, l'année
épinglée à gauche ; « ⋯ » est en haut à droite et le bouton vert au-dessus des onglets du bas. La page y paraît en fondu, sans glisser : un bouton
posé au bas de l'écran suivait le bloc qui glissait, et se voyait en haut un tiers de seconde à chaque arrivée (toutes les pages qui en ont un).
Sous le doigt, tablette comprise, chaque lien et chaque flèche répond sur 44 points. Dans la déclaration, le nom et son montant sont sur
une ligne, la base et le taux dessous.

## Les essais

`tests/moteur/le-mois-1390-460.test.ts` (le calcul, au millime), `tests/web/compta-mois-1390-460.test.ts` (l'écran), `tests/web/atelier-mois.ts` (le
studio et ses douze mois), `tests/web/livres.ts` (`ouvrirOnglet` et `ouvrirLivre`, pour tout essai qui va dans un livre).
