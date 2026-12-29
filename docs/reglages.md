# Les Réglages : ce que l'écran tient

La maquette validée le 14/12/2026 vit dans `docs/maquettes/reglages/`. Cette page garde les règles apprises depuis.

**Le texte est en Inter** (Skander, 23/12/2026), la police de tout SkanFact, au lieu d'Instrument Sans : dans les Réglages, on
changeait de logiciel. Le reste de la maquette ne bouge pas : titres, codes, couleurs, cartes.

## Les remarques du tournage (1.390.379, 22/12/2026)

Douze remarques relevées en filmant le tutoriel des Réglages, à 1440 × 810.

- **La barre principale suit la page, pas l'adresse** : elle se replie quand la page Réglages est là, et se rouvre quand elle est
  partie (quatre secondes au plus ; `barreDesReglages`, `web/public/plateforme/barre.js`).
- **La recherche** n'emprunte plus la classe `set-hit` de la v10 : l'icône à gauche, le chemin sous le titre.
- **L'aperçu de la facture ne devient jamais blanc** : la feuille suivante se dessine cachée et prend la place quand elle est prête.
  Elle remplit son cadre et suit la largeur de la colonne : pas de barre horizontale.
- **Le cachet ne couvre plus le nom de sa case**, sur tous les documents : la case s'élargit, sa hauteur ne change pas (le nombre
  de pages non plus). Un nom d'entreprise trop long s'y coupe ; il est déjà en tête.
- **« Comme l'appareil »** : une moitié claire, une moitié sombre.
- **Le matricule, le RC et la CNSS** se lisent dans la police du texte : en police de machine à écrire, un B passait pour un 8.
- **« Il manque… » suit la frappe** et garde sa place jusqu'à l'enregistrement (la page ne remonte pas sous le champ).
- **La barre « Enregistrer » ne couvre pas le champ où l'on écrit** : il remonte au-dessus d'elle.
- **Annuler une invitation** ferme sans question ; Échap ou un clic à côté, qui partent tout seuls, demandent toujours.
- **« Tes appareils »** : celui-ci et le plus récent de chaque nom ; les connexions plus anciennes du même nom se replient et se
  retirent d'un geste. Un navigateur retient l'appareil de chaque personne qui s'y connecte (huit au plus) : deux personnes à tour de
  rôle n'en déclarent plus un à chaque fois. Un navigateur qui ne garde rien (navigation privée, robot) reste un appareil neuf.
- **Les sauvegardes** disent ce que le serveur a fait : « pas encore faite » n'est vrai que sur un serveur neuf.

Tests : `tests/web/reglages-remarques-1390-379.test.ts` ; preuves V20D à V20P.

## Le modèle de facture : chaque choix se voit (1.390.455, 27/12/2026)

- **Le cachet, la signature, ou les deux** : deux images (`stampImage`, qui servait aux deux, et `signatureImage`). Posées ensemble,
  la signature va **sur** le cachet, comme à la main ; « Côte à côte » se choisit juste dessous, dessiné avec les deux images
  (`poseCachet`). Le choix ne paraît que s'il y a deux images.
- **Une photo de téléphone suffit** : elle se réduit dans le navigateur (`imageDeMarque`, `web/public/plateforme/convertir.js`,
  200 Ko au plus, elle dépassait la taille acceptée), le papier s'enlève même dans l'ombre de la main, l'encre garde sa couleur. Ce
  qui n'est pas une feuille de papier (un dessin plein, une image déjà détourée) reste tel quel.
- **Le cachet s'imprime assez grand pour se lire**, tant que cela ne coûte pas une page (`paginate`, classe `pose-large`).
- **L'aperçu porte une remise de 10 %** sur sa première ligne : sans remise, l'interrupteur « Remise » ne changeait rien.
- **L'aperçu montre la pièce qui porte le texte qu'on écrit** : les conditions d'un devis sur le devis, un texte en anglais sur la
  pièce en anglais. La langue des nouvelles pièces n'en change pas.
- « J'ai des clients étrangers » n'est allumé que chez qui a écrit un texte en anglais.

Tests : `tests/web/modele-facture-1390-455.test.ts` ; preuves V100.

## L'IBAN et le SWIFT (1.390.380, 22/12/2026, demande de Skander)

On vire de l'étranger sur un IBAN et le code SWIFT (BIC) de la banque, jamais sur un RIB.

- **L'IBAN se calcule** : TN59, puis les 20 chiffres du RIB (`ibanDe`, `core-2.js`) ; il se lit et se copie dans Réglages ›
  Entreprise › Banque. Un RIB faux n'en donne pas. Un IBAN saisi à la place du RIB s'imprime sous son vrai nom.
- **Le code SWIFT se tape** (`company.bic`, facultatif) : huit caractères ou onze, vérifiés pendant la frappe, jamais refusés.
- **La pièce qui part à l'étranger imprime l'IBAN et le SWIFT à la place du RIB** (`pieceALEtranger`) : une exportation, une autre
  devise que la nôtre, une pièce en anglais, ou un client au numéro fiscal étranger. Une facture tunisienne ne change pas. La
  proforma, le relevé de compte et l'espace du client suivent la même règle (`bic` s'ajoute à ce que l'espace du client reçoit de la
  société : il est imprimé sur sa facture).
- **Avant d'émettre**, une facture pour l'étranger sans SWIFT le dit ; elle ne bloque pas.
- **À VÉRIFIER** : une entreprise qui exporte a souvent un compte en devises, avec un autre RIB ; SkanFact n'en imprime qu'un.

Tests : `tests/moteur/iban-etranger-1390-380.test.ts`, `tests/web/iban-etranger-1390-380.test.ts` ; preuves V20Q à V20U.

## Ce qu'un commercial lit dans les Réglages (1.390.481, constat 95)

- **Un cabinet relié se dit relié à tout le monde.** Qui n'a pas la messagerie (un commercial, un caissier) l'apprend par ce que le mandat confie (`mission`, que le pont donne à
  chaque membre) : `cabinetRelie()`. Il lisait « Pas encore de comptable relié ».
- **Ce qu'il ne règle pas ne se réclame pas** : « Encore 1 geste et tout est réglé » laisse la place à « Ici, tu règles ce qui est à toi », sans pastille à compléter, et sans
  bouton vers la Comptabilité quand elle lui est fermée.
