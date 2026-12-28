# Les immobilisations : ce que l'entreprise garde plusieurs années

Une machine, un véhicule, un ordinateur : ça ne se déduit pas d'un coup, mais une part chaque année. Le calcul vit dans le moteur
(`C.assetSchedule`, `C.assetTotals`, `C.disposalResult`, `C.immosHorsTableau`, dans `modules/socle/moteur/core-2.js`) ; la page et la fiche
d'un bien dans `modules/socle/ecrans/entreprise/immos.js` et `modules/socle/styles/immos.css`, chargés à la première ouverture. Chez qui lit
la Comptabilité, la page est un de ses onglets ; sinon elle a son nom à elle. Le registre du comptable, au Cabinet, est un autre écran
(`#im-neuf`, `#im-plan` : `modules/socle/ecrans/cabinet`).

## Une page qui se lit d'une traite (1.390.467)

La page avait trois onglets. Le premier était un tableau de neuf colonnes dans la langue du comptable (« Cumul au 01/01 », « VNC ») ; ce qui
demandait un geste attendait au deuxième ; au téléphone, les trois faisaient sept écrans, et le bouton qui crée la fiche d'un bien sortait à droite.
Elle se lit maintenant de haut en bas :

1. **« À enregistrer »** : les achats marqués « immobilisation » qui n'ont pas de fiche. Quoi, acheté quand et à qui, combien, et
   « Créer sa fiche… » (le premier en vert). Dessous, ce que ces achats font au bilan (compte 22) sans aucun amortissement. Rien n'attend :
   la carte n'existe pas.
2. **Les quatre chiffres** de l'année choisie, chacun dans les mots de tous les jours, et celui du comptable en petit : « Acheté » (valeur
   d'acquisition), « Déjà déduit » (amortissements cumulés), « Vaut encore » (valeur nette comptable), « Déduit en 2026 » (dotation).
3. **« Tes biens »** : un bien par ligne, son nom, une barre qui dit la part déjà déduite et jusqu'à quand, ce qu'il a coûté, ce qui s'en
   déduit cette année, ce qu'il vaut encore. Les colonnes se trient ; au-delà de huit biens, une recherche lit le nom, la famille et le
   fournisseur.
4. **« Sortis en 2026 »** : vendus, mis au rebut ou volés. Le prix obtenu devant ce que le bien valait encore, la plus ou moins-value, et
   « Facturer… » tant que la vente n'a pas sa facture.
5. En bas, ce qu'il reste à dire de l'année : un bien au bilan sans être en service, un autre en service avant sa facture, et ce que le
   résultat compte aujourd'hui.

**« Tableau complet »** remplace la liste par le tableau des amortissements que le comptable demande à chaque clôture : les mêmes neuf
colonnes qu'avant, les biens sortis dans l'année compris, chacun disant ce qui n'entre pas dans un total. « Exporter en CSV » donne ce
tableau-là. La vue choisie se garde quand on revient d'une fiche.

**Un total est la somme de ce qu'on lit au-dessus.** Le pied de « Tes biens » n'additionne que les biens gardés ; la carte « Déduit » y ajoute
la part de l'année des biens sortis, et le dit (« biens sortis compris »).

**On arrive devant ce qu'on est venu voir.** « Voir les lignes » de l'accueil mène à « À enregistrer » ; la recherche (Ctrl K) mène aussi aux
biens sortis (« vendre un véhicule ») et au tableau du comptable. `immoState.tab` porte cette idée le temps d'ouvrir la page.

**Un geste qu'on ne peut pas faire ne se propose pas.** Qui ne fait que lire n'a ni « Nouveau bien », ni « Créer sa fiche… », ni
« Modifier ». Quand l'offre laisse le plan au comptable, « À enregistrer » le dit et n'offre rien de vert.

**La fiche d'un bien** garde sa place et ses gestes ; ses chiffres ont les deux noms.

**Au téléphone** : un chiffre par ligne, un bien par ligne (son nom, ce qu'il vaut encore, sa barre), les boutons sur toute la largeur, et le
plan d'un bien une année par ligne. Le tableau complet et l'export, faits pour un grand écran, n'y sont pas proposés : la page quitte la
liste des pages « pensées pour un ordinateur ».

Tests : `tests/web/immos-1390-467.test.ts` (6), et ceux d'avant, qui lisent les mêmes chiffres au même endroit
(`immos-1314`, `immos-da`, `pagination-entreprise-1352`, `relecture-1390-390`) ; preuves V118A à V118Y.

## Reste connu

- Les durées proposées par famille, la règle de prorata (360 jours) et le traitement d'une plus-value : À VÉRIFIER avec un comptable, comme
  la page le dit.
- Un bien vendu moins de cinq ans après son achat : la TVA à reverser se rappelle, elle ne se calcule pas.
