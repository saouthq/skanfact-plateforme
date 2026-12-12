# Jour 1 — Amira arrive (12/12/2026)

*Joué sur `dev.skanfact.tn`, à l'écran (Playwright, 1440×900 ; un coup d'œil au téléphone sur l'accueil), captures
regardées une à une. Temps réel : environ 25 minutes de travail d'Amira, plus 20 minutes perdues à attendre un code
qui n'est arrivé que par un relais humain (voir « Les défauts »).*

## Ce qui a été fait, dans l'ordre

| Tâche | Temps | Gestes |
|---|---|---|
| Accueil, « Créer mon compte entreprise », nom + e-mail + mot de passe | 1 min 30 | 3 saisies, 5 clics |
| Code de vérification de l'adresse | **20 min d'attente** (code arrivé hors de l'essai : l'agent ne lit pas cette boîte ; un code de remplacement a dû être tapé une 2e fois) | — |
| Compte vérifié → « Créer mon entreprise » : raison sociale, matricule, ville | 1 min | 3 saisies, 4 clics |
| « Où te joindre » : adresse, téléphone, e-mail, société/patente | 1 min | 4 saisies, 3 clics |
| « Que fais-tu ? » (métier), TVA (régime réel), modules du menu (+ pièces, + paie), « Ouvrir mon entreprise » | 1 min 30 | 6 clics (dont 2 ratés, voir défauts) |
| **Total, compte vérifié → entreprise ouverte** | **≈ 4 min 30** | ≈ 20 clics, 10 saisies |
| Premier client à la main (société, retenue à la source 1 %, contact, e-mail) | 2 min | 12 gestes |
| 9 autres clients : import d'un CSV Excel | 1 min | 4 clics |
| Catalogue : import de 30 articles (prix, coût, TVA, unité, stock de départ) | 1 min 30 | 5 clics |
| 5 fournisseurs : import | 1 min | 4 clics |
| Inviter Karim (comptable), avec la paie confiée | 1 min | 4 gestes |
| **Total de la mise en route** | **≈ 12 min** pour un dossier prêt à facturer | |

Non fait aujourd'hui (la journée s'est arrêtée là) : personnalisation de la facture (logo, RIB), première facture,
2e facteur du compte, téléphone (autre que l'accueil), lecture de l'aide.

## Les dix premières minutes (ce qu'Amira a vécu)

- **L'accueil donne confiance.** « Ta gestion, juste au millime », une vraie facture tunisienne à gauche (dinars à trois
  décimales, timbre, « numérotée et scellée »). Deux gros boutons « Créer mon compte… ». Elle sait en 5 secondes où elle
  est.
- **L'inscription est la plus claire qu'elle ait vue** : trois étapes annoncées, dites avec des mots simples, trois
  champs, un mot de passe jugé en phrase (« C'est bon. Une phrase de quelques mots est encore plus sûre »). Mais une
  fois le code demandé, **tout s'est arrêté** : 20 minutes sans rien recevoir. Une vraie gérante aurait fermé l'onglet
  à la troisième minute.
- Après le code : un écran de bienvenue avec **trois chemins** (essayer avec une entreprise d'exemple / commencer avec
  la mienne / je suis comptable). Amira prend le sien sans hésiter. La carte « essai » est mise en avant
  (« Recommandé ») : une gérante pressée risque de commencer par là et de devoir recommencer.
- **L'aperçu en direct de l'en-tête de facture** pendant qu'elle tape son nom et son matricule : c'est le moment qui
  donne envie. Elle voit sa facture se dessiner.
- Le choix du métier n'en accepte **qu'un** ; elle fait de la vente ET de l'installation. Elle prend « Commerce ».
  Le catalogue de départ proposé (« Produit — prix à fixer », « Livraison », « Installation ») ne lui sert à rien,
  mais l'import ensuite le retire de lui-même, ce qui est bien vu.
- La question TVA est excellente : trois cas, un encadré « À vérifier avec ton comptable » honnête, et le bas de la
  facture qui change en direct.
- Arrivée sur l'accueil : « Bienvenue Amira », « Tes premiers pas, 4 sur 10 faits ». Elle comprend ce qu'il reste.
  **Elle a envie de continuer.** Il lui a fallu environ 6 minutes de travail effectif depuis son arrivée.

## Les défauts

| Où | Ce qui s'est passé | Attendu | Gravité |
|---|---|---|---|
| Vérification de l'adresse, e-mail | Le code est parti d'après le serveur (« Un nouveau code est parti »), mais l'agent n'a jamais pu le lire (boîte reliée à la session ≠ boîte qui reçoit). **Peut venir de l'essai et non du produit : À VÉRIFIER** (l'e-mail a bien été reçu en vrai : il est arrivé à 01:34 d'après la capture d'un lecteur humain, soit après environ 3 min). | Moins d'une minute | **bloquant pour l'agent**, gênant pour une vraie cliente (3 min) |
| Vérification, quand on revient sur le site | Rouvrir le site et se connecter (e-mail + mot de passe) **renvoie en silence un nouveau code**, qui annule celui déjà reçu : le code de l'e-mail est refusé (« Ce code ne correspond pas. »). Rien ne dit qu'un autre vient de partir. | Garder le code valable, ou dire « un nouveau code vient de partir, utilise le dernier » | gênant |
| Vérification, « Renvoyer le code » | La confirmation « Un nouveau code est parti. » n'apparaît pas tout de suite (0,7 s après : rien) | Retour immédiat | détail |
| Vérification, aide | La seule issue quand le code n'arrive pas est une adresse e-mail (justement ce qui ne marche pas) | SMS, WhatsApp ou téléphone | gênant |
| Accueil au téléphone | « Créer mon compte » n'est pas visible sans défiler | Lien « Pas encore de compte ? » en haut | gênant |
| Accueil 1440×900 | Les deux boutons de création sont collés au bas de l'écran, la ligne sous eux est coupée | Tout visible | détail |
| Formulaires | La pastille « i » est collée au libellé : un clic sur le libellé ouvre l'explication au lieu de placer le curseur | Le libellé place le curseur | détail |
| Après « Créer mon entreprise » | Pendant 1 à 2 secondes, l'application s'ouvre **vide** (nom « — », menu sans entrée, rien à droite) avant l'écran « Où te joindre ». On croit à une panne. | Un écran de chargement ou le passage direct | gênant |
| « Où te joindre » | Les deux cadres « En nom propre / Une société » : la bordure du groupe est un rectangle gris, anguleux, qui détonne avec le reste ; les cartes ne sont pas à la même largeur ; trop d'espace vide sous l'e-mail | Même dessin que le reste | détail |
| « Que fais-tu ? » | **Un clic fait défiler la page toute seule** vers le catalogue de départ : le clic suivant (même endroit) tombe sur un autre métier (« Transport », puis « Beauté »). Deux mauvais choix avant le bon. | La page ne bouge pas au clic | **gênant** |
| « Que fais-tu ? » | Un seul métier possible ; « Commerce et installation » n'existe pas | Plusieurs choix, ou « Autre » plus visible | détail |
| « De quoi as-tu besoin ? » | « Caisse », vendue à un commerçant au comptoir, est « à venir » (grisée) ; « Proforma, bons et contrats » devient « Autres pièces » dans l'aperçu du menu : deux noms pour la même chose | Un seul nom | détail |
| Accueil, « Tes premiers pas » | « Protège ton compte » apparaît **déjà coché** alors qu'Amira n'a rien fait pour protéger son compte (elle n'a pas choisi de 2e facteur) | Non coché tant que rien n'est fait, ou dire pourquoi c'est coché | gênant (confiance) |
| Menu latéral | Une première fois, « Tout le reste » ne se déroule qu'en cliquant sur une flèche ; les clics au milieu d'une ligne du menu qui ouvre un panneau ne fonctionnent pas du premier coup (un clic sur le mot « Vendre » a ouvert le panneau, mais cliquer ensuite sur « Clients » au bon endroit a demandé 3 essais) | Le panneau reste ouvert sous la souris | détail |
| Clients, import | Le bouton s'appelle « Importer... » (avec des points) ici et « Importer » (sans) dans les Articles | Un seul nom | détail |
| Clients, import | Le matricule « 5432109U/A/P/000 » (catégorie P) est signalé comme douteux, alors que « 7654321S/N/P/000 » (même catégorie P) ne l'est pas : règle incohérente ou incomplète. **À VÉRIFIER** (je ne sais pas si la lettre P est valable dans un matricule fiscal tunisien). | Une règle claire | détail |
| Clients, import | La retenue à la source n'est pas importée : Amira doit ouvrir chaque fiche (Commune, Clinique…) pour la poser | Une colonne « retenue » | gênant (elle a déjà la liste dans Excel) |
| Fenêtres d'import | Le bouton « Importer 9 clients » est **sous le pli** de la fenêtre : on ne le voit qu'en défilant | Bouton toujours visible (pied fixe) | gênant |
| Pages Clients et Articles | Une fenêtre « Première fois sur cette page ? Faire la visite » s'ouvre en bas à droite à chaque nouvelle page ; elle masque le bouton de la fenêtre d'import quand on ne l'a pas fermée | Une seule invitation, retenue pour toute l'application | détail |

## L'ergonomie

- **Le chemin entier, de la page d'accueil à une entreprise prête à facturer avec ses clients, ses articles, son stock et
  son comptable invité : environ 15 minutes en comptant l'attente du code.** C'est court pour une gérante qui n'est pas à
  l'aise avec l'informatique, **parce que l'import sait lire son tableur** : sans reformater, avec ses titres à elle,
  point-virgule, virgule décimale, accents.
- Le premier client à la main est lourd (12 gestes, « Plus de détails » cache la retenue à la source et l'e-mail, qui
  comptent pour Amira). Elle comprend vite qu'il vaut mieux importer.
- Mots qu'elle ne comprend pas : « Clé d'accès » (accueil), « timbre », « encours » (elle comprend « plafond de
  crédit », mais le mot lui est étranger), « catégorie de prix ». Rien de bloquant.
- Des **info-bulles « i » partout** : utiles, mais elles s'ouvrent au clic et recouvrent le titre ; cela finit par
  faire peur au débutant (« qu'est-ce que je dois lire ? »).

## L'envie

- **Ce qui a plu** : l'aperçu de facture qui se dessine ; la question TVA avec son encadré honnête ; l'import (« 9 nouveaux
  clients », colonnes reconnues, marge moyenne de 27,3 % calculée toute seule sur le catalogue, stock en pièces,
  rouleaux, couronnes) ; l'écran « Mon comptable » (ce qu'il peut, ce qu'il ne fait jamais) ; la page Fournisseurs vide
  mais pédagogique ; le ton (tutoiement, phrases courtes).
- **Ce qui aurait fait abandonner** : l'attente du code de vérification (3 minutes en vrai, 20 dans l'essai) ; les deux
  clics ratés sur les métiers ; l'écran vide d'une ou deux secondes.
- Verdict d'Amira à la fin du jour 1 : « Pour l'instant c'est mieux que mon cahier. Je veux voir ma première facture. »

## Pour Karim

L'invitation est partie (à l'adresse de Karim), avec la comptabilité, les déclarations, la saisie des achats **et la
paie** confiées. Le lien vaut jusqu'au 11/01/2027. L'e-mail reçu n'a pas pu être lu par l'agent : pour le jour 3, il
faudra la même chose que pour le code (relais humain, ou boîte reliée à la session).

## Compléments du jour 1 (après réception de la « boîte d'essai »)

Une boîte d'essai sur `dev` (lecture des codes et invitations par une adresse de service, sans Gmail) a été mise à
disposition ; elle était vide pour ce qui était parti avant sa mise en service. Elle répond, donc le jour 3 (invitation
de Karim) pourra se faire sans relais humain, à condition de renvoyer l'invitation.

| Tâche | Temps | Constat |
|---|---|---|
| « Ta facture à ton image » (couleur d'accent ; logo et cachet non faits : Amira n'a pas encore de fichier) | 1 min, 5 clics | **Très bien** : l'aperçu montre déjà **sa vraie facture** (ses clients, ses articles, son adresse) et change à chaque clic ; confirmation « C'est enregistré : ton image habille chaque devis et chaque facture ». |
| Connexion au téléphone (iPhone 13) avec e-mail + mot de passe | 20 s | **Aucun code demandé** : mot de passe seul, sur un appareil jamais vu. Amira n'a jamais choisi de 2e facteur, et l'accueil dit pourtant « Protège ton compte » fait. |
| Accueil au téléphone | — | Barre du bas (Accueil, Achats, **gros « + »**, Factures, Plus) à portée du pouce : bien. Mais l'accueil commence par un grand bloc « Prends ta gestion en main — Découvrir avec un exemple (Recommandé) » alors qu'Amira a déjà son entreprise ; il faut défiler pour trouver « Tes premiers pas ». |

Défauts ajoutés : accueil téléphone (bloc de bienvenue qui repousse les vraies tâches) — **gênant** ; « Invite ton comptable »
reste « à faire » sur l'accueil alors que l'invitation est partie (il se coche quand Karim accepte, mais Amira croit
qu'elle a oublié) — **détail** ; connexion sans second facteur après vérification de l'adresse — voir le point de
sécurité du message de fin de journée.

Avancement des « premiers pas » : 7 sur 10. Reste pour le jour 2 : premier achat, premier devis, première facture.
