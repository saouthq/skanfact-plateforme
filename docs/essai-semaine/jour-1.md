# Jour 1 — Amira arrive (12/12/2026) : journée interrompue à l'étape 1

*Joué sur `dev.skanfact.tn`, à l'écran (Playwright, 1440×900, puis iPhone 13). Durée effective : environ 20 minutes,
dont 15 à attendre un code de vérification qui n'est jamais arrivé dans la boîte que l'agent peut lire.*

## Ce qui a été fait

| Heure | Tâche | Temps |
|---|---|---|
| 0:00 | Page d'accueil (connexion) découverte | 1 min |
| 0:01 | « Créer mon compte entreprise » : nom, adresse e-mail, mot de passe | 1 min 30 (5 clics, 3 saisies) |
| 0:03 | Écran « Vérifie ton e-mail » : attente du code, puis « Renvoyer le code » | 15 min, sans succès |
| 0:18 | Pendant l'attente : « Besoin d'aide ? », puis l'accueil au téléphone | 2 min |

**Blocage (côté essai, pas forcément côté produit)** : le code à 6 chiffres n'a pas pu être lu. La boîte Gmail reliée
à la session de l'agent ne contient aucun message adressé à l'adresse d'Amira, ni d'ailleurs à l'adresse principale
dont elle est un alias : tout indique que la boîte reliée n'est pas celle qui reçoit les alias. Le serveur, lui, a bien
annoncé l'envoi (« Un nouveau code est parti. »). Sans ce code, l'inscription ne va pas plus loin : l'étape 2
(l'entreprise) et tout le reste de la journée sont reportés. Le repli prévu (code par application d'authentification)
ne s'applique pas ici : la vérification de l'adresse à l'inscription ne propose que l'e-mail.

Contournement possible, non tenté (il sortirait du rôle d'utilisatrice) : lire le code côté serveur. Une autre
adresse n'a pas été essayée non plus : les adresses des personnages sont fixées par la mission.

## Les dix premières minutes (ce qu'Amira a vécu)

- **Première impression : bonne.** « Ta gestion, juste au millime », une facture d'exemple propre à gauche, en
  dinars avec trois décimales, le timbre fiscal : Amira reconnaît une vraie facture tunisienne. Ça rassure.
- Deux boutons en bas, « Créer mon compte entreprise » / « Créer mon compte comptable » : le choix est clair.
- L'écran d'inscription annonce **trois étapes** et dit ce que chacune demande : rassurant pour quelqu'un qui n'a pas
  le temps. Trois champs seulement. L'indicateur du mot de passe dit « C'est bon » en mots simples.
- Le tutoiement passe bien pour une petite gérante.
- Puis l'attente du code : 15 minutes devant « Vérifie ton e-mail ». **Une vraie cliente, ici, aurait fermé l'onglet
  au bout de deux ou trois minutes**, et peut-être ne serait jamais revenue. L'écran ne propose rien d'autre que
  « regarde les indésirables », « renvoyer » et une adresse de contact.

## Les défauts

| Où | Ce qui s'est passé | Attendu | Gravité |
|---|---|---|---|
| Inscription, vérification de l'adresse | Le code n'arrive pas dans la boîte lisible par l'agent (voir plus haut : probablement un problème de boîte reliée à l'essai, À VÉRIFIER côté envoi : les e-mails de `dev` partent-ils réellement ?) | Le code arrive en moins d'une minute | **bloquant** (pour l'essai) |
| Vérification, « Renvoyer le code » | La confirmation « Un nouveau code est parti. » n'apparaît pas tout de suite (capture prise 0,7 s après le clic : rien ; visible plus tard) | Un retour immédiat (bouton qui passe en attente) | détail |
| Vérification, quand le code ne vient pas | Aucune autre voie que l'e-mail (pas de SMS, pas d'appel), et l'aide n'est qu'une adresse e-mail… alors que l'e-mail est justement ce qui ne marche pas | Une autre voie, ou au moins un numéro / WhatsApp | gênant |
| « Besoin d'aide ? » (bulle) | La bulle recouvre le titre « Vérifie ton e-mail » ; elle ne contient qu'une adresse, aucune réponse aux questions fréquentes | Deux ou trois réponses (« je ne reçois pas le code ») avant l'adresse | détail |
| Accueil, 1440×900 | Les boutons « Créer mon compte… » sont collés au bas de l'écran, la ligne sous eux est coupée | Tout le bloc visible sans défiler | détail |
| Accueil au téléphone | Seule la connexion est visible ; « Créer mon compte » est sous le pli. Une visiteuse qui n'a pas de compte ne voit pas comment en créer un | Un lien « Pas encore de compte ? » visible en haut | gênant |
| Champs du formulaire | La petite pastille « i » est reliée au libellé : un clic sur le libellé ouvre l'explication au lieu de mettre le curseur dans le champ | Le clic sur le libellé place le curseur | détail |

## L'ergonomie

- Créer le compte : 5 clics, 3 saisies, environ 1 min 30. Rien d'inutile.
- Mot incompris : aucun pour l'instant. « Clé d'accès » (sur l'accueil) ne dira rien à Amira, mais elle n'en a pas
  besoin.

## L'envie

- Ce qui a plu : la vitrine (la facture d'exemple), les trois étapes annoncées, le ton simple.
- Ce qui aurait fait abandonner : l'attente du code. C'est la toute première promesse du produit.

## Pour la suite

À reprendre dès que l'agent peut lire les codes envoyés aux adresses des personnages (la boîte qui reçoit les alias
doit être celle reliée à la session), ou avec une autre consigne de Skander. L'écran « Vérifie ton e-mail » reste
ouvert ; « La corriger » permettrait de changer d'adresse sans recommencer.
