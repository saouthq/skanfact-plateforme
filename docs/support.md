# Le support de SkanFact

*Support S1, 13/10/2026 (version 1.3.0) ; l'accès au dossier, Support S2 (version 1.4.0). Le cadrage : `docs/cadrage/10-console.md` § 2.7 (le support), 01 § 18
(« ticket_support »), 03 § 5 (qui voit quoi). La console : `docs/console.md` C29.*

Une personne d'une entreprise écrit à l'équipe SkanFact depuis son application ; l'équipe lui répond depuis la console ;
la réponse se lit dans l'application. Une demande arrivée ailleurs (un e-mail, un message WhatsApp, un appel) se **note**
dans la console, au nom d'une personne de l'entreprise, qui la retrouve dans son application avec la réponse.
**Le support ne voit rien du dossier d'un client** — seulement ce que la personne a écrit — **tant que le client ne l'a
pas accordé** (Support S2, plus bas) : l'équipe le demande depuis la console, avec son motif ; le propriétaire ou un
administrateur l'accorde dans son application, quelques heures ; chaque page ouverte est notée et se relit. Depuis la
1.390.484, l'accès se demande au choix : pour **lire**, ou pour **modifier** à la place du client.

## Où ça vit

| Quoi | Où |
|---|---|
| Les demandes, leurs messages, chaque contrôle | `base/migrations/0095_support.sql` |
| Les routes de la personne | `serveur/support/routes.ts`, ses gestes `serveur/support/gestes.ts` |
| L'alerte par e-mail | `serveur/support/postier.ts` (le tour du postier de la messagerie) |
| Les routes de la console, ce qu'elle lit et range | `serveur/console/routes.ts`, `serveur/console/support.ts` (pur) |
| L'écran de la console (1.390.476) | `web/console/src/ecrans/Support.tsx` (la file, ses vues, la recherche), `SupportFil.tsx` (la conversation, la réponse), `SupportCote.tsx` (le client à côté), `SupportFenetres.tsx`, `Reporter.tsx` ; ses mots dans `web/console/src/support.ts` (pur) ; l'onglet « Demandes » de la fiche d'un client |
| Reporter, chercher, ce que l'équipe a fait, passer la main | `base/migrations/0323_support_partage.sql` |
| Côté client | `web/v10/support.txt` (la fenêtre de l'Aide, la pastille, la page), `web/public/plateforme/support.js` et `.css` |
| L'accès au dossier (S2) : la base | `base/migrations/0096_acces_support.sql` (les accès, chaque page lue, intouchable) |
| … le serveur | `serveur/support/acces.ts` (pur), les routes des deux côtés (`serveur/support/routes.ts`, `serveur/console/routes.ts`) |
| … la console | `web/console/src/ecrans/AccesDossier.tsx` (la bande d'une conversation, la carte de la fiche) |
| … l'application de l'entreprise | `web/v10/acces-support.txt`, `web/public/plateforme/acces.js` et `.css` (le bandeau, le panneau) |
| … la lecture du support | `web/public/plateforme/pont.js` (le mode lecture), `poste.js` (rien sur le poste) |
| Les tests | `tests/support/` (l'API, la lecture pure, `acces.test.ts`), `tests/console/support-partage.test.ts`, `support-en-mots.test.ts`, `tests/web/support.test.ts`, `support-boite-1390-476.test.ts` et `acces.test.ts` (à la souris) |

## Les règles

- **Une demande appartient à une entreprise ET à la personne qui la pose.** Chacun ne lit que SES demandes, dans
  l'entreprise de la route : ni un collègue (on élargit un droit en le décidant, 03 D4), ni la voisine, ni une autre
  entreprise de la même personne. Jamais une clé de l'API : le support se tient entre personnes. La base le tient
  (`support_exiger`, `support_ma_demande`), les routes ne font que l'appeler.
- **Ce qui part avec une demande, compté et décidé** : le sujet (3 à 140 caractères, sans `<` ni `>`), le texte, la
  version de l'application et le **nom** de la page où était la personne (« factures »). Jamais un identifiant, jamais
  une donnée du dossier. Un champ de plus est refusé.
- **Un double envoi n'ouvre pas deux demandes** : le même sujet et le même texte, dans les cinq minutes, rendent la
  demande déjà posée.
- **Un message ne se modifie ni ne s'efface** (la base le refuse) : on en écrit un autre. Une réponse de l'équipe peut
  citer un **article de l'Aide** de l'application, par son identifiant seulement (le texte vit dans l'Aide, une seule
  source) ; un article que l'Aide n'a pas est refusé.
- **Qui la suit, sa priorité, l'attente de la technique** (1.22.0 ; `docs/console.md` C38 ; 0115) : la première réponse
  la donne à qui l'écrit ; on la prend ou on la confie (la direction ou le support) ; urgente, une réponse dans les deux
  heures (À VÉRIFIER) ; en attente de la technique, elle quitte les demandes à répondre jusqu'à ce que le client
  réécrive ou que la technique réponde (elle n'ouvre ni le support ni le journal : on le lui dit soi-même, et la fenêtre le rappelle, 1.390.530). Chaque geste au journal : prendre, confier et reporter se font d'un clic, et le journal dit alors d'où ils
  viennent ; les autres demandent leur motif.
- **Reportée à un jour** (1.390.476 ; 0323) : « je le rappelle lundi ». Elle quitte la file et l'accueil, y revient ce jour-là même si notre mot était le
  dernier, et **plus tôt si le client réécrit** ; notre réponse et la clôture mettent aussi fin au report. De demain à trente jours. **Un client qui attend
  notre réponse ne se fait pas oublier** : demain au plus, et une urgence sans réponse ne se reporte pas, on lui écrit d'abord un mot. Reportée depuis
  l'accueil ou depuis le Support, c'est la même chose : le report est sur la demande.
- **Quelqu'un quitte l'équipe, ou passe à la technique** (0323) : la direction choisit qui reprend ses demandes ouvertes, ou personne (elles redeviennent à
  prendre). Les closes restent à son nom : c'est son travail. La conversation dit qui la suit maintenant, jamais pourquoi la personne est partie.
- **Close par la personne** (« C'est réglé ») ou **par l'équipe** (avec son motif) ; une demande close **se rouvre quand
  la personne réécrit**, avec tout ce qui s'est déjà dit. L'équipe ne répond pas à une demande close : elle la rouvre
  d'abord, avec son motif.
- **Une entreprise en lecture seule écrit quand même au support** (`support.ecrire` est ouvert dans la politique de
  lecture seule) : c'est souvent là qu'on en a besoin.
- **L'alerte par e-mail ne porte rien de la réponse** : un objet et un texte fixes, l'adresse de l'application ; ni la
  réponse, ni son auteur, ni le sujet, ni l'entreprise (comme l'alerte de la messagerie). Elle part **cinq minutes**
  après une réponse non lue, **une fois par réponse**, un seul e-mail par personne et par tour, à une **adresse
  vérifiée** d'une personne **encore membre** de l'entreprise. Une demande close ne prévient plus.

## Dans l'application de l'entreprise

- **« Écrire au support »** dans l'Aide (la fenêtre de la v10, réécrite par `web/v10/support.txt`) : le sujet, ce qui se
  passe, puis la page de la demande. « Tes demandes au support » (`#/support`) : la liste, la conversation, la réponse
  (Ctrl + Entrée envoie), « C'est réglé ».
- **Ce qui attend se voit partout** : la pastille de l'Aide compte les réponses à lire ; un bandeau en haut de chaque
  page nomme la demande et mène à « Lire la réponse ». Relu chaque minute tant que la page est visible ; la page des
  demandes se relit toutes les trente secondes et au retour sur l'onglet.
- **Une réponse se marque lue quand elle est à l'écran**, page visible — et une **seconde** réponse sur la même demande
  aussi : la lecture se note par demande ET par nombre de messages (vu le 13/10/2026 : notée une fois par demande, la
  pastille restait allumée sur une réponse ouverte à l'écran).

## Dans le Cabinet (1.332.0 ; base 0206)

- **Le même support qu'une entreprise.** Un membre actif du cabinet écrit depuis l'Aide (« Écrire au support »), depuis
  une question que l'Aide ne trouve pas (« Poser ma question au support », la question déjà écrite), ou depuis Réglages
  → L'application → Aide et dépannage (« Écrire au support… », « Proposer une amélioration… », « Tes demandes au
  support »). La réponse revient dans le Cabinet, sur la même page que l'entreprise (`plateforme/support.js`), son
  chemin partant du Tableau de bord ; la pastille de l'Aide et le bandeau l'annoncent ; l'e-mail d'alerte est le même.
- **La demande appartient au cabinet ET à la personne** (`demande_support.cabinet`, exclusive de `entreprise`) : les
  routes `/cabinets/:cabinet/support…` (les gestes personnels `compte.cabinets.voir` pour lire, `compte.cabinet.gerer`
  pour écrire), et la base refait chaque contrôle (`support_cab_exiger` : un membre actif du cabinet de la route, jamais
  une clé de l'API). Chacun ne lit que SES demandes : ni un collègue, ni un autre cabinet de la même personne.
- **Ce qui part avec**, compté et décidé : le sujet, le texte, la version du Cabinet et le NOM de la page où l'on
  travaillait (pas l'Aide ni les Réglages par où l'on passe pour écrire) ; jamais un client, un dossier, un montant.
  Le pont du Cabinet les envoie par sa pièce `modules/socle/pont/cabinet.js` (`window.cabinet.supportEnLigne`).
- **La console** dit qu'une demande vient d'un cabinet (la puce « cabinet », le nom du cabinet, le lien vers sa fiche),
  nomme sa page avec les mots du Cabinet (« le tableau de bord du cabinet », « les échéances »…), et y répond comme à
  une entreprise. **Ses réponses types sont l'Aide du Cabinet telle qu'il la voit en ligne** (`v10/cabinet/cabguide.js`,
  sans les articles du bureau que le pont retire, `ARTICLES_ABSENTS`), pas celle de l'entreprise :
  un article de l'entreprise cité à un cabinet serait un lien vers rien ; la route de réponse le refuse, et c'est la base
  qui dit si la demande vient d'un cabinet (`console_demande_du_cabinet`) avant de juger l'article. Ce qu'elle ne fait
  pas pour un cabinet : l'accès au dossier (un cabinet n'a pas de dossier à ouvrir au
  support), la fiche client, et « noter une demande reçue ailleurs » au nom d'une personne du cabinet.

## Dans la console (C29)

- **La page Support** (`#/support`, la direction et le support ; la technique n'y lit rien), une boîte partagée en trois colonnes (1.390.476) : à gauche, la
  file ; au milieu, la conversation et la réponse ; à droite, le client et la personne. **À l'ordinateur, l'écran tient dans la fenêtre** : la page ne défile
  pas, chaque colonne défile seule, et le dernier message, le champ et « Envoyer » restent à l'écran. Moins large, le client passe sous la file. Au
  téléphone, la file OU la conversation ; « Les demandes » et « Précédent » rendent la file.
- **Une vue dit où est la balle** : « À répondre », « Chez le client », « Reportées », « Chez la technique » (quand il y en a), « Closes ». Une demande n'est
  que dans une vue ; « À moi » les traverse. Celle qu'on lit reste sous les yeux quand elle change de vue : on lui répond, elle ne s'enfuit pas.
- **La conversation raconte aussi l'équipe**, dans l'ordre : qui la suit, reportée à quand, passée à la technique, close, avec les mots de qui l'a fait ; les
  notes privées y sont, d'une autre couleur (« vu par l'équipe seulement »). Un geste fait d'un clic ne prête aucun mot à personne. En tête, l'état, l'heure
  visée, et si notre réponse est lue.
- **Chercher** : un numéro (« S-0214 »), un client, une personne, un mot de la conversation, sans accents, closes comprises. Le mot trouvé se lit sous l'objet
  quand rien d'autre ne dit pourquoi la demande est là.
- **Répondre et clore d'un seul geste** (« Et ensuite »). Renvoyée après une coupure, la même réponse ne part ni ne clôt deux fois.
- **À droite** : où en est ce client (son abonnement, ce qu'il doit, sa dernière visite), la personne et le téléphone de la propriétaire, le mot épinglé sur sa
  fiche, ce qu'il a demandé avant, l'accès à son dossier avec son accord, et où passer la main si c'est un défaut.
- **Le rang** (`ranger`) : les demandes **sans réponse au-delà de leur délai** d'abord (la plus ancienne), puis celles qui attendent notre réponse (les urgentes
  devant), celles qu'on avait reportées à ce jour, la technique, le client (la plus récente), les reportées (la première à revenir), les closes. Une demande
  attend depuis le premier mot du client resté sans réponse. L'accueil, le menu et la fiche comptent par la même fonction (`compter`).
- **Les réponses types** : nos réponses validées qui parlent de la même chose, puis **les articles de l'Aide que le client a sous les yeux** (lus dans
  `web/public/v10/guide.js`) : celui de la page d'où il a écrit, puis ceux qui partagent des mots avec sa demande ; trois en tout, le reste sous « Toutes »
  (la touche « / »). Un clic sur un article joint l'article et, sur une réponse vide, pose « Bonjour {prénom}, » avec le curseur
  sur la ligne vide ; tout autre article se joint en pied.
- **L'écran se relit toutes les trente secondes et au retour sur l'onglet** (`useRelireQuandOnRegarde`), avec la
  pastille de « À décider » — **sauf sous les doigts** : une fenêtre ouverte, ou une réponse en train de s'écrire.
- **Une réponse et une note commencées sont gardées par demande**, chacune dans son onglet : changer de demande ne les perd pas ; si la personne clôt la demande
  pendant qu'on écrit, l'écran le dit (« ta réponse commencée est gardée ») et « Rouvrir… » la rend.
- **Noter une demande reçue ailleurs** : avec « + » en haut de la file (on tape le nom, ou le téléphone de qui appelle : la personne est alors déjà choisie),
  ou depuis l'onglet « Demandes » de la fiche du client, au nom d'un membre
  actif de son entreprise, avec le canal (e-mail, WhatsApp, téléphone).
- **Le journal** garde chaque geste (`support.noter`, `support.repondre`, `support.clore`, `support.rouvrir`) avec le
  sujet ou le motif — **jamais le texte des messages**.

## L'accès au dossier (Support S2)

« Ma TVA de septembre ne tombe pas juste » ne se répond pas sans voir les chiffres. Le support les **demande** ; le client
**décide**.

- **Demander** (console : la direction et le support ; la technique et le commercial non) : depuis la conversation d'une
  demande (une bande sous son en-tête) ou depuis l'onglet « Ses demandes » de la fiche du client, avec un **motif** de
  3 à 300 caractères, que le client lit tel quel. **La direction choisit à chaque demande : lire, ou modifier** (1.390.484) ;
  rien n'est coché d'avance, et le support ne demande qu'à lire. Une seule demande en cours, ou un seul accès qui court,
  **par membre et par entreprise**. Celui qui a demandé (ou la direction) **retire sa demande** ou **rend l'accès** (« J'ai fini »).
- **Décider** (application : le **propriétaire** ou un **administrateur**, une personne, jamais une clé de l'API) : la
  demande s'affiche **en haut de chaque page**, avec qui demande et pourquoi, et trois boutons — **2, 24 ou 48 heures**
  (la base accepte de 1 à 48) — ou « Refuser ». À qui demande à **modifier** : 2 ou 24 heures, **« Lire seulement »**, ou
  « Refuser ». Un accès qui court reste dit en haut de chaque page, avec l'heure de fin, « Voir ce qui a été lu » (ou
  « fait ») et « Retirer ». Le panneau **« Le support de SkanFact »** (Réglages › Confidentialité) garde chaque accès, son
  motif, sa réponse, **chaque page ouverte avec l'heure**, et **ce qui a changé**.
- **Lire** : « Ouvrir le dossier (lecture) » (« Ouvrir en lecture » dans la bande d'une conversation) ouvre **la même
  application que le client**, dans un nouvel onglet, sur
  l'adresse de la console (`/v10/?e=…&support=…`) ; la session de la console passe à cet onglet, jamais dans l'adresse.
  Une bande ambrée en haut de chaque page dit à qui est ce dossier, jusqu'à quand, et que rien ne s'enregistre ; la page
  n'invite pas à sa visite guidée (elle n'est pas celle de qui la lit).
- **La page du client, sans rien qui parle à un membre de son équipe** (1.390.483, captures de Skander du 29/12/2026) : ni
  « Bonjour », ni « ton rôle te laisse lire… », ni « Guide-moi », ni changer d'entreprise, ni un geste que le pont refuserait
  (« Modifier la pièce », « Enregistrer un règlement »…). Le pied de la barre dit **qui lit** ; son menu ramène à la console. La
  bande **tient** : une page qui se dessine en deux temps (un écran chargé à la demande, les Réglages) l'emportait
  (`acces.js`, `tenir` ; la même chose pour la demande et l'accès chez le client). Ce que l'application range d'elle-même en
  s'ouvrant est refusé **sans fenêtre d'alarme** ; un geste refusé dit sa phrase.
- **La console voit la réponse du client sans qu'on la recharge** (1.390.483) : toutes les dix secondes tant qu'elle l'attend,
  chaque minute ensuite, avec un mot quand il ouvre ou refuse.
- **En lecture seulement, et ce que lit un membre « Lecture »** : le serveur filtre le dossier par ce rôle (jamais la
  paie) ; le pont refuse tout autre appel et toute écriture (« rien ne s'enregistre ici, et rien ne part chez le
  client ») ; le poste n'écrit rien (aucune copie locale, aucune base du navigateur) ; la messagerie et le support du
  client n'existent pas dans cet onglet.
- **Modifier, avec l'accord du client** (1.390.484 ; base 0328 ; Skander, 29/12/2026 : « je vais devoir aider des gens, je pense
  à importer leurs trucs »). « Ouvrir et modifier » ouvre la même application, sous une **bande rouge** et un trait rouge en
  haut de la fenêtre. Ce qui tient ce droit :
  - **une session à part** : la console en rend une à l'onglet (`POST /console/support/acces/:id/entrer`), qui ne sert **qu'à
    cette entreprise et pour cet accès**. À chaque requête, la base revérifie que l'accès court, qu'il est à cette personne,
    et qu'elle est toujours dans la direction. Retiré, rendu, échu, ou une heure sans rien faire : la page se ferme sur sa
    raison ; après une heure sans rien faire, elle se rouvre d'un clic. Ses autres sessions n'y voient rien, et celle-ci ne
    voit rien d'autre (de son compte, son nom) ;
  - **sous son nom**, avec les droits d'un administrateur, **paie et fichiers joints compris** (la lecture, elle, ne les
    montre pas). Aucun « se connecter en tant que » ;
  - **ce qui gouverne et engage l'entreprise reste au client** : son équipe, son cabinet, son abonnement, ses clés, l'export
    complet, la signature électronique, les messages à son comptable, les codes de caisse, l'accès du support lui-même ;
    le **RIB**, le **cachet** et la **signature** de sa fiche. La porte du serveur le refuse (`horsSupport`), la base aussi
    pour l'équipe, le mandat, les clés et l'accès ; l'écran ne le propose pas ;
  - **ce qui a changé se compte** : chaque objet touché se note sur l'accès (`plateforme.changement_support`), et chaque ligne
    de la piste d'audit porte l'accès qui l'a permise. Le client lit « 3 articles ajoutés, un client changé » en haut de son
    application, puis une dernière fois quand c'est fini (« J'ai vu »). Il lit **ce qui reste**, une fois par objet : un import
    annulé puis refait compte ce qui est là, un article ajouté puis corrigé est un article ajouté. Ce que l'application range
    d'elle-même en s'ouvrant ne se dit pas, ni la marque que chaque suppression laisse aux autres postes (0335 : « 248 autres éléments ajoutés »
    s'ajoutait à « 248 articles retirés »). La trace, elle, garde tout ;
  - **un lot de factures confié au serveur se lit jusqu'au bout** : l'IA lit les photos une par une, après coup. Pendant
    l'accès, au nom de la personne du support ; une fois l'accès fini (rendu, retiré, échu), au nom de la personne de
    l'entreprise qui l'avait accordé (`achats.lecture_au_nom_de`). Elles arrivent dans « À vérifier », où rien ne compte
    avant que l'entreprise les garde ;
  - **sans le fichier du support** (`plateforme/acces.js`, un chargement coupé), l'application du client s'ouvre et travaille :
    ni bandeau, ni modification ;
  - **rien ne reste sur l'ordinateur du support** (`poste.js`), et sa propre session de l'application n'est pas touchée.
- **Chaque page lue est notée** : son **nom** (« factures ») et l'instant — ni le contenu, ni un identifiant. Une page
  relue dans la minute ne se note pas deux fois. Ces lectures ne se modifient ni ne s'effacent (la base le refuse) :
  c'est la trace que l'entreprise relit.
- **L'accès se ferme tout seul à sa fin** (l'état se déduit de l'heure, personne n'a à le fermer) ; retiré par le client,
  il se ferme **tout de suite** : la lecture suivante est refusée, et l'onglet du support le dit et se vide. Échu, retiré,
  refusé ou rendu, la console le dit en une ligne (« Dernier accès au dossier retiré aujourd'hui, 14:05 par Lina ») et propose
  de redemander.
- **Le journal** : côté console `support.acces_demander` et `support.acces_clore` (avec le motif) ; côté entreprise
  `socle.support.autoriser` (accorder, refuser, retirer, avec l'état avant et après). Jamais le contenu d'une page lue.

## Ce que le support ne fait pas

Les pièces jointes ; une réponse en anglais (l'alerte part en français) ; une catégorie et un délai de résolution par
demande (la priorité et le délai de première réponse existent depuis 1.22.0, C38) ; ouvrir le dossier d'un client sans son
accord, ni faire à sa place ce qui le gouverne ou l'engage (plus haut) ; prévenir le client par e-mail d'une demande
d'accès (elle l'attend en haut de chaque page de son application).

## À VÉRIFIER

- Le délai de 24 heures avant « sans réponse » est une promesse au client : à confirmer avec Skander avant de l'écrire
  sur le site.
- Les durées proposées (2, 24, 48 heures) et le plafond de 48 heures (le cadrage dit « 48 heures ») : à confirmer.
- En lecture, le support lit ce que lit un membre « Lecture » (jamais la paie) ; pour modifier, tout le dossier : faut-il un
  jour que le client choisisse les parties qu'il ouvre ?
- L'accès à la paie d'un client (des salaires, des identités) pendant une modification : à relire avec la déclaration INPDP.
- Une demande d'accès ne prévient pas le client par e-mail : s'il n'ouvre pas son application, la demande attend. À
  décider s'il faut une alerte (sans le motif, comme celle d'une réponse).
