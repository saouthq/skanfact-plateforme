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

## Le rythme : en continu, mois après mois (Skander, 12/12/2026)

« S'ils finissent une journée en une heure, qu'ils fassent cinq mois au lieu de cinq jours : que ça teste 24 heures sur
24, dans tous les recoins. » Une « journée » ci-dessous est donc une **étape**, pas un jour du calendrier : l'agent les
enchaîne sans attendre. Une fois les cinq étapes de novembre faites, il **continue avec le mois suivant**, et ainsi de
suite, au moins jusqu'à **mars 2027** :

- **décembre 2026** : la fin d'année (inventaire, clôture de l'exercice, ce qui reste à payer et à encaisser, les
  provisions que le comptable propose) ;
- **janvier 2027** : la nouvelle année (la loi de finances 2027 si l'application en parle, les déclarations annuelles,
  les attestations de retenue, la numérotation qui repart, les congés) ;
- **février et mars 2027** : la vie ordinaire, plus dense (plus de clients, d'articles, de pièces : ce qui ralentit),
  et ce qui n'a pas encore été touché (chercher les recoins : réglages, droits d'un collègue, téléphone, exports,
  corrections, annulations, retours en arrière).

**L'horloge de l'essai (1.390.225, 13/12/2026).** Le serveur d'essai vit au jour que les agents choisissent : on ne
clôture pas 2026 un 12 décembre, et l'essai B s'arrêtait là. Pour passer à un nouveau mois, l'agent avance l'horloge :

```
curl -s -X POST https://dev.skanfact.tn/v1/essai/horloge \
  -H "x-boite-essai: <le même jeton que pour lire la boîte>" -H "content-type: application/json" \
  -d '{"jour":"2027-01-02"}'
```

- Elle **n'avance que vers l'avant** (un jour plus ancien est refusé : 409) ; `GET https://dev.skanfact.tn/v1/essai/horloge`
  dit où elle en est (`{"jours": …, "jour": "AAAA-MM-JJ"}`).
- Elle est **commune aux trois essais** : qui commence un mois le premier l'avance au **1er ou 2 du mois** (jamais plus
  loin que le mois qu'il commence) ; les autres, s'ils sont en retard, saisissent leurs pièces à leur date (une pièce
  datée d'avant « aujourd'hui » est normale) et rattrapent.
- Après un saut, la session est finie (plus de douze heures « sans rien faire ») : **se reconnecter**, avec le code du
  téléphone comme d'habitude (il marche avec l'horloge avancée). Les pages se rechargent une fois d'elles-mêmes, et une
  pastille en haut de l'écran dit « Horloge de l'essai : nous sommes le JJ/MM/AAAA ».
- **Le 12/12/2026 (jour vrai), Claude l'a avancée au 02/01/2027** : l'essai B clôture 2026 et commence janvier ;
  A et C finissent décembre en datant leurs pièces de décembre (inventaire au 31/12 compris), puis passent à janvier.
- Ce qui se comporte mal avec l'horloge avancée (une date refusée, un écran qui dit l'ancien jour) est une trouvaille à
  noter, comme le reste.

**Ne jamais finir son tour (Skander, 12/12/2026 : « ça fait longtemps qu'ils ont terminé et ne continuent pas »).**
L'essai ne s'arrête pas à mars 2027 : après mars viennent avril, mai, juin 2027 et la suite, avec l'horloge de l'essai
avancée au début de chaque mois (ci-dessous). Un mois fini se pousse (journal et rapport, `[skip ci]`), puis l'agent
**enchaîne aussitôt** le mois suivant, dans le même tour : il ne rend jamais la main pour dire « mois terminé ». Le
réveil (toutes les heures) ne sert qu'à relancer un agent qui aurait été coupé. Seule une vraie panne arrête un sujet :
elle se note, et l'agent passe au recoin suivant.

**Jour après jour, comme un vrai utilisateur (Skander, 12/12/2026, 12 h 30 : « le but, ce n'est pas d'aller dix ans
en avant, c'est de tester tout comme un utilisateur, tous les jours »).** A et C avaient joué un an en vingt minutes. On
joue désormais **chaque jour ouvré** de l'entreprise : le matin (les e-mails et les messages du cabinet, les ventes, le
comptoir, le téléphone au dépôt), l'après-midi (les achats reçus, les encaissements, les chèques à remettre, la banque),
le soir (ce qui reste, la caisse, ce que le patron regarde) ; la fin de mois (paie, déclarations, clôture) se joue le
jour où elle tombe. Une journée, c'est **au moins un quart d'heure de travail réel**, avec le temps de chaque geste et
ce qui gêne, et ce qu'en dirait le personnage. Le journal du mois garde une ligne par jour joué.

**Le serveur l'impose** (1.390.230) : l'horloge avance d'**au plus 3 jours d'un coup** (un week-end), et **pas avant
15 minutes vraies** depuis le dernier pas. Au-delà, elle répond 429 (`pas_trop_grand` ou `trop_tot`, avec les minutes
qui restent) : ce n'est pas une panne, c'est le rythme. Elle avance pour les trois agents à la fois : celui qui la
trouve déjà avancée joue le jour où elle est. Les abonnements des entreprises de l'essai sont **offerts à vie** (aucune
lecture seule ne coupe l'essai) ; une entreprise créée en cours d'essai le reçoit dans les trois minutes.

Le journal se tient **par mois** : `mois-AAAA-MM.md` (dans le dossier de l'essai), poussé à la fin de chaque mois ; le
`rapport.md` se **met à jour** à chaque mois (le verdict, les dix choses à corriger d'abord). Un défaut déjà noté ne se
renote pas : il se dit « toujours là » s'il revient. Si l'agent s'arrête (fin de son tour), un message le relance
toutes les deux heures : il reprend où il en était.

**Deux règles de plus (13/12/2026)** :
- chaque commit du journal finit sa première ligne par **`[skip ci]`** : un journal n'a pas besoin des vérifications de
  GitHub (dix machines par envoi), et elles retardaient d'une heure la mise en ligne des corrections ;
- **avant chaque nouveau mois**, l'agent lit `git log origin/dev` depuis son dernier passage : les lots `1.390.N`
  corrigent des défauts des essais (1.390.219 : l'import des tableurs ; 1.390.220 : « Détailler par tiers… » dans la
  reprise d'une balance, « Protège ton compte » ; 1.390.221 : le comptoir et le métier choisi ; 1.390.222 : le
  magasinier sans les coûts). Quand `dev.skanfact.tn` affiche ce numéro, il rejoue ceux qui le concernent et note dans
  son journal **« corrigé, vérifié »** ou **« toujours là »**.

## Trois essais en même temps (12/12/2026)

Skander, le 12/12/2026 : « on peut lancer encore deux agents avec des scénarios différents, le plus tunisien possible ».
Trois agents, trois entreprises inventées, chacune sur `dev.skanfact.tn`, chacune sur sa branche :

| Essai | Qui | Branche | Journal |
|---|---|---|---|
| **A** | Amira (Électro Nour, Sousse) et son comptable Karim | `essai-semaine` | `docs/essai-semaine/` |
| **B** | Hatem, comptable qui garde Sage, et sa cliente Dar Jerba | `essai-semaine-b` | `docs/essai-semaine/b/` |
| **C** | Si Mokhtar, grossiste en quincaillerie à Sfax | `essai-semaine-c` | `docs/essai-semaine/c/` |

Les règles, le journal et le rapport sont les mêmes pour les trois. Ce qui suit (« Les personnages », « Le mois joué »,
« Les cinq journées ») est l'essai A ; les essais B et C ont leurs personnages et leurs journées plus bas.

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

## Essai B : le comptable qui garde Sage

**Hatem**, expert-comptable à Tunis (inventé), cabinet de cinq personnes, soixante-dix dossiers. Il a tout sur **Sage**
depuis vingt ans et **n'a pas l'intention de l'abandonner** : les états financiers, la liasse et la clôture, il les fait
dans Sage. SkanFact, pour lui, c'est l'endroit où ses clients saisissent leurs pièces ; lui veut **sortir et rentrer les
données sans arrêt** : exporter les écritures du mois pour les importer dans Sage, réimporter une balance corrigée, sortir
le grand livre en Excel, reprendre les fiches clients et le plan comptable de Sage. Il est **pénible** : il vérifie chaque
total au millime entre ce qui sort et ce qu'il avait, il refuse un fichier qui ne s'ouvre pas tel quel dans Excel, il
veut ses codes de journaux et ses numéros de comptes à lui (plan comptable tunisien), il demande « et si je corrige dans
Sage, comment je le remets ? ». Il parle d'« exercice », de « lettrage », de « centralisatrice », de « FEC ».

Sa cliente : **Dar Jerba SARL**, restaurant et traiteur à Houmt Souk (inventée), qui tient sa gestion dans SkanFact
(factures de traiteur à des sociétés, achats au marché en espèces, une dizaine de salariés dont des saisonniers).

Ce qu'il prépare lui-même : les fichiers qu'il « sort de Sage » (plan comptable, balance d'ouverture au 31/12/2025,
fiches clients et fournisseurs, une écriture de régularisation), écrits par l'agent en CSV et en Excel comme Sage les
sortirait (séparateur point-virgule, virgule décimale, dates JJ/MM/AAAA, colonnes en majuscules) ; il note quand
SkanFact les refuse, les lit mal ou demande une manipulation qu'un comptable pressé ne ferait pas.

| Jour | Ce qu'il fait |
|---|---|
| 1 | Hatem crée son cabinet, invite la gérante de Dar Jerba ; reprend dans le dossier son plan comptable, sa balance d'ouverture et ses fiches tiers venues « de Sage ». |
| 2 | La gérante (jouée par l'agent) vit novembre : factures de traiteur, achats en espèces, banque ; Hatem regarde au fil de l'eau. |
| 3 | Hatem exporte tout le mois (écritures, grand livre, balance) dans chaque format proposé, et vérifie au millime qu'il retrouve les mêmes totaux qu'à l'écran ; il simule l'import dans Sage (colonnes, codes, signes). |
| 4 | Il « corrige dans Sage » (une écriture de régularisation, un reclassement) et cherche à le remettre dans SkanFact ; la paie des saisonniers ; la TVA et la retenue. |
| 5 | Va-et-vient final (réexport après correction, comparaison) et le rapport : SkanFact peut-il vivre à côté de Sage chez un cabinet qui ne le quittera pas ? |

### L'accent de l'essai B : deux dossiers hors SkanFact (Skander, 12/12/2026)

« C'est le plus réaliste » : chez un cabinet, la plupart des clients **n'utilisent pas SkanFact**. Ils apportent un
carton de pièces, un relevé de banque, un tableur ; c'est le cabinet qui tient leur comptabilité. À partir de
maintenant, **chaque mois joué commence par ces deux dossiers**, Dar Jerba passe après.

Hatem tient, **dans son cabinet SkanFact, deux dossiers dont le client n'a pas de compte** (inventés) :

| Dossier | Ce que le client apporte | Ce qui compte pour Hatem |
|---|---|---|
| **Bureau d'études Kallel** (SUARL, Sfax, ingénierie, 4 salariés) | ses factures de prestations en Word ou en PDF, une vingtaine d'achats, le relevé de la BIAT en Excel, des attestations de retenue à la source reçues de ses clients | la retenue subie (1,5 %, 15 % selon le client), la TVA collectée sur les encaissements ou les factures (À VÉRIFIER), la paie des 4 salariés, la déclaration mensuelle |
| **Quincaillerie El Amen** (personne physique, Ariana, détail, 1 vendeur) | un cahier de ventes au jour (des totaux), un sac de tickets d'achat, des chèques remis, le relevé de l'Attijari en PDF recopié à la main | les ventes saisies en totaux par jour ou par mois, les achats en espèces, la caisse, le forfait ou le réel (À VÉRIFIER), le stock de fin d'année en une ligne |

Pour chacun, chaque mois :
1. **Créer le dossier** sans entreprise SkanFact (première fois seulement), y reprendre le plan comptable, la balance
   d'ouverture au 31/12/2025 et les tiers « sortis de Sage » (les mêmes formats que pour Dar Jerba).
2. **Saisir le mois** comme un collaborateur pressé : les achats pièce par pièce, les ventes en totaux, le relevé de
   banque importé puis rapproché, les écritures de caisse, la paie. Chronométrer et compter les clics.
3. **Déclarer** : TVA, retenues, CNSS du trimestre quand il tombe ; vérifier les montants à la main.
4. **Sortir vers Sage** et comparer au millime (balance, grand livre, journal), comme pour Dar Jerba.
5. Noter à chaque fois la question d'Hatem : **« est-ce plus rapide que de le saisir directement dans Sage ? »** Si non,
   dire où il perd son temps (écran, geste, mot), c'est ce que nous corrigeons en premier.

## Essai C : le grossiste de Sfax

**Si Mokhtar**, soixante ans, grossiste en quincaillerie et sanitaire à Sfax (« Quincaillerie Ennour », inventée), trois
dépôts (le magasin, l'entrepôt de la route de Gabès, un petit dépôt à Sakiet Ezzit), huit salariés, son fils **Walid**
qui « s'y connaît en informatique ». Il travaille à la tunisienne et ne changera pas ses habitudes :
- **le crédit** : des clients artisans qui paient en fin de mois, d'autres « la semaine prochaine », un carnet de dettes ;
- **les chèques**, dont des chèques **post-datés**, et des **traites** (effets) à 30, 60, 90 jours, un chèque qui revient
  impayé ;
- des **clients sans matricule** (particuliers, plombiers au noir qu'il facture quand même au nom d'un particulier),
  d'autres avec matricule et **retenue à la source** (une société de BTP, une administration) ;
- des **remises négociées** à chaque vente, des prix différents pour l'artisan, le revendeur et le passant ;
- l'**importation** : un conteneur de robinetterie de Turquie payé en euros, dédouané (droits, FODEC, TVA à l'import :
  À VÉRIFIER), et le coût de revient qui doit en tenir compte ;
- des **bons de livraison** toute la semaine et **une facture groupée** en fin de mois pour les bons clients ;
- un **inventaire** de fin d'année entre les trois dépôts, des transferts entre dépôts, de la casse ;
- il **veut reprendre sa liste de 1 500 articles** et ses clients depuis l'Excel de son ancien logiciel (fichier
  désordonné : doublons, codes vides, prix « 12,500 » en texte, catégories mal écrites) — l'agent fabrique ce fichier ;
- il fait presque tout **au téléphone**, Walid le reste sur l'ordinateur.

Il est impatient : si une vente au comptoir prend plus d'une minute, il « reprend son carnet ».

| Jour | Ce qu'il fait |
|---|---|
| 1 | Walid crée l'entreprise et les trois dépôts, importe l'Excel des articles et des clients (et dit ce qui a coincé), règle les listes de prix ; Si Mokhtar essaie au téléphone. |
| 2 | Novembre au comptoir et au téléphone : ventes à crédit, remises, chèques, traites, bons de livraison, clients sans matricule, retenue à la source. |
| 3 | L'importation de Turquie (en euros), les transferts entre dépôts, la casse ; la facture groupée de fin de mois. |
| 4 | Les encaissements : chèques à l'échéance, traites, l'impayé, le carnet de crédit (qui me doit quoi, depuis quand) ; le stock et sa valeur. |
| 5 | L'inventaire entre les trois dépôts, ce que Si Mokhtar regarde le soir au téléphone, et le rapport : remplace-t-il le carnet et l'ancien logiciel ? |

