# Essai B, jour 1 : Hatem crée son cabinet et reprend le dossier de Dar Jerba

*Joué sur dev.skanfact.tn, à l'écran, le 12/12/2026. Hatem Ben Salah (inventé), expert-comptable, qui garde Sage. Données inventées.
Durée : environ 25 minutes d'écran, plus une attente de code (voir « Défauts »).*

## Ce qui a été fait, dans l'ordre

| Étape | Temps | Résultat |
|---|---|---|
| Création du compte « comptable » (nom, e-mail, mot de passe) | ~1 min | OK, code à 6 chiffres envoyé par e-mail |
| Vérification de l'e-mail | ~8 min (le code n'a pas pu être lu par l'agent : voir la note de méthode) | OK une fois le code tapé |
| Création du cabinet (un champ : le nom) | 30 s | OK |
| Choix « Commencer avec mes clients » (j'ai refusé le dossier d'exemple, Hatem ne s'en sert pas) | 10 s | OK |
| Ajout du client Dar Jerba SARL (fiche complète : matricule, régime réel, TVA mensuelle, CNSS, honoraires, gérante) | ~3 min | OK, 2 clics de trop (voir ergonomie) |
| Invitation de la gérante (e-mail de l'adresse inventée de la fiche) | 20 s | « Invitation envoyée », lien valable jusqu'au 11/01/2027. **Pas encore acceptée** : c'est le jour 2 |
| Fabrication de 4 fichiers « sortis de Sage » (plan comptable, balance d'ouverture au 31/12/2025, tiers, balance auxiliaire), chacun en CSV `;` cp1252 virgule décimale et en Excel | hors SkanFact | balance : 20 comptes, 189 847,393 au débit et au crédit |
| « Commencer son livre » 2026, import de la balance CSV | ~2 min | **OK** : 20 comptes lus, « elle s'équilibre », 189 847,393 des deux côtés, accents de cp1252 corrects |
| Même balance en Excel (avec 4 lignes de titre en tête et une ligne « TOTAL GÉNÉRAL » en bas, comme Sage) sur un dossier jetable | ~2 min | **OK** : les titres et la ligne de total sont ignorés, 20 comptes, mêmes totaux |
| Recherche du plan comptable, des journaux, des fiches tiers | ~6 min | **Introuvables** (voir défauts) |
| Essai d'import des fiches tiers par « Importer un tableur ou un FEC… » | 1 min | Refusé avec un message clair (voir défauts) |
| Export du livre-journal CSV et du FEC, vérification contre mon fichier Sage | ~3 min | **Identique au millime** : 20 lignes, 189 847,393 / 189 847,393, 0 écart ligne à ligne |

Reste du jour non fait : réglage de la connexion par application d'authentification (la création de compte m'a connecté directement, je n'ai donc pas encore vu l'écran de choix), la reprise du plan comptable et des tiers (aucun chemin trouvé).

## Les défauts

| Où | Ce qui s'est passé | Attendu | Gravité |
|---|---|---|---|
| Reprise du plan comptable de Sage | **Aucun écran pour importer un plan comptable** (ni dans le menu du dossier, ni dans « ⋯ », ni par la recherche « plan comptable », « comptes »). Mon fichier PLAN_COMPTABLE_DARJER.csv n'a nulle part où aller. | Un « Importer mon plan comptable » (code, intitulé, nature) au même endroit que la balance. | **bloquant** pour un cabinet qui garde ses numéros à 8 chiffres |
| Saisie, case « Compte » | Taper `411` propose **deux comptes** : « 411 Clients · plan de référence » et « 41100000 Clients » (celui de la balance). Le plan de SkanFact (3 chiffres) et celui de Sage (8 chiffres) vivent côte à côte. Rien n'empêche de saisir une pièce sur 411 et de couper les clients en deux comptes. | Un seul plan par dossier, celui de Hatem ; ou un avertissement à l'import de la balance. | **bloquant** pour la cohérence, **gênant** si on y fait attention |
| Reprise des fiches clients/fournisseurs | Pas d'import de fiches tiers. « Importer un tableur ou un FEC… » refuse le fichier : « Ce fichier n'a pas de colonne « Compte » : ce n'est pas un fichier d'écritures… » (message clair, mais il ne dit pas où importer des tiers). | Un import de tiers (code, intitulé, matricule, adresse, collectif). | **bloquant** |
| Livre-journal, écriture d'ouverture | Les lignes 411 et 401 de la balance reprise n'ont **aucun tiers** (colonne « Tiers » vide). Le détail client par client de ma balance auxiliaire (4 clients, 5 fournisseurs) n'est donc pas repris, et le lettrage des factures d'avant 2026 est impossible. | Une balance auxiliaire importable, ou la ligne 411 éclatée par tiers. | **bloquant** pour reprendre un dossier avec des créances |
| Tableau de bord et fiche du dossier | Dès la création, « Janvier… octobre **en retard** » en rouge, « 10 mois en retard », « 4 déclarations en retard ». **Correction après vérification** : c'est venu de ma saisie (« Début de mission : 01/2026 »). Sur un dossier sans début de mission, SkanFact dit au contraire « Début de mission à préciser » et ne crie pas. Reste : le champ propose **janvier** comme défaut à la création d'un client, et l'alarme est violente pour un cabinet qui reprend un dossier déjà déclaré dans Sage. | Que le début de mission soit demandé au moment d'ajouter un client qui vient d'un autre logiciel. | détail |
| Création d'un dossier | Une fenêtre « Première fois sur cet écran ? » s'ouvre en bas à droite et couvre la colonne de droite de la fiche. | Pas de fenêtre après chaque action. | détail |
| Recherche (Ctrl K) | « plan comptable » → aide sur les immobilisations. « Sage » → « Redemander une pièce illisible ». « journaux » → seulement le livre-journal. | Un résultat « Plan comptable » ou « Journaux ». | gênant |
| Export du livre-journal CSV | Montants à zéro écrits « 0,000 » dans la colonne débit **ou** crédit (Sage laisse vide) ; fichier en UTF-8 **avec BOM** ; numéro de pièce « OUVERTURE ». Il s'ouvre bien dans Excel (point-virgule). | Pour un import dans Sage : à comparer jour 3. Les « 0,000 » partout peuvent gêner un import qui veut une cellule vide. | détail (à confirmer jour 3) |
| Export FEC | Fichier `0999001KAM000FEC20261231.txt`, séparé par tabulations, UTF-8, montants à virgule et 3 décimales ; colonnes **CompAuxNum / CompAuxLib vides** (pas de tiers, voir plus haut). Le nom dit 31/12/2026 alors que seule l'ouverture est écrite. Format tunisien exact : **À VÉRIFIER** (le FEC est un format français). | | détail |
| Menu « Exercice » | La liste propose « 2025 — à ouvrir », mais la balance d'ouverture a été mise en journal AN sur 2026 : je ne vois pas comment garder 2025 dans SkanFact pour comparer avec Sage. | | gênant (à creuser jour 5) |
| Note de méthode (pas un défaut du produit) | Le code d'e-mail n'a pas pu être lu par l'agent (boîte différente) : il a fallu demander à Skander de le taper. Environ 8 minutes perdues. | | – |

## L'ergonomie

- **Les premières minutes sont claires.** « Créer le compte de ton cabinet », un champ « Nom du cabinet », puis deux grosses cartes : le dossier d'exemple (« recommandé », ce que Hatem ne veut pas) et « Commencer avec mes clients ». J'ai su quoi cliquer sans réfléchir. Le tutoiement (« Ton cabinet ») surprend chez un expert-comptable de soixante ans ; **avis du personnage**, à tester avec de vrais cabinets.
- Le tableau de bord vide propose 5 étapes dont « Reprends un dossier existant : Dans la comptabilité d'un dossier, « Importer une balance ou un FEC » ». C'est l'**un des rares textes** qui parle de ce que fait Hatem. Mais cette ligne 4 n'a pas de bouton, contrairement aux autres : il faut deviner où aller.
- **Pour reprendre une balance : 9 clics** depuis le tableau de bord (Ajouter un client… (remplir la fiche, 12 champs) → Comptabilité → Commencer le livre de 2026 → Importer une balance → choisir le fichier → Reprendre ces soldes → Créer le livre). Le parcours lui-même est bien fait : l'écran de contrôle (« 20 comptes, débit 189 847,393 = crédit 189 847,393 ») est exactement ce qu'un comptable veut voir avant de valider.
- Au clavier : la grille de saisie annonce Tab, Entrée, F2, F4, Ctrl+Entrée. C'est ce qu'un utilisateur de Sage cherche. À essayer jour 2.
- Mots que Hatem ne comprend pas : « tenu au cabinet » (par opposition à ? « sur SkanFact »), « Pièces du dossier » / « Le classeur » (deux entrées proches), « Confier à… ».
- Menu « Tout le dossier » : Saisie, Banque, Paie, Immobilisations, Inventaire, Livre-journal, Grand livre, Balance, Lettrage, Recherche, Déclaration, Révision, Exercice, Liasse. **Pas de « Plan comptable », pas de « Journaux », pas de « Tiers »**, les trois choses qu'il ouvre en premier chez Sage.

## L'envie

- **Ce qui a plu** : l'import de balance est **meilleur que celui d'un vieux Sage** : il lit le CSV cp1252 avec accents, la virgule décimale, les titres et le total d'un fichier Excel, et il dit ce qu'il a compris avant de rien écrire. Le retour (export du livre-journal) est identique au millime, ligne à ligne. L'export FEC « au format que Sage, EBP ou Cegid importent » est dit en toutes lettres dans le menu.
- **Ce qui aurait fait abandonner** un vrai cabinet : ne pas pouvoir reprendre **son plan comptable** ni **ses tiers** avec leurs soldes. Sans cela, Hatem ressaisirait ses 70 dossiers à la main.

## « Chez Sage, je ferais… »

*(Avis du personnage, pas un fait.)* Chez Sage j'importe d'abord le plan comptable, puis les tiers (avec leurs comptes collectifs), puis l'à-nouveau tiers par tiers ; la balance générale arrive en dernier et se rapproche des tiers. Ici j'ai fait le dernier pas sans les deux premiers, et SkanFact m'a laissé faire sans rien me dire sur ce qui manquait.

## Suite du jour 1 : la gérante rejoint le dossier (jouée par l'agent)

*Une « boîte d'essai » fournie par la session qui pilote l'essai donne les e-mails envoyés aux adresses des personnages (contournement de Gmail, noté). L'invitation partie avant sa mise en service était perdue : renvoyée depuis la fiche (« Envoyer un nouveau lien »).*

| Étape | Résultat |
|---|---|
| Renvoi de l'invitation | OK, e-mail reçu en quelques secondes : objet « …t'invite à rejoindre le dossier de Dar Jerba SARL (essai) sur SkanFact », texte clair (qui, quoi, « tu en deviens le propriétaire », « ton cabinet continue de tenir ta comptabilité », lien valable jusqu'au 11/01/2027, une seule fois) |
| Samia ouvre le lien | Écran « Créer ton compte » : l'adresse invitée est déjà remplie et réservée, deux étapes annoncées. Très clair. |
| Code de vérification (reçu dans la boîte d'essai) | OK |
| Arrivée de Samia | « Bienvenue Samia », propriétaire de Dar Jerba, essai de 30 jours « sans carte », deux parcours (découverte avec un exemple, ou démarrage), « Tes premiers pas » (3 sur 9 faits), « Mon comptable » dans le menu. |
| Côté Hatem | Le dossier passe de « Tenu » à **« Relié »**. **Les 20 lignes d'ouverture ont suivi** dans le livre-journal, et les lignes 401 y portent maintenant un tiers (« Fournisseurs d'exploitation »). Les mois de janvier à juillet affichent « rien reçu » (neutre), seuls août à octobre restent « en retard ». |

Défauts et remarques de cette suite :

| Où | Ce qui s'est passé | Gravité |
|---|---|---|
| Lien d'invitation ouvert par une autre personne connectée | Ouvert par erreur depuis la session de Hatem (c'est mon faux pas d'agent) : « L'invitation n'a pas abouti : cette invitation a été envoyée à une autre adresse : connecte-toi avec celle-là. » Bon réflexe de sécurité, l'invitation n'a pas été consommée. Le message ne dit pas **quelle** adresse (pour ne pas la divulguer, probablement), mais un bouton « Continuer » seul ne dit pas où il mène. | détail |
| Tableau de bord de Hatem après l'acceptation | « Dar Jerba : 11 mois sans écriture » et « Sans pièces : 1 » s'affichent alors que le livre contient l'ouverture reprise de Sage. L'ouverture ne compte pas comme une écriture. | détail |
| Détail non résolu | Je n'ai pas vérifié si les 401 « avec tiers » sont de vraies fiches (nom, matricule) ou un regroupement. À regarder jour 2 en ouvrant la liste des fournisseurs côté Samia. | à voir |

## Ce qui reste pour la suite

Plan comptable et fiches tiers (aucun import trouvé), choix de connexion par application d'authentification (non vu : aucune connexion n'a encore eu lieu depuis l'ouverture de session), puis le mois de novembre de Samia (jour 2).
