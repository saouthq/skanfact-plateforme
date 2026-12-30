# L'équipe de l'entreprise

*12/10/2026, lot équipe (« a » de la liste du 11/10). Le cadrage fait foi : `docs/cadrage/03-droits.md` (§ 2, les rôles ; § 3, D3 à D7 ; § 4.1, qui compte comme utilisateur). Ce document dit ce qui en est fait ;
les décisions marquées « par délégation » sont prises le 12/10/2026.*

Le serveur savait inviter, changer un rôle et retirer quelqu'un depuis la brique 46 (`0003`) ; **aucun écran ne le
proposait**. Un commerçant ne pouvait pas donner un accès à son vendeur ou à sa caissière, et la fiche des testeurs
promettait l'invitation d'une équipe que rien ne permettait.

Le code : la base `base/migrations/0079_equipe_entreprise.sql` (`socle.inviter` refait, `socle.annuler_invitation`,
`socle.apercu_invitation`), les routes `serveur/routes/socle.ts` (`GET /equipe` complété, `DELETE …/invitations/:id`,
`POST /invitations/apercu`), l'écran `web/public/plateforme/equipe.js` et `equipe.css`, branché dans les Paramètres de
la v10 par `web/v10/equipe-entreprise.txt` et `pont.js` (`dessinerEquipe`), et l'entrée de l'invité dans
`web/src/App.tsx` et `web/src/ecrans/Inscription.tsx`. Les tests : `tests/socle/api.test.ts` (l'API) et
`tests/web/equipe-entreprise.test.ts` (à la souris, de l'invitation au retrait).

## Ce que fait le lot

**E1. Un onglet « L'équipe » dans les Paramètres, après « Mon entreprise », pour qui gère l'équipe** : le propriétaire et
un administrateur (03 D3 : ce qui n'est jamais à portée ne se montre pas). Un commercial, un caissier ou la comptabilité
interne n'ont ni l'onglet, ni son entrée dans la palette, ni le panneau dans la recherche des réglages. La base refuse de
toute façon leurs gestes.

**E2. Une ligne par personne** : son initiale, son nom et son adresse, ses rôles en pastilles, et un seul bouton
« Actions » (règle 7.29.0 de la v10). Les propriétaires d'abord, le plus ancien en tête, puis les administrateurs, puis par
nom. Personne ne change ses propres rôles (D6), et ceux d'un propriétaire ne se changent pas : la propriété se cède (D4) ou se
partage (E10). Les invitations qui attendent suivent, avec leur adresse, les rôles prévus et la date où leur lien cesse de valoir.

**E3. Inviter : une adresse et des rôles cochés, aucun d'avance** (D5 : on élargit un droit en le décidant). Chaque rôle
porte sa phrase (03 § 2) ; les cases vont du plus étroit au plus large, « Administrateur » en dernier. Plusieurs rôles se
cumulent (D7). « Serveur » attend la restauration (vague 1) : il ne se propose pas encore, et se lit quand quelqu'un l'a.
Les refus se disent sur la case : une adresse mal formée, aucun rôle coché, la personne qui fait déjà partie de l'équipe
(« change ses rôles dans la liste » : accepter une invitation remplaçait ses rôles en silence), soi-même.
L'adresse est rangée en minuscules : c'est elle que la personne tapera pour entrer.

**E4. Une invitation par adresse.** Réinviter une adresse qui a déjà une invitation en attente la **remplace** : l'écran
montre une ligne par personne, et l'ancien lien ne vaut plus. C'est aussi le geste « Donner un nouveau lien » quand la
personne a perdu le premier. Une invitation qui attend s'annule (« Annuler l'invitation ») ; déjà acceptée, elle ne
s'annule plus : la personne est dans l'équipe, et c'est elle qu'on retire.

**E5. L'invitation part par e-mail, de SkanFact ; le lien reste en secours** (décidé par Skander le 15/10/2026, 1.26.0 ;
`docs/console.md` C42). *Jusqu'à la 1.25.0, le serveur n'envoyait rien.* SkanFact envoie l'e-mail à l'adresse invitée ;
juste après, l'écran dit « L'invitation est partie » et montre aussi le lien **une seule fois** (la base n'en garde que
l'empreinte) avec « Copier le lien », « Envoyer par WhatsApp » et « Envoyer par e-mail » (sa messagerie, préremplie),
s'il ne trouve pas l'e-mail. **Ce qui part chez le relais, compté et décidé** : l'adresse invitée, le nom de qui invite,
l'entreprise, les rôles, le lien et sa date de fin — ni le matricule, ni l'adresse de qui invite. Sans relais, rien ne
part et l'écran le dit. Le lien vaut **7 jours, une seule fois, et seulement pour l'adresse tapée**.

**E6. Qui ouvre le lien sans être connecté sait où il va** (par délégation). Sans cela, la personne créait son compte avec
son adresse de tous les jours, et l'invitation lui était refusée au bout du chemin (« envoyée à une autre adresse »).
L'application demande au serveur ce que dit le lien (`POST /invitations/apercu`, public, limité par adresse IP comme les
autres portes publiques) : l'entreprise (ou le cabinet), qui invite, l'adresse réservée, la date de fin — rien de plus,
et rien du tout pour un lien qui ne vaut plus (déjà servi, annulé, remplacé, passé, inventé : la même réponse). Le lien
est le secret ; qui le tient n'apprend que ce que le message qui le portait disait déjà.
- L'écran d'arrivée est **« Créer un compte »**, l'adresse déjà remplie, avec la phrase « (qui) t'invite à rejoindre
  (l'entreprise) sur SkanFact. Crée ton compte avec l'adresse … : l'invitation lui est réservée » et, à côté, ce qui va
  se passer en deux étapes. Qui a déjà un compte le dit au-dessus du formulaire (« J'ai
  déjà un compte », 1.390.455, `docs/entree.md`) et se connecte, où la même phrase l'attend.
- Un lien qui ne vaut plus mène à « Se connecter », avec la phrase qui dit pourquoi et à qui redemander.
- Une fois connecté, l'invitation s'accepte toute seule et ouvre l'entreprise (le chemin de la brique 46).

**E7. Changer les rôles, retirer.** « Changer ses rôles… » rouvre les cases, cochées comme aujourd'hui. « Retirer de
l'équipe… » demande d'abord, en disant ce qui reste : ce que la personne a fait garde son nom, la trace ne s'efface pas,
son compte reste le sien ; le serveur lui refuse l'entreprise dès sa requête suivante. Réinvitée plus tard, elle revient avec les rôles qu'on lui
coche.

**E8. Ce qui part vers le serveur, compté** (règle du projet). Inviter : l'adresse et les rôles. Changer : les rôles.
Retirer, annuler : rien d'autre que l'identifiant. L'aperçu : le lien. Chez le relais d'e-mails : ce que dit E5, rien de plus.

**E9. Qui a fait quoi se lit sur la pièce** (1.390.480, constat 96 de la session vidéos). L'aide promettait « tu verras qui a émis,
qui a encaissé », et l'historique d'une facture n'écrivait aucun nom. Il les écrit : qui l'a faite, émise, envoyée, encaissée, relancée,
annulée ; sur un achat, qui l'a saisi, réglé, reçu, qui a joint le papier.
- **Le serveur est seul à le savoir**, et il le savait déjà : l'auteur d'une pièce, d'un règlement, d'un fichier, d'un accord, et la trace.
  `socle.qui_sur_la_piece` (base `0327`) le rassemble ; l'écran le demande à l'ouverture de l'historique
  (`GET …/dossier-v10/qui/documents|purchases/:cle`, `serveur/v10/qui.ts`), avec le droit de voir la pièce et rien de plus. Aucune donnée
  nouvelle ne se garde ni ne part : les noms des gens de l'équipe, à quelqu'un de l'équipe.
- **Ce qui ne se sait pas reste sans nom.** Avant la 1.390.480, la trace d'un changement ne disait pas lequel (un envoi, une relance) : la
  ligne se tait, sauf si une seule personne a jamais touché la pièce (`seul`).
- **Un geste noté plus tard dit les deux jours** : un paiement du 20 tapé le 24 se lit « 20/12 · noté le 24/12 par Karim ».
- **L'accord d'une remise ou d'un encours est dans l'historique** : qui l'a demandé, qui l'a donné, et combien (`docs/accords.md`).
- Sans réseau, l'historique se lit comme avant, sans les noms.

Tests : `tests/v10/qui-a-fait-quoi-1390-480.test.ts` (la base et l'API), `tests/web/qui-a-fait-quoi-1390-480.test.ts` (à l'écran).

**E10. Deux propriétaires** (1.390.501, base `0336` ; Skander, 30/12/2026 : « il faut que j'aie exactement ce qu'un propriétaire a »). Un père ouvre
l'entreprise à la place de son fils ; deux associés la tiennent ensemble. L'administrateur a presque tout, mais l'abonnement, le choix du comptable et la
propriété restaient à un seul.
- **« Nommer copropriétaire… »**, dans le menu d'un membre, à un propriétaire seulement. C'est le **même rôle** (`proprietaire`) : les mêmes écrans, les mêmes
  droits, partout, sans une exception de plus dans les gardes. La personne est déjà dans l'équipe et ne perd rien : pas d'accord à attendre. On n'invite pas
  quelqu'un directement copropriétaire : un lien parti à la mauvaise adresse donnerait l'entreprise.
- **L'ancienneté départage** (`socle.membre.proprietaire_depuis`). Le plus ancien peut reprendre la propriété à celui qui l'a reçue après lui (« Reprendre… » : il
  redevient administrateur) ; jamais l'inverse, sinon nommer quelqu'un serait lui donner le pouvoir de prendre l'entreprise. Sous la liste, une phrase dit à
  chacun de quel côté il est.
- **Chacun renonce à la sienne** (« Renoncer… ») tant qu'il en reste un autre ; le dernier ne la quitte pas (D4). Deux propriétaires qui renoncent au même instant :
  un seul y arrive (un verrou par entreprise).
- **La cession reste** : chacun cède SA place, avec son rang. Les demandes de l'un n'effacent pas celles de l'autre.
- **Ce que le serveur fait au nom du propriétaire** (envoyer à la TTN, enregistrer un paiement en ligne, émettre un contrat, adresser la facture d'abonnement) se
  fait au nom du premier (`socle.premier_proprietaire`), une fois. La console nomme ce premier propriétaire, pas le plus ancien membre.
- **La reprise** (`docs/console.md` C35) prévient chaque propriétaire qui perdrait l'entreprise ; l'un des deux peut être le repreneur.

**E11. Un administrateur a l'accueil du propriétaire** (1.390.501 ; remplace la 1.390.290 et la 1.390.455, qui lui montraient une carte à la place). La même
entreprise, donc les mêmes premiers pas, sauf « Invite ton comptable », qu'il ne peut pas faire ; une réponse à la porte du débutant vaut pour les deux
(`accueilVu`, gardé dans l'entreprise). La carte se masquait, et ne laissait qu'une page vide : c'est ce que Skander a vu. L'accueil n'est plus jamais vide : sans
pièce ni premiers pas, il dit la suite.

Tests : `tests/socle/api.test.ts` (les règles, le renoncement simultané), `tests/console/echanges.test.ts` (la console, la reprise),
`tests/web/coproprietaire-1390-501.test.ts` (à la souris et au doigt).

## Ce qui n'est pas fait, et pourquoi

- **Le prix à la quatrième personne** (03 § 4.1 : « l'écran dit **avant** l'envoi ce que coûte l'utilisateur en plus,
  avec le bouton qui l'ajoute »). L'abonnement ne compte pas encore les utilisateurs : il n'y a rien à ajouter ni à
  annoncer. À faire avec la facturation des offres (`07`), le même jour que le compte des utilisateurs (un caissier qui ne
  travaille que sur les caisses ne compte pas).
- **Prévenir le propriétaire** d'un geste sensible fait par un administrateur (03 D7). Les gestes le déclarent
  (`prevenirProprietaire` dans `serveur/porte/gestes.ts`) ; **rien ne lit ce drapeau**, pour aucun geste. À brancher sur
  l'alerte par e-mail de la messagerie (brique 78), sans contenu.
- **Les collaborateurs d'un cabinet** : leur équipe a son propre écran dans le Cabinet ; ce lot ne touche que
  l'entreprise.

## Ce que le parcours à la souris a trouvé

- Les pastilles de rôles changeaient de place d'une ligne à l'autre selon qu'elle portait un menu : chaque ligne est sa
  propre grille, aux colonnes de largeur fixe (10.12.0).
- L'invité arrivait sur « Bon retour » sans savoir où il allait ni avec quelle adresse entrer : l'aperçu (E6).
- L'adresse s'affichait telle que tapée (majuscules) dans le message préparé, alors que la base la range en minuscules :
  le message dit maintenant celle que la personne devra taper.
- L'accueil d'un commercial défilait de côté (une rangée de boutons sans retour à la ligne, `ecrans.css`).
- Encore à régler (lot « b ») : un commercial voit dans les Paramètres « Il manque 2 informations » et « Revoir
  l'assistant », qui ne le concernent pas.
