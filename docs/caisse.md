# La caisse

*01/10/2026, brique 115. Décidé par Skander le 01/10/2026 : la caisse commence maintenant (étape 4 avancée), parce que
son homologation est le jalon le plus incertain. Le cadrage fait foi : `docs/cadrage/01-modele-de-donnees.md` § 10,
`03-droits.md` § 2.1 (« Caisse »), `04-hors-ligne-et-synchro.md` § 3.1, `05-obligations-legales.md` § 3.7.*

## Le cahier des charges de l'administration : À VÉRIFIER

Une caisse homologuée (plateforme NACEF du ministère des Finances, homologation.nacef.tn) comprend un **module de
saisie** et un **module de sécurisation des données fiscales** qui protège les données et les **transmet** au système
central ; elle produit un **rapport de clôture journalier** électronique et ne permet ni de modifier ni de supprimer
une vente enregistrée (presse, octobre 2025). Le **cahier des charges techniques et fonctionnelles** se télécharge sur
la plateforme, après l'inscription du fournisseur (démarche en cours, père de Skander) ; le site n'est pas joignable
depuis la session de travail. On construit donc d'abord **ce qui n'en dépend pas**. **À VÉRIFIER** avec le cahier :
le chaînage et la numérotation exigés, le délai de transmission, le hors ligne, le Z, les mentions et le QR code du
ticket, ce qui est homologué (logiciel, matériel, une caisse dans un navigateur ?). Tant que la caisse n'est pas
homologuée, rien ne la dit « certifiée ».

## Ce que fait la brique 115 : encaisser en ligne

**T1. Le geste** `caisse.ticket.encaisser` (module Caisse) : le propriétaire, l'administrateur, le **caissier** ; jamais
le commercial (il émet des factures, pas des tickets), jamais une clé de l'API (une personne au comptoir).

**T2. Le serveur numérote et scelle le ticket.** L'écran de la v10 fait le ticket comme avant (`ticketDeCaisse` : le
panier, le mode, le reçu, le rendu) ; il part **sans numéro** à `POST …/dossier-v10/ticket`. Le serveur le numérote
dans **sa série** (`TIC-AAAA-NNN`, créée au premier ticket : un ticket ne prend jamais un numéro de facture, sinon la
série légale des factures aurait des trous), le scelle comme une facture (montants en entiers, pièce émise, maillon du
journal), et enregistre son **paiement dans le même geste**. Un ticket est payé en entier : un paiement qui ne fait pas
le total ne vend rien, et **aucun numéro n'est pris** (tout s'annule).

**T3. Un passant achète « au comptoir »** : une fiche à part, la même pour tous les passants ; un ticket avec un client
prend la fiche du client **du dossier** (jamais celle de l'écran).

**T4. Les chemins ne se croisent pas** : un ticket ne passe pas par la route des factures (refusé), et une facture
émise par l'API ne prend jamais un numéro de la série des tickets. Un ticket n'a pas de fichier de facture électronique
(TEIF) ; un client qui veut une facture pour son ticket : une brique suivante.

**T5. L'écran** : « Encaisser » ne se refuse plus ; le toast dit le numéro donné par le serveur (« Ticket TIC-2026-001
encaissé — à rendre 1,610 DT ») ; le bilan du jour et la liste des tickets lisent les tickets du serveur. Sans réseau,
l'encaissement se refuse avec sa phrase (la caisse hors ligne vient ensuite).

## Ce que fait la brique 116 : la session, son appareil, le Z (01/10/2026)

**S1. Une caisse, un appareil.** La caisse s'**ouvre** (`POST …/caisse/ouvrir`, geste `caisse.session.ouvrir` : P, A,
caissier) sur l'appareil connecté, avec le **fond de caisse** (les espèces déjà dans le tiroir). Elle est alors tenue
par **cet appareil seul** jusqu'à sa fermeture : personne ne la rouvre, et aucun ticket ne s'encaisse d'un autre appareil
(« ouverte sur un autre appareil (Caisse du comptoir, par Sami) : ferme-la là-bas »). Changer d'appareil se fait après
la fermeture. La caisse naît à la première ouverture, sous le nom de son compte (1.390.386). Le nom de l'appareil est gardé dans la session :
les autres membres ne lisent pas les appareils d'une personne.

**S1 bis. Le fond proposé** (05/10/2026, vu sur le serveur d'essai : la caisse créée avec 50 DT s'ouvrait à 0, et le Z
du soir aurait annoncé 50 DT de trop). Le champ du fond de caisse propose ce que le tiroir contient déjà : le solde du
compte de caisse ce jour-là, par la même fonction que la Trésorerie et le bilan du jour (fond de départ, jours
précédents, dépôts en banque compris). La caissière recompte et corrige si le tiroir dit autre chose.
Un rôle qui ne lit pas les mouvements (le caissier, qui ne reçoit que ses tickets) part de ce que le serveur garde pour le
tiroir (1.390.386), que « Compté au dernier Z » rappelle sous le champ. Quand les deux diffèrent, rien ne se propose (1.390.390) : il
compte le tiroir et tape ce qu'il contient ; un écart se confirme avant d'ouvrir (1.387.82, issue
7, COLLAB-1), et l'ouverture le note (« Le fond de l'ouverture entre dans la Trésorerie » plus bas).

**S2. Caisse fermée, rien ne s'encaisse** : le refus dit pourquoi et porte le geste qui débloque. À l'écran, un bandeau
en haut de la page Caisse dit l'état (fermée : le fond et « Ouvrir la caisse » ; ouverte ici : qui, depuis quand, le
fond, « Fermer la caisse (Z)… » ; ouverte ailleurs : lequel, par qui), et « Encaisser » s'éteint avec la même phrase
**avant** le geste.

**S3. Fermer, c'est compter** (`POST …/caisse/fermer`, geste `caisse.session.fermer`) : on tape les espèces comptées
**sans voir** ce que le tiroir devrait contenir ; le serveur calcule l'**attendu** (le fond, plus les espèces encaissées
pendant la session, moins l'argent rendu et ce que la paie a payé du tiroir, plus bas) et l'**écart**, et fige le **Z** sur ses propres tickets de la session : leur nombre, du premier au
dernier numéro, le total TTC, la TVA, les paiements par mode, le fond, l'attendu, le compté, l'écart, qui, où, quand.
(1.390.397) Un gros écart se recompte d'abord, une fois : voir plus bas.
Sur l'appareil qui tient la caisse, ou par le propriétaire ou un administrateur depuis ailleurs.

**S4. Un Z ne change plus** (0057, `caisse.session_figee`) : une session fermée est un fait, même en écrivant en base.

**S5. Les tables** (`caisse.caisse`, `caisse.session`, `caisse.ticket` : le ticket et sa session) partent avec
l'entreprise à l'export.

Tests : `tests/v10/caisse-session.test.ts` (fermée ; ouverte par Sami sur la caisse du comptoir ; ni seconde ouverture
ni ticket depuis le bureau de Nadia ; le montant illisible ; deux tickets, espèces et carte ; le Z au millime :
attendu 158,890, compté 157,500, écart −1,390 ; le Z figé en base ; la réouverture sur un autre appareil ; le caissier qui
ne ferme pas d'ailleurs ; le Z de la seconde session qui ne compte que ses tickets), `tests/web/caisse.test.ts` (fermée,
« Encaisser » éteint et sa phrase ; ouverte avec 100 DT ; deux tickets ; fermée avec 123 DT comptés : écart −0,265 ;
quatre écrans regardés). 13 preuves.

## Ce que fait la brique 120 : la caisse sans réseau (01/10/2026, par délégation ; `04` § 3.1)

**H1. Le poste numérote.** La caisse est tenue par un seul appareil (S1) : lui seul prend les numéros de sa série. À
chaque contact, le serveur lui donne le prochain numéro et la forme de la série (« {P}-{AAAA}-{N:3} ») ; sans réseau, le
poste continue la série lui-même (au changement d'année, une série remise à zéro chaque année repart à 1).

**H2. Le poste chaîne.** Chaque ticket encaissé sans réseau porte l'empreinte du précédent :
`empreinte = sha256(précédente || sha256(ticket))`, le ticket écrit sous une forme unique (ses clés dans l'ordre). La
première « précédente » d'une session est celle que le serveur a donnée à son ouverture.

**H3. Ce qui se garde.** Le ticket encaissé sans réseau se garde **chiffré** sur le poste (comme un enregistrement sans
réseau, H5 de `docs/hors-ligne.md`), dans l'ordre ; l'écran dit son numéro et « sans réseau » ; il part seul, **dans
l'ordre**, au retour du réseau. Seulement sur « mon ordinateur » (sur l'ordinateur d'un autre, rien ne se garde : la
caisse refuse sans réseau, en le disant). **7 jours au plus** sans le serveur (**À VÉRIFIER** avec le cahier NACEF) :
au-delà, la caisse refuse d'encaisser sans réseau, en le disant.

**H4. Le serveur vérifie, il ne corrige pas.** Au retour, chaque ticket est émis par le serveur comme en ligne (série,
montants en entiers, maillon du journal du serveur, paiement). Le serveur compare ce que le poste a fait : le numéro
imprimé et celui de la série, la précédente et la dernière empreinte connue de la session, l'empreinte recalculée. Un
écart n'est **jamais corrigé en silence** : le ticket est enregistré, et une **alerte** de caisse le dit (numéro
imprimé, numéro de la série, ce qui ne va pas), visible du propriétaire et de l'administrateur. Un ticket arrivé après
la fermeture de sa session (fermée d'ailleurs par un responsable) est enregistré dans sa session et dit en alerte.
**À VÉRIFIER** avec le cahier NACEF : ce que la loi exige quand le numéro imprimé et celui de la série diffèrent.

**H5. Une fois seulement.** Un ticket renvoyé (la réponse perdue en route) rend ce qu'il a déjà rendu : le même ticket
du même poste ne s'émet pas deux fois. Seul l'appareil qui tenait la caisse remet ses tickets.

**H6. L'écran.** « Encaisser » sans réseau dit le numéro imprimé et « sans réseau (il partira au serveur au retour du
réseau) » ; la page Caisse dit « Sans réseau » et le prochain numéro ; rechargée sans réseau, elle montre les tickets
qui attendent ; le bandeau compte ce qui attend (les changements du dossier et les tickets). Au retour, les tickets
partent seuls, dans l'ordre, avant le dossier ; la page redit l'état de la caisse. Les **alertes de caisse** se lisent
en haut de la page Caisse, pour le propriétaire et l'administrateur, chacune en une phrase (« Le ticket imprimé
TIC-2026-009 est enregistré sous le numéro TIC-2026-005 : les deux numéros diffèrent. »).

Tests : `tests/v10/caisse-hors-ligne.test.ts` (la numérotation apprise à l'ouverture ; un ticket en ligne, deux sans
réseau remis dans l'ordre ; le même renvoyé ; un autre appareil refusé ; chaîne cassée, numéro sauté, empreinte qui ne
se recalcule pas, ticket après le Z : chacun son alerte ; le caissier ne voit pas les alertes),
`tests/web/caisse-hors-ligne.test.ts` (Nadia encaisse en ligne, puis deux tickets sans réseau ; la page rechargée sans
réseau les montre ; un enregistrement du dossier pendant la coupure ne les emporte pas ; plus de 7 jours sans le
serveur, la caisse refuse ; au retour, 002 et 003 partent sous les mêmes numéros, sans alerte ; une chaîne cassée se lit
dans les alertes). 27 preuves (dont 7 reciblées).

## Ce que fait la brique 121 : le caissier à l'écran (01/10/2026, par délégation ; `03` § 2.1 « Caisse »)

**K1. Sa page.** Le caissier ne lit pas les pièces de vente (factures, devis) ; son menu propose quand même la page
**Caisse** (la lecture des droits dit qu'il tient une caisse : `droits.caisse`), sans le bandeau « Lecture seule » :
il vend par la route des tickets.
**K2. Ses tickets** (« voir les sessions : la sienne ») : la lecture du dossier lui rend les tickets qu'il a encaissés,
jamais ceux d'un autre ni les factures ; « Tickets et bilan du jour » les compte.
**K2 bis. Son accueil** (1.390.386) : les tickets et les achats des autres lui arrivent sans montant, pour que le stock soit
juste. L'accueil et Ctrl K les prenaient pour des pièces (« Facture sans numéro · 1,000 · Émise », un meilleur client « — ») :
un rôle qui ne lit pas les ventes n'en voit plus rien, le magasinier non plus.
**K3. La liste des comptes** : il la lit (`tresorerie.comptes.voir`), pour que les espèces aillent au compte de caisse et
la carte à la banque ; ni les mouvements ni la page Trésorerie.

Test : `tests/web/caissier.test.ts` (Sami, caissier : la Caisse dans son menu, pas les Factures ; il ouvre, vend une
huile, voit son ticket et pas celui de Nadia, même après rechargement ; il ferme, écart nul). 7 preuves (et 2 reciblées).

## Ce que fait la brique 122 : un seul tiroir, compté à l'aveugle (01/10/2026, par délégation)

**Constaté** : le bilan du jour (de la v10) disait « le tiroir doit contenir » avec le solde du compte de caisse (son
solde d'ouverture compris), le Z avec le fond de la session : deux chiffres pour la même chose ; et il le disait
pendant la session, alors que le Z se compte **sans voir** ce que le tiroir devrait contenir (S3).
**Décidé** : tant que la session du jour est ouverte, ni la page ni le bilan imprimé ne disent ce que le tiroir devrait
contenir (« Le tiroir se compte à la fermeture (Z), sans voir ce qu'il devrait contenir. ») ; après le Z du jour, la page
redit **les chiffres du Z** (attendu, compté) ; un autre jour, ou sans point de contact : comme la v10. Sur une connexion
lente, le bilan dessiné avant l'état de la caisse se redit à son arrivée.
Test : `tests/web/caissier.test.ts` (pendant la session, à l'écran et sur la bande ; après le Z ; la réponse ralentie).
4 preuves.

## Ce que fait la brique 123 : changer de caissier (01/10/2026, par délégation ; `03` § 6)

À la relève, le caissier suivant prend la caisse **sans mot de passe**, avec son code à 4 chiffres, sur le poste qui la
tient : la session de caisse continue (même tiroir, même Z), et ses tickets portent son nom.

- **R1. Chacun pose son code.** « Mon code de caisse… » (page Caisse), connecté avec son mot de passe, d'où il veut :
  4 chiffres, tapés deux fois ; ni répétés (0000), ni qui se suivent (1234, 9876). Gardé en empreinte (Argon2id), comme
  un mot de passe ; personne ne le lit. Il ne part pas avec l'export d'une entreprise : chacun le repose.
- **R2. Seulement un caissier.** Un membre qui a le rôle Caissier et **aucun** rôle de l'entreprise qui exige le code du
  téléphone (propriétaire, administrateur, paie) : quatre chiffres n'ouvrent jamais ces droits. Un administrateur, même
  caissier, se connecte avec son mot de passe et son code.
- **R3. Seulement sur le poste de la caisse.** L'appareil qui tient (ou a tenu) une caisse de l'entreprise, pas retiré,
  dans une session de « mon ordinateur ». « Changer de caissier… » n'apparaît que là ; la liste ne montre que ceux qui ont
  posé leur code. **Décidé** : le poste n'a pas à être « reconnu 30 jours » (un caissier sans code de téléphone n'a jamais
  d'appareil reconnu) ; c'est l'appareil de la caisse qui compte.
- **R4. Une session fermée à la caisse.** Le relais ferme la session du poste et en ouvre une pour le suivant, sur le
  **même appareil**, qui ne sert qu'à **cette** entreprise : ni le compte (sauf se déconnecter), ni ses autres entreprises.
  Le poste relit tout le dossier (la copie du précédent porte sa personne : il ne voit pas ses tickets). Ce qui attend le
  réseau sur le poste part **avant** : sinon il partirait sous le nom du suivant (le relais est refusé tant qu'il attend).
- **R5. Un code faux le dit** (« la caisse reste à Sami ») ; après 5 erreurs pour la même personne, une attente qui
  s'allonge (1, 5, 15, 60 minutes), que même le bon code respecte ; jamais un blocage. La trace dit qui a passé la caisse
  à qui. **À VÉRIFIER** : prévenir le titulaire après 5 erreurs (03 § 6) ; le SMS n'est pas encore branché.

Tests : `tests/v10/caisse-relais.test.ts` (les codes refusés, l'administrateur sans code, le poste qui n'est pas la
caisse, le code faux, le relais, les tickets à leur auteur, la session qui n'ouvre ni le compte ni l'autre entreprise,
le retour à Sami, l'attente, la trace) ; `tests/web/caisse-relais.test.ts` (Leila pose son code sur son téléphone, prend
la caisse de Sami au comptoir ; trois écrans regardés) ; `tests/web/caisse-hors-ligne.test.ts` (le relais refusé tant
que des tickets attendent). 12 preuves (et 4 reciblées).

**Défaut trouvé le même jour** (le rouge intermittent de GitHub sur `tests/web/caisse-hors-ligne.test.ts`) : après un
ticket en ligne, la copie du poste ne s'écrivait que 300 ms plus tard ; une page rouverte sans réseau dans ce délai
oubliait ce ticket jusqu'au retour du réseau. Un ticket est un fait : la copie le garde maintenant **avant** que l'écran
ne le dise (le test le vérifie aussitôt le ticket encaissé). 1 preuve.

## Ce que fait la brique 124 : le retour, avec le code d'un responsable (01/10/2026, par délégation ; `03` § 2.1)

Une cliente rapporte un article : sur l'aperçu du ticket, « Rendre un article… » ; un avoir s'établit sur le ticket (un
ticket encaissé ne s'annule jamais, `01` R6), et l'argent rendu sort du tiroir.

- **T1. Le code de responsable.** Le propriétaire et l'administrateur posent **leur** code (« Mon code de responsable… »,
  page Caisse) : 4 chiffres, les mêmes règles que le code de caisse, gardé en empreinte. **Décidé** : c'est un code à
  part du code de caisse (brique 123) : il **n'ouvre aucune session**, il approuve un geste, sur l'appareil de la caisse.
  Un caissier n'en a jamais. Qui perd son rôle de responsable n'approuve plus, même avec son code.
- **T2. Le caissier rend avec un responsable présent.** Il choisit le responsable dans la liste (ceux qui ont posé leur
  code) ; le responsable tape son code sur le même poste. Un code faux ne rend rien ; après 5, une attente, jamais un
  blocage. Le propriétaire et l'administrateur rendent eux-mêmes, sans code. L'avoir porte les deux noms (`retourCaisse`).
- **T3. Le serveur ne croit pas l'écran.** Chaque ligne rendue est une ligne du ticket (même article, même prix, même
  TVA) ; jamais plus que ce qui reste à rendre (le vendu moins les retours déjà faits) ; l'argent rendu est le net de
  l'avoir qu'il scelle lui-même, ce jour, vers un compte du dossier.
- **T4. L'avoir est numéroté par le serveur** dans la série des avoirs (AVO). **Décidé** : le caissier prend cette série
  pour ce geste seulement (`caisse.serie_retour`) ; la route des avoirs garde son geste (il n'émet pas d'autre avoir).
  Le retour d'un ticket « au comptoir » (sans client) se fait sur la même fiche « Vente au comptoir ». Pas de fichier
  TEIF pour un avoir de caisse, comme pour le ticket (**À VÉRIFIER** avec la loi de la facture électronique).
- **T5. Le tiroir.** Le retour se fait sur l'appareil qui tient la caisse ouverte (l'argent sort de **son** tiroir) ; il
  est rangé dans la session (`caisse.retour`). Le Z dit l'argent rendu par mode, et le tiroir attendu le retire. Un
  caissier voit les retours faits sur ses tickets (sinon sa page lui proposerait de rendre deux fois).
  **À VÉRIFIER** : rendre un ticket d'un autre caissier (la recherche d'un ticket par son numéro) ; la remise au-delà
  du plafond et le tiroir ouvert sans vente, avec le même code (`03` § 2.1).

**La sortie de la paie** (03/11/2026, 1.266.7 ; cadrage 16 § 3.8 et § 10.1, point 5 ; migration 0189). Un salaire ou une
avance payés en espèces depuis le tiroir pendant que la caisse est ouverte comptaient deux fois : la paie les sort déjà de
la caisse dans les livres, et le Z, qui ne les connaissait pas, en faisait un manque qu'il sortait une seconde fois (658).
Maintenant la Paie appelle la Caisse (02 § 2 : jamais l'inverse) par sa porte `serveur/caisse/sortie.ts` : quand le
**paiement** d'un bulletin ou d'une avance change (payé, annulé, autre jour, autre compte), `noterSortieDeCaisse` le note
dans la session ouverte (`caisse.sortie` : la nature, la clé du paiement, le montant, sans un nom), ou l'en retire. Elle ne
note que ce qui part **du compte du tiroir** (`compteDuTiroir` : le premier compte de caisse du dossier, celui où le Z
écrit son écart), **d'un jour de la session** (de son ouverture à aujourd'hui) ; caisse fermée, rien n'est noté et le
paiement passe (un fait n'est jamais refusé, 04 § 5.1). Le Z retire ces sorties de l'attendu et les dit en une ligne,
« Payé du tiroir pour la paie », un total sans nom, à l'écran et sur la bande ; le Z figé ne change plus.
**À DÉCIDER** : « le compte du tiroir est le tiroir » (un coffre noté sur le même compte ferait un excédent fictif ; un
choix « depuis le tiroir » dans la fenêtre de paiement vient avec le geste du comptoir, au Lancement) ; ce total montré au
caissier (avec un seul salaire payé, c'est un net). **Restent faux** : un paiement noté après le Z pour de l'argent pris
pendant la session, et les autres sorties du compte de caisse pendant une session (un mouvement libre de la Trésorerie, un
versement en banque, un achat, une déclaration ou une saisie payés en espèces). Tests : `tests/v10/caisse-sortie-paie.test.ts`,
`tests/web/caisse-z.test.ts` (« urgence 5 ») ; preuves `urgence 5 a` à `k`.

**Tout ce qui passe par le tiroir** (12/11/2026, 1.357.6 ; bout en bout 15 ; migration 0209). Le « Restent faux » d'au-dessus
est réglé pour ce qui se note pendant la session : un mouvement de la Trésorerie (les espèces versées à la BIAT, la monnaie
apportée de la banque), un règlement fournisseur payé du tiroir (ou un avoir qu'il rembourse en espèces), une facture qu'un
client règle au comptoir (ou un trop-perçu qu'on lui rend). Le dossier les suit (`suivreLeTiroir`, par la porte
`serveur/caisse/porte.ts`) : chaque flux du compte du tiroir, la caisse ouverte, un jour de la session, se note dans
`caisse.sortie` — une **sortie en positif**, une **entrée en négatif** (natures `mouvement`, `achat`, `vente`) ; une pièce
changée remplace ce qu'elle avait noté, supprimée elle ne laisse rien. Le compte d'un règlement se lit comme les livres le
lisent (`compteDeTresorerie`, par la porte de la Compta) : un règlement en espèces **sans compte nommé** va au compte par
défaut (la banque) dans les livres et la Trésorerie, donc pas au tiroir — c'est pourquoi l'écran nomme désormais la caisse
quand le mode est « Espèces » (`compteSuitLeMode`, `compteDuMode`). Restent hors du compte : les tickets (le Z les compte
déjà), l'ajustement du fond noté à l'ouverture, l'écart d'un Z. Le Z retire ou ajoute ces flux à l'attendu et les nomme à
part : « Sorti du tiroir hors ventes (versements à la banque, achats, mouvements) » et « Entré dans le tiroir hors ventes
(factures payées en espèces, apports) ». À la fermeture, le compte du Z est retenu sur le compte du tiroir (« Comptée le … »).
Hors session, le tiroir **se compte** à la Trésorerie (onglet Rapprochement, ou « Compter le tiroir » sur la carte de la
caisse) : ce que SkanFact garde pour la caisse, le total tapé, le verdict pendant la frappe, et « Noter l'écart dans la
caisse » (un manque contre le **658**, un excédent contre le **758**, le même que le Z). **À VÉRIFIER** avec un comptable :
dans le système comptable tunisien le compte 658 est rangé parmi les charges financières (65), et le 758 parmi les produits
financiers ; un cabinet peut préférer les charges et produits ordinaires (classe 63/73). **À DÉCIDER** : prévenir quand un
paiement en espèces dépasse ce que le tiroir contient (la caisse passerait sous zéro). **Restent faux** : un flux noté
après le Z pour de l'argent pris pendant la session (comme pour la paie). Tests : `tests/v10/caisse-flux-tiroir.test.ts`,
`tests/web/tiroir-1357.test.ts` ; preuves `tiroir 1.357.6 a` à `o`.

Tests : `tests/v10/caisse-retour.test.ts` (les codes, le caissier sans responsable, le code faux, plus que vendu, un
autre prix, un autre montant, un autre appareil, AVO-…-001 aux deux noms, AVO-…-002, plus rien à rendre, l'attente, le
responsable qui ne l'est plus, le Z, ce que voit le caissier) ; `tests/web/caisse-retour.test.ts` (Nadia pose son code
à son bureau ; Sami rend un pain au comptoir avec elle, un code faux d'abord ; le bilan, la page rouverte, le Z ; trois
écrans regardés). 16 preuves (et 4 reciblées). Défaut trouvé en chemin : « Mon code de caisse… » recevait l'événement du clic, pris
pour « responsable » : le caissier posait un code de responsable (refusé). 1 preuve.

## Ce que fait la brique 125 : la remise à la caisse (01/10/2026, par délégation ; `03` § 2.1)

La caisse de la v10 n'avait pas de remise : le ticket en cours a maintenant un champ « Remise (%) », sur tout le ticket,
compté par le moteur comme la remise d'une facture. Elle se lit **en TTC, comme les lignes du ticket** (les lignes, moins
elle, font le total avant timbre), avec la même fonction à l'écran et sur le ticket imprimé (`remiseTtc`).

- **M1. Le plafond de la caisse.** « Remise permise sans code à la caisse (%) », dans Paramètres → Caisse, réglé par le
  propriétaire ou un administrateur, jusque dans la base (0064). **Décidé** (`03` § 2.1) : **vide, il vaut 0 %** —
  toute remise d'un caissier demande alors un responsable. Le propriétaire et l'administrateur remisent sans code.
- **M2. Au-delà, le code d'un responsable présent, demandé AVANT le geste** : la remise tapée (1.390.386 ; c'était « Encaisser »)
  ouvre la fenêtre « Remise de 10 % » (le responsable, son code) ; le serveur vérifie (le même code de responsable que le retour, brique 124 ; 5
  erreurs, une attente) ; un code faux ne vend rien, le panier attend. Le ticket porte le taux et le nom du responsable
  (`remiseCaisse`).
- **M3. Le serveur lit la remise sur le ticket**, jamais ce que l'écran en dit ; une remise illisible compte comme la
  plus forte. Une remise hors de 0 à 100 % ne s'encaisse pas, et le motif le dit avant le geste.
- **M4. Sans réseau**, le code ne se vérifie pas (la liste des responsables ne se lit même pas) : un ticket remisé au-delà
  qui arrive sans code s'enregistre (c'est un fait), et l'écart devient une **alerte de caisse** pour le propriétaire.
  La remise par ligne : fait (1.390.368). **À VÉRIFIER** : les listes de prix et les prix du client à la
  caisse (`remiseEffective` des factures, brique 104).

Tests : `tests/v10/caisse-remise.test.ts` (sans remise, 10 % sans code, code faux, code d'un caissier, le bon code ; Nadia
règle 15 %, pas Sami, ni par l'écran ni en base ; 10 % sans code, 20 % non ; sans réseau, l'alerte) ;
`tests/web/caisse-remise.test.ts` (120 % refusé avant le geste ; 10 % lu dans les totaux sans que « Encaisser » bouge ;
aucun responsable : la fenêtre le dit, « Approuver » gris ; Nadia, seule, déjà choisie, le curseur dans son code ; un
code faux, le bon ; le ticket imprimé dit sa remise ; Nadia règle 15 % dans les Paramètres ; 10 % sans code). 21
preuves (et 3 reciblées).

**Vu à l'écran, à la main (01/10/2026)** — le premier passage « comme un humain » (`scripts/humain/`, ci-dessous), que
les tests verts n'avaient pas vu : (1) le ticket **imprimé** n'avait pas de ligne de remise (lignes 3,852, total 3,467 :
le client ne pouvait pas refaire le compte) ; (2) le panier disait la remise en HT (− 0,240) quand le ticket la disait en
TTC (− 0,257) : deux chiffres pour la même chose ; (3) sans responsable, la fenêtre de la remise parlait d'« un retour »,
tassée dans une colonne, et « Approuver » restait cliquable ; (4) un seul responsable restait à « Choisis… » ; (5) la
ligne de remise, en apparaissant, poussait « Encaisser » de 20 px ; (6) le champ de la remise collait à celui du reçu ;
(7) le texte de « Mon code de responsable » ne parlait que du retour. Tous corrigés, chacun avec sa preuve. Noté, sans
défaut : un poste qui ne tient pas la caisse montre le panier, mais « Encaisser » y est gris et dit pourquoi.

**Deuxième passage à la main (01/10/2026), sur les briques 123 et 124** — deux défauts sérieux, que les tests verts ne
voyaient pas : (8) **le retour d'un article d'un ticket remisé rendait le prix plein** (1,284 DT rendus pour 1,156
payés) : l'avoir du retour ne gardait pas la remise du ticket, et le serveur ne le vérifiait pas. Corrigé des deux
côtés : l'écran (l'annonce « À rendre au client » et l'avoir) garde la remise du ticket, et le serveur refuse un avoir de
retour qui ne la garde pas, ou qui rendrait le timbre (`caisse.retour_remise`). (9) **« Prendre la caisse » renvoyait la
caisse à la page de connexion** sur un vrai poste : la connexion garde le jeton à deux endroits du navigateur (la session,
lue en premier, et la mémoire du poste) ; le relais ne remplaçait que le second, la page relisait l'ancien jeton (fermé
par le relais). Corrigé : remplacé aux deux endroits ; le test d'écran garde maintenant le jeton comme une vraie
connexion, et rouvre la caisse dans un nouvel onglet. Vu aussi, réglé à la 1.390.386 (S16) : la bulle « Première fois sur cette page ? »
recouvrait la fin du bandeau orange de la caisse. **À VÉRIFIER** (avec un comptable) : un ticket rendu en plusieurs fois
peut s'écarter d'un millime de ce qui a été payé, par l'arrondi de la TVA de chaque avoir (comme la v10).

## Ce que fait la brique 126 : le Z imprimé et relu (01/10/2026, par délégation)

Vu à la main : le Z se lisait une fois, à la fermeture, puis disparaissait ; il ne disait ni qui avait fermé la caisse ni
quand, et ne s'imprimait pas.

- **Z1. Le Z dit qui a fermé la caisse, et quand** (`fermePar`, `fermeeLe`, figés avec lui).
- **Z2. « Imprimer le Z »** : la même bande que le ticket et le bilan du jour (80 ou 58 mm, `zHtml`), avec les seuls
  chiffres que le serveur a figés à la fermeture (rien ne se recompte sur le poste).
- **Z3. Les Z passés**, dans « Tickets et bilan du jour », les plus récents d'abord, 20 par page (« Plus de Z… ») ; chacun
  se rouvre et se réimprime. **Décidé** : le propriétaire et l'administrateur lisent tous les Z ; un autre membre, ceux
  des sessions qu'il a ouvertes ou fermées (1.390.399 : après un relais, celui qui compte le soir n'est pas celui du matin).

Vu aussi à la main, et corrigé : une caissière qui a pris la caisse avec son code (brique 123) puis la rouvre sur le même
poste l'ouvrait sous le nom « — » (elle ne lit pas les appareils d'une autre personne) ; le poste garde maintenant le nom
que la caisse lui connaît. **À VÉRIFIER** (avec un comptable, et le cahier des charges des caisses) : les mentions
obligatoires d'un Z imprimé, et combien de temps il se garde.

Tests : `tests/v10/caisse-z.test.ts` (21 sessions : qui ferme, l'ordre, les pages, un curseur illisible, qui lit quoi),
`tests/web/caisse-z.test.ts` (la fermeture, la bande imprimée lue, la liste, « Plus de Z… », un Z rouvert) ;
`tests/v10/caisse-relais.test.ts` (le nom du poste rouvert). 15 preuves.

## Le comptoir, après le parcours sur le serveur d'essai (05/10/2026)

Le parcours complet de la caisse, à la main, sur `app.skanfact.tn` (méthode par lot) a relevé vingt défauts. Ceux qui ne
dépendent pas du dessin de l'écran sont corrigés ici (`web/v10/comptoir.txt`, `web/public/plateforme/dates.js`) ; les
autres viennent avec la nouvelle caisse tactile (maquette validée par Skander le 05/10/2026, lot suivant).

- **S1 ter. Le prix de l'étiquette.** Un commerçant connaît le prix TTC de son étiquette : 4,200 HT tapé arrivait à
  4,998 DT en caisse, jamais aux 5,000 voulus. La fiche d'un article a maintenant un champ « Prix TTC » à côté du HT :
  tapé, il donne le HT qui y retombe exactement (le calculateur de la v10, « Prix TTC visé », en millimes entiers) ; le
  HT tapé, le TTC se calcule comme la tuile de la caisse (`ligneDePanier`, `computeTotals`). Quand la TVA change, le
  prix tapé en dernier tient. *Renversé en 1.390.386 : le TTC tapé se garde sur l'article (« Le prix tapé est le prix
  payé », plus bas).* La phrase de marge ne parle plus de « prestation ».
- **B1. Le bilan du jour dit le net.** Un retour (un avoir sur un ticket) compte au jour du retour ; la carte devient
  « Ventes du jour, retours déduits », avec les ventes, les retours et leurs avoirs ; le bilan imprimé aussi.
- **Z4. Le Z cite ses retours.** Le serveur fige avec le Z les avoirs de la session (numéro, ticket repris, argent
  rendu), leur total, le net des ventes et sa TVA ; l'écran et la bande imprimée les disent. Un Z figé avant n'a pas ces
  chiffres : il se lit comme avant.
- **Les dates** des champs du navigateur s'écrivent JJ/MM/AAAA quelle que soit sa langue (`docs/pont-v10.md`,
  § 4 quinquies).

Tests : `tests/web/caisse-premier-article.test.ts` (le prix TTC, dans un navigateur en anglais),
`tests/web/caisse-retour.test.ts` (le bilan, le bilan imprimé, le Z et sa bande), `tests/v10/caisse-retour.test.ts` (le
Z figé : ses avoirs, son net), `tests/web/dates.test.ts`, `tests/web/cabinet-abonnements.test.ts`. 25 preuves.

## La caisse tactile (05/10/2026 ; maquette validée par Skander)

Demande de Skander (05/10/2026) : la caisse sera installée sur un écran de caisse tactile ; la refaire en vrai designer
d'interface, et l'adapter (Slate n'a pas de caisse, seulement des réservations : elle se construit ici). Maquette validée
le 05/10/2026 (« oui je valide »). Le code : `web/v10/caisse-tactile.txt` (les écrans, par-dessus ceux de la v10),
`web/public/plateforme/caisse.css`, `web/public/plateforme/ecran-client.html` et `ecran-client.js`.

- **Tout l'écran.** La page Caisse prend l'écran entier (la barre de gauche s'efface : `body.mode-caisse`). Une barre en
  haut : la sortie, la caisse, l'état de sa session, les onglets « Vendre » et « Tickets du jour », qui est au poste (le
  toucher passe la main, brique 123), « Guide-moi », et le menu « ⋯ » des gestes plus rares (fermer la caisse, son
  code, l'écran du client, quitter). Puis l'écran du moment. Tout se touche au doigt : 44 px au moins (l'instrument
  `tests/web/rendu.test.ts` mesure l'écran de vente au téléphone, à la tablette et à l'ordinateur).
- **Fermée, elle s'ouvre d'abord.** Fermée, ou tenue sur un autre appareil, l'écran de vente laisse la place à une
  carte : « La caisse est fermée. », le fond de caisse proposé, « Ouvrir la caisse ». Aucun panier ne commence sur une
  caisse fermée.
- **Vendre.** À gauche, la douchette toujours prête (le champ du haut ; une frappe qui n'arrive dans aucun champ y va),
  « + Article libre », les familles du Catalogue en onglets (« Favoris » : les 15 articles les plus vendus en caisse
  ces 60 derniers jours ; « Tout »), puis les tuiles (initiales colorées selon la famille, prix TTC, stock, nombre déjà
  dans le ticket). À droite, le ticket : le client (une liste à toucher), mettre la vente en attente et la reprendre
  (l'horloge dit combien attendent), les lignes avec − / quantité / +, « % Remise » (au pavé), « Annuler le ticket »
  (qui se répare : « Annuler » sur le bandeau), le total et « Encaisser ».
  (1.390.397, revue UE27) Un mot du nom ne se coupe plus en deux sur une tuile : trop long pour tenir à côté des initiales, il prend toute la
  largeur. Le stock reste dans le cadre, et toucher une tuile ne change pas ses lignes : la suivante reste sous le doigt.
- **L'article libre** : une désignation, un prix TTC, une TVA ; il se vend à ce prix, exactement (1.390.386). Il ne crée rien au Catalogue et ne sort rien du stock. La fenêtre
  demande ce que c'est (une marchandise, un produit fabriqué, un service) et propose ce que proposerait la fiche d'un article créé à
  la caisse (1.390.386, S29) : une broche partait en « prestations de services » sans un mot. **À VÉRIFIER** avec un comptable.
- **Les ventes en attente** restent en mémoire sur ce poste, comme le panier : un panier n'est pas une pièce, rien ne
  part au serveur.
- **Encaisser** ouvre un écran à part : à payer, en grand ; le mode (Espèces, Carte, Chèque) ; le reçu (les sommes
  proposées : le montant exact et les rondes au-dessus, 90 DT = 50 + 20 + 20 ; le pavé ; un chiffre tapé ensuite la remplace) ;
  « À rendre » ou « Il manque », pendant la frappe. « Valider » dit ce qu'il fait (« Valider · rendre 2,702 DT »). Un
  compte qui manque se crée de là (la banque pour la carte, la caisse pour les espèces).
- **La monnaie**, en grand, avec le ticket, « Imprimer », « Voir » et « Nouvelle vente » ; scanner l'article suivant
  commence aussi la vente suivante. Revenir à la caisse depuis une autre page reprend la vente.
- **L'écran du client** (menu « ⋯ ») : une seconde fenêtre du poste, à glisser sur l'écran tourné vers le client et à
  mettre en plein écran. Il montre la bienvenue, le ticket en cours (les 8 dernières lignes, le total), le paiement (à
  payer, reçu, monnaie), puis « Merci » avec la monnaie. Il ne lit rien au serveur : la caisse lui parle par un canal du
  navigateur propre à l'entreprise, sur ce poste seulement.
- **Le soir, le comptage** (menu « ⋯ », « Fermer la caisse (Z)… ») : billet par billet, pièce par pièce (toucher une
  coupure, taper combien il y en a ; « Suivant ») ; le total se fait tout seul, billets et pièces à part ; ou « Taper
  le total compté à la place ». Toujours à l'aveugle : ce que le tiroir devait contenir ne se voit qu'au Z (brique 122).
  Le détail part au serveur avec le total ; il doit y tomber au millime, sinon il est refusé (`caisse.comptage_faux`) et
  la caisse reste ouverte ; le Z le garde (une ligne par coupure, à l'écran et sur la bande). Un tiroir vide se confirme.
  **Entrée ne ferme jamais la caisse** (1.390.396) : seuls le clic et Espace le font, à la question du tiroir vide aussi. Après
  « Annuler » ou un refus du serveur, le curseur revient sur la coupure choisie ; Entrée y passe à la suivante.
  Les coupures retenues : billets de 50, 20 et 10 dinars ; pièces de 5, 2 et 1 dinars, de 500, 200, 100, 50, 20 et
  10 millimes — **À VÉRIFIER** auprès de la Banque centrale de Tunisie (le billet de 5 dinars a-t-il encore cours ? la
  pièce de 5 millimes ?). Dans une autre devise que le dinar : le total tapé seulement.
- **Tablette et téléphone.** Sur une tablette debout, le nom d'un article prend sa ligne dans le ticket ; le paiement
  devient une colonne, « Revenir au ticket » en haut ; le comptage, une colonne qui défile, et une coupure touchée
  demande son nombre dans une fenêtre (le pavé de la colonne serait loin sous la liste). Au téléphone, la page défile ;
  le ticket se tient replié en bas de l'écran (ses lignes en bref, son total, « Encaisser ») et « Tout voir » le
  déplie ; « Valider » reste à portée du pouce.
- **Sans réseau**, le bandeau du poste se tient en haut de la fenêtre : la caisse se pousse dessous, et sa barre reste
  touchable (vu au test de la caisse sans réseau).
- **La famille d'un article** : un champ de sa fiche (« Famille », avec les familles déjà données) ; elle part au
  serveur avec l'article, dans le dossier v10 (un champ de plus, décidé avec la maquette le 05/10/2026).

**Reporté, et pourquoi** (05/10/2026) :
- **Le paiement mixte** (fait : 1.390.367) et **le crédit client** (« sur le compte du
  client ») : un ticket porte aujourd'hui un seul paiement, et le serveur le vérifie ; les deux changent ce que le
  serveur accepte d'un ticket (et le crédit, son écriture comptable). Un lot à part.
- **Le motif d'un écart** (dans la maquette) : le comptage restant à l'aveugle, l'écart ne se connaît qu'au Z, une fois
  figé ; son motif (« erreur de monnaie », « retrait non noté »…) se posera sur le Z figé, comme une note datée et
  signée de qui l'écrit. Le serveur doit l'accepter : le lot suivant de la caisse.
- **Le bouton « Ouvrir le tiroir »** sans vente : fait (1.390.369, « Le tiroir » plus bas), avec sa trace. L'application de bureau ouvre déjà le tiroir à un encaissement en
  espèces (brique 138).
- **Le fond de caisse dans la comptabilité** : fait. L'écart du Z s'écrit depuis la 1.79.0, le fond de l'ouverture depuis la
  1.390.386 (« Le fond de l'ouverture entre dans la Trésorerie » plus bas).

Tests : `tests/web/caisse-tactile.test.ts` (au comptoir et au téléphone), `tests/v10/caisse-z.test.ts` (le comptage
gardé, le comptage faux refusé), et les tests d'écran de la caisse retournés vers le nouvel écran (`caisse`, `caisse-z`,
`caisse-retour`, `caisse-remise`, `caisse-relais`, `caissier`, `caisse-hors-ligne`, `caisse-premier-article`,
`parcours`, `rendu`, `bureau/caisse-bureau`). 26 preuves nouvelles, 6 recalées sur le code déplacé ; et l'outil des
preuves ne compte plus « prouvée » une preuve dont le défaut n'a pas pu se poser (`tests/preuves.sh`).

## Le prix d'étiquette fait foi (lot caisse 3, 06/10/2026, par délégation)

Vu sur le serveur d'essai, à la tablette (1 180 × 820) : deux paquets de biscuits étiquetés 1,200 DT faisaient
**2,399 DT**. La fiche d'un article garde le HT au millime (1,008) ; la v10 calculait la ligne HT d'abord (2 × 1,008 =
2,016), puis la TVA (0,383) : 2,399. La caisse disait « Rendre 2,601 DT » (aucun caissier ne rend un millime) et le Z
trouvait un écart de 0,001. Mesuré sur 39 960 ventes (prix de 0,100 à 50 DT, 1 à 20 unités, TVA 7 et 19 %) : 84 % des
ventes de plus d'une unité tombaient faux ; un HT gardé à 6 décimales en laissait encore 11 %. **La v10 en service a le
même défaut** (à reporter à Skander).

**La règle (K5)** : une pièce « prix TTC » se calcule **TTC d'abord**. Le ticket de la caisse l'est toujours ; l'avoir
d'un retour l'est quand son ticket l'est (le serveur le décide, pas l'écran) ; une facture, jamais.

- TTC d'une ligne = quantité × prix unitaire TTC (le HT × (1 + taux), arrondi au millime : le prix affiché).
- La remise porte sur le TTC, répartie au prorata des lignes.
- Par taux : TVA = TTC × t / (1 + t), HT = TTC − TVA. Le HT avant remise s'extrait de même, par taux (ligne à ligne,
  l'arrondi inventait une « remise » d'un millime sur un ticket sans remise : vu sur l'écran du client).
- Les deux moteurs (`computeTotals` de la v10, adaptation `web/v10/prix-ttc.txt` ; `calculerPieceTtc` du serveur,
  `moteur/piece.ts`) suivent la même règle ; le banc `tests/moteur/banc-v10.test.ts` les compare sur 20 000 tickets.
- Le drapeau se garde avec la pièce : `ventes.piece.prix_ttc` (migration 0074), scellé avec elle quand il est vrai.
  Les tickets d'avant (sans drapeau) gardent leur calcul.
- **À VÉRIFIER avec un comptable** : la TVA d'un ticket extraite du TTC (la méthode du commerce de détail).

**Le refus qui porte son geste (K1)** : une entreprise neuve, sans caisse ni banque, voyait « Encaisser » grisé et
« Aucun compte de caisse… » sous le ticket, sans rien pour le créer. Le refus porte maintenant « Créer la caisse »
(adaptation `web/v10/caisse-sans-compte.txt`) ; créée, « Encaisser » revient.

**La tablette (K4)** : sur un écran qu'on touche et plus large qu'un téléphone, les boutons d'une longue fenêtre (la
fiche d'un nouvel article) restent au bas pendant qu'on la parcourt (`web/public/plateforme/telephone.css`).

Restent en propositions (pas ce lot) : le paiement mixte et le crédit d'un client (K6) ; la facture d'un ticket, sans
compter la vente deux fois (K8, À VÉRIFIER) ; le motif d'un écart au Z (K9) ; l'arrondi de caisse aux 10 millimes
(À VÉRIFIER : Banque centrale de Tunisie) ; « 0.000 » avec un point dans la fiche d'un article (K3).

Tests : `tests/moteur/banc-v10.test.ts` (20 000 tickets, et 10 760 prix d'étiquette × quantités), `tests/v10/ticket.test.ts`
(2 × 1,200 = 2,400 scellé, l'écran qui dirait 2,399 refusé, le ticket d'avant et la facture inchangés, le retour qui
rend 2,400), `tests/web/caisse-tactile.test.ts` (à la tablette : 2,400, rendre 2,600, « Créer la caisse », la fiche).
13 preuves (`tests/preuves.sh`, lot caisse 3).

## Le prix tapé est le prix payé (1.390.386, 23/12/2026)

L'essai de Salma (deux caisses, trois jours) : un pantalon importé à 85,000 DT se vendait 85,001 ; une ceinture tapée 49 DT
devenait 48,999, et 49,000 était impossible à vendre. La cliente donnait ses 85 DT, « Il manque 0,001 DT », « Valider » gris. À
19 %, un prix TTC sur six n'a **aucun** hors taxe au millime qui le redonne (à 13 %, un sur neuf ; à 7 %, un sur quinze) : le
format ne suffisait pas, les calculs étaient justes.

- **L'article garde le TTC tapé** (`prixEtiquette`), à côté de son hors taxe au millime ; la ligne d'une liste de prix aussi.
  À la caisse, la ligne porte un hors taxe à **six décimales** tiré de lui : la tuile, le ticket, l'écran du client, la remise,
  la fidélité et le retour tombent au millime, pour toute quantité. Les deux moteurs de total n'ont pas changé.
- **Une étiquette ne vaut que si le hors taxe écrit à côté en est l'arrondi** (`etiquetteDe`) : un prix ou une TVA changés par un
  autre chemin la font taire, et l'article se vend comme avant. Un article d'avant n'en a pas : retaper son TTC, ou réimporter le
  même tableur, la lui rend.
- **Un article d'avant se dit** (1.390.399, essai S1 : « 189,001 à la caisse, et rien ne me le dit »). Quand son hors taxe est l'arrondi d'un
  prix rond (à dix millimes) que la caisse manque d'un millime (`C.etiquetteProbable`), le catalogue le compte au-dessus de sa liste, et
  « Voir et corriger… » les remet au prix de l'étiquette, article par article, avec « Annuler » ; la fiche le dit sous le prix. **Rien ne
  change tout seul** : un hors taxe choisi tombe là lui aussi, une fois sur cinquante. Décoché, l'article garde son prix et la question ne
  revient plus (`sansEtiquette`). Seulement là où la caisse s'ouvre, et pour qui écrit le catalogue. Les lignes d'une promotion ou d'une liste
  de prix d'avant ne se cherchent pas : retaper leur TTC les corrige.
- **Partout où un prix TTC se tape** : la fiche, le calculateur (« Prix TTC visé », « Arrondir le prix affiché »), l'article
  libre, l'import d'un tableur, une promotion ou une liste (« HT | TTC » ; une promotion s'ouvre en TTC), son remplissage par un
  fichier. Dans un tableur qui porte le HT **et** le TTC, ils vont ensemble quand le HT est l'arrondi du TTC à ses propres
  décimales ; sinon le HT reste et la ligne le dit. (1.390.390) Un tableur perd ses zéros : écrit à moins de trois décimales, le HT doit
  aussi tomber à 1 % près, sinon « 4 » et 4,280 cachaient une TVA manquante.
- **La fenêtre d'un retour** annonce le montant de l'avoir (`montantDuRetour`, une seule fonction) : trois paquets à 1,200 DT
  s'annonçaient 3,599 et se rendaient 3,600.
- **Une facture ne change pas de calcul** : une ceinture y fait 48,999 DT, et la fiche le dit quand la caisse est ouverte. En
  « P.U. TTC », au téléphone, et par « Prix TTC visé » de « Calculer les prix » (1.390.390, qui ne rend que les lignes changées), la
  ligne garde un hors taxe à six décimales, et l'écrit : deux robinets à 650 font 1 300,000 partout.
- **Un régime sans TVA** vend au prix hors taxe, comme avant. **Un produit fabriqué** chez qui doit la FODEC n'a pas d'étiquette :
  sa facture porte la FODEC, un ticket jamais ; la fiche dit les deux prix, et une promotion TTC, celui que la caisse vendra. Cocher la
  case ne change que le TTC, jamais le hors taxe que personne n'a retapé (1.390.390). **À VÉRIFIER** (docs/a-decider.md).

Tests : `tests/moteur/prix-etiquette-1390-386.test.ts` (23 100 ventes, écran et serveur), `tests/v10/ticket.test.ts`,
`tests/web/caisse-premier-article.test.ts`, `tests/web/caisse-promo-1390-372.test.ts`, `tests/web/telephone-commercant.test.ts` ;
preuves V24A à V24M ; `tests/moteur/etiquette-probable-1390-399.test.ts`, `tests/web/etiquettes-1390-399.test.ts` ; preuves V45ZB à V45ZH.

## Payer en plusieurs fois (1.390.367, 22/12/2026)

Demande de Skander (« quand tu vois les vrais logiciels de caisse… ») : le manque le plus visible du comptoir. Une cliente
donne 5 DT en espèces et le reste par carte.

- **À l'écran**, chaque mode a son montant (le pavé sert à tous) : moins que le reste, « Prendre 5,000 DT, puis le reste »
  note la part ; « À payer » devient « Reste à payer … sur … » ; une part se retire d'un doigt. « Valider » dit ce qui passe
  maintenant (« Valider · 9,875 DT par carte »), jamais le total : c'est ce que le caissier tape sur le terminal.
- **Rien n'est encaissé avant « Valider »** : le ticket part entier, un règlement par part, chacun sur son compte (les
  espèces au tiroir, la carte et le chèque à la banque). Une carte ou un chèque ne rend pas de monnaie.
- Une vente **mise en attente** garde ce que le client a donné ; un ticket **annulé** dit quoi lui rendre ; un ticket réduit
  sous ce qui est déjà donné ne se valide pas.
- **Le serveur** refuse une part négative, nulle ou d'un moyen inconnu (elle fausserait le tiroir sans changer le total).
- Le ticket imprimé, l'écran du client, la liste du jour, le bilan et le Z disent chaque part. Le tiroir s'ouvre dès qu'une
  part est en espèces. Sur le ticket, `caisse.mode` vaut « mixte » ; ses paiements font foi (`paiementsDuTicket`).

Tests : `tests/moteur/caisse-plusieurs-paiements-1390-367.test.ts`, `tests/web/caisse-tactile.test.ts`,
`tests/v10/ticket.test.ts` ; preuves V17N à V17Q.

## Plus vite au comptoir (1.390.368, 22/12/2026)

- **La remise d'une ligne** (le pain de la veille à moitié prix) : toucher le nom de l'article, taper le pourcentage. Elle
  s'ajoute à celle du ticket ; le plafond de la caisse regarde leur cumul (10 % puis 10 % : 19 %), à l'écran et au serveur.
  Le ticket imprimé la dit, et un article vendu à moitié prix se rend à moitié prix.
- **« 3* »** tapé avant de scanner en prend trois ; « 0,5*fromage » aussi. La pastille du champ dit « × 3 au prochain ».
- **L'étiquette d'une balance** (13 chiffres commençant par 2 : l'article sur 5 chiffres, son poids sur 5, une clé) : un
  article vendu au kilo ou au gramme, qui porte ce code au Catalogue, entre avec son poids. **À VÉRIFIER** avec des balances
  en service : certaines impriment le prix au lieu du poids ; cette étiquette-là ne se lit pas encore.
- **La page rechargée** garde le ticket en cours et les ventes en attente, dans l'onglet du navigateur, pour le jour ;
  l'onglet fermé, ils disparaissent. Rien ne part au serveur.

Tests : `tests/moteur/caisse-comptoir-1390-368.test.ts`, `tests/web/caisse-tactile.test.ts`,
`tests/v10/caisse-remise.test.ts` ; preuves V17R à V17V.

## Le tiroir (1.390.369, 22/12/2026)

Une vraie caisse sait dire ce qui entre et sort du tiroir hors d'une vente. Avant, il fallait la Trésorerie, qu'un caissier
ne voit pas : le Z du soir annonçait un manque.

- **« Argent mis ou pris dans le tiroir… »** (menu « ⋯ », caisse ouverte sur ce poste). Ça sort : une dépense (ce qu'elle a
  payé est obligatoire), des espèces versées à la banque, le patron qui en prend. Ça entre : la monnaie de la banque, le
  patron qui en met. L'argent s'écrit **une fois**, en mouvement de la Trésorerie (`tiroir-<id>`), que `suivreLeTiroir` note
  dans la session : le Z le compte comme il comptait déjà un mouvement saisi à la Trésorerie.
- **L'accord.** Ce qui sort, et le tiroir ouvert sans vente, demandent le code d'un responsable présent (`03` § 2.1) ; un
  responsable qui tient la caisse n'en tape pas. Ce qui entre n'en demande pas. Une sortie plus grande que ce que le tiroir
  contient se refuse (une virgule oubliée), sans dire ce qu'il contient.
- **« Ouvrir le tiroir sans vente… »** (l'application de bureau seulement : un navigateur n'ouvre pas un tiroir) : la raison,
  l'accord, puis l'impulsion. Le geste est noté **avant** que le tiroir s'ouvre.
- **La trace** (`caisse.tiroir`, 0274) : qui, avec l'accord de qui, l'heure, la raison. Rien ne la change ni ne l'efface. Le Z
  et le relevé nomment chaque geste, à l'écran et sur la bande. Un mouvement supprimé ensuite dans la Trésorerie, la caisse
  encore ouverte, sort de la liste comme du total ; la trace et le journal le gardent.
- **Le relevé en cours de journée (X)** : les chiffres du Z sans fermer la caisse ni rien figer. Ce que le tiroir doit
  contenir ne s'y dit qu'au propriétaire et à l'administrateur : le caissier compte sans le voir (S3).
- **Retrouver un ticket d'un autre jour** (onglet des tickets) : la fin de son numéro, un article, le client ou le montant
  payé ; puis le revoir, le réimprimer, rendre un article.

Il faut le réseau pour ces gestes : le code d'un responsable se vérifie au serveur. **À VÉRIFIER** avec un comptable : la
contrepartie d'une dépense du tiroir (elle attend dans « Autre sortie », à ranger) et du prélèvement du patron.

Tests : `tests/v10/caisse-tiroir-1390-369.test.ts`, `tests/moteur/caisse-tiroir-1390-369.test.ts`,
`tests/web/caisse-tiroir-1390-369.test.ts` ; preuves V17W à V18E.

## Les photos (1.390.370, 22/12/2026)

La fiche d'un article porte une **photo** ou, depuis la 1.390.482, une **icône** (`docs/catalogue.md`, « L'image d'un article ») : elle remplace les
initiales de sa tuile. Le poste recadre la photo en carré et la réduit à 240 points (quelques Ko) **avant** de l'envoyer, puis la dépose comme une
pièce jointe (`photo-article.jpg`) ; la fiche garde son identifiant (`photo`). La caisse les demande par lots de 60, par la clé
des articles (`GET /catalogue/photos`) : jamais avec l'ouverture du dossier, ni un autre fichier qu'une photo d'article. Sur « mon
ordinateur », elles se gardent dans la réserve du navigateur pour le hors-ligne, effacée avec le reste à la déconnexion.

Test : `tests/web/caisse-photos-1390-370.test.ts` ; preuves V18F à V18H.

## Sur le compte du client (1.390.371, 22/12/2026)

L'épicier note, le client paie à la fin du mois. Un ticket est une facture de la série des tickets : non payé, il est déjà dû
dans les livres, la fiche du client et les relances. Il manquait le geste au comptoir.

- **« Sur son compte »**, quatrième moyen de paiement : seul, ou pour le reste après des espèces ou une carte. Le ticket garde
  `caisse.surCompte` (ce qui reste dû) et `caisse.comptant` ; son échéance est le délai de la fiche du client. Un paiement
  oublié n'est jamais pris pour un crédit : le serveur exige que le ticket le dise, et au nom d'un client du dossier.
- **Jusqu'où.** L'**encours autorisé** de la fiche (`creditLimit`, avec ce que le client doit déjà et ses bons non facturés).
  Dedans, le caissier vend ; au-delà, ou sans encours fixé, le code d'un responsable présent. L'écran le dit avant de valider.
- **« Encaisser ce qu'un client doit… »** (menu « ⋯ ») : son compte, ses pièces, tout ou une partie, un reçu à imprimer. Le
  serveur solde les pièces les plus anciennes d'abord (factures comprises), jamais plus que ce qui est dû.
- **Le tiroir.** Réglé en espèces, l'argent entre dans le tiroir de la session **du jour du règlement** : dans les espèces du Z
  si le ticket est de la même session, sinon dans « Entré dans le tiroir hors ventes » (`suivreUnTicket`). Le Z dit ce qui est
  parti sur le compte des clients, et nomme chaque règlement avec son moyen.
- **Un article rendu** sur un ticket encore dû diminue la dette ; seul ce qui dépasse, donc déjà payé, se rend.
- **Sans réseau**, pas de crédit : ce que le client doit ne se vérifie qu'au serveur.
- **Le caissier et les clients.** Son rôle ne lit pas les fiches, et « Le client » de sa caisse n'en montrait **aucun**
  (trouvé en testant cet écran). `GET /caisse/clients` lui donne le nom, le téléphone, la liste de prix, le délai et (1.390.395) la langue
  de son reçu, rien d'autre ; un client choisi donne aussi son prix, comme chez la patronne.

**À VÉRIFIER** avec un comptable : un ticket à crédit vaut-il facture pour un client assujetti, ou faut-il la lui établir.

Tests : `tests/v10/caisse-compte-1390-371.test.ts`, `tests/web/caisse-compte-1390-371.test.ts` ; preuves V18I à V18Q.

## Les promotions (1.390.372, 22/12/2026)

Une promotion est une **liste de prix pour tout le monde** (`pourTous`), le temps de ses dates : pas de second système de prix à
côté des listes. Elle se fait dans « Listes de prix », « S'applique à : Tout le monde (une promotion) », article par article ou
« Tout le catalogue à … % de remise ». Elle a **toujours une fin** : sinon elle deviendrait le prix de tout le monde sans qu'on
s'en aperçoive.

- **Personne ne paie plus cher à cause d'elle** (`prixArticlePour`) : elle ne vaut que si elle est plus basse que le prix du
  client (sa liste, son palier, le catalogue). Deux promotions le même jour : la plus basse.
- **À la caisse** : l'ancien prix barré sur la tuile, « Semaine du pain, au lieu de 1,284 DT » sur la ligne. Sur un devis et une
  facture aussi, et l'article y dit « promotion ». Ce n'est pas une remise du caissier : aucun code de responsable.
- **Le caissier lit les listes de prix** (`ventes.prix.voir`), comme `03` § 2.1 le prévoyait : sans elles, sa caisse vendait au
  prix du catalogue, et un client revendeur y payait le prix d'un passant. La page « Listes de prix » ne lui est pas ouverte.

**À VÉRIFIER** : les soldes ont des périodes et une déclaration réglementées en Tunisie ; SkanFact ne les contrôle pas.

Tests : `tests/moteur/promotion-1390-372.test.ts`, `tests/web/caisse-promo-1390-372.test.ts` ; preuves V18R à V18V.

## Les chiffres du comptoir (1.390.373, 22/12/2026)

L'onglet **« Chiffres »** de la Caisse, pour le propriétaire et l'administrateur : aujourd'hui, hier, 7 jours, ce mois, le mois
dernier. Les ventes (retours déduits), le panier moyen et l'heure la plus forte ; puis **par heure**, **par caissier** (tickets,
ventes, panier moyen, remises accordées, retours faits), **par article** (quantité et ventes, retours déduits), et par moyen de
paiement. Le calcul est dans le moteur (`chiffresDuComptoir`) sur les tickets que l'écran tient déjà, et ses totaux sont ceux du
bilan du jour. Le serveur ne donne que le nom de qui a fait chaque ticket (`GET /caisse/auteurs`), et le refuse à un caissier.

Tests : `tests/moteur/chiffres-comptoir-1390-373.test.ts`, `tests/web/caisse-chiffres-1390-373.test.ts` ; preuves V18W à V18Z.

## L'échange (1.390.374, 22/12/2026)

Le client rapporte un article et en prend un autre. Dans « Rendre un article », le bouton **« Échanger contre autre chose »**
reprend l'article (un avoir, comme pour un remboursement, avec le code d'un responsable si le caissier n'en est pas un), puis
ouvre la vente. Ce que l'article vaut est la première part du ticket suivant (`paiementDEchange`) :

- **plus cher** : « Encaisser le reste », par le moyen que le client veut ;
- **moins cher** : l'article repris paie tout, l'écran dit combien rendre en espèces ;
- **rien ne lui plaît** : « Annuler l'échange » dit combien rendre, et le tiroir s'ouvre.

Sur le papier, l'argent de l'avoir sort en espèces et revient aussitôt au ticket suivant : le tiroir ne bouge que de la
différence, et le Z tombe juste sans règle nouvelle au serveur. Le ticket imprimé nomme l'avoir (« Article repris »). Le tiroir
électrique ne s'ouvre que si des espèces bougent vraiment (`tiroirALaVente`) ; il s'ouvre aussi, désormais, pour un
remboursement en espèces. L'échange survit à un rechargement et peut attendre comme une vente ; la caisse ne se ferme pas tant
qu'il en reste un. L'échange demande la caisse ouverte sur l'appareil et un compte de caisse.

À la caisse, les messages se lisent désormais en haut : en bas, ils cachaient « Encaisser » et « Valider ».

Tests : `tests/moteur/echange-1390-374.test.ts`, `tests/web/caisse-echange-1390-374.test.ts` ; preuves V19A à V19D.

## Le bon d'achat (1.390.375, 22/12/2026)

Le client rend un article et ne veut rien d'autre aujourd'hui : dans « Rendu en », **« Bon d'achat »** lui donne un papier de
cette somme au lieu de l'argent. Le bon porte un code-barres (EAN-8, préfixe 2, le dernier chiffre vérifie les autres) ; au
paiement, « Bon d'achat… » le scanne ou prend ses huit chiffres. Il sert en une ou plusieurs fois : ce qui dépasse reste dessus.

- **Un bon est un avoir dont l'argent n'est pas encore rendu.** S'en servir, c'est rendre l'argent sur l'ancien ticket et
  l'encaisser sur le nouveau, dans le même geste (`serveur/caisse/bon.ts`), au compte de caisse : le tiroir, la Trésorerie et
  les livres ne bougent que de la vente. Le Z et le bilan du jour le comptent à part des espèces.
- **Jamais deux fois** : le serveur verrouille le bon, vérifie ce qu'il en reste, et que l'argent n'a pas été rendu autrement
  depuis sur le ticket d'origine. Sans réseau, un bon ne se prend pas.
- Le caissier qui donne un bon joint le code d'un responsable, comme pour tout retour.
- « Les bons d'achat… » (menu de la caisse, propriétaire et administrateur) : ce que l'entreprise doit encore en marchandise,
  et de quoi réimprimer un bon perdu.
- **À VÉRIFIER** avec un comptable : la durée de validité qu'un commerçant peut fixer, et ce que devient un bon jamais dépensé.
  Rien n'expire aujourd'hui.

Corrigé au passage : la réponse du serveur ne donne plus à un caissier le contenu du ticket d'un collègue (réglé depuis le compte
d'un client, ou soldé par un bon) : il en reçoit la clé et le numéro (`sansCeQuIlNeLitPas`).

Tests : `tests/v10/caisse-bon-1390-375.test.ts`, `tests/moteur/bon-achat-1390-375.test.ts`,
`tests/web/caisse-bon-1390-375.test.ts` ; preuves V19E à V19J.

## Plusieurs caisses (1.390.376, 22/12/2026)

Une boutique a deux comptoirs, ou une terrasse : deux caissiers encaissent **en même temps**, chacun sur son appareil. Le
propriétaire et l'administrateur ajoutent une caisse depuis le menu de la caisse, « Les caisses… » (`serveur/caisse/caisses.ts`,
`0277`), la renomment, la retirent. Avec une seule caisse, rien ne se nomme et rien n'a changé.

- **Chaque caisse a son tiroir** : un compte de caisse à elle dans la Trésorerie (`caisse.compte_v10`), créé avec elle. Le
  serveur y met les espèces de ses tickets, de ses retours et de ses bons, quoi que l'écran envoie ; l'argent d'un tiroir ne
  se compte jamais dans le Z d'un autre (`sessionsOuvertes`, `sortie.ts`).
- **Chaque caisse a sa série** : TIC pour la première, puis TIC2, TIC3… Deux postes sans réseau ne prennent donc jamais le même
  numéro. Une série n'est jamais reprise par une autre caisse, même retirée.
- **Un appareil, une caisse** : en ouvrant, le caissier choisit la sienne ; celle qu'il a tenue la dernière fois se propose. Une
  caisse prise ailleurs se voit, avec qui la tient ; le propriétaire peut la fermer d'ici (tablette perdue, éteinte).
- **Chaque caisse a ses Z**, qui portent son nom. Le bilan du jour et les chiffres du comptoir additionnent toutes les caisses.
- **Le prix se dit avant** : comprise dans l'offre (une en Essentiel, deux en Complet), ou en plus, au prix du jour (07).
- Une caisse ouverte ne se retire pas, ni la dernière. Retirée, elle garde ses tickets, ses Z et son compte.
- **Le soir, chaque tiroir se dit** (1.390.386) : « Au Z de « Terrasse », le tiroir devait contenir … ; compté : … », une phrase
  par caisse. L'écran disait « 0,000 DT » : l'état des caisses ne portait que le compté. L'attendu d'un Z ne va qu'à qui lit ce Z :
  le propriétaire, l'administrateur, et qui avait ouvert la session. Aux autres, l'état de la caisse (`GET /caisse`, partout où il parle
  d'un Z ; 1.390.390) ne dit que ce qui a été compté, et quand.
- **Un jour passé se lit dans ses Z** (1.390.399, essai S18) : « Tickets du jour » et le bilan imprimé disent chaque Z de ce jour-là, nommé,
  avec ce qu'il attendait et ce qui a été compté (`GET /caisse/z?jour=`, ouvert ou fermé ce jour-là : une caisse peut se fermer après
  minuit), relus à chaque entrée dans l'onglet. Ils disaient « le tiroir doit contenir » avec le compté d'une seule caisse. Un caissier n'y lit
  que les siens, ceux qu'il a ouverts ou fermés ; qui ne tient pas de caisse (la comptabilité) garde le solde de ce soir-là ; sans réseau, la
  phrase le dit ; sans aucun Z, c'est le solde de la Trésorerie ce soir-là.

Tests : `tests/v10/plusieurs-caisses-1390-376.test.ts`, `tests/web/plusieurs-caisses-1390-376.test.ts` ; preuves V19K à V19P.

### D'une caisse à l'autre (1.390.399, 23/12/2026 ; essai S39)

Le rez-de-chaussée donne trente dinars de monnaie à l'étage. Aucun geste ne le disait : un Z manquait de trente dinars, l'autre en avait
trente de trop. « Argent mis ou pris dans le tiroir… » propose désormais, dès la deuxième caisse, « Des espèces passées à une autre
caisse » et « Des espèces reçues d'une autre caisse ».

- **Un seul geste, d'un côté ou de l'autre.** C'est un virement entre les comptes des deux tiroirs ; chaque Z le compte dans son sens et
  nomme l'autre caisse, qui a tapé et qui l'a permis (`caisse.tiroir.autre` ; le reflet dans la session d'en face : `lie_a`, 0301).
- **L'autre caisse est fermée** : rien à refléter, son ouverture trouve l'argent dans ce que SkanFact garde pour elle.
- **Le code d'un responsable présent, dans les deux sens** : l'argent sort toujours d'un tiroir, le sien ou celui d'un collègue.
- **Les deux caissiers le notent** : le second lit « Sami a déjà noté 30,000 avec la caisse « Rez-de-chaussée » à 14:20 », et rien ne s'ajoute.
  La recherche va du dernier Z de sa caisse à maintenant, un passage retiré de la Trésorerie ne compte plus. Si c'est vraiment un second
  passage de la même somme, un bouton le note.
- **Plus que ce que le tiroir contient** se refuse, celui d'où l'argent sort, sans dire ce qu'il contient.

Tests : `tests/v10/d-une-caisse-a-l-autre-1390-399.test.ts`, `tests/web/d-une-caisse-a-l-autre-1390-399.test.ts`,
`tests/web/caisse-jour-passe-1390-399.test.ts` ; preuves V45A à V45ZA, V45ZI, V45ZJ, V45ZZD à V45ZZF.

### Un tiroir compté ne bouge plus (1.390.399, 23/12/2026 ; relecture)

Un passage noté en retard, corrigé ou annulé dans la Trésorerie se recomptait dans un tiroir qu'on venait de compter : l'étage ouvert avec
les 50 dinars de Sami, puis Sami les note, et le Z de l'étage en attendait 100. Ou il laissait une perte de 50 pour un passage qui n'a pas eu lieu.

Un tiroir se compte deux fois par session : à son ouverture (le fond) et à son Z. **Chaque côté d'un mouvement appartient au premier comptage
qui l'a vu** (`serveur/caisse/comptages.ts`). Quand ce qu'on savait d'un mouvement change après ce comptage, le tiroir garde ce qu'on y a compté,
et c'est l'écart que ce comptage avait trouvé qui change, d'autant :

- **L'écart d'une ouverture** est dans son mouvement (`fond-<session>`) : il diminue, s'en va, ou naît, à préciser.
- **L'écart d'un Z** est passé au 658 ou au 758 (À VÉRIFIER avec un comptable). Le Z ne se réécrit jamais : deux mouvements posés à côté de lui
  (`repris-<session>-658` et `-758`, « Écart d'un Z repris ») ramènent chaque compte à ce que l'écart est devenu, à la date du jour.
- **Tant que le comptage reste à faire**, rien à reprendre : la caisse ouverte a l'argent dans sa session, un tiroir fermé le trouvera à sa
  prochaine ouverture.
- **Noté en retard, il pose une question.** Si un des deux tiroirs a trouvé, à une ouverture ou à un Z des sept derniers jours, un écart
  inexpliqué du même sens et au moins aussi grand (ou plusieurs qui, ensemble, l'expliquent), la fenêtre demande : « C'est le même argent », ou
  « C'est un second passage : le noter ». Après
  le code du responsable seulement : un caissier ne lit ni l'écart d'un Z, ni celui d'une ouverture. Le mouvement garde le comptage qui l'a vu
  (`vuPar`). La même somme déjà dite à l'ouverture (« pris à la caisse Rez-de-chaussée ») se dit, et ne s'ajoute pas.
- **La Trésorerie le dit** : un mouvement changé après un comptage rend, avec la réponse, ce que le serveur en a repris (`suite`), et la page le
  montre sans se recharger.

La règle vaut pour tout mouvement qu'un Z a compté (passage, versement, règlement d'une facture ou d'un achat), pas pour les tickets ni la paie.
Ce qu'elle ne sait pas : deux passages oubliés, en sens contraire, qu'un seul comptage a vus ensemble (leur différence reste « à préciser ») ; et
quel comptage a vu lequel de deux oublis, quand ils se ressemblent. La question nomme le comptage et son écart, pour que la personne tranche.

Tests : `tests/v10/tiroir-compte-1390-399.test.ts` (les histoires, puis des journées au hasard, tirage fixe : une fois tout dit, chaque tiroir
est ce qu'il contient, ni perte ni gain), `tests/web/tiroir-compte-1390-399.test.ts` ; preuves V45ZK à V45ZU.

## La caisse vend depuis son magasin (1.390.423, 25/12/2026 ; chantier du plan)

Tous les tickets sortaient du dépôt principal : une sandale vendue à Sfax baissait le stock de Tunis, et la tuile de Sfax affichait ce
qu'avait Tunis. Chaque caisse a maintenant son magasin, un des dépôts de la page Stock.

- **Qui choisit** : le propriétaire ou l'administrateur, sur la carte d'ouverture (« Elle vend le stock de Magasin Sfax. Changer ») ou
  dans « Les caisses… ». Personne n'a choisi : c'est le dépôt principal, comme avant. Avec un seul dépôt, l'écran n'en parle pas.
- **C'est le serveur qui range** (`caisse.caisse.depot_v10`, `0308` ; `depotDeLaSession`) : le dépôt d'un ticket est celui de la caisse qui
  l'a fait, quoi que l'écran envoie. Un article rapporté rentre dans le magasin de la caisse qui le reprend, même acheté dans l'autre.
- **Un changement vaut au ticket suivant**, même caisse ouverte : elle l'apprend en vingt secondes, avec ses tuiles. Les ventes déjà faites
  restent sorties de leur dépôt : la fenêtre le dit, et conseille de compter une fois les deux magasins.
- **Un dépôt retiré du dossier** ne bloque rien : la caisse revient au dépôt principal.
- **Les tuiles disent le stock d'ici**, et leur alerte suit le minimum de ce dépôt (`stockAuComptoir`). Plus rien ici mais ailleurs, oui :
  « Rupture ici · Magasin Tunis : 5 », le mieux fourni d'abord. Un camion ne se propose pas : on n'y envoie pas un client.
- **Le ticket qui prend plus que ce qui est ici** le dit sous la ligne (« Il en reste 4 ici · Magasin Tunis : 8 »), même replié au téléphone.
  Rien n'est refusé : la marchandise est peut-être arrivée avant sa saisie.
- **Sans réseau**, le poste garde le magasin de sa caisse. Un ticket fait pendant la coupure sort de ce magasin-là, même si le propriétaire
  l'a changé avant le retour du réseau (`depotDuTicket`) : c'est le seul cas où le serveur suit ce que dit le poste, un dépôt du dossier.
- **Une caisse ouverte suit aussi les arrivages** : réceptions, achats, transferts et dépôts rejoignent ce qu'elle lit toutes les vingt
  secondes. Un caissier n'en reçoit que les quantités, jamais un prix d'achat ni un numéro de pièce.

**Reste connu** : ce qu'une AUTRE caisse vend pendant que celle-ci est ouverte ne baisse ses tuiles qu'à la prochaine ouverture de la page ;
« Demander à Sfax » (préparer un transfert depuis la caisse) attend l'avis de Skander sur les tailles, qui pose la même question.

Tests : `tests/moteur/`, `tests/v10/` et `tests/web/magasin-de-la-caisse-1390-423.test.ts` ; preuves V76R et suivantes.

## La douchette hors de la vente (1.390.399, 23/12/2026 ; essais S38, S42, S43)

La douchette tape comme un clavier : là où est le curseur. À la réception d'une commande, elle écrivait « 6 194 100 002 034 paires » reçues ;
à l'inventaire, elle trouvait l'article sans le compter. Un seul écouteur (app-1.js) la reconnaît à sa vitesse, partout, et se demande où il est :

- **Une fenêtre est ouverte** : elle attend une réponse, pas un article (sauf le mouvement et le transfert de stock, `docs/scannette.md`). Un code scanné n'y est jamais une quantité ni un montant (la case
  reprend ce qu'elle disait), et l'Entrée de la douchette ne répond jamais « oui » : une phrase dit de répondre, puis de rescanner. Une case qui
  attend un code le garde (`data-attend-code` : le code-barres d'un article, le numéro d'un bon ; une liste qui cherche ; une note).
- **La page attend des codes** (`ecouterLaDouchette` : la réception, l'inventaire) : elle les lit, où que soit le curseur, et la case où le code
  vient de s'écrire reprend ce qu'elle disait.
- Une touche tenue n'est pas une douchette. À la caisse, un montant de huit chiffres et plus, sans virgule, se refuse aussi au serveur
  (`caisse.montant_code_barres`) : le fond de l'ouverture, le fond corrigé, le tiroir, le compte du Z, ce qu'un client paie de son compte.

Ce que font ces deux pages :

- **À la réception, chaque scan ajoute un à sa ligne** (ou le poids de l'étiquette d'une balance). Les quantités arrivent préremplies avec ce
  que la commande attend : au premier scan, celles des articles à code que personne n'a comptées repartent de zéro, avec « Annuler ». Une
  quantité tapée à la main reste, même tapée hier dans le brouillon (`aLaMain`, sur la ligne) ; la phrase dit combien. Les lignes sans code se
  comptent à la main. Un article qui n'est pas de la commande se dit, sans rien compter.
- **À l'inventaire, chaque scan ajoute un au compte** et montre sa ligne, même sur une autre page de la liste.
- **Un code-barres n'est jamais une quantité** : dix millions et plus se refusent à l'enregistrement, la case montrée
  (`C.quantiteImpossible`). À la réception, la valeur reçue ne le compte pas.
- **À la caisse, un article qui se cherche appartient à son ticket.** Un code inconnu se redemande au serveur ; le ticket dit « Je cherche
  « … »… ». Ticket annulé ou encaissé entre-temps, l'article ne tombe plus dans le suivant : une phrase le dit, à rescanner.

Tests : `tests/web/douchette-1390-399.test.ts`, `tests/web/scan-dans-une-fenetre-1390-399.test.ts` ; preuves V45A à V45ZA, V45ZI, V45ZJ, V45ZV à V45ZZC.

## Une caisse ouverte suit le catalogue (1.390.386, 23/12/2026)

Une caisse vendait sur la copie lue à l'ouverture de sa page : la ceinture passée de 29,900 à 27 DT au bureau se vendait encore
29,900 à l'étage, l'article créé à l'instant était « inconnu », la carte restait bloquée après la création du compte bancaire.

- **Ce qu'elle suit** : le catalogue, les listes de prix et les promotions, les comptes, les clients, et depuis la 1.390.423 ce qui fait
  entrer de la marchandise (dépôts, réceptions, achats, mouvements de stock). Rien d'autre du dossier : un
  ticket fait par une autre caisse ne dit plus « une pièce faite ailleurs » à une caissière, qui ne lit pas ces pièces.
- **Quand** : toutes les vingt secondes, au retour sur la page, à chaque nouvelle vente. Le poste demande au serveur ce qui a changé
  depuis sa dernière lecture (`GET /caisse/nouveautes`, `serveur/caisse/nouveautes.ts`), et chacun n'en reçoit que ce que ses
  rôles lisent. La page ne se recharge pas, le champ de la douchette ne bouge pas. Ce qui arrive entre par la même porte que dans les autres pages
  (`prendreDuServeur` ; `docs/hors-ligne.md`, H19).
- **Un code inconnu redemande au serveur avant de dire non.** Pendant ce temps le champ est vide : l'article suivant se scanne. Sans
  réseau, la phrase le dit.
- **Une ligne déjà posée garde son prix**, celui que le client a vu ; elle le dit (« prix gardé, il vient de changer »). La tuile et la
  vente suivante prennent le prix neuf. Une vente en attente garde aussi les siens. Choisir un autre client reprend ses prix à lui.
  Pour le prix neuf sur la vente en cours : enlever la ligne et rescanner.
  (1.390.390) Dès qu'elle est posée, elle garde ce qui a FAIT ce prix (`figerLArticle` : la fiche, les listes qui en parlent, la catégorie du client), pas
  le chiffre seul : douze boîtes prises après un changement ont toujours leur prix par quantité.
- Une fiche ouverte (un client, un article) n'est jamais dérangée : la caisse attend qu'elle se ferme.
- Ce qui est adopté entre dans la copie du poste : une page rouverte sans réseau le garde.

Tests : `tests/v10/caisse-nouveautes-1390-386.test.ts`, `tests/web/caisse-catalogue-vivant-1390-386.test.ts` ; preuves V24T à V24Z.

## Le fond de l'ouverture entre dans la Trésorerie (1.390.386, 23/12/2026, par délégation)

Le Z compte un tiroir à partir de son fond ; la Trésorerie, à partir de ses mouvements. Une caissière ouvrait une deuxième caisse
avec 100 DT de monnaie : le Z tombait juste, et la Trésorerie, le compte 54 et le livre du cabinet gardaient 100 DT de moins pour
toujours. Seul l'écran d'un propriétaire notait cet argent (1.313.0). **Décidé par délégation le 23/12/2026** (cela revient sur
COLLAB-1, « rien n'est écrit à sa place ») : l'ouverture l'écrit pour tous les rôles, et la patronne précise d'où il vient.

- **Après l'ouverture, ce que SkanFact garde pour le tiroir est son fond.** L'écart s'écrit dans un mouvement du jour, un seul par
  ouverture (`fond-<session>`, `serveur/caisse/fond.ts`) ; aucun écart, aucun mouvement. Le serveur dit à tous les rôles ce qu'il
  garde pour un tiroir fermé : c'est ce que l'ouverture propose. « Compté au dernier Z » se lit à côté, et les deux se disent quand
  ils diffèrent ; à qui ne lit pas la Trésorerie, le champ reste alors vide (1.390.390) : il compte.
- **Qui ouvre dit d'où vient l'argent, s'il le sait** : le gérant, une banque, une autre caisse, un manque. Une caissière ne le dit pas
  (elle ne lit pas la Trésorerie) : le mouvement reste **à préciser**, une entrée ou une sortie sans contrepartie, en attente chez le
  comptable, jamais un produit ni une perte inventés. Avec plusieurs caisses, rien n'est choisi d'avance.
- **« À préciser » se déduit du mouvement**, ce n'est pas une alerte à éteindre. Le propriétaire et l'administrateur le lisent à l'accueil
  (« À faire ») et sur la page Caisse ; leur réponse complète CE mouvement, jamais un second.
- **Le même argent ne se compte pas deux fois.** La recette portée à la banque le soir et tapée le lendemain, après l'ouverture : en
  la tapant, l'écran demande si c'est le même argent ; déjà tapée, elle se propose dans la réponse. Jamais ce qui était noté AVANT
  l'ouverture (1.390.390, `compris`) : SkanFact l'avait déjà compté, cela n'explique pas l'écart. Une somme passée d'une caisse à
  l'autre, notée aux deux ouvertures, devient un seul virement.
- **D'une caisse à l'autre, un virement ne touche jamais un tiroir recompté depuis** (1.390.391, `serveur/caisse/entre-caisses.ts`). L'autre
  tiroir a pu voir partir l'argent de deux façons. À son ouverture : son mouvement à préciser est le même argent, le virement le
  remplace (compté à moins d'un dinar près, il en garde la différence, à préciser). À son Z : l'écart est passé au 658 ou au 758 ; le
  mouvement de l'ouverture prend la même contrepartie, dans l'autre sens, et la fausse perte s'annule. Encore ouverte, son Z comptera ce
  qu'elle a donné. Celui de la caisse qui s'ouvre, jamais. Un seul chemin : le même virement tapé dans la Trésorerie (« Oui, le même
  argent ») passe par là, et garde la date de l'ouverture ; à qui n'est ni propriétaire ni administrateur, la fenêtre dit qui répond.
- **Une période clôturée ne bouge plus** (1.390.391) : la question ouvre « Période clôturée », et le serveur refuse. Avant de clôturer,
  « Ouvertures de caisse à préciser » se lit parmi ce qui manque. Seuls le propriétaire et l'administrateur ont la question à l'accueil.
- **Deux chemins, un chiffre** : un essai joue trente ordres (ouvrir et fermer deux caisses, l'argent qui passe avant, pendant, après),
  dits tout de suite, le soir ou déjà tapés, et compare chaque tiroir compté au serveur et à l'écran.
- **Ce solde ne se calcule que pour la carte d'ouverture** (`GET /caisse/garde`), et les tickets s'additionnent dans la base.
- Un écran d'avant (sans origine) n'écrit rien au serveur : il notait son mouvement lui-même. Un dossier déjà faux se répare à
  l'ouverture suivante : l'écart se note, à préciser.
- **À VÉRIFIER** avec un comptable : l'attente au 471, l'apport du gérant au 4421, le manque au 658, et un compte 54 par tiroir ou un
  seul.

Tests : `tests/v10/caisse-fond-ouverture-1390-386.test.ts`, `tests/v10/deux-caisses-un-chiffre-1390-391.test.ts`,
`tests/web/caisse-fond-1390-386.test.ts`, `tests/web/caisse-deux-tiroirs-1390-391.test.ts` ; preuves V25A à V25K, V33E à V33M.

## Un fond mal tapé se corrige (1.390.397, 23/12/2026 ; essai S40)

Le dernier Z comptait 1 120 dinars ; la vendeuse ouvrait en tapant 1 210. Le soir, le Z disait « il manque de l'argent » : 90,005 sortis
au 658, dont cinq millimes de vrais, et 90 de trop en attente au 471. Aucune réponse ne disait « c'était une faute de frappe ».

- **La caisse ouverte, le fond se corrige** (menu « ⋯ », « Corriger le fond de caisse… », `POST /caisse/corriger-fond`), sur le poste qui la
  tient. Le mouvement de l'ouverture suit, d'autant, et disparaît s'il n'a plus de raison d'être. L'ancien montant, le nouveau, qui et
  quand se gardent (`caisse.fond_corrige`, `0294`) et se lisent sur le Z ; la base refuse un fond changé sans cette trace.
- **Sans code, le fond ne va qu'entre l'ancien et ce que SkanFact gardait** (à un dinar près au-delà). S'en éloigner, passer de l'autre côté,
  ou changer un fond dont un responsable a déjà dit d'où il vient (un retrait de la banque, un apport confirmé, un mouvement déjà noté)
  demande le code d'un responsable présent. Sans cela, un manque de la journée se ferait passer pour un manque de la veille : ouvrir trop
  haut suffisait à en cacher autant de l'autre côté.
- **Une réponse donnée ne change que de ce que la correction change** ; un mouvement encore à préciser, lui, prend tout ce qui sépare la
  Trésorerie du tiroir (`ceQuIlManque`). Le propriétaire avait supprimé ce mouvement à la main, ou noté depuis un versement de la veille :
  la correction n'en tire ni une sortie fausse, ni une question dont la réponse est déjà écrite.
- **Le mouvement de l'ouverture est un fait.** Supprimé dans la Trésorerie et la caisse encore ouverte, il revient à la fermeture, à
  préciser, avant que le Z se calcule (`remettreLOuverture`, `caisse.session.garde`) : sinon l'écart partait au 658 pour de l'argent qui
  n'avait pas bougé. Supprimé après le Z, « le fond était mal tapé » se dit encore : le Z garde ce que l'ouverture avait trouvé.
- **La fermeture relit le fond sous le verrou de la session** : corrigé au même instant sur un autre appareil, le Z compte avec le nouveau.
- **Après le Z, il ne se réécrit pas.** Le propriétaire ou un administrateur répond « mal tapés à l'ouverture » à « D'où viennent ces
  90 DT ? » : le mouvement de l'ouverture prend la contrepartie de l'écart (658 ou 758), dans l'autre sens, et les deux s'annulent. Ni
  perte, ni attente ; il ne reste que le vrai écart. Le Z garde ses chiffres, et dit à côté qui l'a dit, et quel jour. La réponse ne se
  propose que si l'écart du Z va dans l'autre sens et s'en trouve réduit : sinon, l'argent était bien là.
- **Le Z rapproche de lui-même**, à un dinar près : « Il ne manque sans doute rien : à l'ouverture, le fond tapé dépassait de 90,000 DT ce
  que SkanFact gardait. » Personne n'est accusé, et le propriétaire a le bouton sous la phrase. Pas quand un virement dit d'où vient
  l'argent (la banque, une autre caisse) : il est dans le tiroir, et un billet oublié du même montant se recompte comme un autre.
- Refusés, avec ce qui débloque : l'argent noté comme passé par une autre caisse (son tiroir en dépend : la caisse ouverte, supprimer le
  virement puis corriger le fond), une période clôturée.

Tests : `tests/v10/fond-mal-tape-1390-397.test.ts`, `tests/v10/fond-relu-1390-397.test.ts`, `tests/web/fond-mal-tape-1390-397.test.ts` ;
`tests/moteur/fond-relu-1390-397.test.ts` ; preuves V41E à V41O, V41ZN à V41ZZ, V41ZZH, V41ZZI.

## Un gros écart se recompte (1.390.397, 23/12/2026 ; revue UE2)

Accord de Skander, le 23/12/2026. Le comptage se fait sans voir ce que le tiroir devait contenir, et le Z ne se défait pas : un billet oublié
dans le compte devenait une perte, sortie au 658.

- **La question.** Au-delà de l'écart réglé, la fermeture ne ferme pas : « Ton compte ne tombe pas juste. Tu recomptes ? », sans montant ni
  sens, avec « Recompter » et « Fermer quand même ». Le serveur la pose (`POST /caisse/fermer`, `recompte: 'demander'` ; sa réponse est
  `aRecompter`, et rien d'autre), **une fois par session**. L'envoi suivant ferme, quel que soit le compte.
- **Le premier compte se garde** (`caisse.recompte`, `0295` : qui, quand, combien) et se lit sur le Z, à l'écran et imprimé, par le
  propriétaire et les administrateurs. Sans lui, la question servirait à chercher ce que le tiroir devait contenir. Le Z figé ne change pas.
- **L'écart qui reste s'explique.** Qui a fermé écrit un mot avant « Terminé » (`caisse.motif_ecart`, `POST /caisse/motif-ecart`), une
  fois ; il se lit à côté du Z. Le mot vient après le Z, pas avant : le demander avant dirait que le second compte est faux lui aussi. S'il
  ne part pas (réseau), le Z est fait et « Terminé » ferme sans lui.
- **L'écart qui fait recompter : 5 dinars, À RÉGLER** (Paramètres, Caisse ; `caisseRecompterDes`, `C.recompterDes`). Une valeur proposée,
  pas une règle : cinq dinars, c'est la plus grosse pièce, donc la plus petite coupure dont l'oubli se voit. En dessous, une journée de
  monnaie rendue l'explique, et la question reviendrait tous les soirs. Une boutique à gros paniers monte ce chiffre ; zéro : jamais. Il se
  règle par le propriétaire ou un administrateur, jusque dans la base.
- **Pas de question quand l'ouverture explique déjà l'écart** (un fond mal tapé, S40) : recompter n'y changerait rien, et le Z le dit.
- **Sans réseau, ou si le serveur ne répond pas**, rien ne se demande et rien ne se ferme : le Z est calculé par le serveur. Le compte reste à
  l'écran, avec la raison ; il se renvoie au retour du réseau. La réponse perdue en route n'use pas la question : le même compte, renvoyé,
  la reçoit de nouveau ; un autre compte ferme.
- Un écran d'avant cette version ne sait pas poser la question : il n'envoie pas `recompte`, et ferme comme avant.
- **Le mot sauté se rattrape.** Échap, ou un toucher à côté, ferme la fenêtre du Z et remet l'écran à jour (il restait sur un comptage mort,
  la caisse dite « ouverte ») ; un mot commencé demande avant de se perdre. Il s'écrit encore depuis « Les Z », par qui a fermé, sans être
  réclamé (`motifAttendu`, `GET /caisse/z`).
- **Les ventes gardées sans réseau partent d'abord.** Le Z ne les connaissait pas, et disait « ton compte ne tombe pas juste » à qui avait bien
  compté. S'il en reste (le serveur en refuse une), l'écran dit combien et leurs espèces ; « Fermer sans attendre » ferme, sans question ni
  mot, et la fenêtre du Z le répète. Jamais bloqué : avec un seul poste, un ticket refusé pour de bon aurait empêché toute fermeture. Sans
  réseau, rien n'a changé.

Tests : `tests/v10/recompter-1390-397.test.ts`, `tests/web/recompter-1390-397.test.ts`, `tests/web/fermer-avec-des-ventes-1390-397.test.ts` ;
preuves V41T à V41ZD, V41ZZA à V41ZZG.

## Le comptoir, après une journée de deux caisses (1.390.386, 23/12/2026)

Une boutique d'essai tenue par quatre personnes, sur deux niveaux. Ce que chacune ne trouvait pas, ou lisait mal :

- **Le caissier compte vraiment sans voir (S3).** La phrase du tiroir se taisait, mais « Espèces du jour », le total des ventes, le
  bilan imprimé et le relevé donnaient les chiffres qui la font. Tant que SA session est ouverte (l'état pas encore lu, ou sans
  réseau : aussi), il lit le nombre de ses tickets ; après le Z, tout. Le relevé d'un caissier dit ses tickets et ses gestes, sans
  total ; le serveur ne les lui envoie pas. Qui lit la caisse sans la tenir garde tout.
- **La TVA des retours** se lit au Z, à l'écran et sur la bande (« TVA des retours », « TVA nette, retours déduits »), et sur la carte
  du jour. Pas de ventilation par taux : le Z ne l'a jamais figée, la déduire après coup serait l'inventer. **À VÉRIFIER** avec un
  comptable : faut-il la figer dans les Z à venir ?
- **Trois chiffres d'espèces, chacun dit ce qu'il compte** : la carte du jour (rendu déduit), le Z (fond compris), les chiffres du
  comptoir (au moment de la vente). Ils étaient justes tous les trois, et rien ne le disait.
- **Retrouver le ticket d'une autre caisse** : la sandale achetée en bas se rapporte à l'étage. Le numéro **entier**, tel qu'imprimé, le
  demande au serveur (`GET /caisse/ticket?numero=`, `serveur/caisse/retrouver.ts`), avec ses retours déjà faits. Rien d'autre ne se
  cherche chez un collègue, ni un article, ni un montant. L'argent rendu sort du tiroir de qui rend, avec le code d'un responsable ;
  le ticket n'entre ni dans ses ventes du jour ni dans ses totaux.
- **L'accord d'une remise se demande quand elle se fait** (M2), avant que le prix ne s'affiche ; il se demandait à « Valider », le prix
  annoncé et l'argent reçu. Un code faux se retape dans la même fenêtre (`POST /caisse/accord`, qui n'ouvre rien : la vente le renvoie
  et le serveur le relit). Il vaut pour cette vente, jusqu'à ce taux. (1.390.390) Mise en attente, reprise, annulée ou vidée ligne par
  ligne, elle le perd : reprise plus tard, sa remise redemande le code à l'encaissement. L'accord ne quitte pas la mémoire de l'écran.
  Le serveur vérifie le code, pas la vente à laquelle il a été donné : un accord attaché à un ticket demanderait de le numéroter avant
  de l'encaisser.
- **Le ticket nomme ses gens** : « Servi par », avec la caisse quand il y en a plusieurs, « Remise accordée par », « Crédit accordé
  par ». Le serveur l'écrit dans le ticket : réimprimé un mois après, il le dit encore.
- **Changer de caissier** prévient qui n'a pas posé son code (il ne reprendrait pas la main), et le pose d'ici.
  (1.390.397, revue UE23) Personne d'autre n'a de code : le propriétaire et l'administrateur lisent qu'il leur faut un caissier dans l'équipe, et
  « Ouvrir l'équipe » y mène. Une caissière lit toujours comment chacun pose le sien, et comment reprendre la main avec son mot de passe.
- **Sans réseau**, le bouton « Bon d'achat » s'éteint et la demande d'un code dit ce qui attend. Au paiement, un chiffre tapé va
  toujours au montant reçu : après un bouton touché, il se perdait et la vente passait sans dire la monnaie à rendre.
- **Un code scanné au paiement ne vend rien** (1.390.391) : un article revient au ticket et s'y ajoute, un bon d'achat se prend, le reste se
  dit et s'efface. La douchette tapait dans le montant reçu et son Entrée encaissait, avec six mille milliards de dinars. Un reçu en espèces
  de plus de mille au-dessus de la vente demande de le relire. Un billet touché puis un montant tapé : la frappe remplace le billet.
- **La première caisse porte le nom qu'on lui a donné**, celui de son compte ; elle s'appelait « Caisse 1 ». La renommer renomme son
  compte, s'ils portaient le même nom. Avant sa première ouverture, « Les caisses… » la montre et annonce le prix de la suivante. La
  carte d'ouverture suit tout de suite une caisse ajoutée ou renommée, sans effacer le fond tapé.
- **La pastille de la barre** coupe qui a ouvert et quand, jamais le nom de la caisse ni le fond.
- **Les favoris** s'ouvrent seuls à partir de dix articles vendus (ou de tout le catalogue) : après une vente, la caisse n'en montrait
  plus qu'un. L'onglet est là dès le premier.
- **Une caisse vide** propose d'importer la liste d'un tableur, à côté de « Nouvel article » ; à qui n'écrit pas le Catalogue, elle dit
  qui le remplit.
- **La banque se demande à la naissance de la caisse** (facultatif) ; sans elle, la carte d'ouverture le dit avant la première cliente
  qui sort sa carte, et le compte se crée de là.
- **L'horloge de l'essai** vaut aussi pour les instants que la base écrit à la caisse (0284). Rien ne change en production.
- **La visite de la page** se propose sur l'écran de vente, le ticket vide, avant la première vente, en bas à gauche ; la première frappe la
  ferme (un article scanné n'est jamais dessous). Pas sur la carte d'ouverture, ni sous 1 100 points : « Guide-moi » reste là.
- **« Annuler » d'un retour** ne demande plus s'il faut perdre une saisie que personne n'a faite.
- **« Sans réseau » s'en va seul** quand le serveur répond de nouveau (vingt secondes au plus), même si le navigateur n'a rien signalé.
- **Le compte d'un client** se dit sans « il » : « Déjà 3,852 DT sur son compte », « Reste à payer : 2,704 DT ».
- **Dans la Trésorerie**, un bon d'achat dépensé se lit « Bon d'achat AVO-… dépensé » et « Bon d'achat reçu pour TIC-… » : c'était
  « Remboursement TIC-… », une fois par morceau. Les deux lignes s'annulent, le tiroir ne bouge pas.

Tests : `tests/v10/caisse-comptoir-1390-386.test.ts`, `tests/web/caisse-comptoir-1390-386.test.ts`, `caissier`, `caisse-remise`,
`caisse-relais`, `caisse-bon`, `caisse-tiroir`, `tests/socle/horloge-essai.test.ts` ; preuves V25L à V25ZG et V25ZZ.

## La fidélité (1.390.378, 22/12/2026)

Règle approuvée par Skander le 22/12/2026 : **un point par dinar payé, 100 points font 5 DT** sur une vente suivante. **Éteinte au
départ** ; le commerçant l'allume dans Réglages, à la caisse, et change les trois chiffres (`serveur/caisse/fidelite.ts`, `0279`).

- **Au comptoir** : on nomme le client, ses points s'affichent sur le ticket ; dès qu'il en a assez, un bouton « − 5,000 DT pour
  100 points » les prend. L'écran d'après la vente et le ticket disent les points gagnés et le total.
- **Un nouveau client** se crée depuis la caisse avec son nom et son téléphone, rien d'autre ; un téléphone déjà connu rend le client
  qui l'a. Il se retrouve en tapant son numéro, avec ou sans espaces.
- **La récompense est une remise, pas un paiement** : la TVA se calcule sur ce que le client paie vraiment. Le serveur la recalcule,
  points et montant. Elle ne demande pas le code d'un responsable ; la remise du caissier, à côté, garde son plafond.
- **Jamais une vente gratuite** : il reste toujours quelque chose à payer.
- **Un retour défait sa part** : les points gagnés sont repris, les points dépensés sont rendus, en proportion de l'argent rendu.
- **Sans réseau**, les points se gagnent, ils ne se dépensent pas (deux caisses dépenseraient les mêmes).
- **Changer la règle ne touche pas aux points déjà gagnés.** Les points n'expirent pas.
- **À VÉRIFIER** avec un comptable : si les points non utilisés demandent une provision en fin d'année.

Tests : `tests/moteur/fidelite-1390-378.test.ts`, `tests/v10/caisse-fidelite-1390-378.test.ts`,
`tests/web/caisse-fidelite-1390-378.test.ts` ; preuves V19V à V20C.

## La facture d'un ticket (1.390.392, 23/12/2026)

Accord de Skander, le 23/12/2026. Le client a payé, son ticket est imprimé, et il lui faut une facture à son nom. **Le ticket reste la
vente ; la facture la redit, avec un numéro de la série des factures, et n'ajoute que le timbre.** Avant, l'aide disait de refaire une
facture depuis la page Factures : la vente comptait deux fois.

Les textes cités ont été lus dans les codes de 2026. Ce qui vient de nous est écrit « choix de SkanFact ».

| Point | Règle | D'où |
|---|---|---|
| Le droit | Tout client qui la demande l'obtient, sans montant minimum. | Loi 2015-36, art. 29 ; code de la TVA, art. 18-II |
| Qui | Une entreprise : nom, matricule fiscal, adresse. Un particulier : nom et adresse, CIN facultative. | Code de la TVA, art. 18-II ; loi 2015-36, art. 29 et 33 |
| La vente | Ni chiffre d'affaires, ni TVA, ni stock, ni points en plus ; la TVA reste au mois du ticket. | Code de la TVA, art. 5 et 6 ; note commune 19/1996 (lue chez deux commentateurs) |
| Le timbre | Celui d'une facture (`timbre.facture`, 1,000 DT), au mois de la facture, en plus de celui du ticket. Un client exonéré n'en paie pas. | Code du timbre, art. 117-I n° 6, 118 et 119-I n° 7 ; note commune 15/2022 |
| Les dates | Deux : « Émise le », qui donne le numéro, et « Vente du …, ticket … ». | Date de l'opération : art. 18-II ; écrire les deux : choix de SkanFact |
| La signature | L'écran le rappelle : « Signe-la et mets ton cachet ». | Position de l'administration n° 670/2006 |
| Une par ticket | Un ticket n'a qu'une facture ; une facture n'a qu'un ticket. | Choix de SkanFact |
| Un ticket sur le compte d'un client | Au nom de ce client, et de lui seul. Le timbre se paie ; sa dette reste sur le ticket, et la facture dit où la verser. | Choix de SkanFact |
| Des articles rendus avant | Facture entière, chaque avoir cité dessus. Tout rendu : refusée. | Choix de SkanFact |
| Un retour après | Sur le ticket, comme toujours ; l'avoir cite la facture, porte son client et s'imprime. Le timbre n'est pas rendu. | Rappel de la facture d'origine : DGCF n° 215/2000 ; le timbre : choix de SkanFact |
| Un ticket d'un autre jour | Le caissier, avec le code d'un responsable présent. Le propriétaire, un administrateur, un commercial : sans code. | Choix de SkanFact |
| Un mauvais nom | Une facture faite ne change pas : on rend le ticket, on refait la vente, puis sa facture. | Règle du projet (`cadrage/01`, R6) |
| Sans réseau | Refusée, à faire au retour du réseau : le numéro vient du serveur. | Choix de SkanFact, lot 2 |

**Le timbre du ticket** (`timbre.ticket`, 0,100 DT depuis le 01/02/2022, règle datée, éteinte par défaut) n'est pas celui d'une
facture : le réglage mettait 1,000 DT. Il ne vise que trois catégories (code du timbre, art. 117-I n° 10 ; note commune 15/2022) : les
grandes surfaces autorisées, et les entreprises suivies par la direction des grandes ou des moyennes entreprises. L'aide du réglage le
dit. Les deux timbres se cumulent. **Un ticket déjà fait garde ce qu'il a scellé** ; un ticket d'avant la règle, imprimé avec 1,000,
a payé le timbre de sa facture : rien ne s'encaisse. La facture ne porte pas les 0,100 du ticket : elle écrit « Timbre du ticket
(0,100) réglé au comptoir », et le client retrouve ce qu'il a payé.

**À l'écran.** « Faire la facture » après l'encaissement (« Nouvelle vente » reste le bouton principal) et sur tout ticket retrouvé, celui
d'une autre caisse compris ; « Faire la facture… » dans l'en-tête d'un ticket ouvert au bureau. Une seule fenêtre partout
(`modules/caisse/ecrans/entreprise/facture-ticket.js`, chargée au premier geste avec `plateforme/facture-ticket.css`) : au nom de qui,
comment le timbre est payé, ce qu'il y a à encaisser. Une fiche à qui il manque le matricule ou l'adresse se complète là ; un matricule
déjà connu ramène sa fiche, avant la facture. Puis la facture se lit et s'imprime. Un ticket facturé ne se facture plus : le bouton
devient « Voir la facture », et le ticket réimprimé dit « Facturé : FAC-… ».

**Un ticket n'est plus pris pour une facture, au bureau.** Il ne se duplique plus (la copie comptait une seconde vente), ne propose plus
d'avoir, de contrat, de signature ni d'El Fatoora, et son PDF s'intitule « Ticket », plus « Facture TIC-… ».

**Le timbre autour d'une mise à jour, ou d'un tarif qui change** (1.390.397, relecture). Un ticket imprimé sans réseau est parti avec son
papier : il s'enregistre avec le timbre qu'il porte, zéro compris (sa page n'avait pas encore lu le tarif), ou un tarif d'avant ; refusé, il
retenait tous les suivants. Un timbre qu'aucune règle n'a jamais fixé se refuse toujours. Au comptoir, en ligne, une page dont l'écart
n'est que celui du timbre dit « Recharge la page, ta vente y reste » ; tout autre écart garde sa phrase.

**Changer de nom dans la fenêtre** (1.390.397, relecture). Le serveur dit d'avance ce que coûte la facture au nom de quelqu'un sans fiche
(`sansFiche`) : après un client exonéré, un autre nom doit le timbre, et la fenêtre le compte. Une fiche qui porte une carte d'identité, choisie
sous « Une entreprise », passe sur « Un particulier » avec sa fiche. Le bouton suit le droit `caisse.ticket.facturer`
(`droits.facturerTicket`) : un commercial l'a sans tenir de caisse. Preuves V41ZE à V41ZL.

**Où elle vit.** Au serveur, un type à part (`facture_ticket`, `0293`, `ventes.piece.reprend`), avec un index unique par ticket : aucune
requête qui additionne des factures ne la voit. Dans le dossier, une liste à part (`facturesDeTickets`), jamais `documents`. Le livre
bouge du timbre et de son encaissement ; le Z le dit « hors ventes ». Le journal des ventes a sa ligne, avec le timbre seul. Les
numéros, la chaîne et le contenu scellé sont ceux d'une facture ; le fichier TEIF s'écrit si l'entreprise y est soumise et le client
identifié. Au moteur, `tests/moteur/facture-ticket-1390-392.test.ts` joue deux dossiers jumeaux, avec et sans elle : tout ce qui
additionne des ventes est égal au millime, et un lecteur neuf de la liste fait tomber l'essai.

**À VÉRIFIER** (jamais affiché comme un fait) : une facture faite après la clôture du jour, quand la facture globale du jour est déjà
établie ; un café ou un restaurant (facture électronique ou non) ; l'arrêté du ministère du Commerce sur la facture obligatoire sans
demande, introuvable ; si la TTN accepte une TVA extraite d'un prix TTC (7,558 au lieu de 7,559) et un avoir daté avant sa facture.

**Le lot suivant** : « Avec facture » avant de payer, le timbre dans le même paiement ; la facture sur le rouleau de 80 mm ; l'envoi par
e-mail et WhatsApp ; la préparer sans réseau ; « refaire au bon nom » en un geste ; le registre du détaillant, facturé et non facturé,
jour par jour.

Tests : `tests/v10/facture-ticket-1390-392.test.ts` (le serveur, le livre, le Z, deux demandes au même instant),
`tests/moteur/facture-ticket-1390-392.test.ts` (les jumeaux, l'imprimé), `tests/web/facture-ticket-1390-392.test.ts` (à la souris, au
comptoir, au bureau et au téléphone) ; preuves V36A à V36ZA.

## Ce qui part au serveur

Le ticket tel que la caisse de la v10 le faisait déjà (lignes, totaux, mode, reçu, rendu, paiement, client facultatif)
: rien de plus. À la fermeture, avec le total compté, le détail du comptage s'il est donné (chaque coupure et son
nombre, 05/10/2026). Avec un article du Catalogue, sa famille (05/10/2026). Le drapeau « prix TTC » du ticket et de l'avoir
de son retour (un oui ou un non, la règle de calcul ; lot caisse 3, 06/10/2026).
Le prix TTC tapé d'un article ou d'une ligne de liste (1.390.386), à côté de son hors taxe.
Pour la photo d'un article (1.390.370) : l'image réduite, quand on l'enregistre ; pour son icône (1.390.482), son nom seulement.
Pour un client créé au comptoir (1.390.378) : son nom et son téléphone ; pour une récompense, les points qu'elle prend.
À l'ouverture (1.390.386), d'où vient l'argent du fond s'il diffère de ce que la Trésorerie garde (« apport », un de ses
comptes, « à préciser »…), et plus tard la réponse du responsable.
Le numéro d'un ticket cherché ailleurs (1.390.386), et le code d'un responsable quand il approuve une remise.
Pour la facture d'un ticket (1.390.392) : le ticket, le client choisi, ou le nom, l'adresse et le matricule (ou la CIN) tapés, comment le
timbre est payé, et le code du responsable s'il en faut un.
Pour un geste du tiroir (1.390.369) : sa nature, son montant, sa raison, la banque choisie, ou l'autre caisse (1.390.399), et le code du
responsable.

## Les tests

- `tests/v10/ticket.test.ts` : le caissier encaisse (TIC-…-001, puis 002), le paiement incomplet qui ne vend rien et
  ne prend aucun numéro, le commercial refusé, le passant « au comptoir » et le client, les règlements au millime, aucun
  fichier TEIF, le ticket refusé par la route des factures, la facture de l'API qui ne prend pas la série des tickets,
  la première facture en FAC-…-001.
- `tests/web/caisse.test.ts` : Nadia encaisse trois laits (10 DT reçus, 1,609 DT à rendre : 3 × 2,797, le prix
  d'étiquette) puis une huile ; le bilan du jour (23,266 DT, deux tickets), toujours là après rechargement. Deux écrans regardés.
- `tests/web/parcours.test.ts` : retourné vers la nouvelle règle (la caisse est en ligne, l'entreprise d'essai comprise).
- 12 preuves (`tests/preuves.sh`, brique 115).

## La suite (les briques suivantes)

- Plusieurs caisses : fait (1.390.376, plus haut). Le Z imprimé sur l'imprimante de tickets ; l'écriture
  comptable par session (`01` § 10, **À VÉRIFIER** avec un comptable : par session ou par jour).
- Hors ligne : fait (brique 120, plus haut).
- Le caissier à l'écran : fait (brique 121). Changer de caissier avec le code à 4 chiffres : fait (brique 123).
- Le tiroir du bilan du jour : fait (brique 122, plus haut).
- Le retour avec le code d'un responsable : fait (brique 124). La facture demandée pour un ticket : fait (1.390.392, plus haut).
  L'écriture par session.
- **L'agent local** (étape 4) : imprimante de tickets, tiroir, douchette.
