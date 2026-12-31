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

## Reprendre ses biens depuis un tableau (1.390.515)

Une entreprise qui commence SkanFact a déjà ses machines, ses véhicules, ses ordinateurs. Chacun se saisissait à la main, et redisait depuis quand SkanFact le tient. Son comptable
en a pourtant la liste : le tableau des amortissements de la dernière clôture. « Reprendre mes biens » le lit d'un coup.

**Où elle s'ouvre** : « Importer… » en haut de la page, le second bouton de la page vide, « Reprendre la liste… » dans « Reprendre ton bilan d'ouverture », la recherche (Ctrl K)
et « Guide-moi ». On colle le tableau, ou on ouvre un fichier Excel ou CSV ; un modèle à remplir existe (« Modèle immobilisations »). Rien ne part : tout se lit sur le poste.

| Dans le tableau | Ce qu'elle en fait |
|---|---|
| des titres sur deux rangées (« Amortissements » au-dessus de « Antérieurs ») | ils se lisent ensemble |
| « Mise en service », sinon « Date d'achat » | le jour où l'amortissement part ; un mois ou une année seuls partent de leur premier jour, et la fenêtre le dit |
| « Durée » (« 5 ans », « 60 mois ») ou « Taux » (« 15 % ») | la durée du bien ; un taux en donne une, 15 % font 6,67 ans |
| ni l'une ni l'autre | la durée habituelle de sa famille, et la fenêtre compte ces biens |
| la famille : sa colonne, son compte (2283, 224), le titre qui range les lignes, un mot du nom | une des neuf familles ; sinon elle se demande, une seule fois par texte |
| « Déjà amorti », ou « Valeur nette » | ça ne se recopie pas : ça se compare |
| une ligne « Total » | elle n'entre pas ; elle sert à vérifier ce qui a été lu |
| un terrain, un fonds de commerce, sans durée | refusé : il ne s'use pas, il reste au bilan d'ouverture (À VÉRIFIER avec un comptable) |
| une date de sortie | laissé de côté, en le disant |
| un prix en euros | refusé : il se reprend converti |

**Une question pour tous.** « Depuis quand SkanFact tient tes livres » se pose une fois : ce qui a été amorti avant ce jour entre avec chaque bien, au crédit de ses
amortissements, contre le report à nouveau ; seul ce qui suit devient une charge. Dans un mois clôturé, le bien entre au premier jour ouvert, comme un bien saisi à la main.

**Deux chemins, un chiffre.** La fenêtre met côte à côte ce que le tableau dit déjà amorti et ce que SkanFact calcule au même jour (écrit dans un titre, ou au-dessus du tableau ; sinon
la fin d'année qui colle le mieux). Plus d'un demi pour cent d'écart sur un bien : il est nommé, avec les deux montants. SkanFact garde son calcul, de jour en jour.

**Rien n'entre deux fois.** Trois ordinateurs pareils sur trois lignes sont trois ordinateurs ; un seul au dossier n'en écarte qu'un. Un bien du même prix et du même jour, ou du même
nom et du même prix, se demande (« C'est un autre bien »). Un achat fait dans SkanFact qui attend sa fiche la reçoit : sans ce lien, le bien compterait deux fois au bilan. La
même règle vaut maintenant dans la liste que le Cabinet colle : deux lignes identiques y sont deux biens.

**Une durée juste.** Un taux de 15 % ne tombe pas sur un nombre rond d'années. La durée reste écrite avec deux décimales (6,67), et le plan la relit comme le taux dont elle vient
(`dureeExacte`) : l'annuité est bien 15 % de la valeur, et le plan finit au bon jour (`finDuPlan`).

« Annuler » retire tout, et « Revenir sur un import » (`docs/revenir-sur-un-import.md`) connaît ces biens.

**Où c'est écrit** : `modules/socle/ecrans/entreprise/biens-tableau.js` (`window.SkanBiens`), chargé au premier geste : le calcul en haut (`plan`, `reprendre`, `defaire`), la
fenêtre en bas ; `dureeExacte`, `finDuPlan`, `dureeLue`, `anneesDuTaux` dans `compta-1.js`, `familleDuBien`, `montantImport`, `jourImport` dans `core-2.js`. Tests :
`tests/moteur/biens-tableau-1390-515.test.ts` (21), `tests/web/biens-tableau-1390-515.test.ts` (6) ; preuves V201B à V203H, V203M à V203O.

## Les durées proposées et le décret (1.390.516)

Une machine se proposait sur cinq ans, soit 20 % par an. Le décret n° 2008-492 du 25 février 2008 (article premier ;
[texte](https://www.jurisitetunisie.com/tunisie/codes/cirppis/08-0492.htm), [note commune n° 22/2008](https://jibaya.tn/wp-content/uploads/2024/02/Note-commune-n-22-5.pdf)) fixe
des taux **maximum** : plus vite, la part en trop ne se déduit pas. Plus lentement est permis. Aucune durée proposée ne dépasse plus ces taux (un essai le tient) :

| Famille | Proposé | Le plus vite que l'impôt accepte |
|---|---|---|
| Matériel informatique, logiciels et licences | 3 ans | 33,33 % |
| Matériel de bureau | 5 ans | 20 % |
| Mobilier | 10 ans | 20 % |
| Outillage et matériel technique | 6,67 ans (avant : 5) | 15 % ; 20 % pour un engin de chantier, un tracteur, une cuisine d'hôtel ou de restaurant |
| Matériel de transport | 5 ans | 20 % |
| Agencements et installations | 10 ans | le décret ne les nomme pas : rien ne s'en dit |
| Constructions | 20 ans | 5 % ; 10 % pour une construction légère |
| Autre immobilisation | 6,67 ans (avant : 5) | 15 % ; 20 % pour un brevet ou une marque |

La fiche d'un bien dit son taux par an sous son plan, et prévient quand la durée tapée va plus vite (`motTropVite`, `compta-1.js`) : dans l'entreprise, « la part en trop ne se déduit
pas » ; au Cabinet, « l'excédent se réintègre au résultat fiscal ». Rien n'est refusé : une usine autorisée à tourner à deux ou trois équipes va 1,5 ou 2 fois plus vite (article 2), et
le comptable décide. Les biens déjà enregistrés gardent leur durée.

Une durée à virgule se tape et se relit partout, au registre du Cabinet compris, qui la refusait. Tests : `tests/moteur/durees-decret-1390-516.test.ts`,
`tests/web/durees-decret-1390-516.test.ts` ; preuves V203P à V204H.

## Reste connu

- La règle de prorata (360 jours) et le traitement d'une plus-value : À VÉRIFIER avec un comptable, comme la page le dit.
- Un bien de faible valeur (200 DT au décret de 2008, À VÉRIFIER) peut s'amortir en entier la première année : SkanFact ne le propose pas. Un bien en leasing a ses durées à lui
  (sept, quatre et trois ans au moins, article 3).
- Un bien vendu moins de cinq ans après son achat : la TVA à reverser se rappelle, elle ne se calcule pas.
- La reprise d'un tableau lit la première feuille d'un classeur, et une ligne par bien : une colonne de quantité n'y compte pas.
- Le cumul écrit par le comptable ne remplace pas celui de SkanFact : un écart se montre, il ne s'enregistre pas.
