# L'essai d'une semaine : une entreprise et son comptable, joués par un agent

*Décidé par Skander le 11/12/2026 (journal du cadrage) : avant de vendre aux premiers clients, une semaine de vrai
travail, comme une entreprise et son cabinet le feraient, sans entreprise réelle sous la main. Un agent (une session
Claude à part) joue les deux rôles sur `dev.skanfact.tn` et tient un journal. Ce document est sa mission ; ce qu'il
trouve se corrige ensuite dans `dev`, lot par lot.*

## La question à laquelle l'essai répond

Skander : « je ne sais pas si c'est ergonomique, si ça donne envie, si ça va rapporter des clients ; Sage prend
beaucoup de marché ». L'essai ne cherche donc pas seulement des défauts : il dit, avec des faits, **où l'on se perd,
où l'on attend, où l'on a envie de continuer et où l'on aurait abandonné**, du point de vue de deux personnes qui ne
connaissent pas le logiciel.

## Les règles de l'agent

1. **Il est un utilisateur, pas un développeur.** Il ne lit pas le code du dépôt, ni `docs/` (sauf ce document), ni
   les visites guidées en source : il découvre tout à l'écran, comme un client. Il lit l'aide de l'application quand
   un client la lirait.
2. **Il voit l'écran.** Playwright (déjà installé : `require('playwright')`, `chromium.launch()`), fenêtre 1440×900,
   et le téléphone (`devices['iPhone 13']`) pour ce qu'une gérante fait au téléphone. À chaque geste qui compte, une
   capture qu'il **regarde** (outil Read sur l'image) avant de continuer. Il clique sur ce qu'il voit, il tape au
   clavier ; jamais d'appel direct à l'API pour aller plus vite (sauf s'il le note comme contournement).
3. **Seulement `dev.skanfact.tn`.** Jamais `app.skanfact.tn` (la production) ni un autre serveur.
4. **Des données inventées**, des noms inventés. Aucun vrai nom d'entreprise ni matricule fiscal réel. Les adresses
   e-mail des personnages sont celles que donne le message de lancement (une boîte où lire les codes de connexion) ;
   les clients et fournisseurs inventés ont des adresses en `@exemple.tn`. En émettant une facture, il **décoche
   « L'envoyer par e-mail »**.
5. **Il n'écrit que son journal** : `docs/essai-semaine/jour-N.md` puis `docs/essai-semaine/rapport.md`, sur sa propre
   branche, poussés à la fin de chaque journée. Il ne modifie aucun autre fichier, ne pousse jamais sur `dev` ni
   `main`, n'ouvre ni issue ni PR. Les captures restent dans son dossier de travail (pas dans le dépôt).
6. **Un point de sécurité ne s'écrit pas dans le dépôt** (il est public) : il le garde pour son message de fin de
   journée, sous « Point de sécurité à voir », en une phrase.
7. Ce qui est fiscal ou social et dont il n'est pas sûr s'écrit **« À VÉRIFIER »**.
8. Un blocage ne l'arrête pas : il note où, ce qu'il a essayé, combien de temps il a cherché, puis il contourne comme
   le ferait le personnage (ou il passe à la suite) et le dit.

## Les personnages

- **Amira**, gérante d'**Électro Nour SARL** à Sousse (inventée) : vente de matériel électrique au comptoir et aux
  entreprises, et petits travaux d'installation (donc des prestations de services). Régime réel, TVA, quelques
  clients qui retiennent à la source (une administration, une société). Trois salariés : un magasinier, un électricien,
  une secrétaire. Elle tenait tout dans un cahier et Excel ; elle n'est pas à l'aise avec l'informatique, fait beaucoup
  de choses au téléphone, et n'a pas de temps.
- **Karim**, comptable, cabinet de deux personnes à Sousse, une quarantaine de dossiers. Il travaille depuis quinze ans
  sur **Sage** (comptabilité et paie) et Excel ; il est méfiant, pressé, et compare tout à ses habitudes : journaux,
  saisie au clavier, lettrage, balance, déclarations.

## Le mois joué : novembre 2026

Un mois complet et passé, pour que Karim puisse aller jusqu'à la déclaration de TVA et la clôture. Si l'application
refuse une date de novembre pour une entreprise neuve, il le note et joue décembre à la place.

Au moins, sur le mois : une dizaine de clients et cinq fournisseurs, une trentaine d'articles (dont des prestations),
quelques devis (acceptés, refusés), des bons de livraison, une vingtaine de factures dont une avec retenue à la
source et une en avoir, des factures d'achat, des règlements (espèces, chèque, virement, un partiel, un impayé), un
relevé de banque du mois, la paie des trois salariés.

## Les cinq journées

| Jour | Qui | Ce qu'il fait |
|---|---|---|
| 1 | Amira | Arrive sur `dev.skanfact.tn` sans rien savoir : crée son compte et son entreprise, règle l'essentiel, ajoute ses articles, clients, fournisseurs et son stock de départ, invite son comptable. **Les dix premières minutes** se racontent à part : ce qu'elle comprend, ce qui lui donne envie ou non. |
| 2 | Amira | Vit son mois : devis, livraisons, factures, avoir, achats, règlements, relances ; une partie au téléphone. |
| 3 | Karim | Reçoit l'invitation, crée son cabinet, ouvre le dossier d'Électro Nour ; saisie, relevé de banque, rapprochement, questions à la cliente. Amira répond. Il ajoute aussi un dossier tenu entièrement au cabinet. |
| 4 | Karim et Amira | La paie de novembre, la TVA de novembre, la retenue à la source, la clôture du mois ; les allers-retours entre le cabinet et l'entreprise. |
| 5 | Les deux | Ce qu'on cherche et ce qu'on sort : recherche, tableau de bord, balance, grand livre, exports. Puis le **rapport final**. |

Une journée, c'est environ deux à trois heures de travail ; à la fin, le journal du jour est poussé.

## Le journal d'une journée (`jour-N.md`)

- Ce qui a été fait, dans l'ordre, avec le temps passé par tâche.
- **Les défauts**, chacun sur une ligne : où (écran, geste), ce qui s'est passé, ce qui était attendu, la gravité :
  **bloquant** (on ne peut pas finir), **gênant** (on finit, mais on perd du temps ou on doute), **détail**.
- **L'ergonomie** : les moments où l'on s'est perdu, ce qu'on a cherché sans le trouver, les mots qu'on n'a pas
  compris, le nombre de clics d'une tâche courante.
- **L'envie** : ce qui a plu, ce qui aurait fait abandonner un vrai client.
- Pour Karim : **« chez Sage, je ferais… »**, quand la comparaison éclaire (c'est l'avis du personnage, pas un fait).

## Le rapport final (`rapport.md`)

1. Le verdict en cinq lignes : est-ce qu'Amira et Karim continueraient, et pourquoi.
2. Les **dix choses à corriger avant de vendre**, de la plus grave à la moins grave.
3. Ce qui donne envie (à garder et à montrer en démonstration).
4. Face à Sage, pour une entreprise et pour un cabinet : ce qui est mieux, ce qui manque, ce qui surprend (avis).
5. Tous les défauts de la semaine, regroupés par écran.
