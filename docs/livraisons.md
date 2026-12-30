# Les commandes livrées en plusieurs fois, et plusieurs bons de livraison en une facture

*30/09/2026, brique 86. Le cadrage fait foi : `docs/cadrage/14-fonctions-et-integrations.md` § 3.2 (les commerces, grossistes et distributeurs, au lancement : « commandes clients livrées
en plusieurs fois, reliquats suivis, plusieurs bons de livraison en une facture »). Ce document dit ce
qui en est fait, décision par décision ; toutes sont prises par délégation, le 30/09/2026.*

## Ce que la v10 faisait

Une commande se transformait en UN bon de livraison, copie de toute la commande. Le grossiste qui livre
ce qu'il a en stock et le reliquat la semaine suivante n'avait aucun moyen de suivre ce qui restait : le
menu de la commande disait « Voir BL-… » dès le premier bon, comme si tout était parti. Et un bon ne se
facturait que seul, en sa propre facture (« Facturer » depuis le bon).

## Ce que fait la brique 86

**B1. Le bon d'une commande reprend ce qui reste à livrer.** « Établir le bon de livraison », puis
« Livrer le reste » (le menu de la commande, son bouton « Transformer ▾ », son panneau) : le bon naît en
brouillon avec, ligne par ligne, ce qui n'est ni livré ni déjà dans un bon en préparation ; on ajuste
les quantités à ce qui part vraiment. Chaque ligne du bon garde le rang de SA ligne de commande
(`ligneCommande`). Rien ne reste : « Rien ne reste à livrer sur BC-… : tout est livré, ou dans un bon en
préparation. »

**B2. Ce qui est livré se compte par UNE fonction** (`suiviCommande`, dans le moteur de la v10) : les
bons **émis ou signés** ont livré ; un bon **en brouillon** est « en préparation » (il ne livre rien,
mais le bon suivant ne reprend pas ce qu'il porte) ; un bon **annulé** ne compte pas. Le statut, le
panneau, le menu et le bon suivant lisent la même fonction : deux écrans, un chiffre. Livré en plus de la
commande : dit (« 5 de plus »), jamais compté comme un reste négatif. Un bon tiré d'une commande avant ce
rattachement (aucune ligne ne porte `ligneCommande`) se lit ligne à ligne, au même rang et à la même
désignation — c'est le cas de l'exemple de cinq ans.

**B3. Le statut d'une commande reçue se déduit de ses bons** : « livrée en partie », puis « livrée »,
comme celui d'une facture se déduit de ses paiements. « Livrée », choisie à la main, reste le geste qui
**clôt** une commande dont le reste ne partira pas (le panneau le dit : « le reste n'est plus proposé »).
La liste des commandes filtre sur le statut qu'elle montre (« Livrée en partie » y est un filtre).

**B4. Le panneau « Livraisons » d'une commande** (dès qu'elle a un bon) : ligne par ligne, commandé,
livré (et ce qui est en préparation), reste ; ses bons, cliquables, avec leur statut et leur date ; et
« Livrer le reste » avec ce qui reste (« Reste à livrer sur 2 lignes : Ciment gris 50 kg (40 sac), … »).
Au téléphone, son tableau défile dans son cadre.

**B5. Plusieurs bons d'un client, une facture.** « Facturer des bons… » en tête de la liste des bons de
livraison (le bouton principal tant qu'un bon attend sa facture), ou « Facturer avec d'autres bons… »
dans le menu d'un bon : les bons émis ou signés d'un client qu'aucune facture ne couvre, cochés ; la
facture naît en brouillon (on la relit avant de l'émettre). Des bons de deux devises ne vont pas sur une
facture : la fenêtre le dit et le bouton attend. **Une même ligne de commande livrée en plusieurs fois se
facture en UNE ligne**, sa quantité totale au même prix : 2,5 t de fer livrées 1,25 + 1,25 à 2 350,750
se factureraient sinon deux fois 2 938,438 — un millime de plus que la commande, chaque ligne s'arrondissant.
La fenêtre annonce le montant de LA facture, calculé sur elle, et dit pourquoi il peut avoir un millime de
moins que la somme des bons. Une ligne changée sur un bon (un autre prix) reste à part.

**B6. La facture nomme ses bons, et le serveur les scelle.** Elle imprime « Bons de livraison :
BL-…, BL-… » (le client rapproche la facture de ses bons signés) ; son historique nomme chacun, cliquable,
et l'historique de chaque bon montre la facture. À l'émission, la liste des bons est **scellée** avec la
facture (`SCELLE`, `serveur/v10/dossier.ts`) : elle s'imprime, et elle décide que le stock ne sort pas une
seconde fois. Une pièce tirée de cette facture (un bon, par « Transformer ») ne reprend pas ses bons, ni
une copie de la facture.

**B7. La facture qui couvre un bon** : celle qui le nomme (plusieurs bons, ou « Facturer » depuis le bon),
sinon une facture de la même vente qui ne vient d'aucun bon (tirée du devis, de la proforma ou de la
commande : elle facture toute la vente). Chaque bon d'une commande livrée en plusieurs fois se facture
donc à part : la facture du premier bon ne couvre pas le second. Une facture d'acompte ne facture pas la
marchandise ; une facture que ses avoirs annulent ne couvre rien. L'index se construit une fois par lot
(une liste de cent bons ne relit pas cent fois toutes les pièces).

**B8. Le stock sort par les bons, jamais une seconde fois par la facture** (la règle de la v10 : une
facture tirée d'un bon ne sort rien ; la facture de plusieurs bons est tirée du premier).

**B-399. « À faire signer » s'imprime sans « BROUILLON »** (1.390.399, Skander en filmant). Un bon de livraison reste au statut
« brouillon » jusqu'à ce qu'il soit signé ou émis, mais numéroté, il est « préparé » : c'est ce papier-là que le client signe. Le
filigrane tient donc au numéro, pas au statut ; un bon sans numéro, une facture ou un devis en brouillon le gardent
(`stampKey`, core-2.js). Preuves V53A et suivantes.

**B-405. La date promise au client** (1.390.405, chantier « la date promise » du plan). Un bon de commande porte, s'il y a lieu,
la livraison promise (`dueDate`, le champ de l'échéance, libre sur une commande). 100 sacs promis le 21/12 et rien de parti le
24 : personne ne le voyait.

- **En retard** : la promesse est passée (le jour même, pas encore) et il reste de quoi livrer. `commandesClientsEnRetard`
  lit `commandesOuvertes`, comme l'encours : « À faire », la tuile « À livrer », ses filtres et la frise disent la même chose.
  Une commande encore en brouillon n'est pas suivie : « Le client a confirmé » la passe « reçue ».
- **Une promesse n'est pas une échéance** : elle ne suit pas la date de la commande, ne passe pas à la facture ni au bon, et une
  commande dupliquée ne promet rien. Avant la date de la commande, elle est refusée, sur sa case.
- Elle s'imprime sur le bon de commande : « Livraison prévue le ». Elle ne bloque rien et rien ne part tout seul au client.
- **Le mois de la commande clôturé**, ses lignes et ses prix sont figés, mais elle se livre et se facture toujours (la commande de
  novembre livrée en décembre n'avait plus de bouton), et sa promesse se change : aucun montant n'en dépend. Le nouveau bon porte
  la date du jour. De même, un bon de livraison d'un mois clôturé se facture.
- **À VÉRIFIER** avec un juriste : la date imprimée sur un bon de commande signé engage-t-elle à des pénalités de retard ?

**B-406. « À livrer » : ce qui peut partir, et les bons d'un coup** (1.390.406, même chantier). 40 sacs au rayon, promis 20 à l'un,
15 à l'autre, 10 au dernier : chaque commande, lue seule, se disait livrable.

- **Un seul partage** (`repartirStock`) : le stock se donne dans l'ordre des dates promises, et ce qui est donné à l'une n'est plus
  proposé à la suivante. Sans date promise : après toutes les autres, la plus ancienne d'abord. Un bon en brouillon garde sa
  marchandise pour sa commande : quelqu'un la prépare peut-être déjà.
- **Quatre groupes** sous la tuile « À livrer » : prêtes à partir (cochées d'office), en partie, en attente de stock, bons préparés
  à émettre. Une ligne libre est toujours prête, mais ne part pas seule quand la marchandise de la commande manque ; un kit se
  donne entier ; un lot périmé ne se promet pas, et se dit.
- **« Préparer les N bons »** fait un bon en brouillon par commande cochée, aux quantités données (`bonDeLaPart`). Rien ne sort du
  stock avant l'émission de chacun ; « Annuler » retire ceux qui n'ont pas de numéro.
- **Plusieurs dépôts** : « Partir de » choisit celui dont on lit le stock, et le bon le garde.
- Un devis accepté sans bon de commande ne s'y trouve pas : rien n'y est promis. Il se livre depuis le devis, comme avant.

**C-407. Le stock vraiment disponible** (1.390.407, chantier « Le stock vraiment disponible » du plan). 40 sacs au rayon, 35 promis à
deux clients : tous les écrans disaient « 40 en stock », et on revendait la marchandise d'un autre.

- **Disponible = au rayon, moins ce qui est promis, moins ce qui est périmé** (`disponibilite`). Promis : ce que chaque commande
  ouverte attend encore, la même mesure qu'« À livrer », et les devis acceptés qui n'ont pas de commande. Un kit promet ses
  composants. Un brouillon, une commande livrée ou annulée ne promettent rien.
- **Une pièce ne se voit pas opposer sa propre commande.** Tirée d'une commande, elle ne voit que ce qu'« À livrer » sert avant
  elle ; une vente au comptoir passe après tout le monde.
- **On prévient, on ne refuse jamais** : sous la ligne, dans la recherche d'un article, en tête de la pièce, dans « Avant d'émettre »
  et au moment d'émettre, avec le même chiffre. Quand le rayon lui-même ne suffit pas, l'avertissement d'avant parle seul.
- **L'alerte de stock se lit sur ce qui reste une fois les clients livrés** (`stockOf().low`, un seul endroit), et la quantité à
  commander couvre ce qui est promis. La rupture et le stock négatif restent sur le stock réel.
- **Ce qui arrive** se lit avec sa date : les commandes parties chez un fournisseur, la plus proche d'abord. La date écrite sur la
  commande est celle qu'on souhaite : l'écran dit « attendu », jamais « arrive le ».
- **Plusieurs dépôts** : la pièce lit le stock du sien, et ne l'entame que si l'ensemble ne suffit plus à ce qui est promis.
- **Chaque rôle lit le même chiffre** : qui voit le stock sans lire les ventes ni les commandes fournisseurs (le magasinier, le
  caissier) reçoit de ces pièces leurs quantités, leurs dates et leurs identifiants, sans client, fournisseur, numéro ni prix. Il
  lit combien est promis, pas à qui.

**D-408. Commander à temps** (1.390.408, suite du même chantier). Un seuil d'alerte ne sait ni à quelle vitesse un article part, ni en
combien de temps son fournisseur livre : à 36 sacs qui partent par deux chaque jour, avec 45 jours pour être livré, il est déjà tard.

- **Le rythme** (`rythmeDeSortie`) : ce qui est sorti pour de bon sur les 90 derniers jours (ventes, bons, matière utilisée, les
  retours en moins), par jour. Ni un inventaire, ni la casse, ni un transfert. Moins de 30 jours d'histoire ou de 3 sorties : rien.
- **Le délai** (`delaiFournisseur`) : du jour de la commande à sa première réception validée, la valeur du milieu des cinq dernières
  commandes. Un gros retard ne la change pas. Moins de trois commandes reçues : rien. Personne ne le tape.
- **« Commande maintenant »** (`commandeATemps`) : ce qui est disponible, avec ce qui est déjà en commande, part avant qu'une livraison
  n'arrive. Il se commande ce qui part pendant une livraison, ou de quoi revenir au stock à atteindre s'il en faut davantage.
- **Une alerte par article.** Ce qui est sous son seuil porte ses jours sur sa ligne ; ce qu'aucun seuil n'annonçait a sa liste, « Vont
  manquer avant la prochaine livraison », et sa ligne dans « À faire ». Le compteur de l'onglet ne compte que les alertes.
- **Le minimum d'un dépôt** (`seuilsDepots`, sur la fiche de l'article, dès deux dépôts) : un magasin qui se vide se voit même si le
  total va bien. L'écran propose d'abord de transférer, sans jamais faire passer le donneur sous son propre minimum ; ce qui manque
  encore se commande.
- **Chaque rôle** : qui voit le stock lit les jours et les dépôts ; le délai du fournisseur, seulement qui lit les achats.

## L'adresse de livraison (1.390.412)

L'adresse de la fiche est celle du siège, et de la facture. Un hôtel a son siège à Tunis et un chantier à La Marsa : jusqu'ici, l'adresse
du chantier se tapait dans les notes de chaque pièce, ou se disait au chauffeur.

- **Sur la fiche du client**, « Autres adresses » : un nom (« Chantier La Marsa »), la rue, la ville, la personne sur place et son
  téléphone (`client.adresses`). Il faut un nom, qui ne sert pas déjà, et au moins la rue ou la ville ; rien ne s'écrit avant « Enregistrer ».
- **Sur la pièce**, l'étiquette « Livrer à » (devis, proforma, commande, bon, facture). Un client à une seule adresse ne voit rien de plus sur
  son devis et sa facture ; une commande et un bon proposent « + Adresse de livraison », qui ajoute l'adresse à la fiche en même temps.
- **La pièce en garde une copie** (`livraisonA`) : la fiche corrigée ne réécrit pas un bon déjà fait. La bulle montre alors les deux :
  « telle qu'écrite sur cette pièce », et celle de la fiche, à choisir. L'adresse suit le devis jusqu'à la facture.
- **Changer le client de la pièce** retire l'adresse de l'ancien, et le dit.
- **Une facture pour plusieurs bons** ne garde l'adresse que si c'est la même sur tous ; sinon, les bons qu'elle cite disent chacun la leur.
- **Imprimée** sous le client, « Adresse de livraison » avec qui appeler ; l'avoir et le contrat ne l'impriment pas. « À livrer » la dit sous le
  client. Émise, la facture la montre dans son résumé, et le serveur la scelle avec le reste.
- **L'espace du client** montre l'adresse de sa pièce ; jamais les autres adresses de sa fiche.

## Les pièces, comme les vidéos les ont montrées (1.390.490)

Les constats P6-1 à P6-18, 33, 69, 71 à 74, 82, 94 et 152 des vidéos, relus à l'écran un par un.

**La commande.** Une commande dont un bon est parti (émis ou signé), ou qu'une facture émise reprend, est **reçue**, même si personne n'a
touché son statut : elle restait « Brouillon » et « À livrer » disait zéro. Une seule fonction le dit (`commandeRecue`, core-2.js) ; l'état
affiché, les commandes ouvertes et les promesses de stock la lisent. « Livrée » ou « annulée », choisi à la main, reste. Le stock se
compare à **ce qui reste à livrer** (`lignesALivrer`) : « 15 en stock, il en manque 5 » s'écrivait sur une commande de 20 dont 12 étaient
partis. Un bon ou une facture déjà partis ne réclament que ce qu'on leur ajoute. La première étape de la frise mène à la pièce d'où l'on vient.

**Le bon signé.** « Le client a signé » demande le jour (`signeLe`, dans le dossier ; il se lit dans l'historique) et propose de joindre la
photo dans le même geste. Un jour à venir se refuse. Changer ensuite un article, une quantité, le client, la date ou le dépôt se demande
avant d'enregistrer, écarts à l'appui (`bonSigneChange`) ; la note et l'ordre des lignes ne changent pas ce que le client a reçu. La pièce
qu'on en tire n'est pas signée.

**Le contrat.** « Jour du mois » et « Prochaine facture » se suivent. Sa durée se lit dans sa clause « Durée » (`termeDuContrat` : « douze
(12) mois », « un an », « two years » ; rien de clair, rien d'inventé), depuis sa signature, sinon depuis sa date. Sans reconduction, la
facturation s'arrête à ce terme ; reconduit d'office, elle continue et un clic l'arrête là.

**La proforma, et ce qui part sans lien.** Elle annonce le timbre que la facture ajoutera. Une pièce sans lien (proforma, bon, contrat) part
sans fichier : la fenêtre d'envoi, par e-mail comme par WhatsApp, enregistre d'abord son PDF, celui de la pièce envoyée.

**L'acompte.** « Le client a accepté ? » dit qu'un acompte se facture d'abord. La facture d'acompte ne reprend pas la note du devis et se
paie à réception, sauf si la fiche du client a son propre délai. Le devis dit ensuite « Accepté · solde à facturer ». Sur un devis en
sections, la déduction a la sienne (« Acompte déjà facturé »), et chaque sous-total dit vrai.

**Rien ne pousse plus la page.** « Brouillon gardé », « Modifications non enregistrées » et « Karim écrit aussi » se lisent au bout de la
ligne du chemin jusqu'à 1 600 points : la page descendait de 52 points sous le curseur.

**Les petites fenêtres.** Un calendrier ou une liste s'y voit en entier, du côté où il tient à l'écran. Un clic commencé dans une fenêtre ne
la ferme plus : choisir une ligne qui dépassait du bord, ou sélectionner un texte jusqu'au dehors, la fermait avec ce qu'on y avait tapé.
La fenêtre d'envoi qui suit une émission ne s'ouvre que sur la facture émise, pas sur la pièce ouverte entre-temps.

Les essais : `tests/moteur/pieces-1390-490.test.ts` (le calcul), `tests/web/pieces-constats-1390-490.test.ts` et
`tests/web/petites-fenetres-1390-490.test.ts` (à la souris), `tests/commun/icones-1390-490.test.ts` (chaque icône demandée existe). 37
preuves, V153D à V154N.

## Ce qui part au serveur

Rien de nouveau : les bons, les commandes et les factures sont les objets du dossier, comme avant ;
trois champs s'y ajoutent, `ligneCommande` sur une ligne de bon, `bonsLivraison` (numéro et identifiant
de chaque bon) sur une facture, et `signeLe` (le jour où le client a signé) sur un bon ou un contrat.

## Les tests

- Le moteur (`tests/v10/livraisons.test.ts`, le code de la v10 chargé tel quel) : le bon qui reprend ce
  qui reste, le brouillon en préparation, le bon annulé, « livrée en partie » puis « livrée », « livrée »
  à la main, le bon d'avant le rattachement, la facture de deux bons égale à la commande au millime
  (7 786,875 HT), les bons de deux clients ou de deux devises refusés, le bon facturé qui ne se propose
  plus, le stock sorti par les bons seuls, la facture de chaque bon, l'acompte, la facture de toute la vente.
- À la souris (`tests/web/livraisons.test.ts`) : la commande livrée en deux fois, le panneau, le menu, le
  filtre, « Facturer des bons… », la facture émise par le serveur au même net (9 267,381), ses bons
  scellés, une copie de la facture qui ne les reprend pas, puis le panneau au téléphone.
- La date promise : le moteur (`tests/moteur/date-promise-1390-405.test.ts`) et les écrans, au bureau et au téléphone
  (`tests/web/date-promise-1390-405.test.ts`) ; preuves V58.
- « À livrer » : le partage du stock (`tests/moteur/a-livrer-1390-406.test.ts`) et la page, au bureau, avec deux dépôts et au
  téléphone (`tests/web/a-livrer-1390-406.test.ts`) ; preuves V59.
- Le stock disponible : le calcul et ce que chaque rôle en reçoit (`tests/moteur/stock-disponible-1390-407.test.ts`), les écrans
  de la gérante et du magasinier, un scan et le téléphone (`tests/web/stock-disponible-1390-407.test.ts`) ; preuves V61.
- Commander à temps : le rythme, le délai, la quantité et les dépôts (`tests/moteur/commander-a-temps-1390-408.test.ts`), les
  alertes, la fiche, le transfert, le magasinier, un scan et le téléphone (`tests/web/commander-a-temps-1390-408.test.ts`) ; preuves V62.
- L'adresse de livraison : la copie, les conversions, l'impression et l'espace du client (`tests/moteur/adresse-livraison-1390-412.test.ts`),
  le scellé (`tests/v10/adresse-livraison-1390-412.test.ts`), la fiche, la pièce, « À livrer », la lecture seule et le téléphone
  (`tests/web/adresse-livraison-1390-412.test.ts`) ; preuves V66.
- Le scellé (`tests/v10/dossier.test.ts`) : une facture émise ne change plus ses bons.
- 27 preuves (`tests/preuves.sh`, brique 86) : chaque défaut remis fait tomber son test.

## Reste connu

- L'adresse de livraison ne part pas dans le fichier TEIF. **À VÉRIFIER** : la TTN l'attend-elle quand elle n'est pas celle du client ? Les
  commandes de la boutique en ligne ne la remplissent pas encore, et un import de clients ne lit que l'adresse principale.
- Commander à temps ne connaît ni les saisons ni une promotion : trois mois calmes avant l'été annoncent trop de jours. Un achat saisi
  sans bon de commande ne mesure aucun délai.
- La caisse et la vente d'un kit montrent encore le stock du rayon : le ticket sert le client qui est là. Un article sans seuil
  d'alerte ni stock à atteindre ne se recommande pas, même promis au-delà du rayon : sa fiche et la page Stock le disent.
- « Livrer le reste », sur la page d'une commande, compte ce que les bons ont livré ; « À livrer » retire aussi ce qui a été
  facturé sans bon. Une commande facturée en partie sans bon peut donc dire deux restes différents.
- Un bon qui livre plus que commandé se dit sur le panneau de la commande, mais rien n'avertit AVANT de
  l'enregistrer.
- La facture de plusieurs bons ne dit pas, ligne par ligne, de quel bon vient chaque quantité (la liste
  des bons est en tête). **À VÉRIFIER** avec un comptable : est-ce attendu sur une facture tunisienne ?
- Le fichier TEIF ne porte pas les numéros des bons. **À VÉRIFIER** : la TTN les attend-elle ?
- Côté achats, les commandes fournisseurs et les réceptions (même partielles) : une brique suivante.
