# Le téléphone et la tablette du comptoir

La mise en page du téléphone vit dans `web/public/plateforme/telephone.css` et `telephone.js` (briques 105 à 110 : la
barre du haut et son « Menu », la taille du doigt, les lignes d'une pièce, le Cabinet) ; celle de la caisse dans
`web/public/plateforme/caisse.css`. Elles ne changent rien au-delà de 760 points, sauf la taille du doigt sur un écran
tactile (`pointer: coarse`). Ce que l'écran doit porter pour elles passe par les adaptations de la v10
(`web/v10/telephone.txt`, `petit-ecran.txt`, `telephone-commercant.txt`).

## Le dessin validé le 23/12/2026

Skander a vu trois écrans dessinés à côté des vrais, mêmes chiffres, même taille : « Oui pour ce dessin »
(`docs/maquettes/telephone.html`). Il fait foi pour ces trois écrans, au téléphone seulement (760 points et moins).

- **Factures.** L'en-tête tient sur le titre : « Guide-moi » en dessin, « ⋯ » (« Exporter… », « Nouvel avoir »). La recherche est
  derrière la loupe, sur la rangée des vues ; la refermer rend la liste entière. « À encaisser · 5 factures » est une phrase et son
  montant. Puis une pièce par ligne de 61 points, sous son mois : le client, le numéro court et l'objet, le montant (ce qui reste
  dû quand elle est payée en partie), où ça en est (« 8 jours de retard », « dans 19 jours », « payée », « à émettre »), et son menu
  ⋮. Dans une recherche ou un autre tri, le numéro s'écrit en entier. Le tri est dans « Filtres ». Un brouillon en double ou à redater
  le dit à la place de son objet. Les autres listes (devis, clients, achats, fournisseurs) gardent leurs cartes.
  Au plus petit téléphone (320 points), « À encaisser · 5 factures » reste sur une ligne ; quand la place manque, c'est la phrase qui se coupe,
  jamais le montant (1.390.436).
- **L'Accueil.** « Guide-moi » en dessin à côté du bonjour ; les lignes « À faire » ; puis les mêmes trois chiffres (on te doit, tu dois,
  facturé), l'un sous l'autre dans une carte : le nom, sa phrase dessous, le chiffre et sa devise à droite. Aucun chiffre nouveau.
- **Nouvelle facture** (et tout brouillon de facture ou d'avoir, rouvert compris). « ‹ », le titre et la pastille sur une ligne ; les mêmes
  gestes en haut (Guide-moi, annuler, Aperçu, PDF, ⋯) ; les mêmes champs, dans le même ordre ; au bas, toujours là, le montant,
  « Garder » et « Émettre » côte à côte. Pendant qu'on tape, le pied s'efface, comme avant. Un montant qui prend toute la place pousse
  « Émettre » sous lui, à pleine largeur. Une oreille entend toujours « Garder le brouillon » et « Émettre la facture ». Les devis, les
  achats et les pièces émises gardent leur pied.

## Le lot téléphone (06/10/2026)

Le parcours d'un commerçant tunisien, au téléphone (390 × 844, au doigt), sur le serveur d'essai, avec un compte
fictif : entrer, l'accueil, un client, un devis puis son envoi par WhatsApp, une facture émise et réglée, la photo
d'une facture d'achat (lue, fournisseur créé, achat enregistré), les listes, les relances ; puis la caisse sur la
tablette du comptoir (1 180 × 820) et sur un écran tactile de 1 024 × 768 (vendre, rendre la monnaie, le Z). Ce qui
gênait, et ce qui a changé :

| Vu | Changé |
|---|---|
| Les listes (factures, clients, devis, documents récents) : statut, montant et reste dû coupés à droite ; il fallait deviner qu'on fait glisser le tableau ; un client sur un mot par ligne | Au téléphone, une liste d'au moins quatre colonnes devient des **cartes** : ce qui nomme la ligne en haut, puis chaque case sous le titre de sa colonne, sur deux colonnes ; « Actions » en haut à droite ; les titres qui trient restent, en pastilles sur une rangée qui défile. `telephone.js` n'écrit que des attributs (`data-cartes`, `data-label`, `data-tel`) et les réécrit quand la liste se redessine ; les mêmes cases, les mêmes gestes |
| Une fenêtre longue (nouveau client, nouveau fournisseur, ce que SkanFact a lu) : « Enregistrer » au bout, à 1 161 points sur un écran de 844 | Ses boutons restent au bas de l'écran pendant qu'on la parcourt ; ils se partagent la rangée, « * obligatoire » passe au-dessus |
| « Plus ▾ » sortait de l'écran par la gauche quand son bouton était à gauche | Au téléphone, il s'ouvre au bas de l'écran, sur toute sa largeur (comme « Facturer ▾ », « Transformer ▾ ») |
| La barre d'une page : des boutons seuls au bord d'une rangée ; l'étape suivante au milieu | Chaque rangée se remplit ; le bouton principal (l'étape suivante) passe en tête, sur toute la largeur |
| WhatsApp caché dans « Plus ▾ », Email au premier plan | Au téléphone, « WhatsApp » se montre à côté d'« Email », et envoie de la même façon ; à l'ordinateur, rien ne change |
| Des bulles « i » seules sur leur ligne (barre d'un achat, sous les filtres) ; celle de « Lire une photo… » visible quand le bouton est caché | Une bulle part avec son bouton ou sa case ; celle d'un bouton caché se cache avec lui (partout) |
| Les lignes d'un achat et d'une photo relue : prix, TVA et total cachés à droite | Un achat : chaque ligne se touche et s'écrit dans sa feuille depuis 1.390.430 (plus bas). Une photo relue : elles se rangent comme les lignes d'une pièce : la désignation sur toute la largeur, les chiffres dessous |
| Le bandeau d'une pièce émise prenait la moitié de l'écran | Au téléphone : la phrase, sa bulle (qui dit le pourquoi) et « Corriger par un avoir… » |
| À la première émission, « Je facturais déjà : continuer ma numérotation » sortait de la fenêtre | Un bouton d'une fenêtre passe à la ligne |
| « les 1 dernières pièces sur 1 » (accueil) | « ta seule pièce », « tes 4 pièces », « la dernière pièce sur 12 » |
| « Ctrl K » dans la recherche du menu, au téléphone | Un raccourci de clavier ne se montre pas au doigt |
| « glisse-le ensuite dans la conversation » (le PDF d'un devis, par WhatsApp) | « joins-le ensuite à la conversation » : un geste du téléphone comme de l'ordinateur |
| Caisse à 1 180 points : la pastille « Ouverte par … · fond 53,400 D » tranchée | Entre 1 101 et 1 340 points : « Ouverte · fond … » (qui et quand dans sa bulle), « ‹ Vente », le nom de l'entreprise se tait ; s'il manque encore de place, « … » |
| Comptage du tiroir à 1 180 : « billets » / « pièces » tranchés par la case du nombre | Une colonne trop étroite ne dit pas le mot (la forme de la coupure et le titre le disent) |
| Comptage à 1 024 × 768 : la phrase sous le pavé passait sous « Fermer la caisse et faire le Z » | Sur un écran de 820 points de haut ou moins, le panneau se resserre et tient |

Vu et juste : la lecture de la photo (total recompté), le fournisseur créé depuis la lecture, l'achat enregistré, le
devis, le règlement, la virgule tapée (`virgule.js`), la caisse (vente, monnaie rendue, Z juste).

**Pas dans ce lot** : un devis envoyé par WhatsApp dit « Veuillez trouver ci-joint » sans rien de joint ni de lien,
parce que le devis n'est pas encore dans l'espace client (le lot suivant : « le devis par son lien »). Le bouton
« PDF » ouvre l'impression du navigateur ; un PDF fait par le serveur, à partager depuis le téléphone, reste à faire.
**À VÉRIFIER** sur de vrais téléphones (Android, iPhone) : l'impression en PDF depuis le bouton « PDF », et la feuille
« Plus ▾ » sous le clavier ouvert.

**Tests** : `tests/web/telephone-commercant.test.ts` (au doigt : les listes en cartes et à l'ordinateur en tableau ;
la fenêtre longue et « Plus ▾ » ; une pièce : l'étape suivante, WhatsApp, les bulles, le bandeau ; les lignes d'un
achat et d'une photo relue ; la première émission, « Ctrl K », « ta seule pièce » ; la caisse à 1 180 × 820 et
1 024 × 768). `tests/web/livraisons.test.ts` (le panneau des livraisons en cartes), `tests/web/envois.test.ts`
(« joins-le »). L'instrument de rendu (`tests/web/rendu.test.ts`, `cabinet-telephone.test.ts`) passe toutes les pages
du quotidien avec les cartes. 24 preuves nouvelles, 4 reciblées (`tests/preuves.sh`, section « Le lot téléphone »).

## Un chiffre trop long pour sa carte (13/10/2026)

Au téléphone, les cartes de chiffres d'une page (`.stats`) vont deux par rangée, et une carte coupe ce qui la dépasse.
Le prix de vente d'un stock dépassait de la sienne, et elle le coupait : sept chiffres (« 2 500,000 DT ») avec une
police plus large que celles de GitHub (Inter, sur le poste d'essai), huit (« 12 500,000 DT ») avec toutes. Un montant
se lit d'un bloc, il ne passe pas à la ligne : `telephone.js` le **resserre d'un cran**, puis d'un second s'il le faut
(`data-tel-serre`, 18 puis 15 points) ; un chiffre qui tient garde la taille de la v10. C'est la carte qui se mesure,
comme le fait l'instrument : le chiffre, case de sa grille, s'élargit avec lui et ne déborde jamais de lui-même. Le
test (`tests/web/rendu.test.ts`) porte désormais ce stock de huit chiffres : à 25 dinars le sac, le montant tenait sur
GitHub, et le défaut ne s'y voyait pas.

## « Tes premiers pas » du Cabinet (13/10/2026)

Depuis le 09/10/2026, l'entreprise a le panneau de la plateforme (`.pp2`), avec sa mise en page du téléphone dans
`premiers-pas.css` ; la règle de `telephone.css` (les boutons d'une étape SOUS son texte) ne sert plus qu'au Cabinet,
dont le panneau est celui de la v10. Aucun test ne montrait plus ce panneau au téléphone : sa preuve restait verte, et
les vérifications de nuit étaient rouges depuis le 10/10. Le test du Cabinet au téléphone ouvre désormais un cabinet
qui commence (sa page Dossiers vide, dont « Tes premiers pas » est le corps) ; il a montré que le Cabinet poussait ses
boutons à droite quand l'entreprise les aligne sur le texte (la maquette validée) : un seul dessin, aligné. La règle de
l'entreprise a sa propre preuve, et celle de `telephone.css` ne vise plus que le Cabinet (`:not(.pp2)`) : posée sur
toutes les listes, elle remplaçait celle de l'entreprise quand elle manquait, et sa preuve restait verte. Chaque
panneau a sa règle, et une seule.

## Les bulles « i » des colonnes d'une ligne (1.93.0, refaites en 1.390.430)

Au téléphone, une ligne (une pièce, un achat) se touche et s'écrit dans sa feuille : la bulle de chaque case y est, à côté de
la case qu'elle explique. Le rappel « Les colonnes : Unité ⓘ TVA ⓘ » posé au-dessus des lignes ne se voyait plus nulle
part ; il est retiré (1.390.437). Test : `tests/web/telephone-commercant.test.ts`.

## Le plombier (1.390.389)

Le quatrième essai : un plombier de 56 ans, tout sur un iPhone (390 × 664 points utiles). Ses essais se jouent avec de
vrais touchers et un vrai clavier (`tests/web/outils-telephone.ts`) : `fill` efface la case et `dispatchEvent` envoie
lui-même le « change », ce qui cachait les deux premiers défauts.

- **Une case où l'on tape un nombre se remplace, elle ne se complète pas.** La règle (`estNombre`, un exemplaire dans
  chaque application) reconnaît désormais le clavier que la case demande (`inputmode="decimal"`) : « Prix HT » avait
  oublié son étiquette, et 500 y donnait 5 000. Une LISTE de nombres (les taux d'une banque) ne porte pas ce clavier.
- **Une case se lit propre** : les lettres et le signe moins interdits se retirent avant que l'écran lise la case. Après
  lui, une remise « 5a » s'affichait 5 et se comptait 0.
- **Rien ne se redessine sous le doigt.** Quitter une case en touchant un bouton envoie son « change » entre l'appui et le
  relâchement : si la page se refait à cet instant, le bouton n'est plus là, et le toucher est perdu. La feuille d'une
  ligne se dessine une fois, puis se met à jour en place, à la frappe ; ailleurs, `apresLeDoigt` attend la fin du toucher.
- **La feuille d'une ligne** corrige aussi la désignation, la description et le titre d'une section. Un acompte déduit se
  lit, il ne se tape pas (pas de signe moins au clavier d'un téléphone). Toucher à côté range le clavier, puis ferme en
  gardant ce qui est tapé. Sur un avoir : « Quantité à retirer », et ce qui restera sur la facture, les avoirs déjà émis
  comptés.

- **Le pied d'une pièce dit ce qui RESTE à payer** (et « sur » combien) dès qu'un règlement ou un avoir y a touché, vente
  ou achat ; zéro pour une facture soldée ou annulée. Une seule phrase (`netTelHtml`), pour le dessin ET la mise à jour.
  Sur un avoir : ce qu'il laisse à payer. La place que le pied et les onglets couvrent est réservée sous la page.
- **Un avertissement se lit avant le geste** : sous 1 120 points, les bandeaux d'une pièce qu'on écrit passent AU-DESSUS du
  formulaire (le taux de change qui manque, l'encours, la facture d'un avoir, « Reprendre », la version d'un autre
  appareil, qui vient d'elle-même à l'écran). Ils tombaient sous les lignes et les totaux.
- **Une facture se quitte sans question** dès qu'elle a son client et une ligne : elle se gardait toute seule au bout d'une
  seconde et demie, donc PENDANT la question, et « Quitter sans enregistrer » la laissait dans les brouillons. Partir la
  garde tout de suite ; « Ne pas la garder », dans le message, la retire.

- **Le délai choisi se retient** (« À réception », « 30 jours fin de mois ») : l'échéance suit la date de la pièce, à la
  frappe comme après réouverture d'un brouillon, et ne cède pas à la fiche d'un autre client (seul le client de passage
  paie sur place). Une date précise ne bouge jamais. La case nomme le délai que la pièce suit, pas le premier qui tombe
  le même jour. (1.390.391) La pièce en garde le nom (`delai`), qui ne vaut que s'il donne encore l'échéance : « 45 jours fin
  de mois » devenait « 30 » à la réouverture quand les deux tombent le même jour.
- **La feuille d'une ligne suit les règles de la grille** (1.390.391) : le prix par quantité (`docs/prix-quantite.md`, Q2) ;
  ni TVA ni prix TTC sur une vente à l'exportation ; une remise hors de 0 à 100 % se marque et « Valider » dit la borne.
- **« Signer d'abord »** n'est proposé que si le geste peut aboutir (`signatureOuverte` : facture électronique ouverte,
  signataire désigné, personne qui a le droit), et l'ouvre d'où qu'on envoie. Le bouton d'envoi compte les adresses.
- **Une facture reportée ou contestée a du retard** : la page des relances ne dit jamais « aucune facture en retard » à sa place.
- **Le client de passage garde son nom** dans les journaux, la trésorerie, les statistiques et les relances : une seule
  règle dans le moteur, `nomClientDe`.

### Les guides, au doigt

À 390 points de large il n'y a ni droite ni gauche : la bulle d'un guide n'avait aucune place prévue, et se rabattait sur la
case à remplir. **Une seule règle la place** (`placerAuDoigt`, `web/public/v10/visite.js`, pure) :

- elle prend la largeur et se colle au bord d'une bande LIBRE. Ce qu'on demande de toucher et la liste ouverte ne se
  couvrent jamais ; les boutons que la bulle nomme et la case où l'on écrit, tant qu'il reste une place ;
- elle est en bas quand on lit ou qu'on touche, en haut quand on écrit (le clavier prend le bas, `visualViewport` dit ce qui
  reste) ; la page défile UNE fois pour montrer la cible et la bulle ensemble (`viserAuDoigt`) ;
- sans place entière, elle raccourcit et son texte défile ; sans place du tout, elle s'efface plutôt que de couvrir ;
- pendant un geste elle est courte : le titre, ce qu'il y a à faire, « Passer », « Expliquer » (le reste du texte) ;
- « Clique sur » se lit « Touche » (`auMotDuDoigt`) : une étape s'écrit une fois, pour les deux.

Une étape vise ce que CET écran montre : au téléphone une liste est faite de cartes, un règlement se note au pied de la
pièce, le pointage passe par « Son mois ». Une étape propre au doigt porte `si: () => auDoigt()`, sa jumelle du bureau le
contraire. Un geste rangé dans « ⋯ » se montre en deux étapes, et la consigne se calcule (`action: () => …`).

`tests/web/guides-au-doigt-1390-389.test.ts` et `guides-au-doigt-suite-1390-389.test.ts` jouent **tous** les guides, d'un
toucher à l'endroit de la cible, jusqu'à leur fin, et mesurent à chaque étape ce qu'une personne verrait
(`tests/web/jouer-guides.ts`). `GUIDES=achat,regler` n'en joue que quelques-uns, `GUIDES_PHOTOS=1` photographie chaque étape.
Un guide neuf s'ajoute à leurs listes.

### Scanner avec l'appareil photo (1.390.400)

Le bouton « Scanner » lit les codes-barres avec l'appareil photo, sur les pièces, à la réception, à l'inventaire, dans les fenêtres du stock et en haut
de l'écran : `docs/scannette.md`, « Au téléphone ». Aucune image ne quitte le téléphone (`docs/lire-codes.md`).

### Ce qu'on voit et ce qu'on touche

- **Un menu ouvert, une bulle de la pièce, la recherche** passent devant les onglets et le pied (z 85, contre 80 et 70).
- **La recherche** se ferme d'une croix, ne parle pas de touches, et comprend « ce qu'on me doit », « factures payées » ;
  « annuler » mène à l'avoir, plus au retour de toute l'entreprise à une autre date.
- **Couché** (750 × 342), les onglets tiennent sur une ligne de 48 points, le haut défile avec la page, et le pied d'une pièce
  se range sur une seule rangée. Un iPhone plus large (844 points couché) prend la mise en page d'un petit ordinateur.
- **« Grand »** (Réglages › Affichage, le menu « Moi » du Cabinet) agrandit le texte d'un cinquième, sur cet appareil :
  `text-size-adjust` au téléphone, l'échelle de la page à l'ordinateur. « Compact » ne se propose que là où il agit.
- **« Hors ligne »** se touche et dit sa phrase (`poste.texte`), la même que la bulle de la souris.
- **On appelle** un client, un fournisseur depuis sa fiche : un lien par numéro, « Appeler » en tête au téléphone.
- L'accueil montre les chiffres avant « Tes premiers pas » dès qu'une facture est partie ; « Pensée pour un ordinateur » se
  lit une fois ; la pastille de l'abonnement ne prend une rangée que s'il y a quelque chose à faire.
- **Le mode d'un paiement** reprend celui du dernier paiement de ce client ou de ce fournisseur, sinon le dernier noté
  (`modePropose`) ; une avance, celui de la fiche du salarié. Un règlement que le cabinet a déjà écrit au livre se propose
  comme il l'a écrit, en virement ou à la caisse, jamais selon cette habitude (1.390.391).
- **Une photo prise sans réseau** attend tant que SkanFact reste ouvert (`photosEnAttente`), et se joint quand il revient, que
  l'achat soit encore à l'écran, enregistré, ou seulement commencé et gardé sur l'appareil (`docs/hors-ligne.md`).

Tests : `tests/web/telephone-saisie.test.ts`, `telephone-pied.test.ts`, `echeance-choisie-1390-389.test.ts`,
`envoi-relances-1390-389.test.ts`, `telephone-ecrans-1390-389.test.ts`, `telephone-gestes-1390-389.test.ts`,
`telephone-relecture-1390-391.test.ts`, `signature.test.ts`, `entree.test.ts`, `tests/moteur/client-de-passage-1390-389.test.ts`,
`tests/v10/case-chiffree-1390-389.test.ts`, `bulle-au-doigt-1390-389.test.ts`. **À VÉRIFIER** sur un vrai iPhone : la
sélection au toucher (Safari pose son curseur après coup ; on resélectionne au « click »), « Grand » (`text-size-adjust`),
les marges de l'encoche en mode couché.

## Le bouton « Retour » (1.390.431)

Sur Android, « Retour » est le geste le plus courant : il ferme ce qui est ouvert. Il changeait la page SOUS la fenêtre restée
ouverte : « Nouveau client » se retrouvait par-dessus la liste des factures. `web/public/plateforme/retour.js` (entreprise et
Cabinet) tient cinq règles :

1. **Une pression ferme une chose** : la fenêtre, la feuille, le menu, la bulle, la liste d'une case, le ticket déplié ou le
   paiement de la caisse. Ce qui est le plus haut d'abord. La page ne bouge pas, ni son défilement.
2. **Ce qui est tapé se défend** : la fenêtre se ferme par le geste qu'elle connaît (Échap), avec sa question « Abandonner cette
   saisie ? ». Une seconde pression ferme la question, jamais la fenêtre.
3. **Aucune pression pour rien** : rien d'ouvert, « Retour » va à la page d'avant, même si une fenêtre a été fermée par son bouton.
4. **Jamais une pièce vierge** : une facture enregistrée a remplacé « Nouvelle facture » ; « Retour » va à la liste.
5. **La feuille d'une ligne garde ce qui est tapé** (1.390.449), comme un toucher à côté : « Retour » le jetait sans un mot. Une
   ligne sans désignation le dit et reste ouverte.

Le moyen : à l'ouverture, l'historique reçoit un **cran** de plus, à la même adresse (`history.state.skCran`), posé sur son
**socle** (`skSocle`). « Retour » descend du cran, et `retour.js` ferme la couche du dessus (`dessus()`).

- **À la souris aussi, pour les vraies fenêtres seulement** (1.390.493, constat 140) : la flèche du navigateur, Alt + ← et le bouton de la souris
  changeaient la page SOUS « Ctrl K » ou « Écrire à plusieurs clients » restés ouverts. Ces couches portent `fenetre: true` ; un menu, une liste,
  une bulle n'ajoutent rien à l'historique d'un ordinateur.
- **Une nouvelle couche** qui ne vit pas dans `#modal-root` s'ajoute à la table `COUCHES`, et doit se fermer d'Échap.
- Une page qui en remplace une autre passe par `remplacerPage` (app-1.js), qui le dit à `SkanRetour.remplace()`.
- Chrome saute une entrée posée sans geste de la personne (deux « Retour » de suite) : on revient sur le socle.
- **À VÉRIFIER** sur un vrai iPhone : le glissement depuis le bord y montre la page d'avant pendant le geste.

`retour-android-1390-431.test.ts` ouvre et ferme, au téléphone, à la tablette et au Cabinet.

## Installer SkanFact (1.390.440)

SkanFact s'ouvre dans un navigateur ou par son icône : c'est la même page, et `web/public/plateforme/installer.js` (les deux
applications) porte ce qui change.

- **La proposer.** Au téléphone, une carte en haut de « Plus », jusqu'à ce qu'on dise non (`skanfact.pas-installer`), puis une ligne
  dans « Mon compte ». Ailleurs : Réglages › L'application à l'entreprise, le menu du nom au Cabinet. Quand le navigateur sait
  installer (`beforeinstallprompt` : Chrome, Edge, Samsung), le bouton l'ouvre ; sur l'iPhone, qui n'a pas de geste pour ça, une
  fenêtre dit où toucher. Rien ne se propose si SkanFact est déjà installée, ni sur le poste de quelqu'un d'autre (la session ne vit
  que dans l'onglet, l'icône demanderait de se connecter à chaque fois).
- **Une seule icône pour les deux applications** (`web/public/manifest.webmanifest`, `id: "/"`) : elle rouvre ce qu'on a ouvert en
  dernier, l'entreprise ou le cabinet. Un appui long donne « Nouvelle facture » et « Caisse » (`/?ouvrir=…`, une liste fermée dans
  `App.tsx`), toujours dans l'entreprise.
- **Envoyer un fichier.** Au doigt, « … enregistré » porte « Envoyer… » pendant dix secondes : le partage du téléphone (WhatsApp,
  e-mail, Fichiers). Un téléchargement tout seul laissait chercher le fichier. Le lien d'un client a le même bouton. Sur l'iPhone, une
  application installée ne sait pas toujours télécharger : rien ne se télécharge, le fichier se donne par ce partage.
- **La couleur du haut de l'écran** suit la page, claire ou sombre.

Ce que les essais ne savent pas dire, et qu'il faut essayer sur de vrais téléphones : l'impression depuis l'application installée,
l'iPhone (aucun Safari ici), et si l'icône demande de se reconnecter la première fois. `installer-1390-440.test.ts` joue le reste.

Les magasins d'applications (vague 4, À VÉRIFIER) : Google Play accepte presque cette même page ; l'App Store demande une coque et
des gestes en plus. Il faudra d'abord une vraie suppression de compte dans l'application et une page de confidentialité.

## Tous les écrans, du petit Android à la tablette (1.390.427 à 1.390.435)

Skander, 25/12/2026 : l'affichage doit être bon « sur un navigateur comme en application, car un jour ça va être publié en
application mobile ». Le relevé (36 constats, dix qui bloquent) a ouvert les deux applications, la caisse, l'espace client et
la console à 320, 360, 390, 768, 820, 844 (un téléphone couché), 1024 et 1180 points. L'application installée montre les mêmes
écrans que le navigateur, sur une hauteur plus grande : rien n'y dépend du mode d'affichage.

- **Un menu s'ouvre dans l'écran** (1.390.427). « ⋯ » de la caisse s'accroche à la barre, plus à son bouton, et défile s'il est
  plus haut que l'écran. Au Cabinet, « ⋯ » et « Confier » s'ouvrent en feuille au bas de l'écran, comme ceux d'une pièce ; ceux
  d'une ligne de tableau dès la tablette, car le cadre du tableau les coupait. `menus-dans-l-ecran-1390-427.test.ts` n'a pas
  de liste de menus : il ouvre tout ce qui s'annonce comme un menu et mesure ce qui vient d'apparaître.
- **Rien n'est plus large que l'écran** (1.390.428). Une adresse un peu longue élargissait toute la facture : le téléphone la
  dézoomait, et les onglets du bas, le bouton vert et le total sortaient avec elle. Vingt-huit pages corrigées. La cause la plus
  courante : une grille sans colonne écrite grandit jusqu'au mot le plus long ; elle s'écrit `minmax(0, 1fr)`.
  `rien-ne-depasse-1390-428.test.ts` ouvre 45 pages de l'entreprise et 31 du Cabinet aux huit tailles, et nomme ce qui dépasse.
- **La caisse au téléphone** (1.390.429). Le ticket replié garde la même hauteur, vide ou plein : il grandissait au premier
  article, et le second toucher de la même tuile tombait sur lui. Il montre la dernière ligne (trois sur un écran haut), le total
  et « Encaisser » sur une rangée ; déplié, « Replier » reste sous la barre du haut. « Valider » et « Nouvelle vente » ont un pied
  plein au bas de l'écran (`.ct-pied-colle`), qui ne couvre ni les billets ni le pavé. La taille d'un montant suit sa longueur
  (`--n`, le nombre de caractères) : 12 950,000 DT se lit en entier sur 320 points. Sous 430 points de haut (le clavier ouvert),
  le ticket attend au bas de la page. `caisse-au-telephone-1390-429.test.ts`.
- **Une facture, un achat et une commande à la tablette** (1.390.430). Le nom de l'article tenait dans 69 points sur une facture et
  97 sur un achat, la date se coupait à « 25/12/20 », et la dernière colonne sortait du cadre. Quand le CADRE des lignes est étroit
  (`@container`, pas la largeur de l'écran : couché, les totaux se mettent à côté), une ligne prend deux rangées : le nom et le
  total, puis les chiffres sous leurs titres. Au doigt seulement (`pointer: coarse`) : la saisie à la souris ne bouge pas.
- **Une ligne d'achat au téléphone** (1.390.430). Huit petites cases empilées par ligne : elle se touche désormais, et sa feuille
  monte du bas, comme celle d'une ligne de facture (l'article, la quantité, le prix, la TVA, « Où ça va », le lot, « TVA à
  récupérer »). La grille reste dans la page, cachée : la feuille écrit dans la même ligne, et tout ce qui lit la grille marche
  comme avant. « Valider » reste au bas de la feuille, clavier fermé ou ouvert ; sans rien changer, il n'annonce pas un achat
  modifié. Un refus d'enregistrer ouvre la feuille de la ligne sur la case qui manque. La visite guidée de l'achat a ses propres
  étapes au doigt. `pieces-au-doigt-1390-430.test.ts`.
- **Les tableaux d'argent à la tablette** (1.390.432, `tablette.css`). Le Crédit du livre-journal, le solde d'un compte, la VNC d'un
  bien, le Reste d'une facture sortaient de l'écran, ou passaient sous la colonne « Actions » collée à droite. Debout, une colonne
  se replie (`.deb-non`) et une autre la dit sous son texte (`data-dit-deb`) ; débiteur et créditeur tiennent en une
  (`data-dit-paire`) ; « DT » se tait dans ces tableaux, et « Actions » devient « ⋯ ». Une colonne repliée ne quitte pas sa
  rangée : les `colspan` du pied restent justes. Au doigt seulement, et jamais sur le papier. Les repères ont leur propre nom :
  `data-tab` est celui des onglets, et le premier essai leur faisait afficher leur nom deux fois. La fiche d'un salarié met ses
  blocs sous le tableau des bulletins, plus dessus. `tablette-1390-432.test.ts` mesure chaque tableau à cinq tailles, comptes du
  grand livre ouverts : replié, un tableau ne se mesure pas.
- **Le clavier et les cases** (1.390.433, `telephone.js` 8 et `telephone.css`). Le clavier couvre le bas de l'écran sans rétrécir la
  page (iPhone, Android depuis 2022) : une fenêtre gardait sa hauteur, et « Enregistrer » passait dessous. Tant qu'il est là,
  `html.clavier-dessus` donne à la page la place qui reste (`--vue-haut`, `--vue`, lues dans `visualViewport`) : une fenêtre, la
  feuille d'une ligne, la recherche et la messagerie s'y resserrent, et leur bouton reste juste au-dessus. Une recherche monte
  avec ses résultats (« Choisir un fournisseur », « Pour qui ? »). Dans l'application installée, c'est la page qui rétrécit
  (`html.clavier` seul) : une liste qui a sa recherche se replace au lieu de se refermer (`listes.js`). On n'ajoute pas
  `interactive-widget` à la page : elle rétrécirait partout, et les menus se referment quand la fenêtre change de taille.
- **Seize points par case** (1.390.433). En dessous, l'iPhone agrandit la page à chaque case touchée. Une seule règle, dans
  `telephone.css`, pour les deux applications ; la console a la sienne. Une zone de texte grandit avec ce qu'on y écrit.
- **Quitter d'un geste** (1.390.433). Un appel, et le téléphone peut fermer la page sans rien demander : ce qui attendait son délai
  part dès que la page se cache (`garderEnCachant` à l'entreprise, `garderSaisies` au Cabinet). Une facture en brouillon, une pièce,
  un achat ou une commande neufs, une écriture du Cabinet se retrouvent. Un devis déjà enregistré qu'on modifie, lui, attend
  toujours « Enregistrer ». `clavier-1390-433.test.ts` dit à la page ce que le téléphone lui dirait ; un vrai téléphone reste à essayer.
- **Le téléphone couché** (1.390.434, `tablette.css` et `caisse.css`). Tourné, un téléphone a la largeur d'une petite tablette et 280 à
  430 points de haut : le titre et ses boutons mangeaient la moitié de l'écran, « Plus », la cloche et le compte se cherchaient au bas
  de la barre, et « Encaisser » était dessous. La barre reste à gauche et ses rangées se partagent la hauteur (`--rangs`) ; le titre et
  ses boutons tiennent sur une rangée, qui part avec la page ; un menu plus haut que la place qu'il trouve se pose à côté de son bouton
  (`rowmenu.js`). À la caisse, le total et « Encaisser », le pavé et « Valider », les coupures et le compte du tiroir tiennent sans
  défiler. Les bornes sont les mêmes dans les deux fichiers (761 à 1 023 points de large, 480 de haut, au doigt) : une tablette dont le
  clavier réduit la fenêtre n'est pas un téléphone. `couche-1390-434.test.ts`, à trois tailles.
- **Ce qui était dessiné pour une souris** (1.390.435, `tablette.css` et `telephone.js`). Un petit bouton garde son dessin et répond sur
  40 points au moins : une zone invisible autour de lui, jamais plus large que l'écart avec son voisin (elle couvrirait un voisin non
  positionné, même écrit après elle). Un tableau plus large que le téléphone, même de deux colonnes, s'empile (`tropLarge`) ;
  `data-tel-empiler` le demande toujours (« Avant de clôturer »). Un message ne se pose ni sur le titre d'une fenêtre ni sur la case
  qu'on remplit (`placerLeMessage`), et passe en colonne quand il est long (`data-long`). Le calendrier des absences s'ouvre sur
  aujourd'hui, ses noms restent. « Scanner » est aussi à la tablette (`auDoigt`, `.doigt-seul`). Les touches du clavier et « glisse ton
  fichier » ne s'écrivent que pour une souris. La bande des mois de la paie tient sur deux rangées de 761 à 1 000 points.
  `au-doigt-1390-435.test.ts` joue chaque règle au téléphone et à la tablette, et vérifie que la souris garde les siennes.
  Une touche écrite **en toutes lettres** dans une phrase (« · Entrée », « les flèches passent d'une case à l'autre ») se range dans `.touche-ecrite`, ponctuation comprise : sous le
  doigt elle se tait, et la phrase garde son sens (02/01/2027 ; `clavier-en-toutes-lettres-1390-530.test.ts`).
- **Une seule ligne, pas de carte des totaux** (1.140.0, 1.390.481) : la carte répétait les chiffres de la ligne. Le titre d'un mois n'est pas une ligne : la liste des
  factures et celle des devis, qui en ont un, la montraient encore.
- **Les fiches, à la tablette couchée** (31/12/2026, `piece.css`, `style.css`, `paie.css`). De 1 121 à 1 300 points, une pièce a deux
  colonnes et le menu est ouvert : celle de gauche se laissait élargir par ce qu'elle portait et passait SOUS celle de droite. La
  commande fournisseur, par ses boutons (un de plus depuis « Importer des lignes… ») ; la fiche d'un bien et celle d'un contrat, par
  leur tableau, à la souris aussi. La colonne a maintenant une largeur à elle (`minmax(0, 1fr)`), les boutons passent à la ligne, et
  ces deux fiches (`.ed-fiche`) restent sur une colonne jusqu'à 1 279 points, 1 340 au doigt ; le coût de revient d'un arrivage aussi
  depuis le 01/01/2027, son tableau des frais sortait de sa carte (V243F à V243K). La bande des mois de la paie garde ses
  deux rangées jusqu'à 1 350 au doigt. Une mesure faite à la souris ne voit pas ce que le doigt agrandit : `fiches-couchees-1390-516`
  et `pieces-au-doigt-1390-430` mesurent les deux.
- **Le Cabinet couché** (31/12/2026, `echeances.css`, `dossiers.css`, `tablette.css`). Dans les Échéances, un panneau de moins de 680 points
  (`@container`) range la ligne d'un client en deux : son nom, le montant et le geste, puis où il en est ; son nom passe à la ligne partout
  (« Exe… » ne disait plus de qui il s'agissait). « Tous les dossiers » tient dans sa carte : l'état du mois passe à la ligne, seule la colonne
  triée garde son chevron, et au doigt « Mission » et « Lien » se disent sous le nom jusqu'à 1 400 points. `cabinet-couche-1390-516`, avec des
  fiches remplies : une colonne vide ne prend pas la place d'une vraie.
- **Une tablette de 768 points lit le solde** (1.390.480, `tablette.css`) : un livre du Cabinet qui commence par son bilan d'ouverture a des nombres plus larges ;
  de 761 à 800 points, au doigt, ses colonnes se serrent, et « Solde » reste à l'écran.

Un `focus()` sur un bouton plus bas que l'écran fait glisser la page : `focus({ preventScroll: true })`.
