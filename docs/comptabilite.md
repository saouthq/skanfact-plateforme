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

## Le résultat d'un exercice fini (1.390.470, constat 156)

« Résultat » écrit que, sur un exercice terminé, son chiffre est celui des écritures, au millime. Il ne l'était pas quand une marchandise suivie
et sa facture tombaient de part et d'autre du 31 décembre : reçue en décembre et facturée en janvier, elle comptait dans le stock sans sa charge.

- **Reçue, pas encore facturée** : la pièce `FNP-<année>` au 31 décembre, 607 au débit, 408 « Fournisseurs, factures non parvenues » au crédit, une
  ligne par fournisseur, au prix de la réception ; la même à l'envers le 1er janvier. La Norme comptable générale le dit du compte 408 : crédité à la
  clôture, en inventaire intermittent, par le débit des comptes d'achats, puis contre-passé à l'ouverture. Le Cabinet le faisait déjà depuis l'état
  du stock de son client (1.320.0). Hors taxes des deux côtés : la norme cite aussi la TVA au 4368, **À VÉRIFIER** (elle ne change pas le résultat).
- **Facturée, pas encore reçue** : elle est à l'entreprise, elle entre dans le stock du bilan (37 / 603) ; le libellé de l'écriture d'inventaire
  donne ce qui est en rayon et ce qui est en route. L'état du stock envoyé au cabinet la porte aussi, une ligne par facture (`etatDuStock`,
  `enRoute`) : l'entreprise et son comptable partent du même total. Qui achète « départ » ou « arrivée » n'est pas demandé : **À VÉRIFIER**.
  (1.390.508) Elle y compte avec les frais d'approche déjà facturés ce jour-là (le fret, le transit) : c'est son coût d'acquisition. Ils passaient en charge jusqu'à
  l'arrivée : un conteneur en mer au 31 décembre alourdissait l'année de son transport, et allégeait la suivante d'autant. **À VÉRIFIER.**
- **Le millime d'une devise** : converti montant par montant, un achat en euros ne refait pas toujours son total, et l'écriture met le millime sur sa
  plus grosse ligne. Le résultat le compte aussi (`millimeDeConversion`), avec ce que laisse un coût d'article arrêté au millime : une ligne
  « Arrondis », quand il y en a. Ce reste se lisait « Marchandises sans article suivi ».
- **Avant le 31 décembre**, la page « États financiers » nomme jusqu'à trois écritures qui attendent (la dotation, la variation du stock, les
  factures non parvenues), refait le calcul, et mène à « Résultat ».
- Un article **non suivi** reçu sans sa facture ne compte ni d'un côté ni de l'autre : rien ne le garde en stock.

`C.inventaireComptable` rend les trois montants, `C.journalEntries` les écrit, `C.simpleResult` les a toujours comptés. Deux essais comparent les deux
résultats, « Marges » et l'état du stock sur des années tirées au hasard, au millime (`tests/moteur/factures-non-parvenues-1390-470.test.ts`, et le filet
des importations de `tests/moteur/frais-reception-1390-401.test.ts`, qui tolérait jusque-là l'écart).

## « Envoyer décembre » : le lien du mois (1.390.470, constats 157 et 158)

La carte est la même que dans Réglages › Comptable (`web/public/plateforme/lien-du-mois-carte.js`), avec sa propre feuille de style
(`lien-du-mois-carte.css`) : ouverte d'ici, elle n'en avait aucune, et les mots de sa liste se collaient.

- **Les papiers des achats partent dans le lien**, après les factures et les tableaux. Ils sont déjà au serveur : l'écran les **nomme**, rien ne se
  renvoie, et le lien n'en garde pas de copie (base `0311`). Un papier retiré le jour même quitte aussi le lien.
- **L'achat sans papier se compte avant d'envoyer** (« 3 achats n'ont pas leur facture jointe : elles n'y seront pas. »).
- **Soixante mégaoctets en tout** : ce qui n'y tient pas reste dehors, et la fenêtre dit combien, et où le trouver (« Les pièces du mois »).
- Le comptable lit trois groupes : les factures et les avoirs, les papiers des achats, les tableaux et les écritures.

## Un prêt d'avant SkanFact (1.390.480, constat 57)

« Échéance d'emprunt » (Écritures › + Opération diverse) rembourse un prêt. Pris avant SkanFact, les livres ne le connaissaient pas : chaque échéance
creusait un emprunt **négatif**, sous « Ce que l'entreprise doit », et rien ne disait pourquoi.

- **Le bilan le dit, avec le geste qui le corrige** (`#et-pret`, au-dessus des états) : « Dire ce qu'il en reste ». Chez un cabinet qui tient les comptes,
  il n'y a que l'explication : ces livres ne s'écrivent plus d'ici.
- **La fenêtre « Ce qu'il te restait à rembourser »** demande un montant et une date, ceux du tableau de la banque ; elle montre pendant la frappe ce qui reste
  aujourd'hui, et ne s'enregistre pas pour moins que ce qui est déjà remboursé. Un montant noté se retire (« Annuler »).
- Elle s'ouvre aussi depuis la reprise du bilan (« Un prêt que tu rembourses »), et depuis le message qui suit la première échéance.
- **L'écriture** (`C.reprendreUnPret`) : report à nouveau (12) au débit, emprunt (16) au crédit, à la date dite. Le prêt a payé quelque chose (une machine, un
  local) qui se saisit à part, dans Immobilisations : jusque-là, le report à nouveau est négatif, et la fenêtre le dit. La contrepartie est **À VÉRIFIER**.
- Seule la part de **capital** diminue la dette ; les intérêts sont une charge (`C.pretSansDepart` ne compte que le 16).

Tests : `tests/moteur/pret-avant-1390-480.test.ts`, `tests/web/pret-avant-1390-480.test.ts`.

## Rouvrir une période (1.390.481, constat 65)

La fenêtre demandait une date « exclue » : qui écrivait 01/12 pour rouvrir décembre laissait le 1er décembre fermé. On choisit maintenant un **mois**, le dernier clôturé d'abord
(`C.closedMonths`), ou « Tous ». Un mois ne se rouvre pas au milieu des autres : la phrase nomme ceux qui se rouvrent avec lui et dit ce qui reste clôturé. Le motif, la trace
et le mot au cabinet ne changent pas.

## Une traite n'est encaissée qu'à son échéance, et les petits constats des livres (1.390.491)

Constats 37, 55, 56, 59, 62 et 58 de la session des vidéos.

- **Une traite, un chèque à échéance** (constats 55 et 56). Reçue le 10/11 et payable le 31/12, une traite comptait dans « Encaissé » dès sa saisie, et la balance du compte 411
  ne disait pas comme le lettrage. L'écran suit maintenant la règle que le serveur tient depuis la 1.361.0 : une écriture à la réception (413 au débit, 411 au crédit), une autre
  le jour où la banque paie (532 au débit, 413 au crédit) ; pour un fournisseur, 403. Avant ce jour, l'effet est « à venir » : dans Livres › Ventes et Achats, dans Trésorerie ›
  Mouvements (en gris, avec son jour, hors des totaux) et dans les Statistiques. Le tiers, lui, ne doit plus rien dès la réception. Une seule règle : `recuAvantEcheance`
  et `effetAVenir` (`core-1.js`). Un avoir remboursé et un effet rejeté ne suivent pas ce chemin. Le compte 413 et le moment de la retenue : À VÉRIFIER.
- **Une déclaration déposée le reste** (constat 37) : elle se reconnaissait à son jour limite. Changer ce jour (« le 25 » devient « le 28 ») la remettait « à faire ». Elle se
  reconnaît à sa règle et à son mois (`cleDuDepot`).
- **Une écriture ouvre ce dont elle vient** (constat 59) : la facture, l'achat, et désormais le mouvement de trésorerie. Le trombone fait partie du lien ; à côté, il ne répondait
  pas. La même règle dans « Écritures » et dans le grand livre (`lienEcriture`).
- **Les états financiers s'alignent** (constat 62) : le numéro, le nom et le montant tombent au même endroit d'un tableau à l'autre.
- **Un versement daté d'avant le solde de départ du compte** (constat 58) se dit avant d'enregistrer, dans les fenêtres de la paie aussi : une avance, un salaire, une déclaration
  payée. Il partait sans un mot en « Report à nouveau » (`brancherAvantDepart`).

Tests : `tests/moteur/effets-1390-491.test.ts`, `tests/moteur/constats-1390-491.test.ts`, `tests/web/livres-constats-1390-491.test.ts`.

## Sur un écran étroit

Sous 1 350 px, les mois font deux rangées de six (« en retard » ne tient plus dans un douzième de la page). Au téléphone, la bande défile, l'année
épinglée à gauche ; « ⋯ » est en haut à droite et le bouton vert au-dessus des onglets du bas. La page y paraît en fondu, sans glisser : un bouton
posé au bas de l'écran suivait le bloc qui glissait, et se voyait en haut un tiers de seconde à chaque arrivée (toutes les pages qui en ont un).
Sous le doigt, tablette comprise, chaque lien et chaque flèche répond sur 44 points. Dans la déclaration, le nom et son montant sont sur
une ligne, la base et le taux dessous.

## Les essais

`tests/moteur/le-mois-1390-460.test.ts` (le calcul, au millime), `tests/web/compta-mois-1390-460.test.ts` (l'écran), `tests/web/atelier-mois.ts` (le
studio et ses douze mois), `tests/web/livres.ts` (`ouvrirOnglet` et `ouvrirLivre`, pour tout essai qui va dans un livre),
`tests/web/livres-1390-463.test.ts` et son atelier `atelier-livres.ts` (une quincaillerie : deux taux, une retenue, des frais, une TVA perdue),
`tests/web/constats-1390-470.test.ts` (le même résultat sur trois pages, les échéances de la Trésorerie), `tests/web/lien-du-mois-1390-320.test.ts` et
`tests/socle/lien-du-mois-1390-320.test.ts` (ce que le lien porte, et ce qu'il refuse).
