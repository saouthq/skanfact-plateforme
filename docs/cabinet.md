# Le Cabinet sur la plateforme (briques 36 à 46)

*Conception du 29/09/2026 (par délégation : Skander, « toi fait la partie concevoir »). Ce document
dit comment le Cabinet v10 devient celui de la plateforme, dans quel ordre, et pourquoi.*

## Où on en est

- **Le Cabinet v10** (`src/cabinet/` du dépôt `skanfact`, branche `beta`, archivé ; sa source figée vit dans `web/v10/source/cabinet`) est une application de
  bureau à part : ≈ 12 000 lignes d'écrans (`renderer/app.js`), son moteur (`cabcore.js`, et
  `compta.js` partagé avec l'entreprise), son magasin chiffré (`cabstore.js`) et ≈ 130 appels vers
  son processus principal (`preload.js` : `window.cabinet.*`). Le cabinet y tient, **dans ses propres
  fichiers**, un livre par dossier et par année ; il le remplit en important les **paquets** que ses
  clients lui envoient (`.skanpack`).
- **La plateforme** tient déjà, pour chaque entreprise, ses pièces et **ses livres** : les écritures
  des ventes, des achats et de la paie, au millime de la v10, validées par période, numérotées,
  scellées dans une chaîne, et contre-passées quand une pièce change (briques 32 à 35,
  `docs/ecritures.md`). Le socle connaît déjà les cabinets, les mandats et leurs affectations
  (`socle.organisation` de type `cabinet`, `socle.mandat`, `socle.mandat_affectation`) : un
  collaborateur voit les entreprises de ses mandats actifs (`socle.mes_entreprises`).

Ce que Skander a décidé (28/09/2026) : **les écrans du Cabinet sont le code du Cabinet v10**, copié
une fois comme celui de l'entreprise, **sans la partie « paquets »** : le cabinet travaille dans les
mêmes données que son client.

## Les principes

- **C1. Un dossier est une entreprise.** Le portefeuille d'un cabinet, ce sont les entreprises dont
  il a un mandat actif, et les **dossiers tenus** (un client pas encore sur SkanFact : une entreprise
  sans membre côté client, créée par le cabinet, `03` § 3.5).
- **C2. Une seule comptabilité par entreprise.** Le « livre du dossier » que le Cabinet v10 tenait
  dans ses fichiers, ce sont **les livres du serveur** de l'entreprise : les écritures que le serveur
  tient au fil des pièces du client (ses propres opérations diverses comprises, depuis 1.303.0), **plus** celles que le
  cabinet saisit (opérations diverses,
  reprise, à-nouveaux, dotations, inventaire, régularisations). Le client et son cabinet lisent le
  même chiffre ; il n'y a plus rien à envoyer, ni à « relire ».
- **C3. Le code des écrans, copié tel quel.** `src/cabinet/renderer` (et ce qu'il charge de
  `src/renderer`) est copié par `npm run reprendre-v10`, avec la liste de ses adaptations, comme
  l'entreprise (`docs/pont-v10.md`). Un **point de contact neuf** (`pont-cabinet.js`) remplace
  `window.cabinet` : chaque appel devient une route du serveur, ou répond honnêtement « pas encore
  dans la version en ligne : rien n'a été fait ».
- **C4. Plus de paquets.** Ce qui importait, listait, relisait ou supprimait un paquet disparaît de
  l'écran (adaptation). Ce qui lisait le livre d'un dossier le lit au serveur.
- **C5. Les gestes du cabinet sont ceux de `03` § 3.** Associé (`supervision`), Collaborateur
  (`revision`), Assistant (`saisie`), Paie (`paie`) ; un rôle posé sur un dossier l'emporte. La base
  les garde elle-même : `socle.mes_roles` connaîtra le rôle d'un collaborateur sur un dossier.
- **C6. Ce que le cabinet ne fait jamais chez son client** (`03` § 3.3) : émettre ou modifier une
  pièce de vente, encaisser, toucher la caisse, l'équipe, l'abonnement ou les réglages du client,
  faire l'export complet. Il corrige un **compte** avant validation, jamais un montant d'une pièce.
- **C7. Le périmètre du mandat décide** (`03` § 3.4) : comptabilité, déclarations, saisie des
  achats, paie (décochée par défaut).
  (1.390.394) **Il vaut aussi pour ce que l'entreprise envoie.** Sans la paie, tout ce qui part vers un comptable la porte
  en totaux, sans le nom ni le net d'un salarié : l'état de rapprochement (le message et le fichier : « 5 salaires d'avril
  2029 : − 6 302,996 DT », `mouvementsSansNoms`), les écritures en CSV, le FEC et le grand livre (`paieEnTotaux` : les
  mêmes pièces, les mêmes numéros, les mêmes soldes que les livres nominatifs), les messages « Le dire à mon comptable » de
  la Paie. L'e-mail des écritures et le lien du mois vont à quelqu'un hors du mandat : toujours en totaux. L'écran de
  l'entreprise garde ses noms, et dit ce que portent ses fichiers ; le détail nominatif reste un geste voulu, dans la Paie
  (journal de paie, fichier CNSS). Un nouvel export vers le comptable passe par `pourLeComptable()`.
- **C8. Avec un mandat de comptabilité, c'est le cabinet qui valide le mois** (`03` § 2) ; le client
  voit l'état et peut le demander.

## Ce que devient chaque appel du Cabinet v10

| Appels (`window.cabinet`) | Sur la plateforme |
|---|---|
| `status`, `unlock`, `lock`, `state`, `changePassword`, `exportRecovery`… | La connexion de la plateforme (compte, code du téléphone) : le mot de passe unique du Cabinet disparaît (`03` § 7) |
| `saveCabinet`, `newDossier`, `deleteDossier`, `importDossiers`, `demo` | Le cabinet (fiche, code), ses dossiers : mandats et dossiers tenus |
| `importPack`, `listPack`, `openInPack`, `extractPack`, `inbox*`, `relireLesPaquets`, `deletePack`, `exportPairing` | **Disparaissent** (C4) |
| `livres`, `livre`, `livreIndex` | Les livres du serveur de l'entreprise, rendus dans la forme que l'écran attend |
| `saisir`, `modifierEcriture`, `supprimerEcriture`, `valider`, `validerLot`, `contrepasser`, `extourner`, `prevoirExtourne`, `lettrer`, `lettrageAuto` | La saisie du cabinet dans les livres du serveur (brouillard, validation, contre-passation, lettrage) |
| `reprendre`, `importerPlan`, `importerBalance`, `lireEcrituresTableur`, `importerEcrituresTableur` | La reprise (plan, balance d'ouverture, écritures par tableur) |
| `lireReleve`, `ajouterReleve`, `rapprocher*`, `saveBanque` | La banque : relevés et rapprochement |
| `declaration`, `poserDeclaration`, `pointerDeclaration`, `ecrireDeclaration`, `liasse`, `fiscalAnnuel`, `exportFec`, `exportEcritures`, `exportCsv` | Les déclarations et les exports |
| `immobilisations*`, `ecrireDotations`, `inventaire*`, `ecrireVariationStock` | Les travaux d'inventaire |
| `paie`, `saveSalarie`, `saveBulletin`, `ecrirePaie`, `cnss` | La paie tenue par le cabinet (mandat Paie) : celle de la brique 31 |
| `revision`, `signerCompte`, `noteRevue`, `questionnaire`, `question*`, `production`, `arreterRevision` | La révision et les questions au client |
| `cloture`, `cloturer`, `rouvrir`, `ouvrirSuivant`, `ecrireCloture` | La clôture de l'exercice |
| `collaborateurs`, `saveCollaborateur`, `retirerCollaborateur`, `saveDroits`, `jeSuis` | L'équipe du cabinet et ses affectations (invitations, `03` § 3.2) |
| `backups`, `restore`, `mirrorNow`, `licence*`, `upd*`, `openLog`, `openDataDir`… | **Disparaissent** : le serveur sauvegarde ; pas de licence d'ordinateur ; pas de mise à jour à installer |

## Le découpage

| Brique | Ce qu'elle fait |
|---|---|
| **36** | Le cabinet côté serveur : créer un cabinet ; le mandat (proposé par le propriétaire, accepté par l'associé, arrêté par l'un ou l'autre) et son périmètre ; les dossiers tenus ; le portefeuille ; le rôle d'un collaborateur sur un dossier et le périmètre, gardés par la porte **et** par la base ; la validation au cabinet quand il a le mandat de comptabilité. |
| **37** | Les écrans du Cabinet copiés et chargés ; le portefeuille et le livre d'un dossier lus au serveur (la balance que calcule l'écran égale celle du serveur : deux chemins, un chiffre) ; tout le reste répond « pas encore en ligne ». |
| **38** | La saisie : écritures saisies par le cabinet (brouillard, modification, suppression), validation d'une écriture ou d'un lot, contre-passation, extourne, lettrage ; le mois validé par le cabinet (C8). |
| **38 bis** | Le Cabinet sans paquets, dans les mots : le tableau, les relances, la fiche, les guides et les visites réécrits pour des livres tenus en direct ; la relance notée dans la fiche. |
| **39** | La reprise : l'exercice et sa balance d'ouverture (à-nouveaux), tapée ou lue dans un CSV ou un classeur Excel. |
| **39 bis** | Les écritures par tableur, l'aller-retour : exporter le livre-journal (et le FEC), le corriger, le réimporter. |
| **40** | La banque : relevés (lus dans le navigateur, bouclés, une fois), rapprochement (automatique et à la main), l'écriture manquante depuis la ligne ; ce que la banque apprend, dans les réglages du cabinet. |
| **41** | La déclaration du mois (TVA, timbre, retenues) : calculée par la v10 sur le livre du serveur, préparée au serveur, déposée et payée (deux pense-bêtes), son écriture au brouillard et son complément. |
| **41 bis** | La page Écritures : les écritures de tous les clients d'une période, en un fichier. |
| **41 ter** | La liasse et le résultat fiscal de l'année. |
| **42** | Les immobilisations : fiches des biens au serveur, dotations et sorties au brouillard, liées à leur bien. |
| **42 bis** | L'inventaire de stock et sa variation. |
| **43** | La paie tenue par le cabinet (mandat Paie) : les salariés et les bulletins du client, dans son propre dossier. Depuis la 1.63.0, la paie du dossier se lit à l'ouverture du livre, un bulletin se corrige tant que l'exercice n'est pas clos, et ses lignes gardent leurs marques (`docs/paie.md`, « Le Cabinet ne perd rien d'un bulletin ») ; depuis la 1.65.0, le bulletin imprimé, le journal de paie et l'état récapitulatif CNSS en sortent (« Les documents de la paie au Cabinet ») ; depuis la 1.66.0, les taux propres du dossier (accident du travail, TFP, FOPROLOS) se règlent avec ceux des contrats, dans « Taux de la paie… » (« Les taux propres d'un dossier au Cabinet ») ; depuis la 1.67.0, ceux d'un client sur SkanFact sont lus dans son SkanFact, sans être changés (« Le Cabinet lit les réglages de paie du client ») ; depuis la 1.68.0, la fiche d'un salarié garde ses primes de chaque mois, que chaque bulletin nouveau reprend (« Les primes de chaque mois au Cabinet ») : compté, le champ `primes` de la fiche, dans la forme que l'entreprise écrit déjà (libellé, montant, imposable, au jour) ; depuis la 1.69.0, le pointage du mois du client (la grille de l'entreprise, ses congés lus), et un bulletin nouveau qui part du mois du salarié (« Le pointage au Cabinet ») : compté, le pointage (`timesheets`) et, dans la fiche d'un dossier tenu, `paie.heuresMois` et `paie.hsMaj1` à `hsMaj3` ; depuis la 1.70.0, les congés et absences de l'année et le solde de chaque salarié, saisis au Cabinet pour un dossier tenu, lus pour un client sur SkanFact (« Les congés au Cabinet ») : compté, un congé d'un dossier tenu (les sept champs de l'entreprise) et, dans sa fiche, `paie.leaveDaysPerYear`. |
| **44** | La révision (feuilles maîtresses, comptes signés, notes, questionnaire, révision arrêtée) et les questions au client, posées puis envoyées. |
| **44 bis** | Le client lit les questions de son cabinet dans son SkanFact, en face de la pièce, et y répond. |
| **45** | La clôture de l'exercice, sa réouverture (avec un motif), l'exercice suivant. |
| **46** | L'équipe du cabinet : invitations, rôles, affectations par dossier, trace de l'équipe. |
| **47** | La fiche et les réglages du cabinet : son nom (un associé le change), son adresse, son téléphone, les jours, la saisie, le thème, les régimes. |
| **48** | La page Production : chaque dossier, chaque mois, son étape (à saisir, à réviser, à déclarer, déclaré), comptée au serveur pour tout le portefeuille ; les dossiers tenus entrent dans les Échéances. |
| **49** | Le fichier CNSS du trimestre : fabriqué par le moteur de la v10 sur la paie du serveur, téléchargé sous le nom du format. |
| **50** | Les guides d'écritures du cabinet (des pièces types que la saisie préremplit) et le journal retenu par dossier. |
| **51** | Les abonnements d'un dossier : un guide qui revient tous les mois, écrit au brouillard une fois par mois dû. |
| **52** | Une liste de clients collée (depuis un tableur) : chaque client entre au portefeuille, les doublons sont nommés. |
| **53** | La visite « Travailler à plusieurs », réécrite pour l'invitation par l'adresse. |

Chaque brique a ses tests « deux chemins » (ce que calcule l'écran du Cabinet contre ce que tient
le serveur), ses preuves, et un parcours joué à la souris.

## Brique 37 : les écrans du Cabinet, copiés et branchés (fait le 29/09/2026)

**Les écrans** : `src/cabinet/renderer` et `cabcore.js` (branche `beta` de `skanfact`) copiés tels
quels dans `web/public/v10/cabinet/` par `npm run reprendre-v10`, avec les fichiers qu'ils partagent
avec l'entreprise pris dans la **même** copie (`../compta.js`, `../reglages.js`…). Les adaptations
sont listées, chacune avec sa raison, dans `web/v10/adaptations.mjs` ; l'adresse est
`/v10/cabinet/?c=<cabinet>`.

**Le point de contact** (`web/public/plateforme/pont-cabinet.js`) :
- la session de la plateforme ouvre le cabinet : ni mot de passe du cabinet, ni écran de
  verrouillage (qui ne se montre même pas le temps du chargement) ; « Verrouiller » ferme la
  session ;
- les dossiers sont le **portefeuille** du serveur (mandats actifs, dossiers tenus) ; « Nouveau
  client… » crée un dossier tenu ;
- le livre d'un dossier est celui du serveur (numéro de la chaîne, brouillard / validée /
  contre-passée) ; les mois vont de janvier de la première année jusqu'au mois courant, sans
  « mois manquants » inventés. **Deux chemins, un chiffre** : la balance que l'écran calcule
  (`compta.js`) est celle de `GET compta/balance`, compte par compte ;
- les dossiers confiés au cabinet s'annoncent sur la page Dossiers (« … te confie son dossier :
  la comptabilité, les déclarations et la saisie des achats », Accepter / Refuser) ; le **code du
  cabinet** se lit dans « Comment un client arrive jusqu'ici » (portefeuille vide) et dans
  Réglages → Mon cabinet → « Le code de ton cabinet » ;
- tout le reste répond « Pas encore dans la version en ligne de SkanFact Cabinet : rien n'a été
  fait. », sauf ce que le Cabinet envoie sans attendre de réponse (le signalement d'une erreur),
  qui ne doit jamais échouer (sinon l'échec se signale à son tour, sans fin).

**La fiche d'un dossier** (migration `0020`, `cabinet.fiche`) : ce que le cabinet note sur son
client et qui n'est pas sa comptabilité. **Les champs, comptés** (`FICHE`, serveur/cabinet/routes.ts) :
e-mail, téléphone, contact, note, archivé, début de mission, régime, période de TVA, honoraires
(entier, en millimes), matricule CNSS employeur, code CNSS ; depuis la 1.72.0, l'adresse et le gérant du client (ses
documents les impriment : `docs/paie.md`, « Les documents du personnel au Cabinet ») ; tout autre champ se refuse. Elle
appartient au cabinet (ni le client, ni un collaborateur à qui le dossier n'est pas confié, ni un
autre cabinet ne la lisent) ; une fiche changée ailleurs n'est jamais écrasée (la révision se
vérifie dans l'écriture elle-même : deux postes au même instant, un seul passe).

**Côté entreprise** : Paramètres → Envois → « Ton cabinet comptable » : le propriétaire tape le
code de son cabinet, coche ce qu'il lui confie (la paie décochée), puis voit « … tient tes livres
depuis le … » ; arrêter se demande d'abord. `GET /entreprises/:e/mandat` donne le nom et le code
du cabinet par `socle.cabinet_du_mandat` (la fiche du cabinet reste fermée au client).

**L'entrée** : `GET /moi` distingue les entreprises de la personne de celles qu'elle voit par son
cabinet (`parCabinet`) et donne ses cabinets. L'entrée ouvre ce qui a été ouvert la dernière fois
sur ce navigateur, à défaut la première entreprise de la personne, puis son premier cabinet :
**jamais l'entreprise d'un client comme la sienne**. La porte de la première fois a un troisième
choix, « Je suis un cabinet comptable » (le nom du cabinet ; puis le code du téléphone, que le
rôle d'associé exige).

**Sans paquets (C4), caché ou retiré** : importer un paquet, l'onglet des paquets ; dans
« Tes premiers pas », l'appairage, la clé de secours, la copie sur un disque et « recevoir un
premier paquet » ; dans les Réglages, la licence, la boîte de réception, les sauvegardes de
l'ordinateur, les mises à jour, et du panneau Sécurité tout sauf « Verrouiller » (panneaux, leurs
pastilles, leurs résultats de recherche et la palette).

**Reste connu, pour la brique 38** : le tableau du portefeuille compte encore en « mois reçus »
(dernier mois reçu, mois manquants, « aucun paquet », « a envoyé ses mois clôturés ») : il se
rebranche sur les mois du serveur (écritures, mois validés) avec la saisie et la validation par le
cabinet ; l'exemple à six clients fictifs n'est pas encore en ligne (le bouton le dit).

## Brique 38 : la saisie du cabinet dans les livres du serveur (fait le 29/09/2026)

**La base** (migration `0021`) — chaque geste y est contrôlé, et gardé par `compta.peut` :
- **Saisir** (`compta.saisir`) : une écriture au brouillard, sa propre famille (origine « saisie »),
  avec les contrôles de la v10 (`ecritureValide`) avant toute écriture : la date, le journal, deux
  lignes au moins, un compte en chiffres, un côté par ligne, un montant, l'équilibre (« Débit 10,000
  ≠ crédit 9,000 »), et jamais dans la période close. **C12** : une ligne sans libellé prend celui de
  l'écriture, une écriture sans libellé celui de sa première ligne ; sans aucun, elle est refusée dès
  le brouillard (la v10 l'acceptait au brouillard et le réclamait à la validation : le serveur garde
  ainsi une seule règle, et la validation d'une période ne scelle jamais une écriture muette).
- **Modifier, supprimer** un brouillard saisi, avec la révision vue : un brouillard changé ailleurs
  entre-temps n'est jamais écrasé (erreur `SK409`, rendue en 409 « recharge-le »).
- **Valider** une écriture ou un lot (`compta.valider_ecritures`) : le numéro de son journal et de son
  année, le maillon de la chaîne, qui et quand ; dans l'ordre des dates ; une écriture refusée (déjà
  validée, datée de demain, inconnue) est nommée avec sa raison et ne troue pas la numérotation.
- **Contre-passer** (`compta.contrepasser`) et **extourner** (`compta.extourner`) une écriture SAISIE :
  le miroir est posé et validé d'un geste (comme la v10) ; la contre-passation au jour demandé,
  jamais avant l'écriture ni dans la période close (premier jour ouvert) ; l'écran propose le dernier jour du premier mois
  pas encore déposé, et ce jour se change (1.390.385) ; l'extourne au premier du
  mois suivant, refusée si ce jour est clos, jamais pour des à-nouveaux ni une écriture contre-passée.
- **Lettrer** (`compta.lettrer`, tables `compta.lettrage` et `compta.ligne_lettree`) des écritures
  validées d'un même compte dont la somme fait zéro (« il reste 690,000 » sinon), une lettre unique
  par entreprise (A, B… AA…), et **délettrer**. **C13** : un brouillard ne se lettre pas (la v10 le
  permettait) : sur le serveur, un brouillard peut changer sous le cabinet quand le client modifie sa
  pièce, et le lettrage désignerait des lignes réécrites.
- **C6 rendu concret** : une écriture née d'une pièce de l'entreprise ne se modifie, ne se supprime,
  ne se contre-passe ni ne s'extourne à la main ; elle suit sa pièce (le serveur la contre-passe
  lui-même quand la pièce change). Elle se **valide** et se **lettre**. **Corriger une imputation**
  (le compte d'une écriture née d'une pièce, avant validation : `03` § 3.1) viendra à part : la
  correction doit survivre à la réécriture de la famille.
- Qui (`03` § 2.1 et § 3.1) : saisir, la comptabilité de l'entreprise (propriétaire, administrateur,
  comptabilité interne) et tout le cabinet (associé, collaborateur, assistant) ; valider,
  contre-passer, extourner et lettrer, la comptabilité de l'entreprise (valider : sans mandat de
  comptabilité, C8) et l'associé ou le collaborateur ; une clé de l'API, si elle porte le geste. Les
  gestes déclarés : `compta.ecritures.saisir`, `compta.ecritures.valider`, `compta.lettrage.poser`.

**Le tableau du portefeuille** : `GET /cabinets/:c/mois` donne, pour chaque dossier dont on lit les
livres, chaque mois qui a des écritures (combien, combien au brouillard, le chiffre d'affaires des
comptes 70, le dernier mouvement). Le point de contact en fait les « paquets » que le tableau du
Cabinet v10 compte : un mois écrit est reçu, **définitif** quand plus rien n'y est au brouillard. Un
mois sans écriture n'a pas de paquet (rien n'est inventé).

**L'écran** : la grille de saisie, « Enregistrer en brouillard », « Enregistrer et valider », les lots
(par journal, par mois), le menu d'une écriture (valider, reprendre, supprimer ; contre-passer,
extourner), le lettrage automatique (la règle de la v10, `lettrageAuto`, calculée sur le livre du
serveur ; chaque paire est posée par le serveur) : chacun va au serveur puis relit le livre. Le menu
ne propose pas à une écriture née d'une pièce ce que le serveur refuserait ; l'extourne d'une écriture
de décembre se pose directement au 1er janvier (les livres du serveur ne s'arrêtent pas au 31
décembre). Le numéro affiché d'une écriture validée est son rang dans la chaîne des livres (le numéro
unique de la v10) ; son numéro de journal (« OD-2026-000004 ») est celui du serveur.

**Reste connu** :
- ~~Le vocabulaire des paquets~~ : fait à la brique 38 bis (ci-dessous).
- Un écran déjà ouvert ne voit pas un changement fait ailleurs avant d'être rouvert.
- Les justificatifs joints à une écriture, la reprise, la banque : briques suivantes.

## Brique 38 bis : le Cabinet sans paquets, dans les mots et les gestes (fait le 29/09/2026)

Le Cabinet v10 parlait partout de paquets : « 2 paquets reçus », « n'a envoyé que du provisoire »,
« dernier paquet le … », des relances qui demandaient de « clôturer le mois et renvoyer le paquet ».
Sur la plateforme, les livres de chaque client sont tenus en direct : ces phrases mentaient.

**C14. Les mots d'un Cabinet sans paquets** (par délégation) :
- un mois **écrit** a des écritures dans les livres du client (il était « reçu ») ;
- il est **validé** quand plus rien n'y est au brouillard (« définitif ») ;
- il est **à valider** tant qu'il y reste des brouillards (« provisoire ») : c'est le travail du
  cabinet (C8), **jamais une relance** ; « À faire » le dit (« 1 dossier a des écritures à valider »),
  et « Valider » ouvre la saisie du dossier sur l'exercice de ce mois ;
- il est **manquant** quand un mois passé (après le jour de relance) n'a **aucune écriture** : c'est
  lui, et lui seul, qu'on relance — « Il me manque vos pièces de mai et juin 2026 … Il vous suffit de
  les enregistrer dans SkanFact : je les vois dans vos livres dès qu'elles y sont » ;
- « Reçu le » devient « Mis à jour » (la dernière écriture enregistrée ou validée du dernier mois).

**C15. Les relances notées dans la fiche** (par délégation) : la relance faite depuis le Cabinet (le
message s'ouvre dans la messagerie, ou WhatsApp ; un appel se note à la main) se garde dans la fiche du
dossier au cabinet (`cabinet.fiche`). **Les champs, comptés** : l'instant, le moyen (e-mail,
téléphone, WhatsApp, autre), les mois réclamés, une note de 500 caractères au plus ; les cinquante
dernières. Tout autre champ se refuse (`RELANCE`, serveur/cabinet/routes.ts). Elle reste, comme la
fiche, au cabinet seul.

**Comment** : les adaptations sont du texte ; elles s'écrivent **telles quelles** dans
`web/v10/sans-paquets.txt` (un bloc « avant », un bloc « après », sans rien à échapper), lues par
`sans-paquets.mjs` et ajoutées à la liste de `adaptations.mjs`. Chaque « avant » doit toujours se
trouver une fois exactement dans la v10.

**Ce qui change à l'écran** : le tableau du portefeuille (cartes, « À faire », légende, colonnes « À
valider » et « Mis à jour », export CSV) ; la fiche d'un dossier (son état, ses douze mois : un mois
écrit s'ouvre dans ses livres — sa saisie s'il reste à valider, son livre-journal sinon ; un mois
manquant porte la relance) ; la page Relances (le client dont un mois est vide, seul) ; les échéances ;
la page Écritures (« pas encore dans la version en ligne », et le chemin vers les livres) ; les
réglages (le nom du cabinet, le code du cabinet) ; « Tes premiers pas » (« Tenir un premier livre »,
qui ouvre la saisie d'un client) ; les bulles, l'Aide et les visites.

**Retiré en ligne (C4)** : l'exemple à six clients fictifs (son bouton, son panneau, sa découverte),
la correspondance des comptes (elle traduisait les comptes d'un paquet importé), la clé de secours
(plus jamais réclamée : « on ne sait pas » reste la réponse) ; les articles « Ne rien perdre »,
« Changer d'ordinateur », « La licence », « Les mises à jour » ; les visites sans objet (découvrir
l'exemple, l'appairage, la clé de secours, la copie, recevoir et lire un paquet, la boîte de
réception, les sauvegardes, changer d'ordinateur, les mises à jour, la licence, le mot de passe du
cabinet, envoyer la clôture, la correspondance, l'écran des paquets), et celles d'un geste **pas
encore en ligne**, qui reviennent avec leur brique (nommer le cabinet, commencer un livre par sa
reprise — revenue à la brique 39 bis —, exporter les écritures, suivre la production).

**Les tests** : un parcours lit, à la souris, **chaque écran** du Cabinet et chaque bulle qu'il porte
(texte, champs, infobulles, « À faire » déplié, après un second dessin) : aucun mot de paquet. Un
autre lit **tout ce que le Cabinet peut montrer sans qu'on l'ouvre** : chaque bulle, chaque article,
chaque visite proposée en ligne, ce qu'une visite dit d'un écran, d'un bouton ou d'un champ ; ce que
la version en ligne ne montre jamais y est nommé un par un, avec sa raison, et la liste ne peut pas
nommer un disparu. Un troisième joue la relance : « À faire », « Valider », la page Relances, le mail
dans la messagerie, la relance notée au serveur, les mois du Suivi ouverts dans les livres.

**Reste connu** :
- Les réglages du cabinet (son nom, son e-mail, le jour de relance) ne s'enregistrent pas encore en
  ligne : le jour de relance est celui par défaut (le 10), et « À faire » dit encore « Tu as fixé le
  10 ».
- Un mois sans aucune activité reste « manquant » : la clôture d'une période, quand le cabinet l'aura
  à l'écran, le comptera comme fait.
- Les écrans pas encore en ligne (banque, déclarations, immobilisations, paie, révision, clôture,
  production) gardent le texte de la v10 : chacun se relit, à la souris, avec sa brique.

## Brique 39 : l'exercice et sa balance d'ouverture (fait le 29/09/2026)

Le Cabinet v10 « commençait le livre » d'un dossier : son exercice (l'année, ses bornes) et, pour un
client qui arrive d'un autre cabinet ou d'un autre logiciel, sa balance d'ouverture. Sur la plateforme,
les livres existent déjà (C2) : ce qui manquait au serveur, c'est l'exercice lui-même et ses
à-nouveaux.

**C16. L'exercice s'ouvre sur le serveur, une fois** (par délégation) : son année ; son premier jour,
le 1er janvier, ou plus tard pour un premier exercice (une société créée en cours d'année) ; son
dernier, le 31 décembre (la v10 ne tient que des exercices civils — **À VÉRIFIER** avec un comptable
pour un client dont l'exercice est décalé, d'avril à mars par exemple). L'ouvrir revient à qui valide :
avec un mandat de comptabilité, le cabinet (C8) ; gardé à la porte et dans la base
(`compta.ouvrir_exercice`, migration `0022`). Deux ouvertures au même instant : une seule passe,
l'autre lit sa phrase.

**C17. La balance d'ouverture est une écriture du journal AN** (par délégation) : pièce
« OUVERTURE », datée du premier jour de l'exercice, posée **et validée** d'un geste avec lui, dans la
même transaction — ou rien : déséquilibrée, un compte qui n'est pas un numéro, datée d'un jour à
venir, dans une période validée, ni l'exercice ni l'écriture n'existent. Vide pour un client qui
démarre. Fausse, elle se contre-passe, et la bonne se saisit au journal AN. **Les à-nouveaux ne sont
l'activité d'aucun mois** : la balance d'ouverture dit ce que les comptes portaient AVANT le premier
jour ; janvier n'en devient pas « écrit » (le tableau du portefeuille, `mois_du_portefeuille` redéfinie
en `0022`, et l'alerte du livre les écartent tous deux). Et un mois au brouillard est écrit : à
valider, jamais réclamé (C14) — l'alerte du livre le comptait encore comme manquant.

**Ce qui part au serveur** (compté) : l'année, le premier jour, et les lignes de la balance (compte,
libellé, débit, crédit). Un CSV ou un classeur (.xlsx, .xls, .ods : 1.390.443) se lit **dans le navigateur**, par le lecteur de
la v10 (`compta.js`) ; le ZIP d'un classeur s'ouvre par `DecompressionStream`, ses seuls fichiers XML,
et plus de 20 Mo pour une entrée, ou de 60 Mo pour le classeur, se refuse avec sa raison. Depuis la
brique 85, ce lecteur est un fichier à part, partagé avec l'entreprise (`plateforme/tableur.js`,
`SkanTableur.lire`) : un seul code pour les deux applications, qui ne diverge pas. Rien ne part
avant « Créer le livre » (ou « Ouvrir l'exercice »), et rien d'autre du fichier.

**À l'écran** :
- un client sans écriture (tenu, ou sur SkanFact sans rien d'enregistré) : « Commencer le livre de
  2026… », la fenêtre de la v10 (l'exercice, ses bornes, la balance d'ouverture, l'écart qui se lit
  pendant la frappe, « Importer depuis Excel ou CSV… ») et « Créer le livre » ; la saisie s'ouvre
  ensuite ;
- un client sur SkanFact dont les pièces sont déjà dans ses livres : « Reprendre les soldes
  d'ouverture… » dans la barre du livre, tant que son exercice n'est pas ouvert ; la même fenêtre dit
  « Reprendre les soldes d'ouverture de … » et « Ouvrir l'exercice » ;
- un livre sans écriture, pour un client sur SkanFact, dit « Aucune écriture pour l'instant » (il
  disait « Aucun paquet reçu ») ; la bulle de l'exercice ne promet plus « Ouvrir N+1 » (la clôture,
  brique 45).

**Les adaptations** : `web/v10/reprise.txt`, au format de `sans-paquets.txt`.

**Les tests** : par l'API et dans la base (`tests/compta/exercice.test.ts`) ; à la souris
(`tests/web/cabinet-reprise.test.ts`) : un client tenu commence son livre avec la balance d'un CSV (un
titre au-dessus, une ligne qui n'est pas un compte — ignorée et dite —, un total dessous), l'écriture
AN au millime du fichier, la balance de l'écran égale à celle du serveur ; un client qui démarre le
1er juin 2025, sans balance ; un client sur SkanFact reprend ses soldes depuis un classeur Excel (un
classeur trop gros une fois ouvert se refuse), refusés tant qu'ils ne tombent pas juste (rien n'est
ouvert), puis ouverts ; janvier n'est pas écrit
par la balance d'ouverture, un mois au brouillard n'est pas réclamé.

**Reste connu** :
- ~~Les écritures par tableur (« Réimporter depuis un tableur… »), et la visite « Commencer le livre
  d'un client »~~ : faits à la brique 39 bis (ci-dessous).
- L'exercice suivant (« Ouvrir N+1 », ses à-nouveaux calculés à la clôture) : brique 45.
- Au début d'un mois, avant le jour de relance, l'en-tête d'un dossier ne compte pas encore le mois
  qui vient de finir, et l'alerte du livre si (héritage de la v10) : à accorder avec les réglages du
  cabinet.

## Brique 39 bis : les écritures par tableur, l'aller-retour (fait le 29/09/2026)

Le Cabinet v10 rendait la main au tableur : exporter le livre-journal, corriger dans Excel une
comptabilité mal tenue, réimporter — ce que le comptable pilote fait déjà avec Sage. Sur la plateforme,
le même aller-retour, au serveur.

**Les fichiers du livre** : le tableau CSV de chaque vue (livre-journal, grand livre, balance, lettrage ;
et le tableau du portefeuille) et le fichier des écritures (FEC) se **téléchargent** par le navigateur,
au nom et au contenu de la v10 (le BOM qu'Excel en français attend ; le FEC sans les brouillards, avec
leur date de validation). Rien ne part au serveur.

**C18. Le réimport d'un tableur** (par délégation) : le fichier choisi est lu dans le navigateur (CSV
ou Excel, le lecteur de la brique 39) et comparé au livre du serveur par l'analyse de la v10 (une pièce
par numéro, sinon par journal, pièce et date) ; la fenêtre dit **avant le clic** ce que l'import fera.
Puis :
- une pièce nouvelle entre **au brouillard** ; un brouillard que le fichier change est remplacé (sa
  révision est vérifiée : un brouillard changé ailleurs n'est jamais écrasé) ; une pièce identique ne
  bouge pas ; une écriture du livre absente du fichier ne bouge pas ;
- une **validée** que le fichier change ne se modifie jamais : si on le demande (la case de la
  fenêtre), elle se **contre-passe** et sa version corrigée attend au brouillard — les deux d'un geste,
  ou rien (`POST …/ecritures/:id/corriger`, qui revient à qui valide) ;
- une pièce qui **ne tombe pas juste se refuse**, nommée avec son écart, avant le clic : sur le serveur,
  un brouillard tombe juste (brique 38) — la v10 la faisait entrer au brouillard ;
- le serveur refait chaque contrôle : les pièces partent en lots de cinq cents
  (`POST …/ecritures/lot`, qui revient à qui saisit) ; chacune entre, ou est nommée avec la raison de
  son refus (la période validée, un compte qui n'est pas un numéro, une écriture née d'une pièce du
  client, qui se corrige dans sa pièce), sans laisser de trace — les autres entrent quand même.

**Ce qui part au serveur** (compté) : pour chaque pièce, sa date, son journal, sa référence, son
libellé et ses lignes (compte, libellé, tiers, débit, crédit) — ce que la saisie envoie déjà. Le
lettrage d'un fichier n'est pas repris (il se pose sur des écritures validées, brique 38).

**La visite « Commencer le livre d'un client »** revient (sa fin propose le tableur) ; elle ne choisit
qu'un client hors SkanFact, ce qu'elle annonce.

**Les tests** : par l'API et dans la base (`tests/compta/import.test.ts`) ; à la souris
(`tests/web/cabinet-tableur.test.ts`) : l'export téléchargé, corrigé comme dans un tableur (un
brouillard changé, une validée changée, une pièce nouvelle, une pièce qui ne tombe pas juste sur un
compte nouveau), réimporté ; ce que la fenêtre annonce, ce que le serveur tient ensuite ; le FEC,
autant de lignes que les écritures validées du serveur ; la visite dans « Me guider ».

**Reste connu** :
- Le plan comptable propre d'un client (ses sous-comptes et leurs noms, tenus sur le serveur) : le plan
  d'un livre, ce sont les comptes que ses écritures portent, nommés par le plan de référence.
- L'export des écritures de **tous** les clients d'un mois (la page Écritures) : brique 41.

## Brique 40 : la banque, relevés et rapprochement (fait le 29/09/2026)

Le Cabinet v10 importait le relevé d'un compte bancaire dans le livre d'un dossier, puis rapprochait
chaque ligne du relevé de la ligne d'écriture qui lui répond ; ce qui reste de part et d'autre (les
suspens) explique l'écart entre la banque et le livre. Sur la plateforme, les mêmes écrans, au serveur.

**C19. Un relevé** (par délégation) : son compte (532…), sa banque, ses dates, ses deux soldes, le nom
du fichier et l'**empreinte de ses octets** (le même fichier ne s'importe pas deux fois : c'est dit dès
qu'on le choisit, puis refusé par le serveur). Il se range dans le livre de l'année où on l'importe,
comme la v10 le rangeait. Il doit **se boucler** (solde de début + mouvements = solde de fin, au
millime), sinon il manque des lignes et il se refuse, avec l'écart. Le fichier se lit **dans le
navigateur**, par le lecteur de la v10 (CSV, Excel ancien ou récent, LibreOffice, les lignes au-dessus du tableau et les totaux
reconnus) ; ce qui part au serveur (compté) : le compte, la banque, le nom du fichier, son empreinte,
les deux soldes, et pour chaque ligne sa date, son libellé, sa référence et son montant.

**C20. Un rapprochement** (par délégation) : une ligne du relevé et **la** ligne d'écriture qui lui
répond, sur le même compte ; une ligne d'écriture ne répond que d'une ligne de relevé. Un brouillard
peut être rapproché (le comptable écrit depuis le relevé et valide ensuite, comme dans la v10) ; s'il
change, ses lignes renaissent et **le rapprochement tombe avec elles** : la ligne du relevé redevient
« sans réponse », à l'écran, jamais un rapprochement vers une ligne qui n'existe plus (la v10 refusait
de modifier un brouillard rapproché ; ici, un client qui corrige sa pièce n'est jamais bloqué par le
travail de son cabinet). L'automatique juge comme la v10 (un seul candidat au bon montant à ± 3 jours :
posé ; plusieurs : « probable » ou « à confirmer », gardé sur la ligne, **rien n'est posé**) ; le
comptable tranche, écrit l'écriture manquante depuis la ligne (un brouillard, rapproché du même geste),
défait une ligne ou tout le relevé, retire un relevé (les écritures restent). Importer, rapprocher,
retirer : qui saisit, à la porte et dans la base (`compta.importer_releve`, `compta.rapprocher`,
`compta.derapprocher`, `compta.retirer_releve`, migration `0023`).

**C21. Ce que la banque apprend** (par délégation) : l'association des colonnes **par banque** et les
**mots retenus** (un mot d'un libellé → le compte proposé) valent pour tous les clients du cabinet :
les **réglages du cabinet** (`cabinet.reglages`, leurs champs comptés, jamais écrasés : une révision) ;
le compte bancaire d'un dossier et sa banque vont dans sa **fiche**. Les lit et les écrit qui est du
cabinet.

**Les tests** : par l'API et dans la base (`tests/compta/banque.test.ts`) ; à la souris
(`tests/web/cabinet-banque.test.ts`, refait en 1.206.0 pour l'écran en deux colonnes, ci-dessous).

### La Banque en deux colonnes (1.206.0, lot B1 du plan `docs/maquettes/cabinet/plan-saisie-banque.md`)

L'écran de la maquette `docs/maquettes/cabinet/comptabilite.html`, sur le serveur d'avant (rien de neuf en base) :

- **À l'import**, l'automatique passe d'office (ce qui est sûr se pose, l'ambigu reste) : « Relevé importé : 3 lignes,
  dont 1 rapprochée d'office ». Le bouton « Rapprocher automatiquement » disparaît.
- **Les lignes se rangent** par ce qu'elles demandent : *proposées* (une écriture en face, sûre ou la plus probable, et
  pourquoi : « même montant · même jour · « steg » »), *à traiter* (plusieurs écritures égales, une règle qui propose
  l'écriture, ou rien en face), *en attente du client* (une question ouverte sur la ligne : même compte, même mois, même
  montant), *rapprochées* (repliées, avec leur origine : d'office ou à la main). Icône de nature, montant signé,
  pastilles qui filtrent, jauge.
- **Le livre en face** de la ligne choisie : ses écritures cochables et l'écart, une recherche (montant, tiers, pièce),
  l'écriture d'après la règle, un seul bouton principal (« Rapprocher », « Écrire et rapprocher », « Écrire l'écriture… »,
  « Ouvrir la conversation ») ; une rapprochée montre son écriture et « Défaire ». Deux montants inégaux **ne se
  rapprochent pas** : le bouton disparaît, une phrase rouge dit l'écart et ce qui débloque (corriger l'écriture, ou
  « Écris autre chose »), et la touche Entrée refuse aussi. Le serveur, lui, ne vérifie que le compte : un refus côté
  serveur est proposé à Skander (il demande une migration).
- **Les gestes** : ↑ ↓ Espace Entrée / au clavier ; « Valider les N » (les cochées, sinon toutes les proposées, un appel :
  `api.rapprocherPlusieurs`) ; le menu ⋯ d'une ligne (écrire autre chose, choisir une autre écriture, au compte
  d'attente 471, demander au client) et du relevé (défaire tous, retirer). Chaque geste qui se répare offre « Annuler » :
  le rapprochement, la ligne écrite (défaite puis retirée du brouillard), « Défaire tous » (chaque ligne reposée sur son
  écriture, l'automatique gardé).
- **Le pied : l'équation du relevé**, au millime : solde du relevé − lignes pas encore au livre (de ce relevé et des
  relevés d'avant du même compte) + écritures pas encore en banque = attendu au livre, comparé au solde du livre à la
  date du relevé. Une ligne rapprochée d'une écriture datée **après** le relevé (les salaires payés le 30/08, écrits le
  31/08) compte « pas encore au livre » à cette date : c'est un décalage de dates, pas un écart. Un écart non expliqué
  s'affiche en rouge avec ses pistes (une écriture du même montant sans ligne, un premier relevé qui ne part pas du livre,
  deux relevés qui ne se suivent pas).
- **L'état de rapprochement** (aperçu, PDF du serveur) : côté banque et côté livre, leurs soldes rectifiés égaux,
  « provisoire » tant qu'une ligne n'a pas d'écriture, qui l'a préparé.
- **L'écran vide** montre en grisé ce qui viendra, avec « Importer un relevé… » et « Le demander au client ».
- **Les règles** (les mots retenus) s'ouvrent dans une fenêtre, chacune se retire avec « Annuler ».
- **Au téléphone**, des cartes ; le tableau du bureau et l'aide du clavier se cachent ; les tableaux du livre en face
  restent des tableaux (`data-sans-cartes`, respecté par `telephone.js`).

Trouvé en l'essayant : une question posée depuis une ligne du relevé ou une écriture **perdait son montant** (la fenêtre
ne lisait que celui de la révision, depuis 1.189.0) ; elle le garde, et la ligne passe « en attente du client ».

Le parcours à la souris : l'écran vide, l'import CSV et l'automatique, les groupes, le livre en face, l'équation, la
touche Entrée qui rapproche puis « Annuler », « Valider la proposée », l'écriture manquante et sa règle, le mois
rapproché, les règles, l'état sans « provisoire », le téléphone (rien ne déborde), « Défaire tous » puis « Annuler »,
le relevé retiré (les écritures restent). Les preuves « banque 1 » à « banque 12 » et « question-ligne 5 ».

**Reste connu** :
- « Relevé retiré : N écritures gardées » ne compte pas les écritures nées d'un relevé (le serveur ne
  garde pas ce lien) : le compte rendu dit seulement « Relevé retiré », et la question avant le geste
  dit bien que ces écritures restent.
- Les autres réglages du cabinet (son nom, son e-mail, le jour de relance) : en ligne depuis la brique 47.

### Tout le parcours d'un mois, des deux côtés (1.221.0, 01/11/2026)

L'épreuve de la 1.220.0, prolongée jusqu'au bout : Leïla traite septembre ; Sarra répond dans SkanFact (la date de la
facture Levures corrigée, la photo IMG_8790 renvoyée, la question sur le chèque 4410 072) ; Leïla reprend, saisit la
facture renvoyée, rapproche le chèque d'après la réponse, impute le compte d'attente, puis prépare, écrit, valide et
dépose août et septembre. Le script : `scripts/humain/epreuve-mois.mjs` (avec `EPREUVE_SARRA`, le chemin d'un fichier
qui porte la session de Sarra, il joue aussi son côté).

**Le résultat** : 61 clics, 126 touches ; août déposé (écriture du mois n° 92), septembre déposé (le 471 imputé au 419
le 30/09, la DECL validée). Le ruban : « août déposé · sept. déposé ».

**Défauts trouvés, corrigés** :
- **Banque** : la ligne demandée au client restait choisie, et « ligne suivante » sautait celles restées plus haut. La
  demande faite, l'annonce le dit et la prochaine ligne qui demande du travail est choisie (sinon on reprend au début).
  « Écrire d'après sa réponse » montre la réponse du client et propose le compte du tiers qu'il nomme (401 Levures).
- **Accueil du client** : ce que le cabinet attend passe avant la bienvenue et les premiers pas ; la même question n'est
  plus comptée deux fois.
- **« La bonne date de FA-0913 »** se présentait comme « Envoyer la pièce ». C'est « Date à corriger » et
  « Corriger la date… » : la date lue par le cabinet est proposée, l'achat est redaté et la réponse part avec lui.
- **La facture se comparait à son règlement** du même numéro (« à reclasser ») : elle se compare à l'écriture des achats.
- **Une page ouverte ne voyait pas les réponses** : la Saisie relit le livre et les pièces en arrivant (30 s au plus).
- **La photo renvoyée** arrivait dans le mois de son arrivée et l'illisible attendait encore : elle prend le mois de
  la pièce qu'elle remplace, et l'illisible est « remplacée ».
- **La fiche tapée** : « Minoterie » devenait un nouveau fournisseur (le nom connu se complète), la date d'arrivée se
  sautait (le curseur y va), et le timbre entrait dans la base de la TVA (78,465 au lieu de 78,400) : une case Timbre,
  hors de la base, au débit de la charge.
- **Le mois fini** disait « Demander les pièces » : « Septembre : tout est saisi », et « Déclarer août d'abord ↵ » quand
  un mois d'avant n'est pas déposé.
- **Déclaration** : l'avertissement du 471 n'offrait aucun geste (« L'imputer depuis la conversation ») ; l'imputation
  se datait d'aujourd'hui (elle prend le dernier jour du mois de la question) ; l'écriture du mois se valide depuis la
  page (« Valider l'écriture du mois ») ; « Marquer déposée » refuse tant que le mois a du brouillard, et mène au
  brouillard.

**Tests** : la déclaration (valider, « déposée » refusée), la Saisie (photo renvoyée, fournisseur complété, date,
timbre, l'achat face à son règlement), la messagerie (« Corriger la date… »), chacun prouvé en remettant le défaut. La
Banque (ligne suivante, réponse dans la fenêtre), l'accueil du client, le mois fini, la date d'imputation et la relecture
en arrivant ne sont tenus que par l'épreuve, pas encore par un test.

**Restes** (à voir avec Skander) : les données de la démo (le 4367 porte 7 990,565 DT, janvier à juillet marqués déposés
sans écriture de déclaration) ; 16 millimes d'écart entre le chèque (406,980) et la facture Levures (406,964), le 401
Levures non lettré ; septembre validé avant août numérote hors de l'ordre des mois ; « Clôturer un mois » proposé côté
client ; pas de case « numéro » dans la fiche tapée ; « Par », le 401 auxiliaire, la farine en 606, la pièce en euros.

### L'épreuve d'un mois complet, au clavier et à la souris (1.220.0, 01/11/2026)

Septembre 2026 de la Boulangerie El Amal, du premier écran à la validation, comme un comptable : le geste principal à
la touche Entrée, la souris quand l'écran ne propose rien, la molette quand la cible n'est pas visible. Le script
compte tout : `scripts/humain/epreuve-mois.mjs` (une photo par étape, le journal dans `EPREUVE_SORTIE`, par défaut
`dist/epreuve` ; il lit les jetons de la démo à l'exécution, aucun dans le fichier).

**Le résultat** : 19 clics, 17 touches, 669 px de molette. La date de la facture Levures demandée à Sarra ; la pièce
illisible passée (déjà redemandée) ; la STEG jointe ; l'écran « rien d'autre à saisir », Entrée vers la Banque ; 9 lignes
rapprochées à la touche Entrée, le chèque 4410 072 inconnu laissé (Échap, ↓) ; « Valider les 18 de septembre » :
18 écritures validées (n° 61 à 78), la facture Levures reste au brouillard.

**Six défauts trouvés par l'épreuve, corrigés** :
- **La demande de date restait sur place** : la même pièce revenait, avec le même bouton principal, et un second
  envoi partait. La demande faite, on passe à la pièce suivante ; revenue, la pièce dit « Demandée à Sarra le 01/11 :
  elle corrige la date dans SkanFact, l'écriture suit » et le bouton devient « Relancer Sarra » (non principal).
- **« Relancer » revenait à la première pièce** du mois : il reste sur la pièce suivante.
- **« Valider le mois » validait l'achat dont la date est demandée** : validé, il ne changerait plus de mois. Il reste
  au brouillard, et la fenêtre le dit (« FA-xxxx reste au brouillard · sa date est demandée à Sarra »).
- **Les pièces qui attendent le client se présentaient comme du travail** : quand il ne reste qu'elles, l'écran dit
  « Septembre : rien d'autre à saisir pour l'instant · N pièces attendent Sarra » et propose « Passer à la Banque ↵ ».
- **Le compteur du bouton « Valider » différait de la fenêtre** : les deux se calculent de la même liste.
- **Les écritures de banque écrites d'après une règle n'avaient pas de pièce** : elles prennent la référence du relevé,
  sinon `BQ-MMJJ` (`BQ-0926` pour les frais ; `-2`, `-3` si le numéro est pris dans le journal BQ).

Restent : « Par » (qui a écrit), le 401 auxiliaire, la farine en 606, la pièce en euros (voir 1.219.0).

### Revue UI/UX de la Saisie et de la Banque, en comptable (1.219.0, 01/11/2026)

Parcourues en pleine page sur la Boulangerie El Amal, septembre 2026 (face à la pièce, les trois pièces, au kilomètre,
le brouillard, la Banque et son pied). Ce qui tombe juste : la TVA qui change de mois (au millime, des deux côtés),
les retenues de 1,5 % payées net (27,693 et 36,690), la remise de trois chèques, l'équation du relevé au millime,
débit = crédit au kilomètre, la pièce sans justificatif signalée.

Corrigé dans cette version :
- **Une écriture sans numéro de pièce** (« Règlement Total Ennasr ») se voit au brouillard : « sans n° » en ambre, au
  lieu d'un tiret qu'on ne remarque pas (la pièce qui la justifie ne se retrouverait pas).
- **La fiche « mauvais mois »** dit que ses chiffres de TVA comptent le brouillard (« · brouillard compris ») : sous
  elle, le brouillard dit « elles n'entrent dans aucun chiffre tant qu'elles ne sont pas validées ».

Restent, à décider :
- **« Par » au brouillard** : « JC » (le cabinet) sur toutes les écritures du cabinet. L'écriture ne garde pas qui l'a
  écrite ; la maquette montre la personne (AG, RT). Il faut une donnée de plus en base (qui a écrit, qui a validé).
- **Le compte du fournisseur** : le journal montre « 401 » ; la maquette « 401ST », le compte de chaque fournisseur.
  Le tiers est connu (« STEG · 401 ») : l'afficher en compte auxiliaire est un choix de tenue (À VÉRIFIER avec les
  comptables pilotes).
- **La farine en 606** (achats non stockés) dans la démo : pour une boulangerie, une matière première (601, À VÉRIFIER).
- **La pièce en euros** : pas d'exemple dans les données de démo, pas revue.

### Banque : le relevé qui saute un mois, l'annonce d'un geste (1.218.0, 01/11/2026)

Comparés en pleine page à leur état de la maquette (`bqimportko`, `bqapres`) :

- **Un relevé qui saute un mois** (novembre alors qu'octobre manque) : le refus prend la page, le formulaire se cache.
  « Rien n'est importé. Le livre de la banque se rapproche mois après mois : un mois sauté laisserait un trou que
  personne ne verrait. » Trois cases par mois (le dernier importé et sa fin, le mois manquant hachuré « pas encore
  importé », ce fichier), ce qui a été vérifié (« le fichier est bien un relevé de la BIAT, 532 », « aucun doublon »),
  puis « Importer d'abord celui d'octobre… », « Le demander à Sarra », « L'importer quand même » (qui rend le formulaire).
  « Garder ce fichier pour après » (la maquette) n'est pas fait : il faudrait garder le fichier au serveur.
- **L'annonce après un geste** nomme la ligne en gras (« **« VERSEMENT ESPECES »** : Rapprochée avec BQ-0922 »).
- Déjà conformes : la pastille « … d'écart non expliqué », le pied rouge et ses pistes, le groupe « En attente du client ».

### Le mois vide, le mois sans relevé, la fenêtre « Valider » (1.217.0, 01/11/2026)

Comparés en pleine page à leur état de la maquette (`savide`, `bqvide`, `valider`) :

- **Saisie, un mois sans pièce** : une carte au milieu de la page qu'il deviendra (grisée) : « Novembre : aucune pièce à
  saisir pour l'instant », « Demander les pièces de novembre à Sarra », puis « Une écriture à la main » et « Au
  kilomètre », et le mois d'avant en une ligne. La grille n'apparaît qu'après l'un de ces deux gestes (le curseur dans
  la date) ; le brouillard vide de ce mois ne s'étale plus dessous. Avec un mois choisi, les lots des autres mois se
  replient sous « Valider un autre lot ».
- **Banque, un mois sans relevé** : le mois choisi au ruban montre SON relevé. Sans relevé, l'écran le dit (« Le relevé
  d'octobre n'est pas encore là »), avec le compte et la banque, et où en est le mois d'avant (« septembre : 10 lignes
  encore à rapprocher »). Avant, il gardait celui de septembre. Choisir un relevé dans la liste, ou en importer un,
  déplace le ruban sur son mois.
- **La fenêtre « Valider les 14 écritures de septembre ? »** : étroite, la liste encadrée (pièce en chasse fixe, montant
  en gras), le compte d'attente dans un encadré ambre (« « Imputer » la corrigera par une écriture, sans la modifier »),
  la règle et la vérification en gris dessous.
- Preuves « saisie 50 » et « banque 19 » ; « saisie 10 » dit maintenant ce qu'elle prouve (« Une écriture à la main »
  ouvre la grille du mois vide).

### L'ancien « Suivi » fondu dans la fiche, et la suite des écarts (1.216.0, 01/11/2026)

Skander, devant l'ancienne page du dossier (onglets Suivi / Comptabilité, encore atteinte par les liens de Messages) :
« c'est quoi cette page ? ». `…/fiche` (le lien « Inviter » de Messages) ouvre la fiche du dossier et y descend à l'invitation, le curseur dans l'e-mail. La fiche prend ce qui n'était qu'au
Suivi : **Ton client sur SkanFact** (l'invitation d'un dossier tenu) et **Les relances** (toutes, et « Noter une relance faite
ailleurs… »). « Qui travaille sur ce dossier » n'y est pas repris : l'équipe et « Confier à… » y sont déjà (Skander). Le menu ⋯
de la fiche perd « Tout le suivi » : plus aucun lien ne mène à l'ancienne page (son adresse `…/suivi` répond encore, pour ce
qu'elle seule porte : les droits par personne, la carte « Ce mois-ci » ; à fondre ou retirer ensuite).

Saisie et Banque : une pièce « déjà saisie ? » pas encore lue ne montre plus une colonne « à lire sur la pièce » répétée ; sur
toute l'année, plus de trois lots du brouillard se replient sous « Valider par lot » ; les montants du relevé ont des espaces
de milliers ordinaires, comme la maquette (« − 1 818,506 »).

### La Saisie et la Banque finies contre leur maquette (1.215.0, 01/11/2026)

Demande de Skander : « finir la Saisie et la Banque avant la Paie ». Les vingt-quatre états de la maquette (dix de la
Saisie, quatorze de la Banque) repris à l'écran, face à l'application. Fait :
- **Comparées en pleine page**, la maquette et l'application, et mesurées (police, taille, espacement, marges de chaque
  colonne) : les tableaux de la Saisie et de la Banque sont ceux de la comptabilité (`.cp-t`), plus les listes de la v10.
  La pièce et le compte en chasse fixe de 12,5 px, le reste en Inter 13 px, les titres de colonne en 11 px demi-gras, des
  lignes de 8 px. Sur la Banque, la frise montre le mois du relevé ouvert ; l'état de rapprochement donne ses soldes en
  grand (16 px), le détail en 12 px. La Saisie s'ouvre encore sur toute l'année (l'ouvrir sur un mois cachait des écritures
  d'autres mois au brouillard : essayé, retiré).
- **« Au kilomètre », le journal du mois** : depuis « Toute l'année », il s'ouvre sur le mois de la pièce de la bande
  (avant : une grille vide). Le choix du journal et du mois en tête, Jour / Pièce / Compte / Libellé / Débit / Crédit, une
  ligne par pièce, sa charge et sa TVA (« TVA déductible 19 % ») en retrait dessous, une icône pour le justificatif (ambre
  quand il manque), le total « débit = crédit » ; la pièce à côté. La grille au clavier reste derrière « Une écriture à la
  main… » ; une pièce ouverte depuis le classeur va droit à la grille.
- **« Lire la pièce » avec Claude remplit enfin la fiche** : le clic se perdait quand on quittait le champ du fournisseur
  (la page se redessinait sous la souris), et une fiche déjà touchée ignorait la lecture. Dans la grille, « Lire la pièce »
  puis « Remplir avec ce qui est lu » (le libellé, la pièce, la date, le total au 401).
- **Le brouillard de la Saisie** comme la maquette : plus de colonne « État » (ce qui attend se dit sous le libellé),
  « Par » en pastille d'initiales, les gestes groupés à droite du titre.
- **La Banque** : « Modifier » sur chaque règle ; l'import d'un relevé en deux colonnes (le fichier et l'aperçu à gauche,
  « Avant d'importer » à droite), titré du mois attendu.
- **Le détail de la retenue se prépare depuis la pièce** (D2, « Voir le détail ») : ce qu'il porte vient de l'écriture
  (la retenue, le montant de la pièce) et de l'écriture qui la paie ; la retenue née au règlement (le fournisseur débité du
  TTC, la retenue au crédit) se voit aussi, et la pièce se dit alors « Payée le 08/09 · net de sa retenue ». Une fenêtre
  dit le payeur, le bénéficiaire, la pièce, le montant, la retenue et son taux (calculé, jamais écrit en dur), la date du
  règlement ; « Le PDF du détail ». (1.390.402) Ce papier se nommait « Certificat de retenue à la source » et le client devait
  le signer et le remettre : l'attestation officielle s'établit sur **TEJ** (`docs/cadrage/05-obligations-legales.md` § 3.3,
  À VÉRIFIER). Il dit maintenant ce qu'il est, avec les mots de l'entreprise.
- Le brouillard a des lignes droites (plus d'italique sur fond bleu : tout y est au brouillard), un « ⋯ » par ligne qui
  ouvre le même menu que partout (U11, pour ce brouillard ; les autres listes gardent « Actions »).
- Les essais ne dépendent plus de l'heure à laquelle ils tournent : les pièces de l'exemple arrivent le 27/10 (après minuit
  à Tunis, elles tombaient en octobre).

Restent, voulus et dits : « Garder ce fichier pour après » à l'import refusé (le classeur ne range que des photos et des PDF,
pas un relevé Excel : « L'importer quand même » à la place) ; la durée de lecture d'une pièce (« lue en 3 secondes »,
non gardée) ; le surlignage de ce qui a été lu sur la pièce ; la grille visible sous un mois vide ; au kilomètre, le
brouillard reste sous le journal (la maquette ne le montre pas : il porte la validation du mois). Essais :
`tests/web/cabinet-saisie-piece.test.ts` (« la farine payée net de sa retenue ») ; trois essais retournés vers la nouvelle
page (`barre-cabinet`, `cabinet-saisie-hors-ligne`, `cabinet-livre-a-jour`), et un qui dépendait du mois courant
(`barre-cabinet`, le classeur ouvert sur septembre). Preuves « saisie 41 » à « saisie 49 ».

### Revue UI/UX de la Saisie, de la frise et de la Banque (1.214.0, 31/10/2026)

Le rapport : `docs/maquettes/cabinet/revue-ui-saisie-banque.md`. Corrigé : la pièce reste face à sa fiche jusqu'à 900 px ;
l'état d'un mois de la frise se lit entier ; au téléphone, la frise tient sur une rangée qui défile et s'ouvre sur le mois
choisi, en retard ou à déposer ; « 2 mois à valider » ne se coupe plus ; la bande des pièces défile au lieu de repousser le
choix du mode ; le champ des taux de retenue est court. Gardé exprès : les deux navigations (barre et onglets, comme la
maquette), le fil « Comptabilité › Saisir » sur la Banque (le groupe). À décider avec les autres listes : le bouton
« Actions » de chaque ligne (la maquette dit ⋯). Preuves « saisie 35 » à « saisie 39 ».

### La Saisie : « Au kilomètre », le journal du mois (1.213.0, 31/10/2026)

Le lot S9, le dernier de la revue des écarts. Sur un mois, « Au kilomètre » montre **le journal des achats du mois** : une
pièce par ligne (jour, pièce, compte du fournisseur, libellé, TTC), sa charge et sa TVA dessous en gris, le justificatif de
chaque ligne (l'attache, ou « sans justificatif » en ambre), et au pied « 5 pièces · débit = crédit ✓ ». La **ligne en
cours** prend le jour, la pièce (le numéro suivant), le fournisseur (cherché parmi ceux du dossier) et le TTC : la charge et
la TVA **reprennent sa dernière pièce** et la pièce se solde seule (« 6066 … 70,000 · sans TVA · 401 70,000, comme son
dernier ticket ») ; Entrée l'enregistre au brouillard, la range à sa date et rend le curseur au fournisseur suivant. Un
fournisseur **sans pièce d'avant** ne reçoit rien d'inventé : « Ouvrir en lignes » le passe à la grille, le TTC au 401, la
charge à choisir. La grille au clavier reste dessous pour les écritures à plusieurs charges. Essai :
`tests/web/cabinet-saisie-piece.test.ts` ; preuves « saisie 30 » à « saisie 34 ».

**Le total ne passe pas d'une pièce à l'autre** (1.390.396) : la case du total se met en forme quand on la quitte, et la
ligne enregistrée la quittait en s'effaçant ; « 107,000 » s'écrivait donc dans la ligne neuve, sous une case vide. Entrée
tapée avant le total enregistrait l'achat suivant au montant du précédent. Chaque case n'écrit plus que dans sa ligne, et le
total manquant se demande. Preuve V39L.

### La Saisie : le brouillard du mois (1.212.0, 31/10/2026)

Le lot S8 de la revue des écarts. Sur un mois de la frise, **le brouillard est celui du mois** (« Le brouillard de
septembre · 13 écritures · 10 d'autres mois »), avec « Tout le brouillard (23) » pour le reste. Chaque ligne dit **qui l'a
saisie** (« Par » : le client, le cabinet, la reprise ; le serveur ne garde pas encore la personne), son montant, et sous son
libellé « **au compte d'attente** : ce que c'est reste à demander à Sarra » quand elle passe par le 471. « Guides N » ouvre la
grille sur le choix du guide. Sur un mois, les autres lots se replient (« Valider un autre lot ») ; sur l'année, ils restent
en rangée. Un collaborateur en saisie n'a aucun bouton de validation : « Leïla les valide ».

**La fenêtre de validation liste** ce qu'elle valide (pièce, libellé, montant ; douze lignes, puis « et N autres »), **vérifie
avant** (« Toutes sont équilibrées ; aucune ne tombe sur un mois déposé », ou ce qui ne passera pas), dit le **compte
d'attente** (« validée, elle y reste jusqu'à ce que Sarra dise ce que c'est ») et le justificatif manquant, et son bouton dit
combien : « **Valider les 13 écritures** ».

Sous un mois vide : le mois d'avant (« Septembre : 6 pièces traitées · 3 écritures attendent au brouillard ») et « Ses ventes
et sa caisse, saisies dans SkanFact, arrivent seules au livre ». Essai : `tests/web/cabinet-saisie-piece.test.ts` ; trois
essais qui cliquaient « Valider » suivent le nouveau nom du bouton ; preuves « saisie 24 » à « saisie 29 ».

### La Saisie : la fiche finie (1.211.0, 31/10/2026)

Le lot S7 de la revue des écarts (`docs/maquettes/cabinet/ecarts-saisie.md`), demandé par Skander (« go ») :

- **Valider selon le droit** : la tenue et la direction ont « **Enregistrer et valider** ↵ » (l'achat et, s'il y en a un,
  son règlement rapproché, validés du même geste ; un refus du serveur laisse l'écriture au brouillard et le dit avec sa
  raison) et « Au brouillard » à côté. Un collaborateur en saisie (Rim) garde « Enregistrer au brouillard ↵ », et la page
  nomme qui valide (« Leïla valide le brouillard ») ; de même « Leïla la vérifie », « Leïla relance Sarra », « Leïla la
  demande à Sarra » à la place des gestes qui ne sont pas les siens. Le droit sur le dossier prime sur le rôle au cabinet
  (`peutValiderCl`, comme le serveur : `compta.ecritures.valider`), et le réviseur nommé est celui du classeur (`reviseurCl`).
- **Lire la pièce** : une pièce pas encore lue propose la lecture du classeur (avec l'accord du client : sinon la phrase dit
  qu'il l'a coupée) ; lue, la fiche repart de ce que la pièce dit, tant que rien n'y a été tapé.
- **La photo illisible** reste dans la bande, en rouge (« Redemandée à Sarra… Rien ne s'en saisit ») : « Relancer Sarra »
  (le message prêt du classeur) ou « Elle se lit : la saisir ».
- **La fiche à saisir** : le compte du fournisseur à côté de son nom (`401` ou celui de ses écritures d'avant) ; la TVA et
  le compte reprennent **la dernière** pièce du fournisseur (avant : la plus fréquente, et un taux changé ne suivait
  jamais) — « comme ses 4 tickets » quand toutes disent pareil, « comme son dernier ticket » sinon — et la fiche le dit :
  « changés ici, les prochains tickets de Total les reprendront » ; un ticket prend la série des tickets du journal
  (« TK-… ») quand le dossier en a une, jamais une inventée ; le libellé en devises met le montant en forme
  (« 2 350,00 EUR à 3,3812 »).
- **À vérifier** : « **Corriger…** » (et la touche C) : l'achat du client suit sa pièce, la correction se demande à Sarra, le
  message nomme ce qui ne passe pas (d'après les contrôles) ; l'écriture suit. La confiance se chiffre : « 11 pièces de Sarra
  déjà vérifiées en 2026, dont 4 de Minoterie du Cap Bon » (sans prétendre « sans correction » : rien ne le garde).
- **Au mauvais mois** : la **TVA à payer** des deux mois avant → après (la collectée moins la déductible, lues sur les
  écritures ; « crédit » quand elle est négative), et le dépôt du mois de la pièce (« Août devait se déposer le 28/09 »,
  « se dépose aujourd'hui », la date des Échéances, À VÉRIFIER).
- « Joindre » dit ce qu'il apporte : « La photo est jointe à FA-0919 · 21,446 DT de TVA justifiée · 3 pièces attendent ».
- Les lignes de touches nomment la pièce suivante (« ouvre la pièce suivante (Minoterie du Cap Bon) ») sur chaque fiche ;
  une pièce reçue la veille dit « hier à 18 h 12 ».

Trouvé en l'essayant : la grille « Au kilomètre » restait visible sous la fiche quand la page s'était dessinée avant que les
pièces soient lues (après un geste) ; elle suit désormais le mode à chaque dessin (un essai de la barre du Cabinet tapait
dans cette grille par accident : il passe maintenant « Au kilomètre »). Essai : `tests/web/cabinet-saisie-piece.test.ts`
(3 parcours, dont Rim en saisie ; la lecture par une fausse IA, sans appel payé) ; preuves « saisie 12 » à « saisie 23 ».

### La Saisie face à la pièce (1.210.0, 31/10/2026)

La maquette de la Saisie (lots S1 à S6 de `docs/maquettes/cabinet/plan-saisie-banque.md`). Sur un mois de la frise, la
Saisie s'ouvre sur **les pièces que le client a envoyées et qui attendent le cabinet** : une bande (« Pièce 2 sur 5 »,
‹ ›, une pastille par pièce, sa couleur dit ce qu'elle demande), la pièce en grand à gauche (zoom, tourner, en grand),
sa fiche à droite. La grille au clavier reste dessous, cachée tant qu'on est « Face à la pièce » ; « Au kilomètre » la
montre, la pièce choisie à côté (« La saisir dans la grille »). Sur « Toute l'année », la bande prend les pièces de l'année.

- **À saisir** (S3) : la fiche se remplit de ce qui est su, et chaque champ dit d'où il vient : « lu sur la pièce » (la
  lecture du classeur), « comme ses 4 factures » (les écritures d'avant du même fournisseur : sa charge, son taux de
  TVA, son compte), « numéro suivant » (le journal des achats), « date d'arrivée : mets celle de la pièce ». Les taux et le
  numéro proposés : « La fiche part de ce que la pièce dit », plus bas (1.390.387).
  Un ticket se propose « Sans TVA récupérable » (un ticket n'est pas une facture, À VÉRIFIER). L'écriture qui s'écrit se
  montre (hors taxe, TVA au compte de TVA déductible, fournisseur ; en millimes, la TVA étant le reste). Une ligne du
  relevé sans écriture, du même montant et à dix jours au plus : « **Payée par carte le 24/09** », cochée : le règlement
  s'écrit au journal de banque et se rapproche de sa ligne du même geste. Entrée enregistre au brouillard, joint la
  pièce à l'écriture et ouvre la suivante ; « Ouvrir en lignes » passe l'écriture à la grille ; « Autre chose… » la classe
  (rien à saisir, déjà saisie, en double). Un refus nomme le champ et y met le curseur.
- **Déjà saisie ?** : un achat du client sans justificatif que la pièce rappelle (même total, même numéro, le fournisseur,
  ce qu'il vend) : la comparaison « La pièce dit / FA-0919 dit », « **Joindre à FA-0919** » (Annuler) ou « Ce n'est pas
  la même : la saisir ».
- **À vérifier** (S1) : une pièce que le client a rangée lui-même dans son achat. Les contrôles : le fournisseur et son
  compte, la charge comparée à ses factures d'avant, le total lu contre le total écrit, la TVA écrite, le numéro saisi une
  seule fois chez ce fournisseur, payée (lettrée, rapprochée, ou sur le relevé pas encore rapprochée, net d'une retenue ?),
  l'attestation de retenue à remettre (À VÉRIFIER). « Marquer vérifiée » (Annuler). « **Ne plus me faire vérifier** » un
  fournisseur : un réglage de la fiche du dossier (`sansVerifier`), ses pièces passent « de confiance », en fin de bande, et
  « Marquer vérifiées les N de confiance » les classe d'un geste.
- **À reclasser** (S2) : la date lue de la facture n'est pas dans le mois de son écriture. La TVA d'une facture se déduit
  le mois de sa date (À VÉRIFIER) : la fiche montre la TVA déductible des deux mois avant et après, et si le mois de
  l'écriture est déposé. L'écriture d'un achat du client suit sa pièce (elle ne se change pas dans les livres, la base le
  refuse) : le geste est « **Demander à Sarra de la dater du 29/08** », un message prêt dans la conversation. Une écriture du
  cabinet, elle, se déplace : au brouillard sa date change ; validée, elle se contre-passe (au mois de la pièce si le mois de
  l'écriture est déclaré) et se réécrit.
- **En devises** (S5) : le montant lu en euros, le taux tapé (le dernier retenu pour cette devise est proposé, gardé sur ce
  poste ; la source du taux attend une décision de Skander), la contre-valeur calculée en entiers (le montant au millième,
  le taux à six décimales : 2 350,00 € × 3,3812 = 7 945,820 DT), l'écriture sans TVA (payée à la douane), « Demander » la déclaration en
  douane, l'écart de change au paiement (656, 756, À VÉRIFIER). (1.390.446) Toute monnaie que la pièce nomme se garde (base 0309) :
  livres, francs, yuans ; « XXX » pour celle qu'on ne sait pas nommer, dite « devise ». Vide, elle se proposait en dinars.
- **En double ?** : la jumelle repérée, « Marquer en double » ou la saisir.
- **Un mois sans pièce** (S6) : « Octobre : aucune pièce à saisir pour l'instant », « Demander les pièces d'octobre à
  Sarra » (la conversation) ; la grille reste dessous, prête pour une écriture à la main.
- **Le même numéro deux fois** (S4) : dans la grille, le même numéro de pièce dans le même journal se dit pendant la
  frappe (« Déjà au livre : AC FA-0919 du 30/09/2026 ») et se demande avant d'enregistrer ; dans la fiche, le même
  fournisseur avec le même numéro lu aussi.
- **Le brouillard** dessous : son nombre, celui du mois, « Valider les N de septembre », « Écritures qui reviennent ».

Écarts voulus avec la maquette : un mois sans pièce garde la grille visible sous sa phrase (au lieu d'un aperçu grisé) ;
« Au kilomètre » est la grille d'une écriture à la fois, la pièce à côté (pas encore le journal du mois ligne à ligne) ; le
surlignage de ce qui a été lu sur la photo n'existe pas (le cabinet ne garde pas les positions). Serveur : la fiche du dossier accepte `sansVerifier`
(`serveur/cabinet/routes.ts`), le pont `sansVerifier(id, liste)`. Écran : `web/public/v10/cabinet/app.js` (« La Saisie
face à la pièce »), `web/public/plateforme/saisie.css`. Essai : `tests/web/cabinet-saisie-piece.test.ts` ; preuves
« saisie 1 » à « saisie 11 ».

### La fiche part de ce que la pièce dit (1.390.387, 23/12/2026)

Un essai comptable : l'IA lisait la TVA et le timbre d'une facture de gasoil, le cabinet les jetait, et la fiche refaisait la TVA
en partant du total timbré (1 661,824 au lieu de 1 661,664, sur presque chaque facture) ; elle proposait « 9,9 % · comme sa
dernière facture », et le numéro de la facture d'un autre fournisseur. La lecture garde maintenant son **détail** (base `0287`,
`serveur/cabinet/detail-lecture.ts`) : le timbre, la TVA de chaque taux, la nature de la pièce, ce qui ne retombe pas et ce que
l'IA a mal lu. Le calcul est celui des achats du client (`docs/achats.md`, « Le modèle lit, le code calcule ») ; rien de plus ne
part chez l'IA.

- **Tout retombe** (net à payer compris) : le timbre se remplit, la TVA prend « **Celle(s) de la pièce** », une ligne de TVA par
  taux, chacune au millime de la pièce ; la charge est le reste (hors taxes, timbre, FODEC). La fiche montre l'addition.
- **Quelque chose ne retombe pas** : le timbre se remplit, la TVA reste proposée comme avant, une ligne ambre dit l'écart, et
  l'enregistrement le redemande, comme une hésitation de l'IA (« PR-588 ou PR-568 ? »). Rien n'est interdit. Un total corrigé à la
  main ne bloque pas : à un seul taux, la TVA se recalcule.
- **Le pied suffit** (1.390.390) : dès qu'il tombe juste tout seul, chaque TVA face à sa base, les montants se retrouvent, même quand
  les lignes ne disent pas leur taux (une ligne exonérée, une FODEC, un ticket sans hors taxes) ; pas quand un acompte est déduit.
- **Trois « sans TVA » tiennent** : un dossier qui ne récupère pas la TVA (« non assujetti » sur sa fiche, ou un régime « Pas de
  TVA » ; 1.390.390, la photo comme le fichier El Fatoora), un ticket (il n'est pas une facture : À VÉRIFIER) et un fournisseur dont
  la dernière pièce est sans TVA récupérable ; « Celle de la pièce » reste au choix. **Un avoir** s'écrit à l'envers ; un clic en refait une facture.
- **« Plusieurs taux… »** : un taux et sa TVA par ligne, pour une pièce pas lue ou mal lue ; les taux viennent de la pièce, ou de
  sa dernière facture.
- **Seuls de vrais taux se proposent** : ceux de SkanFact (7, 13, 19 %) et un taux entier qu'une ligne de TVA du dossier écrit
  (« TVA 12 % »). Le rapport TVA / hors taxes d'une facture à plusieurs taux, importée sur une seule ligne de TVA, n'en est pas
  un : la fiche dit « sa dernière facture n'a pas un seul taux ». Un reste d'un dinar au plus (le timbre) n'y change rien.
- **Le numéro de la pièce** : la série des tickets du dossier ; sinon la suite du journal, si les pièces d'avant de CE fournisseur
  la portent (le cabinet numérote lui-même) ; sinon le numéro lu ; sinon la suite, si elle sert à plusieurs fournisseurs (« Station
  Petrolia » et « STATION PETROLIA SARL » n'en font qu'un).
- **Avant d'écrire**, la fiche et la grille comparent aussi la TVA et le numéro à ceux de la pièce. « À vérifier » et « Déjà
  saisie ? » montrent la TVA lue. La grille reçoit d'un coup la charge, la TVA de chaque taux et le fournisseur.
- **Une pièce lue avant** n'a que son total : « Relire la pièce, avec son timbre et sa TVA ». Les écritures déjà validées ne
  changent pas toutes seules.

À VÉRIFIER avec un comptable : le compte du timbre d'un achat (dans la charge aujourd'hui, comme chez le client). Écran :
`modules/socle/ecrans/cabinet/lecture.js`. Essais : `tests/cabinet/lecture-detail-1390-387.test.ts`,
`tests/web/cabinet-lecture-1390-387.test.ts` ; preuves V26L à V26Z.

### La Banque : l'état, les règles et l'import en pages (1.209.0, 31/10/2026)

La fin de la maquette de la Banque (lots B3, B4, B5 ; écrans C2 à C7). Trois fenêtres deviennent des pages de la Banque,
avec « Retour au relevé » :

- **L'état de rapprochement** : la feuille telle qu'elle s'imprime (PROVISOIRE en filigrane tant qu'une ligne du relevé
  n'est pas écrite), « Télécharger le PDF » et **« Joindre au dossier de révision »** : le serveur imprime la page et la
  range dans le classeur du client, au mois du relevé, dans « Le travail du cabinet », classée (provisoire ou définitif) ;
  rien ne passe par le poste. Joint une deuxième fois, il remplace le premier, qui reste marqué remplacé. Rouverte, la
  page dit « Déjà au classeur depuis le … ».
- **Les règles de la banque** : le tableau (le mot, le sens, le montant au plus, le compte, la TVA, les lignes des relevés
  de ce dossier qu'elle prend et la dernière) et « Nouvelle règle ». Une règle peut se borner à un sens (débit : l'argent
  sort ; crédit : il entre) et à un montant au plus (gardé en millimes, un entier), et séparer la TVA d'après son taux et
  son compte (À VÉRIFIER : le compte de TVA récupérable, 4366 dans l'exemple) : hors taxe au compte de la règle, la TVA au
  sien, la TVA étant le reste pour que l'écriture tombe juste au millime. La plus précise passe d'abord (le mot le plus
  long, puis le sens, puis le montant) ; une borne qu'on ne peut pas vérifier ne prend rien. Avant d'enregistrer, la page
  dit ce que la règle prendrait et à quelle règle ces lignes allaient. Un mot trop courant se refuse sur son champ. « Retenir
  une règle d'après cette ligne » ouvre la page, le mot et le sens déjà remplis. Les taux de retenue y sont aussi.
- **Importer un relevé** : « Avant d'importer » (la période ; le solde de début contre la fin du relevé d'avant ; début +
  mouvements = fin ; les lignes déjà dans un relevé de ce compte). Le solde de début proposé est la fin du relevé d'avant
  (le chiffre de la banque), sinon le livre. Un mois sans relevé entre le dernier et ce fichier se refuse avant que rien
  n'entre (les trois cases, « Importer d'abord celui d'octobre… », « Le demander à … », « L'importer quand même »). Une
  banque nouvelle : « Retenir ce modèle et continuer » garde ses colonnes pour tout le cabinet.

Les pistes d'un écart nomment la pièce qu'elles ouvrent (« Ouvrir OD-0931 »). Serveur : les règles du cabinet acceptent
`sens`, `auPlusMillimes` et `tva` (`serveur/cabinet/routes.ts`) ; le pont range un PDF imprimé par le serveur
(`classeur.deposerPdf`). Moteur : `compteDuLibelle(table, libelle, montant)`, `regleAdmet`, `ecritureProposee` avec TVA.
Essais : `tests/moteur/banque-regles.test.ts`, `tests/web/cabinet-banque.test.ts` ; preuves « règles 1 » à « règles 7 »,
« état 1 », « état 2 », « import 1 » à « import 4 ».

### La Banque : ce qu'une ligne paie (1.208.0, 31/10/2026)

Le lot B2 du plan (`docs/maquettes/cabinet/plan-saisie-banque.md`), maquette B7, B8, B12, B13. Quand rien n'attend la
ligne au compte de banque, elle paie peut-être des factures **encore ouvertes** : une facture de client pour de l'argent
qui entre (411, au débit), de fournisseur pour de l'argent qui sort (401, au crédit). Ouverte : sa ligne n'est pas
lettrée, et les règlements pas encore lettrés du même tiers ne l'ont pas déjà couverte (les plus anciennes d'abord) ;
sans cette règle, une facture payée le mois dernier et pas encore lettrée se proposerait encore. Une écriture
**contre-passée** et son miroir ne sont pas des pièces (1.390.399) : un règlement contre-passé rouvre la facture qu'il
payait, et une facture annulée ne se propose plus. Seul compte encore le miroir dont l'original est dans l'exercice d'avant.

En face d'une ligne du relevé, une écriture contre-passée (ou son miroir) ne se propose que si le compte porte **aussi la
ligne inverse**, sur ce relevé ou un autre : le chèque déposé, puis revenu impayé. Elle se confirme, elle ne se pose jamais
d'office. Contre-passée par erreur, elle laisse la place à la facture qu'elle payait. L'état de rapprochement et le choix
à la main la montrent toujours. Un chèque revenu d'une remise se propose une fois la remise rapprochée.

- **Ce qui se propose**, seulement quand la réponse est UNIQUE (la règle du rapprochement : une ambiguïté n'est jamais
  sûre) : la facture du même montant (le tiers que la banque nomme départage deux factures égales ; « la seule non
  réglée » quand c'est la seule du tiers) ; la facture payée **au net de sa retenue à la source**, au millime, à l'un des
  taux que le cabinet a réglés dans « Les règles de la banque » (aucun par défaut : sans taux, une ligne qui paie moins
  reste un écart, jamais une retenue inventée) ; la **remise** de chèques, quand une seule combinaison de deux à quatre
  factures tombe juste. Une facture proposée à une ligne ne l'est pas à une autre.
- **Le livre en face** : les factures non réglées en cases à cocher (la proposée, celles du tiers nommé, ce que la
  recherche trouve, « les voir toutes »), la somme des cochées, **l'écriture qui sera passée** (la banque ; une ligne par
  facture, son tiers et « lettre FA-… » ; la retenue subie au 4358 ou opérée au 4352, comptes et assiette **À
  VÉRIFIER**) et ce qui se lettre. « Partager entre plusieurs pièces » (menu ⋯ de la ligne) montre toutes les
  factures. Une somme fausse se refuse en le disant, sans bouton principal.
- **Le geste** : « Rapprocher et lettrer (les N) » quand toutes les factures sont validées, entières et seules sur leur
  compte : l'écriture s'écrit, se rapproche, **se valide** (l'écran l'a dit avant : une écriture validée se contre-passe),
  puis chaque compte de tiers se lettre (la fonction de lettrage du serveur, inchangée). Sinon « Écrire et rapprocher » :
  au brouillard, « Annuler » la retire. « Valider les N » écrit au brouillard les proposées qui paient une facture
  (jamais de validation en lot).
- **Le réglage** : les taux de retenue du cabinet (`tauxRetenue` dans ses réglages, liste de taux en %, 20 au plus,
  vérifiés par le serveur).
- **Les rapprochées disent d'où elles viennent** (B6) : ce que leur écriture paie ou porte, lu dans l'écriture elle-même
  (« la paie d'août », « versement de la caisse », « encaissement de FV-0379, FV-0391 », « règle « FRAIS » »), puis
  qui l'a posée (d'office, à la main) et « depuis SkanFact ».

### La page de la comptabilité et la Banque comme leur maquette (1.207.0, 31/10/2026)

Demande de Skander : « finir la maquette de banque avant de tout tester, même dans la police ». Les écarts relevés écran
par écran sont dans `docs/maquettes/cabinet/ecarts-banque.md`, chacun avec ce qui est fait.

- **La page** (commune aux quatorze écrans) : le fil « Dossier ouvert · … · Comptabilité › Saisir », la pastille du
  dossier, **le nom de l'écran en titre** (Banque, Saisie…), la ligne d'état (ce qui est en retard en rouge, le mois qui se
  dépose en ambre, qui tient le dossier, les mois à valider) ; à droite l'exercice, « + Une écriture » (la saisie, curseur
  sur la date) et le ⋯ (la fiche, le suivi, les paquets, la relance ; sur la Banque, les règles et les gestes du relevé).
  L'en-tête de la fiche et ses onglets restent ceux du Suivi et des Paquets.
- **La carte des groupes** : le segment Saisir / Consulter / Déclarer et clôturer, les écrans du groupe en pilules ;
  **la frise des douze mois** (lue comme la fiche du dossier : déposé, en retard, à déposer, en cours, à venir) ; un mois
  ouvre ce mois (et son relevé sur la Banque), « Toute l'année » l'exercice. La barre de la période ne reste que pour
  Consulter et Déclarer ; l'écran vit dans sa carte.
- **La barre de gauche**, dossier ouvert : Fiche du dossier, Le classeur, Pièces du dossier, Messages (un dossier relié),
  puis « Comptabilité · Banque » avec ses trois groupes et les écrans du groupe ouvert, comptés ; Tout le dossier.
- **La Banque** : les tableaux de la comptabilité (sans cadre, en-têtes et lignes de la maquette), la chasse fixe du système
  pour les libellés, « + 1 250,000 » ; la pièce nommée par son numéro (« CHQ-1234 », plus « BQ CHQ-1234 ») ;
  « importé ce matin (Excel de la BIAT) · 9 mouvements » ; le prénom du contact (« En attente de Sarra ») ; l'écriture
  cochée montrée ligne à ligne ; le menu ⋯ d'une ligne avec ce que fait chaque geste et sa lettre (E, P, A, D, R marchent au
  clavier ; « Partager » et « Défaire » grisés disent pourquoi) ; après Entrée, le message **dans la carte**, avec
  « Annuler » ; les rapprochées ouvertes avec « Défaire » au survol et « Défaire tous les rapprochements du mois » ;
  le relevé rapproché en entier : la carte au milieu (l'état en PDF, importer le suivant, « Revoir ») ; la règle dit les
  autres lignes qu'elle sert.

Trouvé en l'essayant : le retrait du code mort (même jour) avait emporté `echeancesAVenir`, encore lue par les Échéances :
le Cabinet ne démarrait plus. Remise, et chaque nom retiré recherché dans tout `web/public`.

Les preuves « banque 14 » à « banque 17 » et « compta 1 ».

## Ce qui reste à décider avec Skander ou un comptable

- **À VÉRIFIER** (Ordre des experts-comptables) : à qui appartient le travail d'un dossier tenu quand
  le client ne l'a jamais rejoint et que le mandat s'arrête (`03` § 3.5).
- **À VÉRIFIER** (comptable) : les écritures de paie en totaux du mois conviennent-elles au cabinet
  et en cas de contrôle (`03`, question 3 ; D8 de `docs/ecritures.md`).

## Brique 36 : le cabinet côté serveur (fait le 29/09/2026)

**La base** (migration `0019`) :
- `socle.creer_cabinet` : son créateur en est l'associé ; son code (huit lettres ou chiffres) est
  ce que le client donne pour le choisir.
- Le mandat : `proposer_mandat` (le **propriétaire** seul, par le code, avec le périmètre ; la paie
  décochée par défaut ; un seul cabinet à la fois), `accepter_mandat` (un **associé**),
  `arreter_mandat` (le propriétaire ou un associé), `changer_perimetre` (le propriétaire seul).
- `creer_dossier_tenu` : l'entreprise d'un client pas encore sur SkanFact (`tenue_par`), sans membre
  côté client, mandat actif, périmètre complet.
- `confier_dossier`, `reprendre_dossier` : le rôle d'un membre de l'équipe **sur** un dossier.
- `socle.portefeuille` : tous les dossiers (et les propositions) pour un associé ; les dossiers
  confiés pour un collaborateur.
- `socle.mes_roles` connaît maintenant le rôle d'une personne **par son cabinet** : celui posé sur
  le dossier, sinon « supervision » pour un associé (un rôle posé l'emporte, `03` § 3) ; le rôle
  Paie ne vaut que si le mandat comprend la paie. `socle.perimetre_cabinet` dit le périmètre du
  mandat par lequel on agit (vide pour un membre de l'entreprise).
- Les livres (`compta.mes_entreprises`), la paie (`paie.mes_entreprises`) et la masse salariale
  s'ouvrent au cabinet **selon le périmètre**, dans la base elle-même.
- `compta.valider` : avec un mandat de comptabilité, c'est le cabinet (associé, collaborateur) qui
  valide ; ni le client, ni l'assistant de saisie (C8).

**La porte** : qui n'agit que par son cabinet agit dans le périmètre du mandat ; un module qu'il
n'ouvre pas se refuse avec sa phrase (« le mandat de ton cabinet ne comprend pas la paie : seul le
propriétaire de l'entreprise peut l'ouvrir »). Un module absent de la table (l'équipe, les
réglages, les ventes à émettre) est fermé au cabinet (C6).

**L'API** : `POST /cabinets`, `GET /cabinets`, `GET /cabinets/:c/portefeuille`,
`POST /cabinets/:c/dossiers` (dossier tenu), `POST /cabinets/:c/mandats/:m/accepter|arreter`,
`PUT|DELETE /cabinets/:c/mandats/:m/affectations/:membre` ; côté entreprise,
`GET|POST|DELETE /entreprises/:e/mandat` et `PUT /entreprises/:e/mandat/perimetre`. Chaque
changement d'un mandat se trace chez l'entreprise.

**Décisions (par délégation)** :
- **C9.** Le mandat naît chez le client (le propriétaire propose, par le code du cabinet) et
  s'active quand l'associé l'accepte ; il commence ce jour-là.
- **C10.** Les pièces de vente et d'achat du client se voient au cabinet avec la comptabilité (et
  les achats aussi avec la saisie des achats) ; la paie seulement avec la paie ; la masse salariale
  (un total) avec la comptabilité ou la paie, puisque les totaux de la paie sont déjà dans les
  livres.
- **C11.** L'équipe du cabinet (inviter un collaborateur) viendra à la brique 46 ; d'ici là, les
  tests posent les membres dans la base.

## Brique 41 : la déclaration du mois (fait le 29/09/2026)

Le Cabinet v10 préparait la déclaration mensuelle d'un dossier (TVA, timbre, retenues) en la
**déduisant** de son livre (`compta.js`, `declarationMensuelle`), l'enregistrait, y posait deux
pense-bêtes (déposée, payée) et proposait l'écriture du mois au brouillard. Sur la plateforme, le même
onglet Déclaration, branché sur le serveur.

**C22. Le calcul reste celui de la v10** (par délégation) : le moteur de la v10 tourne dans le
navigateur sur le livre du serveur, comme il tournait dans le processus principal de la v10 ; rien ne
se saisit à côté du livre. **Deux chemins, un chiffre** : la TVA collectée que l'écran déclare est le
mouvement du 4367 que le serveur tient (`GET compta/balance`). Ce que la v10 ne calcule pas encore sur
la plateforme : la TFP, le FOPROLOS et l'IRPP lus sur les bulletins (la paie tenue par le cabinet,
brique 43) ; sans eux, ces cases disent pourquoi elles restent vides, comme la v10.

**C23. La déclaration préparée se garde au serveur** (par délégation, migration `0024`) : ses cases
(la liste de la v10, chacune en millimes, ou vide quand elle ne se sait pas), qui l'a préparée et
quand. Une période n'en a qu'une : la refaire la remplace, sauf une fois marquée **déposée**
(dé-pointe-la d'abord : deux chiffres auraient porté le même dépôt). Les deux pense-bêtes : déposée
(le jour, une référence), payée (le jour) ; on ne paie pas ce qu'on n'a pas déposé ; dé-pointer le
dépôt dé-pointe le paiement, et l'écran le dit. **Ce qui part au serveur** (compté) : la période, les
cases (montant ou vide), et pour un pointage le jour et la référence. SkanFact ne dépose rien et ne se
connecte à aucune administration.

**C24. L'écriture du mois** entre au **brouillard** par la saisie (`compta.saisir`), datée dans le
mois, et se lie à sa déclaration ; la repasser se refuse (la TVA du mois compterait deux fois) ;
supprimée ou contre-passée, le lien ne vaut plus et elle se refait. Une pièce saisie **après** : les
chiffres ont changé, l'écran le dit, le dépôt s'éteint ; recalculée, le **complément** pose ce qui
manque, au brouillard, sans remplacer le lien — jamais une seconde écriture entière.

**Qui peut** : préparer, pointer, écrire l'écriture — le propriétaire, l'administrateur, la
comptabilité interne ; au cabinet, l'associé et le collaborateur, **si le mandat comprend les
déclarations** (03 § 3.1 et § 3.4) ; jamais l'assistant. La porte le garde (un geste peut maintenant
porter son propre périmètre de mandat, `perimetre` : ici « les déclarations », pas « la
comptabilité ») et la base aussi (`compta.peut_declarer`). La déclaration se lit dans les livres : le
cabinet doit aussi avoir la comptabilité.

**La forme d'un montant copié pour le portail** (point, virgule, millimes) est un réglage du cabinet
(`cabinet.reglages`, champ `formatCopie`). Le reste de la fiche du cabinet (son nom, son e-mail…) est
en ligne depuis la brique 47.

**Les tests** : par l'API et dans la base (`tests/compta/declaration.test.ts`) ; à la souris
(`tests/web/cabinet-declaration.test.ts`) : mars avec une vente et un achat, les cases (190,125 de TVA
collectée, 140,870 à décaisser), préparée au millime, l'écriture du mois au brouillard, validée ; une
vente oubliée saisie après — les chiffres ont changé, le dépôt s'éteint (et le point de contact le
refuse, même appelé sans le bouton) ; recalculée, le complément ; déposée, payée, dé-pointée ; la forme
copiée retenue.

**Reste connu** :
- Le serveur **ne recalcule pas** la déclaration : il garde ce que le moteur de la v10 a déduit du
  livre, et c'est le point de contact qui refuse un dépôt sur des chiffres qui ont changé. Refaire le
  calcul au serveur (le moteur porté en TypeScript) viendra avec le portage du moteur.

## Brique 41 bis : la page Écritures (fait le 29/09/2026)

Le Cabinet v10 rassemblait sur cette page les écritures que les **paquets** de ses clients portaient,
pour les importer d'un coup dans le logiciel de production du cabinet. Sur la plateforme, les livres
de chaque client sont au serveur : la même page, sans paquets.

**C25. Les écritures de tous les clients d'une période, en un fichier** (par délégation) : la page
propose les mois où au moins un client a des écritures ; le plan de la v10 (`ecrituresPlan`) dit avant
le clic quels clients et quels mois entreront, lesquels sont **à valider** (une écriture y est encore
au brouillard ; le mot de C14, plus « provisoire ») et quels clients n'ont **aucune écriture** sur la période — un client hors SkanFact
compris : ses livres sont au serveur comme ceux des autres (la v10 les laissait dehors, faute de
paquet). L'export lit les livres au serveur, écrit les colonnes du livre-journal de SkanFact (numéro
de la chaîne, date, journal, pièce, compte, tiers, libellé, débit, crédit, lettrage, **état** :
validée, au brouillard, contre-passée) et les regroupe comme la v10 (`mergeEcritures` : Client,
Matricule, Mois devant chaque ligne, le BOM qu'Excel attend) ; le fichier se télécharge. Rien ne part
au serveur. Le compte rendu compte des **lignes** d'écriture (la v10 disait « écritures »). La visite
« Exporter les écritures vers mon logiciel » revient. Adaptations : `web/v10/ecritures.txt`.

**Les tests** : à la souris (`tests/web/cabinet-ecritures.test.ts`) : trois clients hors SkanFact (un
mois validé, un mois au brouillard, un sans rien) ; ce que la page nomme avant le clic ; le fichier
téléchargé, ligne à ligne, sans le mois d'après ; sur deux mois, chaque ligne sous son mois ; la visite
dans « Me guider ».

**Reste connu** : créer un dossier tenu avec un matricule qu'une autre entreprise active porte déjà
répond « une erreur est survenue » (l'index unique du matricule, brique 36) au lieu d'un refus qui dit
pourquoi — et dire pourquoi révélerait qu'une entreprise porte ce matricule : la phrase est à décider.

## Brique 41 ter : la liasse et le résultat fiscal (fait le 29/09/2026)

Le Cabinet v10 déduisait la liasse de la balance par une table de rubriques modifiable, montrait ce
qu'aucune rubrique ne capte, et calculait le résultat fiscal à partir du résultat comptable et de
retraitements saisis un à un, avec un taux d'impôt qui se saisit (vide : l'impôt s'écrit « — », jamais
un taux deviné). Sur la plateforme, le même onglet Liasse.

**C26. Le calcul reste celui de la v10** (par délégation) : la liasse, le résultat fiscal et la
déclaration d'employeur se déduisent dans le navigateur du livre du serveur (`liasseDepuisLignes`,
`resultatFiscal`, `employeurAnnuel`). **Deux chemins, un chiffre** : le résultat comptable de la liasse
est celui des comptes 6 et 7 que le serveur tient.

**C27. Ce qui se saisit se garde au serveur** (par délégation, migration `0025`, `compta.annuel`) :
par année, les **retraitements** (nature connue, libellé, montant positif en millimes : la nature dit
le sens) et le **taux d'impôt**, un entier à six décimales comme tout taux (25 % = 250000), ou rien.
Ce qui n'est pas envoyé ne change pas ; une révision : changé ailleurs, jamais écrasé. **Ce qui part au
serveur** (compté) : pour chaque retraitement sa nature, son libellé, son montant et son identifiant ;
le taux. Le **modèle de rubriques** vaut pour tous les clients du cabinet : `cabinet.reglages`, champ
`liasse` (code, état, libellé, comptes, sens, déduit, charge, résultat, deux sens ; rien d'autre).

**Qui peut** : le propriétaire, l'administrateur, la comptabilité interne ; au cabinet, **l'associé
seul** (03 § 3.1 : « états financiers, liasse »), si le mandat comprend la comptabilité — la v10 le
donnait à qui valide. La porte et la base (`compta.peut_liasse`).

**Les tests** : par l'API et dans la base (`tests/compta/annuel.test.ts`) ; à la souris
(`tests/web/cabinet-liasse.test.ts`) : 6 800,500 de résultat, pris aux comptes du serveur, la liasse
qui tombe juste ; le taux à 25 %, une réintégration de 1 000,125 : 7 800,625 de résultat fiscal et
1 950,156 d'impôt, que le serveur tient ; le retraitement retiré ; le modèle repris, une rubrique
renommée, et la liasse qui la montre.

**Reste connu** :
- ~~La déclaration annuelle d'employeur ne lit que les comptes~~ : depuis la 1.73.0, elle porte aussi l'état des
  salaires par salarié, lu sur les bulletins de l'exercice, et chaque masse du livre dit son écart aux bulletins ; les
  retenues sont celles de l'exercice, plus le solde du compte (`docs/paie.md`, « La déclaration annuelle d'employeur au
  Cabinet »).
- Un exercice clos (la clôture : brique 45) verrouille sa liasse depuis la brique 59 (C49).

### Janvier, et les mois en retard (1.390.421, 24/12/2026)

- **L'année où l'on travaille est celle du mois qui se dépose** (`anneeDuTravail`, `app-1.js`) : tout janvier, l'année finie, dont
  décembre attend sa déclaration ; dès février, l'année neuve. La fiche, le classeur, la Comptabilité sans année dans l'adresse et
  « L'année … » des Messages passent par elle. Lue sur l'année neuve et vide, la fiche de chaque client disait « Tout est à jour »
  et « Par où commencer » dès le 1er janvier, décembre à déposer.
- **La Comptabilité** s'ouvre sur l'année finie tant que décembre n'est pas déposé (et l'exercice pas clôturé), sur l'année neuve
  ensuite. Elle attend de savoir si décembre est déposé avant de choisir.
- **Un mois se lit dans le livre de son année, sinon dans le résumé du serveur** (`moisLuFd`) : la fiche de janvier lit les deux
  livres (`deuxLivresFd`), et décembre resté au brouillard garde son vrai état en février.
- **Chaque bouton qui ouvre la Comptabilité porte l'année de son mois** dans l'adresse (« Réviser décembre » ouvre 2026).
- **Les mois en retard se nomment jusqu'à trois, puis se comptent** (`moisEnClair`, `moisTard`) : « Novembre et décembre 2026 en
  retard », « 24 mois en retard, depuis janvier 2025 ». Un mois ou une date d'une autre année dit son année.

Preuves V73ZI à V73ZY (`tests/web/cabinet-janvier-1390-421.test.ts`, `cabinet-mois-en-retard-1390-421.test.ts`).

### La liasse en fichiers (1.390.420, 24/12/2026)

La liasse se dépose en fichiers XML, un par formulaire : l'actif (F6001), le passif (F6002), l'état de résultat (F6003), les flux de
trésorerie (F6004, le modèle « autorisé », qui part du résultat) et le résultat fiscal (F6005). Source lue le 24/12/2026 : le cahier
technique et les sept schémas publiés par jibaya.tn (décembre 2023, copiés dans `tests/donnees/liasse/`), et la nomenclature du système
comptable des entreprises (NCT 01). SkanFact ne dépose rien. **Les notes aux états financiers (F6006, un PDF) et les faits marquants
(F6007) n'y sont pas** : ce sont des textes, le cabinet les écrit. L'écran suit, à dessiner d'abord ; jusque-là, l'onglet Liasse et son
modèle de rubriques ne changent pas.

- **Le calcul** (`moteur/liasse.ts`, `moteur/liasse-cadre.ts`) range chaque compte dans UNE ligne de l'administration, par son numéro et le
  sens de son solde. Notre plan et la nomenclature donnent deux sens à quelques numéros (46, 47, 48, 608, 645, 706, 675, 775, 17) : là,
  le **nom** du compte tranche ; un compte sans nom est de notre plan. Un compte sans ligne se nomme, avec son montant ; il ne disparaît pas.
- **Un amortissement écrit sur le compte 28 général** se partage entre les biens par leurs fiches d'immobilisation, sinon par le seul
  bien que l'écriture touche. Ce que rien ne partage se demande.
- **Les flux** suivent les formules imprimées dans le schéma. Une mise en service, un emprunt reclassé, un achat annulé dans l'année ne
  sont ni reçus ni payés.
- **L'année d'avant** vient des livres. Absente, ou si les à-nouveaux ne sont pas sa clôture, les fichiers se refusent : l'administration
  compare les deux trésoreries. Une année reprise en une seule écriture (sa balance, charges et produits compris) suffit ; sa colonne
  des flux se lit alors dans cette seule écriture.
- **Le serveur** (`serveur/compta/liasse.ts`) ne lit que les écritures validées des deux exercices : `GET …/compta/liasse/:annee` (le
  geste `compta.livres.voir`) montre les lignes, leurs comptes et tout ce qui manque ; `GET …/fichiers` (`compta.liasse.preparer`, donc
  l'associé seul au cabinet) rend les cinq fichiers, ou un refus qui dit quoi faire : l'année pas finie, un brouillard, un compte sans
  ligne, une case que le schéma refuse négative, l'activité, l'adresse ou la forme juridique qui manque.
- **La forme juridique** (société de capitaux, société de personnes, personne physique) se lit dans la fiche, sinon dans la raison
  sociale, comme pour le timbre des ventes ; sinon elle se demande (`?forme=`).
- **Le nom que le cabinet a donné à un compte** se lit aussi chez son client (`socle.noms_du_cabinet`, 0307), pour que les deux aient la
  même liasse : des numéros et des noms, par un mandat de comptabilité actif, et pour qui lit déjà ces livres.

**Les tests** : `tests/moteur/liasse-1390-420.test.ts` (les totaux du schéma, des livres tirés au hasard, les cinq fichiers relus par
`xmllint` et par les 556 règles de contrôle de l'administration, rejouées par `tests/moteur/regles-xsd.ts`) et
`tests/compta/liasse-1390-420.test.ts` (deux années écrites par l'API, puis chaque refus).

**À VÉRIFIER** au premier dépôt réel, ou avec une liasse déjà acceptée : l'unité (nous écrivons en **millimes**, comme les autres fichiers de
l'administration ; le cahier ne la dit pas) ; `VersionDocument` (`1.0`, que rien ne définit). Avec un comptable : un tiers se range par le
solde de son compte (la norme ne compense pas un client débiteur avec un client créditeur du même compte) ; les plus et moins-values de
cession se compensent sur l'année ; la forme à donner pour une société civile ; les lignes réservées à certaines formes juridiques, laissées à zéro.

## Brique 42 : les immobilisations (fait le 29/09/2026)

Le Cabinet v10 tenait, dans le livre de chaque exercice, les fiches des biens d'un dossier : leur plan
d'amortissement se calcule, les dotations, les reprises de subvention et les sorties d'actif s'écrivent
au brouillard, et chaque ligne du plan retient l'écriture qui la porte. Sur la plateforme, le même
onglet Immobilisations.

**C28. Une fiche par bien, pour toute la vie de l'entreprise** (par délégation, migration `0026`,
`compta.immobilisation`) : plus de « bien repris » d'un exercice à l'autre — le registre est celui de
l'entreprise, et chaque exercice le lit. Le plan se calcule par la v10 (`planDuBien`), dans le
navigateur. **Ce qui part au serveur** (compté) : le libellé, les trois comptes, les deux dates, la
valeur, la valeur résiduelle et la TVA (en millimes), la méthode, la durée (en centièmes d'année), le
taux dégressif (entier à quatre décimales), la bascule, la subvention (montant et deux comptes), la
sortie (date, prix, cession ou rebut) et l'origine (l'acquisition du livre d'où la fiche est née). Une
révision : changée ailleurs, jamais écrasée. Poser une fiche : qui saisit.

**C29. Une dotation écrite est liée à son bien** (`compta.immobilisation_ecriture`) : les dotations,
reprises de subvention et sorties d'une année entrent au brouillard (qui valide les écrit, comme la
v10), datées dans l'année ; une dotation ou une sortie déjà passée ne se repasse pas. Tant qu'une
dotation est écrite, ce qui fait le plan (valeur, durée, dates, méthode…) ne change pas, une sortie ne
se pose pas sous elle, et la fiche ne se supprime pas — le refus de la v10 d'abord, mot pour mot, puis
celui du serveur. Supprimée ou contre-passée, l'écriture ne vaut plus, et le lien avec elle.

**Les tests** : par l'API et dans la base (`tests/compta/immobilisations.test.ts`) ; à la souris
(`tests/web/cabinet-immobilisations.test.ts`) : l'acquisition d'une camionnette (36 000,600) proposée,
sa fiche créée sur cinq ans, la dotation de 2025 écrite au millime (6 000,100 : dix mois sur douze),
liée ; puis la durée qui ne change plus et le bien qui ne se supprime pas.

**Reste connu** :
- ~~Les immobilisations que l'**entreprise** tient dans son propre SkanFact ne sont pas encore ce registre~~ :
  réunies le 07/11/2026 (1.314.0, C29 bis ci-dessous).
- Une reprise de subvention n'est pas liée à son bien (comme dans la v10) : elle se propose tant que
  l'année a une dotation ou une sortie à écrire.

**C29 bis. Un registre pour une entreprise : le Cabinet lit les biens du client** (07/11/2026, 1.314.0, par délégation ;
migration `0197`). Sous un mandat qui comprend la comptabilité, le Cabinet LIT les fiches de biens que le client tient
dans son SkanFact (`assets` de son dossier), jamais il ne les écrit. **Ce qui sort** (compté) : le nom du bien, sa famille,
sa mise en service, sa valeur, sa valeur résiduelle, sa durée, sa sortie (date, prix, motif) et la pièce du serveur de
l'achat d'où il est né ; ni ses notes ni son fournisseur. L'écran « Les biens tenus par … dans son SkanFact » montre leur
plan (le même moteur que celui du client) ; « Reprendre sa fiche… » ouvre le formulaire du Cabinet avec ce plan ; un bien
se reconnaît dans le registre par sa fiche reprise (origine « client »), par l'achat dont il est né (la ligne au compte 22
de même montant), sinon par son nom, sa valeur et sa date. Un plan qui diffère se dit (« 5 ans ici, 7 ans chez le
client »), avec « Reprendre son plan… » ; une dotation passée le bloque (C29), et la ligne le dit avant le geste. Et la
facture qui revend un bien (née de sa fiche, `assetId`) va aux produits des cessions (775), pas aux ventes (706), chez le
client comme au serveur (`ventes.est_une_cession`).

## Brique 42 bis : l'inventaire de stock (fait le 29/09/2026)

Le Cabinet v10 gardait l'inventaire compté au dernier jour de l'exercice (référence, désignation,
quantité, coût unitaire, collés depuis un tableur) et proposait la variation de stock : ce que le
compte de stock portait, contre ce qu'on vient de compter. Sur la plateforme, le même onglet Inventaire.

**C30. L'inventaire d'une année se garde au serveur** (par délégation, migration `0027`,
`compta.inventaire`) : ses lignes (la quantité en **millièmes** — un stock se compte aussi en kilos —,
le coût unitaire en millimes) et son **total, calculé au serveur** (chaque ligne arrondie au millime,
puis la somme ; l'écran montre ce total). **Ce qui part au serveur** (compté) : la date, le compte de
stock, et pour chaque ligne sa référence, sa désignation, sa quantité et son coût. Refait, il remplace
le précédent, sauf une fois sa variation passée en écriture. La variation se calcule par la v10 sur le
livre du serveur, entre au brouillard (qui valide l'écrit), datée dans l'année, et se lie à
l'inventaire ; repassée, elle se refuse ; supprimée ou contre-passée, le lien ne vaut plus.

**Les tests** : par l'API et dans la base (`tests/compta/inventaire.test.ts`), avec une ligne dont la
valeur s'arrondit vers le haut (12,345 × 1,779 = 21,961755 → 21,962) ; à la souris
(`tests/web/cabinet-inventaire.test.ts`) : l'inventaire collé, 203,282 au serveur ; la variation de
+53,282 contre les 150,000 du compte ; dessous, l'inventaire qui ne se refait pas, et le refus de la v10.

**Reste connu** : le stock d'ouverture d'une année se lit dans ses écritures ; sans les à-nouveaux de
la clôture (brique 45), l'année suivante ne voit pas le stock de l'année d'avant.

## Brique 43 : la paie tenue par le cabinet (fait le 29/09/2026)

Le Cabinet v10 tenait, dans le livre de chaque dossier, ses salariés et ses bulletins (le calcul de
`compta.js`, celui de l'entreprise) et y passait l'écriture de paie du mois. Sur la plateforme, le même
onglet Paie.

**C31. Une seule paie par entreprise** (par délégation) : les salariés et les bulletins que le cabinet
établit s'écrivent dans le **dossier du client** (`employees`, `payslips`), les mêmes que son SkanFact
écrit, par le même chemin d'enregistrement (`appliquer`, brique 31) : chaque bulletin y est
**recalculé** par le moteur du serveur (un millime d'écart : refusé), la paie du serveur le tient, et
l'**écriture de paie du mois suit d'elle-même** (en totaux du mois, brique 34) — « Passer l'écriture de
paie » n'a plus rien à faire, l'écran le dit. Le client voit dans son SkanFact les bulletins que son
cabinet établit, et l'inverse. Une route à part (`GET/POST /entreprises/:e/paie/dossier`) n'ouvre que
ces deux collections ; **ce qui part au serveur** : la fiche du salarié et le bulletin, dans la forme
de l'entreprise (ce que la v10 du client y met, comme son RIB, reste tel quel). Modifier ou supprimer
un bulletin d'un mois déjà écrit n'est plus refusé : le serveur réécrit le mois.

**Qui peut** : le propriétaire, l'administrateur, le rôle Paie de l'entreprise ; au cabinet,
l'associé et le collaborateur Paie, **si le mandat comprend la paie** (décochée par défaut, 03 § 3.4)
— la porte, et la base, qui ne laisse écrire la paie qu'à ceux qui la font (`paie.mes_entreprises`).

**Les tests** : par l'API (`tests/cabinet/paie.test.ts`) : sans la paie au mandat, rien ; avec, un
bulletin faux d'un millime refusé et rien d'écrit, puis le juste, tenu au serveur, son écriture de mars
au journal PAIE, et le client qui voit le même dossier ; le collaborateur comptable refusé, jusque dans
la base. À la souris (`tests/web/cabinet-paie.test.ts`) : un salarié déclaré, son bulletin de mars
avec une prime, le même net à l'écran et au serveur, l'écriture du mois déjà là.

**Reste connu** :
- Le fichier CNSS du trimestre (`fichierCnss`) : en ligne depuis la brique 49.
- La base laissait un membre du cabinet lire par une requête directe tout le dossier v10 d'un client :
  resserré à la brique 60 (C50), au plan et, sous un mandat de paie, à la paie.
- Les barèmes de paie propres à un dossier (le réglage « paie » de sa fiche au Cabinet v10) : les taux
  par contrat, faits à la brique 55 (C45).

## Brique 44 : la révision et les questions au client (fait le 29/09/2026)

Le Cabinet v10 tenait, dans le livre de chaque exercice, son dossier de travail — les feuilles
maîtresses par cycle, les comptes signés, les notes de revue, le questionnaire de fin d'exercice, la
révision arrêtée — et les questions posées au client, qui partaient dans un fichier `.skanask` (signé,
scellé au besoin) et revenaient avec leurs réponses dans le paquet suivant. Sur la plateforme, le même
onglet Révision.

**C32. La révision est le dossier de travail du cabinet** (par délégation, migration `0028`) : elle
appartient au **cabinet** (comme la fiche d'un dossier, elle ne part pas avec l'entreprise), par
dossier et par période (l'exercice, ou un mois), et se garde **entière**, dans la forme de la v10, avec
une révision : deux postes qui écrivent en même temps, le second relit (rien n'est écrasé). Les
feuilles maîtresses se calculent par la v10 sur le livre du serveur ; signer un compte, écrire ou lever
une note, poser et remplir le questionnaire, arrêter ou rouvrir la révision : la fonction de la v10,
puis la révision de la période au serveur, **au nom de qui l'a fait**. Qui révise : l'associé et le
collaborateur, sur un dossier dont le mandat comprend la comptabilité — jamais l'assistant ni le
client, qui ne la lit pas (`cabinet.peut_reviser`). Le **questionnaire** et les **cycles** du cabinet
sont des réglages du cabinet (`cabinet.reglages`), écrits une fois pour tous ses dossiers.

**C33. Une question appartient à l'entreprise** (par délégation) : elle se range dans ses livres, en
face de sa pièce (`compta.question`). Le cabinet la **pose** (qui saisit, l'assistant aussi, comme la
v10) ; elle reste chez lui jusqu'à ce qu'il l'**envoie** (qui valide) : plus de fichier, l'envoi la rend
visible au client, et **chaque envoi se compte** comme chaque fichier se comptait — deux envois sans
réponse, elle remonte dans « À faire ». **Une relance se fait un autre jour** (1.94.0, base 0162) : une
question partie aujourd'hui (à Tunis) ne repart pas avec la suivante ; la fenêtre d'envoi compte, avant le geste, les
questions neuves, les relances et celles qui attendent un autre jour. Jamais envoyée, elle se retire sans trace ; envoyée, elle se
ferme (et se rouvre), elle ne s'efface plus ; elle se précise tant qu'elle n'a pas sa réponse. Le
client y répond (le propriétaire, l'administrateur, la comptabilité interne — jamais le cabinet à sa
place), tant qu'elle n'est pas fermée ; répondue, elle ne se réécrit plus. **Ce qui part au serveur**
(compté) : la période, le cycle, le compte, l'écriture et la pièce visées, le montant (en millimes),
l'objet, le texte, ce qu'elle attend ; la réponse du client, en texte. Rien de tout cela ne touche aux
chiffres du client. Le journal de l'entreprise trace chaque geste (posée, précisée, retirée, envoyée,
répondue, fermée, rouverte).

**Un défaut de la v10, corrigé ici** : après avoir écrit le questionnaire dans les Réglages, l'onglet
Révision du dossier montrait encore « Écrire le questionnaire… » (le dossier de révision ne se relisait
que si le livre avait bougé) ; il se relit maintenant aussi quand la méthode du cabinet change. La v10
en entretien garde ce défaut (il ne touche aucun chiffre).

**Les tests** : par l'API et dans la base (`tests/cabinet/revision.test.ts`) : la révision gardée
entière, jamais écrasée, refusée à l'assistant, au client et sans la comptabilité au mandat ; une
question posée par l'assistant, invisible au client, retirée avant l'envoi, envoyée deux fois (« À
faire » : à relancer), refusée à l'effacement, précisée, répondue par le client seul, fermée,
rouverte, et le journal de l'entreprise qui le dit. À la souris (`tests/web/cabinet-revision.test.ts`) :
un compte signé, une note écrite puis levée, le questionnaire écrit dans les Réglages, posé et rempli,
une question depuis la ligne du 471 (hors cycle), envoyée, lue par le client, sa réponse revenue sur
l'écran du cabinet, la révision arrêtée « par associe ».

**Reste connu** :
- **Le client lit et répond dans son SkanFact** : brique 44 bis, ci-dessous.
- Une réponse du client n'emporte pas encore de pièce jointe (le serveur ne garde pas encore les
  fichiers) : elle est en texte.
- Le « Suivi » de production (la période marquée révisée) viendra avec le tableau de production.

## Brique 44 bis : les questions du cabinet chez le client (fait le 29/09/2026)

SkanFact v10 recevait les questions du comptable dans un fichier `.skanask`, les posait en face de la
pièce qu'elles visent et dans l'onglet Cabinet de la Comptabilité, et renvoyait les réponses dans le
paquet suivant. Sur la plateforme, les mêmes écrans.

**C34. Les questions arrivent d'elles-mêmes, les réponses partent aussitôt** (par délégation) : le
point de contact de l'entreprise lit, dans ses livres (`GET compta/questions`), celles que le cabinet
lui a **envoyées** et n'a **pas fermées**, dans la forme de la v10 (chaque envoi compte une réception :
la règle des deux envois vaut des deux côtés) ; qui ne lit pas les livres ne les voit pas. Elles ne
vont **jamais** dans le dossier de l'entreprise (le dossier v10 garde une liste vide). La réponse
enregistrée part au serveur (`POST …/repondre`) avant le reste du dossier, et elle seule : rien d'autre
de la question ne se change ici. **L'onglet Cabinet** de la Comptabilité ne fabrique plus de paquet :
il portait les questions, et disait à qui le dossier est confié (depuis la 1.390.459 : la dernière section de ce fichier).
Les textes (« À faire », les bulles, la fenêtre de réponse) disent l'envoi et la lecture en direct,
plus le paquet ; une pièce jointe à une réponse n'est pas encore en ligne, et la fenêtre ne la promet
plus.

**Les tests** : à la souris (`tests/web/questions-client.test.ts`) : quatre questions — deux envoyées,
une fermée, une jamais partie ; le client voit les deux premières seulement, et son cabinet ; il
répond à l'une depuis l'onglet Cabinet, à l'autre en face de l'achat qu'elle vise (le bandeau
disparaît) ; les deux réponses sont au serveur, et son dossier ne contient aucune question.

La visite guidée « Répondre aux questions de mon comptable » dit la même chose (plus de fichier à
importer, plus d'étape « elle part dans le paquet »).

**Reste connu** :
- Les autres visites et pages de l'entreprise qui parlent encore du paquet du mois (fabriquer,
  envoyer au comptable) sont à revoir avec la partie entreprise (hors des briques du Cabinet).

## Brique 45 : la clôture de l'exercice, sa réouverture, l'année d'après (fait le 29/09/2026)

Le Cabinet v10 clôturait un exercice après ses contrôles (qui nomment sans bloquer) : plus rien n'y
bougeait, et le rouvrir exigeait un motif, gardé avec la clôture qu'il défaisait. « Ouvrir N+1 » posait
les à-nouveaux dans l'année d'après, en brouillard, à refaire tant qu'ils n'étaient pas validés. Sur la
plateforme, le même onglet Exercice.

**C35. Clôturer, c'est fermer la période jusqu'au dernier jour** (par délégation, migration `0029`) :
les livres du serveur ont déjà leur période close (brique 35 : validée jusqu'à un jour, plus rien ne s'y
écrit, une pièce qui change s'écrit au premier jour ouvert). Clôturer l'exercice valide la période
jusqu'au 31 décembre et le marque clos (qui, quand). Deux différences avec la v10, dites **avant** la
question : l'exercice doit être **fini** (une période ne se valide qu'une fois passée), et **aucune
écriture ne doit rester au brouillard** jusque-là — la clôture ne valide rien en silence ; le contrôle
« Les pièces encore en brouillard » mène au brouillard. **Rouvrir** exige un motif (cinq caractères au
moins, comme la v10) : la période close revient où elle était **avant** la clôture (rien de validé :
plus de période close ; validée jusqu'au 30 septembre : le 30 septembre), et la réouverture se garde
(quand, qui, pourquoi, la clôture qu'elle défait) ; jamais si des jours d'après l'exercice sont déjà
validés (les rouvrir aussi n'est pas ce qu'on demande). Une écriture validée ne bouge pas pour autant :
elle se contre-passe. Qui : qui valide ; au cabinet, **l'associé** seulement (la v10 : « supervision »),
à la porte et dans la base.

**L'année d'après** : « Ouvrir N+1 » joue le geste de la v10 (`ouvrirExerciceSuivant`) sur le livre de
l'année d'après et écrit au serveur ce qu'il y change — les à-nouveaux au 1er janvier, au journal AN, en
**brouillard** (relus, puis validés), ceux qu'il remplace retirés ; l'exercice d'après s'ouvre s'il ne
l'est pas. « Refaire », « Ajuster » (les à-nouveaux complémentaires quand l'exercice a changé après leur
validation) et « Voir » suivent l'état que la v10 calcule.

**Un défaut de la plateforme, corrigé ici** : les onglets qui se relisent « quand le livre a bougé »
(Déclaration, Révision, Liasse, Exercice) guettaient la piste d'audit du livre, que le point de contact
laissait vide : valider un brouillard dans la Saisie laissait l'Exercice sur ses contrôles d'avant. Le
livre porte maintenant un geste par enregistrement fait depuis l'ouverture.

Sans objet en ligne : « Réunir le livre d'un autre poste » (un seul livre, au serveur) disparaît.

**Les tests** : par l'API et dans la base (`tests/compta/cloture-exercice.test.ts`) : la clôture refusée
sur un brouillard et sur un exercice qui court encore, faite (validée jusqu'au 31 décembre, au nom de
l'associé), refaite (« déjà clos »), plus rien ne s'y écrit ; la réouverture sans motif refusée, avec
motif gardée, la période revenue à rien, puis au 30 septembre validé avant ; refusée quand janvier
d'après est validé ; le collaborateur refusé à la porte et dans la base, l'entreprise sous mandat aussi.
À la souris (`tests/web/cabinet-cloture.test.ts`) : la clôture refusée avant la question sur un
brouillard, le brouillard validé dans la Saisie et l'Exercice relu sans recharger, la clôture, les
à-nouveaux de 2026 au 1er janvier au millime, la réouverture et son motif à l'écran.

**Reste connu** :
- « Le dossier pour le client » (le fichier de clôture signé, avec ses états en PDF) n'est pas encore en
  ligne : le client lit ses livres en direct ; ses états arrêtés viendront avec les documents du serveur.
- La porte, sous un mandat de comptabilité, écrivait « Peuvent le faire : » le propriétaire, que la base
  refuse ensuite : elle nomme le cabinet depuis la brique 58 (C48).
- Une ligne d'à-nouveau lettrée ne garde pas sa lettre (la saisie du serveur ne la prend pas) : elle se
  relettre dans l'année d'après.
- Prévoir l'extourne d'une écriture de décembre à l'ouverture (`prevoirExtourne`) : sans objet en ligne
  (relu le 30/09/2026) — l'extourne se pose directement au 1er janvier, dans le livre suivant (brique 38),
  et l'écran ne propose que ce geste.

## Brique 46 : l'équipe du cabinet (fait le 29/09/2026)

Le Cabinet v10 déclarait ses collaborateurs par leur **nom** — une identité déclarée sur un poste, sans
mot de passe (celui du cabinet ouvrait déjà toute la base) — et posait des droits dossier par dossier.
Sur la plateforme, le même panneau (Réglages → Mon cabinet → L'équipe) et la même fiche de dossier.

**C36. Chacun son compte ; on rejoint un cabinet par une invitation** (par délégation, migration
`0030`) : un **associé** invite une personne par son **adresse**, avec un rôle — associé
(« Supervision »), collaborateur (« Saisie et validation »), assistant de saisie (« Saisie »). Le lien
se transmet à la personne (SkanFact n'envoie pas encore de courriel : l'écran le montre, à copier) ;
elle l'ouvre, se connecte avec **cette adresse** — ou crée son compte avec elle — et rejoint le cabinet
(l'invitation de l'entreprise, 0003, étendue aux cabinets ; une fois, sept jours). Plus d'identité
déclarée par poste : « Je suis » disparaît, l'écran dit sous quel nom on est connecté. Un associé
change le rôle d'un membre ou le **retire** (il n'est pas effacé : son nom reste sur ce qu'il a fait ;
il n'ouvre plus le cabinet ni ses dossiers) ; **personne ne change son propre rôle ni ne se retire** —
un autre associé le fait, et le cabinet garde donc toujours un associé. Une invitation qui attend
s'annule. **Le rôle changé au cabinet vaut tout de suite sur les dossiers déjà confiés** (1.390.383, migration `0280`) : le
dossier qui portait l'ancien rôle prend le nouveau, un rôle qui baisse baisse partout, un rôle étroit posé exprès sur un
dossier y reste quand la personne monte ; la fenêtre le dit avant, avec le nombre de dossiers. **La paie se donne en plus du
rôle** (1.390.385, migration `0281`) : « Fait aussi la paie », une case par personne, décochée au départ, à l'invitation et
dans « Changer son rôle ». Elle ouvre les salaires des dossiers qu'on lui confie et dont le mandat comprend la paie ; elle
n'ouvre ni la validation ni un dossier de plus, ne bouge pas quand le rôle change, et tombe quand la personne part. La
supervision voit la paie sans elle. **Confier un dossier** : dans sa fiche (onglet Suivi), un rôle posé sur une personne le lui
confie (`confier_dossier`, brique 36) ; sans rôle posé, le dossier ne lui est pas ouvert — seuls les
associés voient tous les dossiers (la v10 : « son rôle général » s'appliquait partout). Chaque geste
se trace au nom du cabinet.

**L'entrée** (l'écran de connexion de la plateforme) garde le lien d'invitation le temps de se
connecter, l'accepte, et ouvre ce qu'il fait rejoindre ; refusée (une autre adresse, un lien qui ne vaut
plus), la raison se lit, et « Continuer » reprend le chemin habituel. Elle vaut aussi pour une
invitation dans une entreprise.

**Les tests** : par l'API et dans la base (`tests/cabinet/equipe.test.ts`) : l'invitation acceptée par
la bonne adresse seulement, une fois ; le dossier confié dans le portefeuille ; le membre retiré qui
n'ouvre plus rien ; la trace ; seul un associé invite, change ou retire (jusque dans la base) ; on ne
s'invite pas soi-même, ni deux fois ; on ne se rétrograde ni ne se retire ; une invitation annulée ne vaut
plus. À la souris (`tests/web/cabinet-equipe.test.ts`) : l'invitation écrite dans le panneau, son lien,
ouvert par la personne connectée — elle arrive dans le Cabinet ; le dossier confié depuis sa fiche ; son
rôle changé, puis retirée ; pas de menu sur sa propre ligne.

**Reste connu** :
- SkanFact n'envoie pas encore le courriel d'invitation : le lien se copie et se transmet à la main.
- La visite guidée « Travailler à plusieurs » : réécrite pour l'invitation et proposée en ligne depuis la
  brique 53.
- L'état du cabinet se lit à l'ouverture : un membre qui vient de rejoindre apparaît dans la fiche des
  dossiers après avoir rouvert la page (le panneau L'équipe, lui, se relit à chaque affichage).
- La trace de l'équipe : l'associé la lit dans le panneau depuis la brique 61 (C51).

**Un défaut de la brique 45, corrigé ici** : depuis que les onglets se relisent quand la piste du livre
s'allonge, un geste faisait relire l'écran **deux fois** (sa propre relecture, puis celle de la piste
allongée) ; un clic tombé pendant la seconde se perdait (vu sur la vérification en ligne : l'inventaire,
la déclaration, la révision). Une lecture retient désormais le livre qu'elle a lu, et ne se refait pas
pour lui ; un livre quitté pendant une lecture ne fait plus d'erreur. Les seize parcours du Cabinet
passent côte à côte.

## Brique 47 : la fiche et les réglages du cabinet (fait le 29/09/2026)

Le Cabinet v10 gardait sa fiche (nom, adresse, téléphone) et ses réglages (le jour des relances, les
jours de dépôt TVA et CNSS, la grille de saisie, le thème, les régimes et leurs échéances, les
échéances pointées) dans son fichier. Sur la plateforme, les mêmes écrans (Réglages → Mon cabinet,
Comptabilité, L'application ; la page Échéances ; l'assistant de bienvenue).

**C37. Le nom du cabinet est un geste d'associé ; le reste de sa fiche est un réglage du cabinet**
(par délégation, migration `0031`) : le nom signe les relances et se lit chez chaque client quand il
confie son dossier ; **seul un associé le change** (`socle.renommer_cabinet`, un à deux cents
caractères), et le changement se trace au nom du cabinet (avant, après). L'adresse, le téléphone et les
réglages de la v10 vivent dans les réglages du cabinet (`cabinet.reglages`, 0023, une révision : jamais
écrasés par un autre poste). **Ce qui part au serveur, compté** — ces champs, et rien d'autre (le
serveur refuse tout autre champ, et toute valeur hors de sa forme) :
`email` (une adresse, ou rien), `phone` (40 caractères), `relanceDay` (1 à 28), `deadlines` (`tvaDay`,
`cnssDay` : 1 à 31), `saisie` (le journal proposé, la date complète, la validation par lot, les cinq
touches, la date du réglage), `theme` (clair, sombre, comme le système), `depots` (les échéances
pointées, « tva-m@2026-05-28 »), `regimes` (cinquante au plus : leur nom, leur TVA, la CNSS, trente
échéances annuelles chacun), avec `formatCopie` (brique 41). Les règles de fusion sont celles de la
v10 : ce qui n'est pas fourni ne change pas ; la saisie se fusionne touche par touche ; les régimes et
les échéances pointées se remplacent (retirer, dépointer sont des gestes) ; puis la v10 normalise
(`migrate`), et c'est ce qui s'enregistre. Un réglage que le serveur ne garde pas se dit « pas encore en
ligne », et rien ne part. Le nom part **en dernier** : un collaborateur qui enregistre la fiche garde
ses réglages, et lit pourquoi le nom n'a pas changé.

**L'écran** dit sur le champ, avant d'envoyer, qu'un nom est vide ou qu'une adresse ne se lit pas (le
serveur le refuserait). La visite « Nommer mon cabinet » se montre de nouveau, sans parler du fichier
d'appairage (il n'y en a plus : le client confie son dossier par le code du cabinet).

**Les tests** : par l'API et dans la base (`tests/cabinet/fiche.test.ts`) : l'associé renomme, un
collaborateur et une personne hors du cabinet ne le peuvent pas, un nom vide est refusé, la trace ;
chaque réglage se garde et se relit, chaque forme fausse est refusée (adresse, jours, thème, échéance
pointée, régime, journal, champ inconnu). À la souris (`tests/web/cabinet-fiche.test.ts`) : le nom vide
et l'adresse illisible refusés sur leur champ, sans rien envoyer ; la fiche enregistrée, le nom en haut
de l'écran ; la grille de saisie ; le thème appliqué tout de suite et gardé ; tout relu après
rechargement ; la visite jouée jusqu'au bout.

**Un défaut de la brique 46, corrigé ici** : la liste de l'équipe se triait par nom selon la langue de
la base ; « associe » et « Nour » ne venaient pas dans le même ordre sur la machine de travail et sur
GitHub. Elle se trie désormais sans tenir compte des majuscules.

**Reste connu** :
- Le téléphone et l'adresse du cabinet ne partent encore nulle part d'eux-mêmes : SkanFact n'envoie pas
  de courriel (les relances s'écrivent dans la messagerie du comptable, comme dans la v10).

## Brique 48 : la page Production (fait le 29/09/2026)

Le Cabinet v10 rangeait à côté de chaque livre un **index** : pour chaque mois, combien d'écritures,
validées, au brouillard, qui y a fait le dernier geste et quand, et si le mois est révisé, déclaré
(`cabstore.js`, `productionDuLivre`). Le tableau de production le lisait sans ouvrir un seul livre ; les
Échéances aussi (les mois d'un dossier tenu au cabinet, les mois déclarés).

**C38. La production se compte au serveur, pour tout le portefeuille, en une fois** (par délégation ;
pas de migration) : `GET /cabinets/:c/production?depuis=` rend, pour les dossiers actifs du
portefeuille et depuis le premier jour d'un mois — par mois, les écritures **hors à-nouveaux** (une
balance d'ouverture n'est pas une saisie), validées et au brouillard, **qui** a fait le dernier geste
(celui qui a validé, sinon celui qui a saisi) et **quand** ; les déclarations (déposée ou non) ; les
révisions d'un **mois** (arrêtée ou non) ; les exercices ouverts. Quatre lectures groupées, la sécurité
par ligne dit qui lit (un autre cabinet n'en lit rien). Le point de contact en refait l'index de la v10
(`indexDesLivres`) : un mois qui a une écriture, une déclaration ou une révision existe, « révisé » et
« déclaré » y valent non tant que rien ne les pose ; chaque année a son exercice — ouvert au serveur,
sinon celui du calendrier —, et c'est lui qui donne ses mois à un dossier tenu. Le tableau est celui de
la v10 (`production`), au même calcul que le portefeuille.

**Le même index nourrit les Échéances** (le résumé `questionsEnAttente` de la v10) : un dossier tenu
au cabinet y entre avec ses mois à saisir, et un mois dont la déclaration est déposée y compte déposé.
Jusqu'ici, sur la plateforme, un dossier tenu n'y entrait pas, et les visites qui cherchent « un
dossier qui a son livre » n'en trouvaient qu'après en avoir ouvert un. Ce que le livre sait des
salariés (la CNSS des seuls employeurs) est lu depuis la brique 54 (C44).

**Les mots** : ceux du Cabinet sans paquets (C14). Un mois passé sans aucune écriture est
« manquant » (il était « pas encore reçu ») ; le détail d'une case dit « écrit » ou « manquant ». Le
tableau **se relit chaque fois qu'on entre sur la page** : la v10 le lisait une fois, et un mois saisi
dans la journée y restait « à saisir » jusqu'au lendemain (le défaut existe aussi dans la v10 en
entretien, où il n'est pas corrigé). La visite « Suivre la production du cabinet » se montre ; la bulle
« i » de la page et le résumé de la page dans « Me guider » disent les étapes sans « reçu » ni paquets.

**Les tests** : par l'API et dans la base (`tests/cabinet/production.test.ts`) : les mois comptés
(hors à-nouveaux, validées, brouillards, dernier geste et son auteur), la déclaration déposée ou
préparée, la révision arrêtée ou ouverte (celle de l'année ne compte pas pour un mois), l'exercice ;
rien d'avant la date, rien d'un autre cabinet, rien d'un dossier sans livre. À la souris
(`tests/web/cabinet-production.test.ts`) : chaque case dit son étape et son détail ; « à saisir » compte
les mois dus d'un dossier tenu, et se relit en revenant ; la page ne dit ni « paquet » ni « reçu » ; les
Échéances nomment le dossier tenu ; la ligne ouvre la comptabilité ; la visite se joue jusqu'au bout.

**Reste connu** :
- La CNSS des seuls employeurs : faite à la brique 54 (C44).

## Brique 49 : le fichier CNSS du trimestre (fait le 29/09/2026)

Le Cabinet v10 fabriquait, depuis l'onglet Paie d'un dossier, le fichier de télédéclaration des
salaires du trimestre (le format « CNSS 2012 » : un enregistrement de 122 caractères par salarié, douze
par page, un nom de fichier imposé), et l'enregistrait par une fenêtre « Enregistrer sous ».

**C39. Le fichier CNSS se fabrique dans le navigateur et se télécharge** (par délégation ; rien de
neuf au serveur) : le moteur de la v10 (`fichierCnssDuLivre`) sur le livre et la paie que le serveur
tient pour le dossier (salariés, bulletins de l'année, brique 43), avec le matricule employeur et le
code d'exploitation de la fiche du dossier (`cnssEmployeur`, `cnssCode`, déjà gardés au serveur depuis
la brique 36). Refusé, il nomme chaque case à corriger avec le geste qui la lève (la v10, inchangée).
Accepté, il se **télécharge** sous le nom que le format exige (`DS` + matricule + code + trimestre +
année) ; rien ne part au serveur. L'écran le dit : le fichier est dans les téléchargements, et il faut
lui garder exactement ce nom — le portail refuse un fichier renommé, et un navigateur ajoute « (1) » au
nom d'un fichier déjà téléchargé.

**Les tests** : à la souris (`tests/web/cabinet-cnss.test.ts`) : une salariée avec sa fiche CNSS
complète et son bulletin de mars ; sans matricule employeur, le fichier ne sort pas et la case est
nommée ; le matricule posé depuis ce refus (gardé au serveur) ; le fichier téléchargé sous son nom, en
ASCII, un enregistrement de 122 caractères, dont le salaire est l'assiette que le serveur déclare pour
le trimestre (deux chemins, un chiffre) ; le message qui dit de garder le nom. Le format lui-même : les tests du moteur de la v10
(`test/suites/cnss-fichier.js`) portés sur l'écran de la plateforme (`tests/v10/cnss-fichier.test.ts`) —
chaque champ à sa place (positions écrites depuis le document), douze lignes par page, le salaire en
millimes arrondi, aucun fichier tant qu'une ligne est fausse, le fichier tiré du livre.

**Deux parcours rendus sûrs sur GitHub** (plus lent que la machine de travail) : la visite « Nommer mon
cabinet » (brique 47) tapait le nom pendant que la page finissait de se dessiner, et la frappe se
perdait — le parcours retape le nom tant qu'il n'est pas resté dans la case, et vérifie que l'étape
n'est pas déclarée « déjà faite » ; le parcours de la banque (brique 40) lisait la fiche du dossier
juste après les réglages, alors qu'elle s'écrit en second — il l'attend.

**Reste connu** :
- Le format est celui que la v10 a écrit d'après le document de la CNSS : **À VÉRIFIER** sur le
  portail avec le comptable pilote, comme dans la v10.

## Brique 50 : les guides d'écritures et le journal retenu (fait le 29/09/2026)

Le Cabinet v10 gardait des **guides d'écritures** — une pièce type (un nom, un journal, des lignes :
un compte, un sens, et d'où vient le montant : fixe, un taux du montant tapé, le montant tapé lui-même,
ou le solde) que la grille de saisie propose : on tape le montant, le guide préremplit la pièce, rien ne
s'écrit tout seul. Il retenait aussi, par dossier, le **dernier journal** choisi dans la grille. En
ligne, le panneau des guides s'affichait, mais « Enregistrer » répondait « pas encore en ligne ».

**C40. Les guides sont un réglage du cabinet ; le journal retenu, un champ de la fiche du dossier**
(par délégation ; pas de migration). **Ce qui part au serveur, compté** : `guides` dans les réglages
du cabinet (`cabinet.reglages`, 0023) — deux cents guides au plus, chacun son identifiant, son nom, son
journal (majuscules et chiffres, cinq au plus) et de deux à quarante lignes (le compte, un libellé, le
sens débit ou crédit, le montant fixe en texte décimal au millime, le taux en texte décimal, « base »,
« solde ») : **jamais un nombre à virgule en base**, le point de contact écrit le montant et le taux en
texte et les rend en nombres à la v10. Le moteur de la v10 contrôle un guide avant qu'il parte
(`guideValide`), le serveur refait la forme. `dernierJournal` dans la fiche du dossier (cinq
caractères, majuscules). La fiche lue reste celle du serveur après chaque écriture : deux gestes de
suite s'écrivent chacun sur la bonne révision.

**La correspondance des comptes reste sans objet en ligne** (C4) : elle traduisait les comptes d'un
paquet importé ; le client et son cabinet tiennent maintenant les mêmes livres.

**Les tests** : par l'API (`tests/cabinet/guides.test.ts`) : un guide gardé et relu tel quel ; refusés,
un montant en nombre à virgule ou écrit « 850,500 », un taux négatif, un sens inconnu, un compte qui
n'est pas un numéro, un journal en minuscules, un nom vide, une seule ligne, un champ inconnu ; le
journal retenu gardé dans la fiche, un journal illisible refusé. À la souris
(`tests/web/cabinet-guides.test.ts`) : le guide créé dans son formulaire (le loyer, sa TVA à 19 %, le
fournisseur au solde), gardé au serveur et relu ; dans la grille, il préremplit la pièce depuis un
montant, et l'écriture enregistrée porte exactement les lignes de l'écran (deux chemins, un chiffre) ;
deux journaux choisis de suite, le second retenu et repris à la réouverture ; le guide modifié, puis
supprimé après confirmation.

## Brique 51 : les abonnements d'un dossier (fait le 29/09/2026)

Le Cabinet v10 gardait, pour un dossier, des **abonnements** : un guide d'écritures qui revient tous
les N mois depuis une date (le loyer du local, les honoraires), pour un montant. « Générer ce qui
manque » écrit une pièce **au brouillard** par mois dû — jamais validée d'office — et note les mois
faits : rejouer ne double rien.

**C41. Les abonnements vivent dans la fiche du dossier ; la génération écrit au serveur** (par
délégation ; pas de migration). **Ce qui part au serveur, compté** : `abonnements` dans la fiche du
dossier (`cabinet.fiche`, 0020) — cinquante au plus, chacun son identifiant, son nom, son guide, actif
ou suspendu, sa date de départ et de fin (des jours), son pas (un à douze mois), son **montant en texte
décimal au millime**, son préfixe de pièce, son libellé, et les mois déjà faits. La génération joue le
moteur de la v10 (`occurrencesAGenerer`, `ecritureDepuisGuide`) et écrit chaque pièce par la saisie du
serveur (au brouillard, le serveur refait ses contrôles) ; les mois faits se notent même si une pièce
plus loin est refusée. **Une génération à la fois** : un second clic attend la première et relit les
mois faits ; et une pièce déjà au livre sous le même numéro et à la même date ne se réécrit pas (un
autre poste l'a écrite). Sur la plateforme, un double-clic doublait chaque mois : vu par le parcours à
la souris, corrigé avant la publication.

**Un défaut de la v10, corrigé ici** : dans la saisie, les menus des lignes étaient branchés avant que
le panneau des abonnements soit dessiné ; le bouton « Actions » d'un abonnement n'ouvrait rien (ni
« Modifier », ni « Suspendre »). Le panneau branche ses lignes une fois dessiné. Le défaut reste dans la
v10 en entretien.

**Les tests** : par l'API (`tests/cabinet/guides.test.ts`) : un abonnement gardé et relu tel quel ;
refusés, un montant en nombre à virgule, écrit « 850,500 » ou négatif, un pas de treize mois, une date
illisible, un mois fait illisible, un champ inconnu. À la souris (`tests/web/cabinet-abonnements.test.ts`) :
l'abonnement créé (850,500 DT le 5 de chaque mois) ; un double-clic sur « Générer ce qui manque » : une
pièce au brouillard par mois dû, une seule fois, aux lignes du guide, les mois faits notés ; le bouton
s'en va, l'abonnement est « à jour » ; suspendu depuis son menu, il ne propose plus rien.

**Reste connu** :
- Deux postes qui génèrent au même instant sans préfixe de pièce peuvent écrire le même mois deux fois
  (avec un préfixe, la seconde pièce se reconnaît et ne s'écrit pas) : les brouillards se relisent avant
  d'être validés.

## Brique 52 : une liste de clients collée (fait le 29/09/2026)

Le Cabinet v10 laissait coller une liste de clients (depuis un tableur : un client par ligne, le nom,
et s'il y en a le matricule, l'adresse, le téléphone ; une ligne de titres décide des colonnes) ; un
aperçu montre ce qui entrera, et un client déjà là est ignoré et nommé. En ligne, « Ajouter ces
clients » répondait « pas encore en ligne » — dans les Dossiers comme dans l'assistant de bienvenue.

**C42. Une liste collée se contrôle en entier avant d'écrire** (par délégation ; rien de neuf au
serveur). La liste est lue par la v10 (`parseDossierLines`, les doublons écartés). Le matricule se contrôle
avec la règle du serveur (`serveur/matricule.ts`, depuis E4 : docs/facture-details.md) : séparateurs et minuscules
libres (« 1234567a.p.m.000 » se garde « 1234567A/P/M/000 »), la lettre-clé jamais I, O ni U ; **une seule ligne dont
le matricule est incomplet ou illisible arrête tout, et rien n'est ajouté** — le refus nomme le client et dit la forme
attendue (la v10 acceptait un matricule court, « 1234567A » ; le serveur demande la forme entière). Puis chaque client est créé comme
par « Nouveau client » (le dossier tenu au serveur, sa fiche : l'adresse, le téléphone). Un matricule déjà celui
d'une entreprise sur SkanFact ne se voit qu'au serveur : la ligne qui le porte arrête la liste, et le refus la nomme et
dit ce qui est déjà entré (« Le client d'avant est ajouté ; retire ou corrige cette ligne, puis ajoute la liste de
nouveau : les clients déjà dans ton portefeuille seront ignorés ») — E5, 06/10/2026 : la liste s'arrêtait au milieu
sans un mot de plus.

**Les tests** : à la souris (`tests/web/cabinet-liste.test.ts`) : une liste dont une ligne porte un
matricule court est refusée sur cette ligne, et le portefeuille ne bouge pas ; corrigée, ses deux clients
entrent (le matricule écrit avec des points, gardé avec des « / » ; l'adresse et le téléphone dans la
fiche), le client déjà là est ignoré et nommé. Puis (E5) : la case du nouveau dossier refuse la lettre-clé O avec
la phrase de la règle ; un matricule déjà pris, écrit autrement, se dit sur la case ; dans une liste, la ligne qui le
porte est nommée avec ce qui est entré, et la liste reprise sans elle ajoute le reste.

## Brique 53 : la visite « Travailler à plusieurs » (fait le 29/09/2026)

**C43. La visite de l'équipe suit le chemin en ligne** (par délégation). La v10 y faisait déclarer un
collaborateur par son nom, sur ce poste ; en ligne, on invite par l'adresse (brique 46). La visite
montre le panneau de l'équipe, fait cliquer « Inviter un collaborateur… », taper l'adresse, lire les
rôles, inviter, puis montre le lien à transmettre (SkanFact n'envoie pas encore de courriel) ; elle se
termine quand l'invitation attend dans la liste — la preuve est lue à l'écran, pas supposée. Elle se
montre de nouveau dans « Me guider » : plus aucune visite du Cabinet n'est cachée pour « pas encore en
ligne ».

**Les tests** : à la souris (`tests/web/cabinet-equipe.test.ts`, second parcours) : la visite trouvée
dans « Me guider » avec son nouveau résumé, jouée pas à pas, l'invitation créée au serveur à l'adresse
tapée, la fin « Ton invitation est prête ».

## Brique 54 : la CNSS des seuls employeurs (fait le 29/09/2026)

**C44. Un mois est « employeur » quand ses écritures touchent les salaires ou la CNSS** (par délégation).
La v10 lisait dans le paquet de chaque client s'il avait des salariés, mois par mois (`moisEmployeur`),
et la carte CNSS des Échéances ne réclamait le fichier qu'aux employeurs. Sur la plateforme, rien ne
le disait encore : chaque client déposant était compté par prudence, et la carte l'avouait. Désormais
la page de production du serveur (`GET /cabinets/:c/production`) rend aussi `employeurs` : pour chaque
dossier et chaque mois depuis la date demandée, s'il a une écriture (hors à-nouveaux) qui touche un
compte de salaires (640…) ou de CNSS (4531…) — les comptes de la paie de la v10. Un bulletin écrit
toujours son écriture de paie, donc un client payé par la Paie y est ; un client dont le cabinet saisit
les salaires à la main aussi. Une écriture contre-passée et son miroir ne comptent pas (une paie
annulée ne fait pas un employeur). Le point de contact range ce résultat dans l'index du livre
(`employeur`), comme la v10, et `questionsEnAttente` le rend : la carte CNSS du trimestre compte les
seuls employeurs, et sa phrase de prudence disparaît. Ce qui part au serveur ne change pas ; ce qui en
revient : un booléen par dossier et par mois, rien d'autre.

**Les tests** : par l'API et dans la base (`tests/cabinet/production.test.ts`) : un mois qui touche les
salaires, un mois qui touche la CNSS, un mois saisi sans eux ; une paie contre-passée et son miroir qui
ne comptent pas ; rien d'un autre cabinet. À la souris (`tests/web/cabinet-employeurs.test.ts`) : sur le
dernier trimestre fini, un client payé et un client saisi sans salaire ; la carte CNSS dit « sur 1
client », « 1 prêt », que les employeurs se lisent dans la Paie ou les comptes de rémunération, et ne
parle plus de prudence.

**Reste connu** :
- Un client qui paie ses salariés sur d'autres comptes que 640 et 4531 (un plan de comptes à lui) n'est
  pas vu employeur. **À VÉRIFIER** avec les comptables pilotes : faut-il lire aussi le 64 entier, ou un
  réglage par dossier ?

## Brique 55 : les taux de paie par contrat d'un dossier (fait le 29/09/2026)

**C45. Les taux par contrat vivent dans la fiche du dossier ; le bulletin les fige** (par délégation).
La v10 (10.15.0, H4) laissait le comptable régler, pour un client, les taux qui s'écartent du barème
général pour un type de contrat (un CIVP sans CNSS employeur, un contrat Karama sans IRPP) : « Taux par
contrat… » sur l'onglet Paie. Sur la plateforme, le geste était « pas encore en ligne », et chaque
bulletin du cabinet se calculait au barème général. Désormais :
- les taux se gardent dans la fiche du dossier (`paie.regimesContrat`), comme la v10 les gardait sur le
  dossier ; chaque taux en **texte décimal**, en pour cent, à **quatre décimales au plus** (celles du
  barème qu'un bulletin fige, et que le serveur relit) ; une case vide suit le barème ; le CDI le suit
  toujours ; l'exonération d'IRPP est un « oui » ou rien. Le serveur refuse toute autre forme ;
- le point de contact les normalise par le moteur de la v10 (`normaliserRegimes` : un régime qui ne
  change rien ne se garde pas), et un bulletin se calcule avec eux (`ajouterBulletin`) : il fige le
  barème de SON contrat, et le serveur le recalcule avec ce barème au millime (brique 43) ;
- un taux plus fin que quatre décimales se refuse **sur sa case**, avant l'enregistrement (adaptation
  `paie-regimes.txt`), plutôt qu'au premier bulletin du mois.

Ce qui part au serveur : la fiche, avec ce seul champ de plus (les taux par contrat). **À VÉRIFIER**
avec les comptables pilotes, comme dans la v10 : SkanFact ne connaît aucune exonération, le comptable
les règle.

**Les tests** : par l'API (`tests/cabinet/guides.test.ts`) : les taux gardés et relus tels quels ; un
nombre, une virgule, cinq décimales, plus de 100 %, un taux négatif, une exonération « non », un taux
inconnu, le CDI, un contrat inconnu, un champ de plus : refusés. À la souris
(`tests/web/cabinet-paie-regimes.test.ts`) : un taux trop fin refusé sur sa case, rien d'écrit ; les taux
du CIVP enregistrés dans la fiche, dits par le panneau ; un salarié en CIVP et son bulletin de mars, dont
le barème gardé au serveur est celui du CIVP (CNSS employeur 0, solidarité 0,5, sans IRPP ; la CNSS
salarié, celle du barème général).

**Depuis la 1.66.0 (19/10/2026, par délégation) : les taux propres du client.** La même fenêtre, renommée
« Taux de la paie… », règle d'abord les taux qui dépendent de l'entreprise : l'accident du travail, la TFP,
le FOPROLOS (`docs/paie.md`, « Les taux propres d'un dossier au Cabinet »). Ce qui part au serveur, compté :
la fiche, avec **trois champs de plus** dans `paie` (`accidentRate`, `tfpRate`, `foprolosRate`, chacun
facultatif, en texte décimal à quatre décimales au plus) ; rien d'autre (les taux de la CNSS et la
solidarité restent ceux du régime, et le serveur les refuse ici).

## Brique 56 : retirer un dossier du portefeuille (fait le 30/09/2026)

**C46. Retirer un dossier, c'est arrêter son mandat ; rien ne s'efface** (par délégation). Le Cabinet v10
effaçait un dossier « de ce poste », ses paquets compris, après une sauvegarde. Sur la plateforme, le
geste « Supprimer… » de la fiche d'un dossier était « pas encore en ligne ». Désormais le bouton dit
**« Retirer du portefeuille… »** et arrête le mandat du cabinet (0019, `arreter_mandat`), après une
confirmation tapée (« RETIRER ») :
- un client sur SkanFact garde tout : ses livres sont les siens ; le cabinet ne les voit plus, et le
  reprendre demande que le client lui propose de nouveau le mandat ;
- un dossier **tenu** par le cabinet (un client hors SkanFact) n'a personne d'autre que lui : arrêter son
  mandat rendrait ses livres introuvables pour tout le monde. S'il a la moindre écriture, la base le
  refuse (0032) et le refus dit d'archiver (la fiche, « Dossier archivé » : il sort des listes sans rien
  perdre) ; un dossier tenu sans écriture (créé par erreur) se retire. **À VÉRIFIER** : la durée légale
  de conservation d'une comptabilité (dix ans, à confirmer) — c'est elle qui interdit l'effacement.

Seul un associé retire un dossier (la règle de l'arrêt d'un mandat) ; la confirmation dit, selon le
dossier, ce qui arrivera.

**Les tests** : par l'API (`tests/cabinet/mandats.test.ts`) : le dossier tenu avec une écriture refusé
(le refus nomme le nombre d'écritures et dit d'archiver), ses livres toujours lisibles ; le dossier tenu
vide retiré du portefeuille ; un client sur SkanFact retiré, qui lit toujours ses écritures quand le
cabinet ne les lit plus. À la souris (`tests/web/cabinet-retirer.test.ts`) : le bouton et la confirmation
disent « Retirer » et la règle du dossier tenu ; le refus lu à l'écran, le dossier toujours au
portefeuille ; le dossier vide retiré, absent de la liste.

**Reste connu** :
- Un dossier tenu qui a des écritures ne se retire jamais : le jour où le client hors SkanFact repart
  avec sa comptabilité, il faudra l'exporter pour lui (l'export d'une entreprise existe, brique 9 ; son
  chemin depuis le Cabinet reste à écrire).

## Brique 57 : le nom et le matricule d'un dossier tenu (fait le 30/09/2026)

**C47. Le cabinet corrige le nom et le matricule d'un dossier qu'il tient ; jamais ceux d'un client sur
SkanFact** (par délégation). Jusqu'ici, la fiche d'un dossier refusait tout changement de nom ou de
matricule (« pas encore depuis la version en ligne »), et disait même, pour un dossier tenu qui avait
des mois, « Le matricule vient des paquets de ce client » — une phrase que rien ne tenait, la case figée.
Un cabinet qui avait créé un client sans son matricule ne pouvait plus le lui donner. Désormais :
- un dossier **tenu** par le cabinet : un associé corrige son nom et son matricule depuis la fiche
  (`socle.renommer_dossier_tenu`, 0033 ; `PUT /cabinets/:c/dossiers/:d`) ; le changement se trace chez
  le dossier (avant, après) ; un matricule vide retire le matricule ;
- un client **sur SkanFact** : son nom et son matricule sont les siens. La fiche ne les laisse pas écrire
  et dit pourquoi (« Ce client est sur SkanFact : son nom et son matricule sont ceux qu'il y a donnés,
  lui seul les change ») ; le serveur le refuse aussi ;
- un matricule mal écrit se refuse **sur sa case**, à la création comme dans la fiche, avec la règle du
  serveur (sept chiffres, une lettre autre que I, O ou U, puis code TVA, catégorie et établissement ; quelle
  que soit l'écriture : E4, et E5 le 06/10/2026, la case disait encore « sept chiffres, trois lettres, trois
  chiffres » et laissait passer la lettre-clé O) ;
- un matricule déjà porté par une autre entreprise sur SkanFact se refuse en le disant (« si c'est ton
  client, qu'il te propose le mandat avec le code de ton cabinet »), à la création comme ici, **sur sa
  case** (E5 : le refus nomme le champ, il ne se disait qu'en bas de l'écran) : la base le refusait
  jusque-là sans un mot.

**Les tests** : par l'API (`tests/cabinet/mandats.test.ts`) : un associé renomme et donne le matricule
(la trace, le nom de l'organisation), son propre matricule n'est pas « déjà pris », une forme fausse et
un nom vide refusés, un matricule vidé ; un matricule déjà pris refusé au renommage et à la création ; un
collaborateur refusé ; le client sur SkanFact refusé ; un autre cabinet, « pas au portefeuille ». À la
souris (`tests/web/cabinet-nom-dossier.test.ts`) : un dossier tenu qui a des mois, ni « paquet » ni case
figée ; un matricule mal écrit refusé sur sa case, rien d'écrit ; un matricule à points et en minuscules
gardé dans sa forme, avec le nouveau nom, lu dans l'en-tête ; un nouveau client au matricule faux refusé
sur sa case, rien de créé ; le client sur SkanFact, ses cases en lecture seule, la phrase qui dit
pourquoi, sa fiche (l'adresse) qui s'enregistre quand même.

**Reste connu** :
- Les cases en lecture seule d'un client sur SkanFact ont l'air des autres : la phrase sous la fiche le
  dit, rien ne les grise encore.

## Brique 58 : la porte nomme le cabinet sous un mandat de comptabilité (fait le 30/09/2026)

**C48. Un geste réservé au cabinet par le mandat se refuse en nommant le cabinet** (par délégation).
Avec un mandat de comptabilité, c'est le cabinet qui valide les écritures (03 § 2, C8 ; la base le
garde depuis 0019). Mais la porte, quand elle refusait la validation à une personne de l'entreprise
(un commercial, par exemple), écrivait « Peuvent le faire : » le propriétaire — que la base refusait
ensuite. Une phrase que rien ne tenait. Désormais un geste peut se déclarer **réservé au cabinet** sous
un mandat qui comprend une case (`auCabinet`, `serveur/porte/gestes.ts`) ; la validation l'est pour la
comptabilité. Sous un tel mandat **actif**, la porte refuse à une personne de l'entreprise en nommant
le cabinet : « Avec le mandat de comptabilité, c'est ton cabinet, <nom>, qui le fait » — sans liste de
personnes et sans bouton (le client ne lit que le nom de son cabinet, jamais son équipe). Un mandat
qui ne comprend pas la comptabilité (la paie seule), ou seulement proposé, laisse la validation à
l'entreprise, et le refus nomme ceux qui peuvent, comme avant. Le propriétaire lui-même reçoit
toujours le refus de la base (« c'est le cabinet qui valide »).

**Les tests** : par l'API (`tests/cabinet/mandats.test.ts`) : un commercial, sous un mandat de
comptabilité, refusé en nommant le cabinet, sans personne ni bouton ; sous un mandat de paie seule, et
sous un mandat seulement proposé, le refus nomme le propriétaire.

## Brique 59 : un exercice clos fige sa liasse (fait le 30/09/2026)

**C49. Les retraitements et le taux d'impôt d'une année close ne changent plus** (par délégation). La
clôture (brique 45, 0029) arrête les livres d'une année : plus une écriture n'y entre. Ses retraitements
fiscaux et son taux d'impôt (brique 41 ter, 0025) restaient pourtant modifiables : le résultat fiscal et
l'impôt d'une année close pouvaient changer sans réouverture, donc sans motif ni trace de réouverture.
Désormais la base les refuse (`compta.poser_annuel`, 0034) : « L'exercice 2025 est clos : sa liasse ne
change plus. Rouvre-le (onglet Exercice, avec un motif) pour changer un retraitement ou le taux. »
Rouvert, l'exercice rend sa liasse modifiable ; l'année d'après, ouverte, ne l'est jamais moins.

L'onglet Liasse le dit **avant** le geste (adaptation `liasse-close.txt`) : sur un exercice clos, ni case
de taux à enregistrer, ni retraitement à ajouter ou retirer, et la phrase qui dit comment rouvrir ; les
retraitements gardés se lisent toujours. Le modèle de rubriques, lui, est celui du cabinet pour tous ses
clients : il reste réglable.

**Un défaut corrigé au passage** : l'en-tête de la liasse disait toujours « Exercice 2025 **ouvert** »,
même clos (le point de contact répondait `clos: false`), quand l'onglet Exercice disait « clos ». Les
deux lisent désormais l'exercice du serveur.

**Les tests** : par l'API (`tests/compta/annuel.test.ts`) : la liasse posée, l'exercice clos, le taux
refusé avec la phrase, rien de changé ; l'année d'après toujours modifiable ; rouvert avec un motif, le
taux s'enregistre. À la souris (`tests/web/cabinet-liasse-close.test.ts`) : ouvert, le taux, l'ajout et
le retrait sont là et l'en-tête dit « ouvert » ; clos, plus rien à changer, les deux badges disent
« clos », la phrase se lit, le retraitement gardé aussi.

## Brique 60 : le cabinet ne lit du dossier v10 que ce que son mandat demande (fait le 30/09/2026)

**C50. La sécurité par ligne du dossier v10 suit le mandat** (par délégation ; le « À décider » de la
brique 43). Le dossier v10 (0011) porte tout ce que le SkanFact du client écrit : ses pièces, ses clients
et leurs coordonnées, les réglages de sa société (son IBAN compris), sa paie. La base l'ouvrait en entier
à qui voit l'entreprise — un membre du cabinet compris, par une requête directe, quand les routes ne le
lui ouvraient pas. Désormais (0035), qui ne voit l'entreprise **que par son cabinet** n'en lit — et n'en
écrit — que ce que le serveur y lit pour lui :
- le **plan** du client : ses comptes (`accounts`), ses auxiliaires et son plan (`_racine` :
  `chartAccounts`, `auxiliaires`), ses clients et ses fournisseurs (chaque écriture les contrôle), quel
  que soit le mandat ;
- la **paie** (`employees`, `payslips`, `advances`), si le mandat comprend la paie.

Les pièces, les réglages de la société, les documents ne lui sont plus visibles. Les personnes de
l'entreprise et ses clés de l'API voient tout, comme avant. Les sous-requêtes de la règle ne dépendent
pas de la ligne : la base les évalue une fois par requête, pas une fois par ligne.

**Les tests** : dans la base (`tests/cabinet/paie.test.ts`) : sous un mandat de comptabilité, l'associé
et le collaborateur ne lisent que le plan (ni la facture, ni la société, ni le salarié) ; une facture
ne se modifie ni ne s'ajoute ; sous un mandat qui comprend la paie, le salarié aussi ; le client lit
tout. Toute la suite du cabinet (la saisie, la paie, les déclarations…) passe avec la règle resserrée.

**Depuis la 1.67.0 (19/10/2026, par délégation ; 0148)** : sous un mandat qui comprend la paie, le cabinet **lit**
aussi les réglages de paie du client (`_racine` : `payrollSettings` ; ses taux, son barème), et rien d'autre de la
racine ; il ne les modifie ni ne les efface (la règle ne vaut que pour la lecture). Compté : un objet de plus, sous le
seul mandat de paie (`docs/paie.md`, « Le Cabinet lit les réglages de paie du client »).

**Depuis la 1.69.0 (20/10/2026, par délégation ; 0149)** : sous un mandat qui comprend la paie, le cabinet **tient** aussi
le pointage du client (`timesheets` : il le lit et l'écrit, comme ses salariés et ses bulletins) et **lit** ses congés
(`leaves`), sans les écrire. Compté : deux collections de plus, sous le seul mandat de paie (`docs/paie.md`, « Le pointage
au Cabinet »).

**Depuis la 1.70.0 (20/10/2026, par délégation ; 0150)** : le cabinet qui **tient** un dossier (`tenue_par`) en écrit
aussi les congés (`leaves` : les saisir, les corriger, les retirer), sous le mandat de paie, et lui seul
(`socle.mes_dossiers_tenus_au_perimetre`). Ceux d'un client sur SkanFact restent lus sans être écrits. Compté : rien de
plus ne se lit ; une écriture de plus, sur un dossier qui n'a personne d'autre pour la faire (`docs/paie.md`, « Les congés
au Cabinet »).

**Depuis la 1.71.0 (20/10/2026, par délégation ; 0151)** : de même pour les avances sur salaire (`advances`). Depuis la
brique 60, la règle de 0035 laissait le cabinet sous un mandat de paie les **écrire** chez tout client ; elle est réécrite
sans elles : il lit celles d'un client sur SkanFact (un bulletin nouveau en retient l'échéance), et n'écrit que celles
d'un dossier qu'il tient. Compté : rien de plus ne se lit ; une écriture de moins chez les clients (`docs/paie.md`, « Les
avances au Cabinet »).

## Brique 61 : ce qui a changé dans l'équipe (fait le 30/09/2026)

**C51. L'associé lit la trace de son équipe, en phrases** (par délégation). Chaque geste sur l'équipe
(inviter, annuler une invitation, rejoindre, changer un rôle, retirer) et le nom du cabinet se tracent au
serveur depuis les briques 46 et 47, au nom du cabinet ; mais une trace sans entreprise ne se lisait que
par qui l'avait écrite (0003). Désormais un **associé** la lit (`socle.trace_de_l_equipe`, 0036 ;
`GET /cabinets/:c/equipe/trace`) : les cinquante derniers gestes, du plus récent au plus ancien, avec le
nom de qui les a faits et de la personne visée. Personne d'autre (un collaborateur, un autre cabinet :
refusé). Le panneau « L'équipe » (Réglages → Mon cabinet) les montre sous la liste, en phrases (le point
de contact les écrit : « Leila a changé le rôle de Amine : Saisie → Saisie et validation. ») ; un
collaborateur ne voit pas la liste. Un index (`audit_objet`) garde la lecture rapide quand la trace
grandit.

**Les tests** : par l'API (`tests/cabinet/equipe.test.ts`) : sept gestes (deux invitations, une annulée,
une acceptée, un rôle changé, le cabinet renommé, un retrait) relus dans l'ordre, avec qui et à qui, et
ce qui a changé ; le collaborateur et l'associé d'un autre cabinet refusés. À la souris
(`tests/web/cabinet-equipe-trace.test.ts`) : les quatre phrases de l'associé, dans l'ordre ; pas de liste
pour le collaborateur.

## Brique 62 : la reprise d'un livre du Cabinet v10, l'essai à blanc (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

C'est le premier pas de la **reprise du Cabinet v10** (cadrage `08` § 2.4) : ce qui permettra aux
comptables pilotes de passer sur la plateforme avec leurs vrais dossiers (jalon J3). Le Cabinet v10
écrit un fichier par dossier et par exercice (`livre-AAAA.json`, chiffré avec le mot de passe du
cabinet) ; le bouton « Passer à la plateforme » de la v10, qui l'enverra déchiffré, viendra à la fin
du développement (`08` § 2.1). La plateforme apprend dès maintenant à le **lire**.

**C52. L'essai à blanc lit, contrôle et compte ; il ne crée rien** (par délégation).
`POST /cabinets/:c/reprise/livre/essai` (un associé ; le corps peut peser 32 Mo : une route peut
désormais déclarer sa taille, `limiteCorps`) lit le livre (`serveur/reprise/livre-v10.ts`) et rend son
rapport : l'exercice, les écritures (validées, au brouillard, à-nouveaux), chaque journal (combien, le
dernier numéro), la **balance des écritures validées** et ses totaux, et ce que le livre porte autour
(lignes lettrées, relevés, immobilisations, déclarations, inventaires, révisions, questions, salariés,
bulletins) — compté, repris dans les briques suivantes. Chaque montant se relit **au millime exact** :
un nombre à plus de trois décimales ne se lit pas, il n'est jamais arrondi. Ce qui ne se reprendrait
pas tel quel est **nommé, écriture par écriture** : un montant illisible, une date illisible ou hors de
l'exercice, un journal que la plateforme ne connaît pas (elle a VT, AC, BQ, CA, OD, PAIE, AN), moins
de deux lignes, un compte qui ne s'écrit pas en chiffres, une écriture déséquilibrée, une validée sans
numéro ou au numéro déjà pris. Un fichier qui n'est pas un livre se refuse en le disant.

**La règle de numérotation de la reprise (décidée ici, appliquée à la brique suivante)** : la v10
numérote ses écritures validées sur **une seule suite par livre** ; la plateforme, **par journal et par
année** (`VT-2025-000014`, brique 35). Une écriture reprise garde **son numéro de la v10** dans la forme
de la plateforme (`<journal>-<année>-<numéro v10 sur six chiffres>`) : un numéro déjà imprimé, déposé
ou cité ne change jamais. Chaque journal continue ensuite au plus grand numéro repris plus un. Les
trous que cela laisse dans un journal sont ceux de la suite unique de la v10 : le rapport de reprise
les dit, ils ne se comblent pas. **À VÉRIFIER** avec les comptables pilotes.

**Les tests** (`tests/cabinet/reprise-livre.test.ts`) : un livre de 2025 fabriqué **par le moteur de la
v10** (à-nouveaux, facture et encaissement validés au millime, un achat au brouillard, une ligne
lettrée, un relevé, deux questions) : tout compté, **la balance égale à celle que la v10 calcule sur le
même livre**, rien de créé ; le même livre abîmé (un journal inconnu, un millime de déséquilibre, une
date hors de l'exercice, un numéro en double, un montant à quatre décimales) : chaque défaut nommé à
son écriture ; un fichier qui n'est pas un livre, refusé ; un collaborateur, refusé ; un livre de
8 000 écritures (plus de 2 Mo) lu en une fois.

**Reste à faire (la suite de la reprise)** : créer les écritures dans un dossier tenu (avec la règle de
numérotation ci-dessus, la période validée, la chaîne qui commence à la reprise) ; puis les lettrages,
les relevés, les immobilisations, la révision et les questions, la paie ; l'écran du Cabinet qui envoie
le fichier et montre le rapport ; enfin le fichier entier du cabinet (ses dossiers, ses réglages).

## Brique 63 : la reprise d'un livre du Cabinet v10 dans un dossier tenu (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C53. Le livre s'écrit une fois, avec ses numéros, et sa balance est relue** (par délégation).
`POST /cabinets/:c/reprise/livre` (un associé ; `{ dossier, livre }`) relit le livre comme l'essai à
blanc : **une seule anomalie, et rien ne s'écrit** (le rapport les nomme). Sinon la base l'écrit
(`compta.reprendre_livre_v10`, 0037), qui refait chaque contrôle de la saisie, écriture par écriture :
- **seulement dans un dossier tenu** par le cabinet de la personne (un client sur SkanFact passera avec
  son propre fichier, `08` § 2.4), et **dans un exercice sans aucune écriture** : une reprise ne se
  mélange jamais à un livre commencé, et ne se rejoue pas ; ni dans une période close, ni dans un
  exercice clos ;
- chaque écriture validée dans la v10 garde **son numéro** (`<journal>-<année>-<numéro v10>`, C52) ;
  la **chaîne des livres** les scelle dans l'ordre de leurs numéros ; chaque journal **continue** au plus
  grand numéro repris ;
- la période se **valide** jusqu'au dernier jour où tout est validé : la veille du premier brouillard,
  jamais après la dernière validée ; le brouillard de la v10 reste au brouillard ;
- la trace (`compta.reprise.livre_v10`) porte **l'empreinte** (SHA-256) du fichier envoyé : la chaîne
  commence à la reprise, et l'on sait d'où elle vient (`08` § 2.2).

Écrit, le livre est **relu dans la base** : sa balance des validées doit être celle du livre de la v10,
au millime ; un écart défait tout (deux chemins, un chiffre). Qui a validé : la personne qui reprend,
à l'instant de la reprise (le nom inscrit dans la v10 reste dans le fichier dont l'empreinte est gardée).

**Les tests** (`tests/cabinet/reprise-livre.test.ts`) : le livre de 2025 de la v10, plus une validée
après le brouillard de mai : quatre validées avec leurs numéros (AN-2025-000001, VT-2025-000002,
BQ-2025-000003, OD-2025-000004), le brouillard au brouillard, la chaîne dans l'ordre des numéros, la
période validée jusqu'au 19 mai (la veille du brouillard) ; la trace et son empreinte ; une facture
saisie ensuite prend VT-2025-000003 ; une seconde reprise du même exercice, refusée. Un livre à une
anomalie : refusé, rien d'écrit ; un client sur SkanFact : refusé ; un collaborateur : refusé.

**Reste à faire** : les lettrages, relevés, immobilisations, révisions, questions et la paie du livre ;
un livre dont le dossier n'existe pas encore (le créer depuis le fichier du cabinet) ; l'écran du
Cabinet qui envoie le fichier et montre le rapport ; le bouton « Passer à la plateforme » de la v10.

## Brique 64 : l'écran de reprise d'un livre v10 (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C54. Le comptable reprend son livre de la v10 depuis le dossier, et lit le rapport avant que rien ne
s'écrive** (par délégation). Sur un dossier **tenu** qui n'a pas encore de livre, à côté de « Commencer
le livre », un bouton : **« Reprendre son livre de SkanFact Cabinet v10… »** (adaptation
`reprise-v10.txt`). Il ouvre la fenêtre du navigateur ; le fichier `livre-AAAA.json` choisi est lu par
le serveur **sans rien créer** (brique 62) et l'écran montre le rapport : l'exercice, les écritures
validées (« elles gardent leur numéro de la v10 »), celles au brouillard, le total des validées, ce qui
n'est pas encore repris (lettrages, relevés…). S'il reste une anomalie, elle est **nommée** (pièce,
date, raison), il n'y a **pas de bouton pour écrire**, et la phrase dit de la corriger dans la v10 puis
de choisir de nouveau le fichier. Sinon, **« Reprendre ces écritures »** les écrit (brique 63) et
l'écran s'ouvre sur le livre repris, à l'onglet Saisie (où attend le brouillard). Le point de contact
garde le fichier lu entre l'essai et l'écriture : c'est le même qui est essayé puis écrit
(`essaiRepriseV10`, `repriseV10`).

**Aujourd'hui**, le fichier du livre de la v10 est chiffré sur le poste du cabinet : le bouton « Passer
à la plateforme » de la v10, qui le sortira déchiffré, viendra à la fin du développement (`08` § 2.1).
Le geste de la plateforme, lui, est prêt et prouvé.

**Les tests** : à la souris (`tests/web/cabinet-reprise-v10.test.ts`) : un livre de 2025 fabriqué par
le moteur de la v10, choisi dans la fenêtre du navigateur ; abîmé (un journal inconnu) : l'anomalie
nommée à sa pièce, aucun bouton pour écrire, rien d'écrit ; le bon : le rapport (3 validées, 1 au
brouillard), puis les écritures reprises avec leurs numéros (AN-2025-000001, VT-2025-000002,
BQ-2025-000003), le message « Livre de 2025 repris : 3 écritures validées, 1 au brouillard. », et le
livre de 2025 ouvert, son brouillard à l'écran.

## Brique 65 : les lettrages repris avec le livre v10 (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C55. Un livre repris garde ses lettres : une facture payée dans la v10 reste payée** (par
délégation). Sans elles, chaque facture réglée du livre se serait relue impayée sur la plateforme, et
le comptable aurait tout relettré à la main. La reprise (0038, qui redéfinit
`compta.reprendre_livre_v10`) pose chaque lettre du livre avec ses lignes, après les contrôles du
lettrage à la main (0021) : **un seul compte**, **au moins deux écritures**, **toutes validées**, **une
somme nulle**, une lettre de une à cinq lettres de A à Z. L'essai à blanc les fait le premier et
**nomme** la lettre qui ne passerait pas, à la première écriture qui la porte (« La lettre B relie
plusieurs comptes (101, 707)… », « La lettre C touche une écriture au brouillard… », « … il reste
13691.126 ») ; la base les refait, lettre par lettre, et refuse le livre entier si une seule manque
(un livre envoyé sans l'essai ne pose jamais un lettrage faux). La v10 laissait lettrer un brouillard :
un tel livre ne se reprend pas tant que le brouillard n'est pas validé, ou la lettre retirée, dans la
v10.

**La lettre garde son nom quand elle est libre dans le dossier.** Chaque livre de la v10 recommence
ses lettres à A ; sur la plateforme, une lettre est unique dans l'entreprise, toutes années
confondues. Une lettre déjà prise (une autre année reprise avant) prend **la suivante libre**, sans
jamais prendre celle d'un autre lettrage du même livre, et **le résultat le dit** : l'écran ouvre « Des
lettres ont changé : A s'appelle maintenant B », pour qu'un papier qui cite l'ancienne se retrouve.
Un lettrage posé ensuite à la main continue à la lettre libre suivante. Le rapport de l'essai compte
les lettrages (« Lettrages — ils se reprennent avec leur lettre ») ; le message final aussi ; la trace
de la reprise les compte.

**Les tests** : `tests/cabinet/reprise-livre.test.ts` : le livre de 2025 lettré **par le geste de la
v10** (`lettrer`) : la facture et son encaissement lettrés A sur le 411 dans la base ; les cinq défauts
nommés à l'essai ; 2026 reprise ensuite (A prise → C, B du même livre gardée), puis un lettrage à la
main qui prend D ; la base qui refuse chacun des cinq défauts envoyés sans l'essai, chaque cas ne
manquant qu'à une règle. À la souris (`tests/web/cabinet-reprise-v10.test.ts`) : la ligne des
lettrages dans le rapport, le message final, et 2026 reprise sur le même dossier : « A s'appelle
maintenant B ».

**Reste à faire (la reprise)** : les relevés, les immobilisations, la révision et les questions, la
paie du livre ; un livre dont le dossier n'existe pas encore (le créer depuis le fichier du cabinet) ;
le bouton « Passer à la plateforme » de la v10.

## Brique 66 : les relevés et leurs rapprochements repris avec le livre v10 (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C56. Un livre repris garde ses relevés bancaires et ce que le comptable y avait rapproché** (par
délégation). Sans eux, le travail de banque de toute l'année était à refaire : réimporter chaque
relevé, repointer chaque ligne. Le lecteur du livre lit maintenant ses relevés : le compte, la banque,
le fichier et son empreinte, les deux soldes, chaque ligne au sens de la banque (au millime exact), et
pour chacune ce qui lui répond dans le livre — l'écriture de la v10 et **la place de sa ligne** — ou le
jugement de l'automatique quand il n'avait pas tranché (« probable », « à confirmer »).

L'essai à blanc **nomme** ce qui ne passerait pas, au relevé (son fichier) : un solde ou une ligne
illisible au millime, un relevé sans compte, sans ligne, deux fois le même fichier dans le livre, qui
**ne se boucle pas** (solde de départ + mouvements ≠ solde annoncé), une ligne rapprochée d'une ligne
d'écriture absente du livre ou qui ne touche pas le compte du relevé, ou d'une ligne d'écriture qui
répond déjà d'une autre ligne. À l'écriture, chaque relevé passe par **les gestes de la banque**
(`compta.importer_releve`, `compta.rapprocher`, 0023), dans la même transaction que les écritures :
ils refont leurs contrôles. Pour relier un rapprochement, la reprise rend désormais l'identifiant de
chaque écriture écrite, dans l'ordre du livre (0039), et la place de la ligne dans la v10 (lignes vides
comprises) est ramenée à celle de la ligne écrite. Le rapprochement garde son niveau (« certain »…) et
qui l'a posé (l'automatique ou la main).

**Un relevé sans empreinte** (saisi sans fichier) prend celle de son contenu : le même ne s'importera
pas deux fois. **Le même fichier repris avec deux années** (un relevé à cheval sur deux exercices, importé
dans les deux livres de la v10) : la seconde reprise est refusée par la banque, en le disant (« Ce
fichier a déjà été importé le … ») ; rien n'est écrit. **À VÉRIFIER** avec les pilotes : combien de
relevés sont à cheval sur deux années.

L'écran du rapport compte les relevés et leurs lignes rapprochées ; le message final aussi. Le cadre
des anomalies ne dit plus « écritures » (une anomalie peut venir d'une lettre ou d'un relevé) :
« Un point empêche la reprise ». La phrase du serveur de même.

**Les tests** : `tests/cabinet/reprise-livre.test.ts` : le relevé d'avril importé puis rapproché **par
la v10** (`ajouterReleve`, `rapprocherAuto`) ; repris, relu par la banque de la plateforme : ses soldes,
le virement rapproché de la ligne du 532 de l'encaissement (« certain », par l'automatique) malgré une
ligne vide devant elle dans la v10, les frais « à confirmer » ; les neuf défauts nommés à l'essai ; un
relevé sans empreinte ; le même fichier dans deux années. À la souris : la ligne des relevés au
rapport, puis l'onglet Banque du dossier, où le virement est « Rapproché · auto » en face de
« BQ VIR-88 » et les frais « Sans réponse ».

**Reste à faire (la reprise)** : les immobilisations, la révision et les questions, la paie du livre ;
un livre dont le dossier n'existe pas encore ; le bouton « Passer à la plateforme » de la v10.

## Brique 67 : les immobilisations reprises avec le livre v10 (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C57. Un livre repris garde ses biens : une fiche par bien pour toute la vie du dossier, ses dotations
déjà passées reliées** (par délégation). La v10 tenait les biens dans le livre de chaque exercice (un bien
« reporté » d'une année à l'autre par « Ouvrir N+1 ») ; la plateforme garde **une fiche par bien** pour
toute la vie de l'entreprise (C28). La reprise les rapproche :
- chaque bien du livre est lu comme la fiche de la plateforme (libellé, comptes en chiffres, date de mise
  en service, montants au millime, durée au centième d'année, taux dégressif à quatre décimales) ; ce qui
  ne se lit pas est **nommé à l'essai**, au bien ;
- **déjà dans le dossier** (une autre année reprise avant : même libellé, même compte, même mise en
  service, même valeur), il n'est **pas recréé** ; si son plan d'amortissement diffère, la reprise
  **s'arrête en le disant** (une dotation déjà écrite serait fausse d'un côté ou de l'autre) ; sinon sa
  fiche se pose par le geste ordinaire, qui refait ses contrôles (0040, `compta.reprendre_immobilisation_v10`) ;
- l'écriture **de l'exercice** qui porte sa dotation ou sa sortie (le plan de la v10 la retient) lui est
  **reliée** : elle ne se repasse pas (« … est déjà passée : la repasser la compterait deux fois »). Elle
  doit être dans le livre, et être l'une ou l'autre (une ligne au débit du compte de dotation, ou au
  crédit du compte du bien), sinon l'essai la nomme. Une écriture d'une autre année (celle d'un bien
  reporté) reste dans son livre ;
- un bien **né d'une facture** (« à créer » dans la v10) garde son origine, reliée à l'écriture reprise :
  la facture ne se propose plus comme une acquisition à créer.

**Un défaut corrigé au passage.** Sur la plateforme, un bien mis en service avant l'exercice n'était pas
dit « reporté » à l'écran de la v10 : ses à-nouveaux se proposaient comme une acquisition « à créer »
(le défaut C-10 de la v10, revenu par le point de contact). Le point de contact le dit maintenant
d'après sa date : « repris de 2024 ».

Le rapport de l'essai compte les biens et les écritures de l'année reliées.

**Les tests** : `tests/cabinet/reprise-immobilisations.test.ts` : un four acheté en 2025 (sa fiche née
de sa facture, derrière une ligne vide de la v10) et un pétrin reporté de 2023, posés et amortis **par la
v10** ; repris : deux fiches, leurs dotations reliées, l'origine du four sur la facture reprise, une
dotation qui ne se repasse pas ; 2026 repris ensuite : les deux biens retrouvés, leur dotation de 2026
reliée, celle de 2025 (citée par le plan) laissée à son livre ; un plan différent, refusé ; les huit
défauts nommés à l'essai ; la base qui refuse une écriture saisie, un genre inconnu, une dotation
reliée deux fois, un client sur SkanFact. À la souris : l'onglet Immobilisations du dossier repris
(« Pétrin — repris de 2024 — écrite », « Four à sole — écrite », rien « à créer »).

**Reste à faire (la reprise)** : la révision et les questions, la paie du livre ; un livre dont le
dossier n'existe pas encore ; le bouton « Passer à la plateforme » de la v10.

## Brique 68 : la révision et les questions au client reprises avec le livre v10 (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C58. Un livre repris garde le dossier de travail du cabinet et ses questions au client, dans leur
état** (par délégation). La v10 rangeait dans le livre la révision de chaque période (les comptes
signés, les notes de revue, le questionnaire, la révision arrêtée) et les questions posées au client,
envoyées dans ses paquets, parfois répondues ou fermées. Les perdre, c'était refaire la révision de
l'année et reposer au client des questions auxquelles il avait déjà répondu.
- **La révision** de chaque période (l'exercice ou l'un de ses mois) est relue dans la forme exacte que
  la plateforme garde (le schéma de la route, désormais partagé : `serveur/cabinet/revision.ts`) et
  posée par le geste ordinaire (`cabinet.poser_revision`, qui vérifie qui révise). Une période hors de
  l'exercice, deux fois la même, ou un contenu qui n'entre pas (un champ trop long, un texte vide) est
  **nommé à l'essai**, avec le champ en cause.
- **Les questions** se reprennent **dans leur état** : ouvertes, envoyées (chaque envoi, son instant),
  répondues (la réponse du client et son instant), closes ; en face de la pièce où elles sont nées,
  reliée à l'écriture reprise. La base (0041, `compta.reprendre_questions_v10`) les écrit sous le cabinet
  qui tient le dossier, et refuse une pièce qui n'est pas une écriture reprise de ce dossier. L'essai
  nomme une question hors de l'exercice, sans texte, au compte ou au montant illisible, à l'état
  inconnu, dite répondue sans réponse ou envoyée sans envoi (les règles de la table, 0028). La réponse
  reste sans auteur sur la plateforme : le client l'avait écrite dans la v10.

Le rapport de l'essai compte les révisions (arrêtées) et les questions (en attente).

**Les tests** : `tests/cabinet/reprise-livre.test.ts` : deux questions posées, envoyées et l'une
répondue, un compte signé, une note de revue et la révision arrêtée, **par les gestes de la v10** ;
reprises : les questions dans leur état, leurs dates et la facture en face, la révision telle quelle ;
les dix défauts nommés à l'essai ; la base qui refuse une question en face d'une écriture saisie, et
chez un client sur SkanFact. À la souris : les deux lignes du rapport.

**Reste à faire (la reprise)** : la paie du livre (salariés, bulletins) ; les déclarations et
l'inventaire ; un livre dont le dossier n'existe pas encore ; le bouton « Passer à la plateforme » de la
v10.

## Brique 69 : les déclarations et l'inventaire repris avec le livre v10 (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C59. Un livre repris garde ses déclarations préparées et son inventaire, reliés à leur écriture**
(par délégation). La v10 rangeait dans le livre la déclaration de chaque mois (ses cases, ses deux
pense-bêtes « déposée » et « payée », l'écriture du mois) et l'inventaire de stock de l'exercice (ses
lignes, l'écriture de variation). Sans eux, le comptable aurait vu des mois « à déclarer » déjà déposés
et payés, et le bouton de la variation de stock l'aurait invité à la passer une seconde fois.
- **Chaque déclaration** se pose par le geste ordinaire (`compta.poser_declaration`, qui vérifie qui
  peut déclarer et refait ses contrôles), puis garde le jour où elle a été préparée, son dépôt (le
  jour, la référence), son paiement, et l'écriture du mois reprise (0042,
  `compta.reprendre_declaration_v10`).
- **L'inventaire** se pose par `compta.poser_inventaire` (quantité en millièmes, coût au millime), puis
  garde son écriture de variation reprise (`compta.reprendre_inventaire_v10`) : elle ne se repasse pas
  (« la variation de stock de cet exercice est déjà passée »).
- L'écriture liée doit être une écriture **reprise** de ce dossier ; seulement dans un dossier que le
  cabinet de la personne tient.
- L'essai **nomme** une déclaration hors de l'exercice, deux fois le même mois, une case inconnue ou
  illisible, un jour de dépôt ou de paiement illisible, un paiement sans dépôt, une écriture absente du
  livre ; un second inventaire, un inventaire daté hors de l'exercice, un compte de stock illisible, une
  ligne sans désignation ou à la quantité ou au coût illisible ou négatif, une variation absente du
  livre. (Un inventaire sans ligne, la base le refuse en le disant.)

Le rapport de l'essai compte les déclarations (déposées) et les lignes de l'inventaire.

**Les tests** : `tests/cabinet/reprise-declarations.test.ts` : la déclaration de mars préparée par
la v10 (`declarationMensuelle`), son écriture passée, déposée le 15 avril et payée le 20 ; l'inventaire
du 31 décembre (632,515) et sa variation (132,515), **par la v10** ; repris : les cases au millime, le
dépôt, le paiement, le jour de préparation, les deux écritures reliées, la variation qui ne se repasse
pas ; les treize défauts nommés à l'essai ; la base qui refuse une écriture saisie et un client sur
SkanFact. À la souris : les deux lignes du rapport.

**Reste à faire (la reprise)** : la paie du livre (salariés, bulletins) ; un livre dont le dossier
n'existe pas encore ; le bouton « Passer à la plateforme » de la v10.

## Brique 70 : le portefeuille du Cabinet v10 repris (fait le 30/09/2026)

> **Retirée le 20/10/2026 (1.76.0, décision de Skander : « la v10 n'est installée chez personne… supprime même la fonction »).** Ses routes, ses lecteurs et ses fonctions en base (migration 0152) sont partis ; ce qu'une reprise a déjà écrit reste tel quel. La reprise d'un FEC (C61) reste. Ce qui suit est l'histoire.

**C60. Le comptable reprend son portefeuille de la v10 en une fois : ses dossiers tenus, leur fiche**
(par délégation). Avant, chaque dossier se recréait à la main avant d'y reprendre son livre ; avec
soixante clients, c'était une matinée. Sur la page Dossiers (vide ou non), **« Reprendre mon portefeuille
de SkanFact Cabinet v10… »** ouvre la fenêtre du navigateur sur le fichier du cabinet.

**Ce qui part du poste, compté et décidé.** Le fichier du cabinet de la v10 porte, avec ses dossiers,
**la clé privée du cabinet**, les clés épinglées de ses clients et leurs licences : il ne part jamais tel
quel. Le point de contact le lit sur le poste, le relit comme la v10 (`migrate`), et n'envoie de chaque
dossier que cette liste : l'identifiant de la v10, le nom, le matricule, tenu ou client sur SkanFact,
exemple ou non, archivé ou non, l'adresse, le téléphone, le contact, la note, le premier mois suivi, le
régime, la périodicité de TVA, les honoraires, le matricule CNSS de l'employeur et son code, les
relances, les abonnements. La route n'accepte **que** cette liste (un champ de plus : refusé), ni rien
à côté des dossiers.

**Ce qui se crée.** Chaque dossier **tenu** (créé à la main dans la v10) se crée par le geste ordinaire
(`socle.creer_dossier_tenu`, qui refait ses contrôles, dont le matricule libre), avec sa fiche (les
honoraires au millime, les abonnements, les relances). Ce qui ne se crée pas, et se dit : les **clients
sur SkanFact** (ils rejoignent le cabinet par leur mandat, avec son code), les **dossiers d'exemple**,
et ceux **déjà au portefeuille** (même matricule, ou même nom sans matricule) : une seconde reprise ne
recrée rien. Le matricule se lit comme « Nouveau client » (sans espaces, points et tirets en « / »,
en majuscules).

**Rien ne se crée tant qu'une anomalie reste**, nommée au dossier : sans nom, un matricule illisible ou
en double dans le fichier, des honoraires illisibles, une fiche qui n'entre pas dans la forme de la
plateforme (le champ en cause). Seul un associé reprend.

**Aujourd'hui**, comme le livre, le fichier du cabinet est chiffré sur le poste de la v10 : le bouton
« Passer à la plateforme » viendra à la fin du développement (`08` § 2.1).

**Les tests** : `tests/cabinet/reprise-portefeuille.test.ts` : le fichier d'un cabinet fabriqué **par la
v10** (`migrate`) : sa clé privée ne part pas ; l'essai compte deux dossiers à créer, un client sur
SkanFact, un exemple ; la reprise crée les deux avec leur fiche (honoraires 350,500, abonnement
850,500, relance, archivé), et une seconde les retrouve ; cinq défauts nommés et rien de créé ; un
champ de plus et la clé privée à côté, refusés ; un collaborateur refusé. À la souris
(`tests/web/cabinet-reprise-portefeuille.test.ts`) : depuis la page vide, un fichier abîmé (l'anomalie
nommée, aucun bouton pour créer), puis le bon : « Créer 2 dossiers », les deux dans la liste — et
aucune requête partie du navigateur ne porte une clé.

**La reprise de la v10 s'arrête là** (décision de Skander, 30/09/2026) : personne n'utilise ni n'a
utilisé SkanFact v10 ni SkanFact Cabinet v10, il n'y a rien à reprendre. Ce qui est fait (briques 62 à
70) reste ; la paie du livre, les réglages du cabinet et le bouton « Passer à la plateforme » ne se
feront pas.

## La balance d'ouverture lue dans un FEC (1.50.0, fait le 19/10/2026)

Un cabinet qui reprend un client tenu dans un autre logiciel (Sage, Ciel, EBP, Odoo, Hesabi…) avait à
retaper ou à remettre en forme sa balance d'ouverture. Tous ces logiciels savent exporter un **FEC**, le
fichier des écritures comptables d'un exercice (`docs/etudes/FORMATS-REPRISE.md`, l'étude des formats).

**C61. Le FEC du dernier exercice donne la balance d'ouverture, par la règle de la clôture** (par
délégation, Skander : « prends la décision à ma place »). Dans la fenêtre « Commencer le livre » (ou
« Reprendre les soldes d'ouverture »), « Importer une balance ou un FEC… » reconnaît un FEC à sa ligne de
titres et le lit **dans le navigateur** (`web/public/plateforme/fec.js`, `SkanFec`) :
- **tout se lit, ou rien n'est repris** : ses colonnes par leur nom (Odoo, Dolibarr, « Montant » et « Sens »),
  la tabulation, la barre ou le point-virgule, la virgule ou le point décimal ; une date, un compte ou un
  montant illisibles refusent le fichier, chaque ligne nommée avec son numéro ; un fichier qui ne tombe pas
  juste se refuse ; les montants se comptent en millimes entiers, jamais arrondis en silence ;
- **les soldes au premier jour du livre** sont les à-nouveaux de la clôture de la v10 (`anouveauxDe`) joués
  sur les lignes d'avant ce jour : les classes 1 à 5 reportées, le net des classes 6 et 7 au compte 13, un
  client ou un fournisseur non soldé rouvert sur sa propre ligne, **avec son nom** (le tiers) ; une ligne
  lettrée soldée ne rouvre pas ;
- **deux calculs, un chiffre** : chaque compte se recompte en millimes sur le fichier lui-même (le résultat
  au compte 13) ; un millime d'écart refuse la reprise ;
- **un seul exercice** avant le premier jour (deux années compteraient deux résultats) ; un fichier qui
  commence ce jour-là (l'exercice en cours) prend son journal d'à-nouveaux (AN, RAN, OUV, « À nouveaux »…),
  et le rapport le nomme ; les mouvements du nouvel exercice ne sont pas pris, et le rapport le dit ;
- un compte de tiers écrit avec des lettres (« 411DUPONT ») se range sur son numéro, au nom du tiers ;
- **le rapport se lit avant** que la balance de la fenêtre change (la période, les écritures, le total, la
  balance reprise, le résultat, ce qui n'est pas pris) ; « Annuler » n'y touche pas ; « Reprendre ces
  soldes » remplit la fenêtre, où tout se relit et se corrige avant « Créer le livre ».

Les comptes gardent leur numéro du fichier (un plan à huit chiffres reste à huit chiffres : la fenêtre se
corrige à la main) ; les fiches des tiers ne se créent pas encore, ni l'historique des écritures (la
reprise R2). Pour un client sur SkanFact, un tiers repris par son nom ne se relie pas à sa fiche (**À
VÉRIFIER** avec un comptable pilote : faut-il le relier, et comment).

**Ce qui part au serveur** (compté, une donnée de plus que C17) : les lignes de la balance — compte,
libellé, **tiers** (son nom, au plus 200 caractères, que chaque ligne d'écriture porte déjà), débit,
crédit. Rien d'autre du fichier : ni ses écritures, ni ses dates, ni son nom.

**Les adaptations** : `web/v10/reprise-fec.txt` (la rangée garde son tiers dans un champ caché, que
« Retirer » et « Ajouter une ligne » gardent ; le rapport avant la balance ; le bouton, la fenêtre, la bulle
et la visite disent « une balance ou un FEC ») ; le point de contact (`importerBalance` reçoit le premier
jour et rend le rapport, `reprendre` envoie le tiers).

**Les tests** : `tests/v10/fec.test.ts` (le même exercice exporté comme Odoo, comme Dolibarr en ISO 8859-15 et
avec « Montant » et « Sens » donne la même balance au millime ; un moteur faux d'un millime fait refuser ;
chaque ligne illisible nommée ; deux exercices refusés ; le journal d'à-nouveaux d'un fichier de l'exercice
en cours ; « 411DUPONT » et un libellé entre guillemets) ; à la souris
(`tests/web/cabinet-reprise-fec.test.ts`) : un FEC de deux exercices refusé sans rien changer, le rapport,
« Annuler », « Reprendre ces soldes », une rangée ajoutée puis retirée, et l'écriture AN du serveur au millime,
chaque ligne de tiers avec son nom. 18 preuves (`tests/preuves.sh`, « 1.50.0 »).

**C62. Les écritures d'un FEC entrent dans le livre de leur année** (1.52.0, par délégation). Le bouton du
livre-journal s'appelle « Importer un tableur ou un FEC… » : un FEC s'y reconnaît à sa ligne de titres, et ses
écritures prennent le chemin du tableur du livre (C18) — la même analyse de la v10, qui compare chaque pièce au
livre, refuse celle qui ne tombe pas juste, et fait tout entrer **au brouillard** (le comptable relit, puis valide) :
- seules les lignes **de l'exercice du livre** entrent ; celles d'une autre année se comptent et se disent (« ouvre
  le livre de leur année ») ; les **à-nouveaux** (le journal d'ouverture du fichier) n'entrent jamais par ici : ils
  font la balance d'ouverture (C61), et le dire évite de les compter deux fois ;
- **les journaux du fichier deviennent ceux de SkanFact** (VT, AC, BQ, CA, PAIE, OD) par leur code d'abord (INV, BILL,
  BNK1, VE, HA…), par leur libellé ensuite (« Banque Zitouna ») ; ce qui ne se reconnaît pas va en OD, et la fenêtre
  dit **chaque correspondance avant le clic** (« BNK1 « Banque » → BQ ; XG « Journal du gérant » → OD, non reconnu ») ;
- chaque ligne garde son compte, son libellé, son tiers (son nom) et ses montants au millime (écrits depuis les
  millimes, jamais par un nombre à virgule) ; la pièce prend la référence du fichier (PieceRef, sinon le numéro
  d'écriture) ;
- **le même fichier repris une seconde fois ne double rien** : ses pièces sont reconnues, identiques au livre.

Ce qui part au serveur : les pièces, comme celles d'un tableur du livre (C18) ; rien d'autre du fichier. Les
écritures entrent comme une saisie du cabinet : leur origine « reprise d'un autre logiciel » n'est pas encore
marquée (**À VÉRIFIER** avec un comptable pilote : faut-il la distinguer dans le livre ?).

**Les adaptations** : `web/v10/reprise-fec-livre.txt` (le bouton, le titre de la fenêtre, le bloc « Un FEC ») ; le
point de contact (`lireEcrituresTableur`). **Les tests** : `tests/v10/fec.test.ts` (l'historique d'une année, les
journaux d'Odoo, l'analyse de la v10 sur le texte produit) ; à la souris `tests/web/cabinet-fec-livre.test.ts`.

## L'essai du cabinet (1.390.385)

Un cabinet de trois personnes joué sur un trimestre, avec un dossier repris d'un autre logiciel. Ce que le code tient depuis :

**La déclaration du mois**
- Le **crédit de TVA** se lit sur le compte de la TVA déductible **et** sur le 4364 « crédit de TVA à reporter » (le rôle
  `creditTva`). L'écriture du mois solde **les comptes du dossier** : une TVA déductible au 436600 se solde au 436600. Une
  écriture passée avant, qui avait soldé le 4366, se dit et se répare par son complément. Ranger le crédit au 4364 n'est ni
  une TVA déductible en moins, ni l'écriture du mois.
- Un **compte de l'État que la déclaration ne lit pas** (un timbre au 437500, repris d'un autre plan) se dit, dans la
  déclaration et à l'import. « Choisir les comptes de la déclaration… » pose le compte de chaque case sur la fiche du
  dossier (`rolesCabinet`). SkanFact ne devine pas la correspondance (**À VÉRIFIER** par le comptable).
- L'écran porte **le mois demandé, ou aucun** : pendant qu'un mois se lit, aucun bouton d'un autre mois n'est là. Une ligne
  du relevé sans écriture se dit avant « Préparer ». Un mois sans aucune écriture se dit vide, et le déposer « néant » se
  confirme. Une case dont des pièces attendent au brouillard dit ce qu'elle vaudra « une fois validé ».

- (1.390.391) **Un mois ne répond que de ses écritures.** Le complément d'un mois ne déplace que ce que ses écritures ont posé
  (`remettreAuBonCompte`), et l'écriture du mois est la même qu'on déclare janvier avant ou après février, au brouillard ou
  validé (`tvaPorteeAvant` refait les comptes mois par mois). Le crédit repris au 436700 et rangé au 4364 compte quel que
  soit le journal. **Une ligne ne nourrit qu'une case** : celle dont le compte est le plus long début du sien
  (`comptesDeLaDeclaration`). La TVA à payer reste au compte déjà utilisé cette année.
- « Choisir ces comptes… » **refuse ce qu'il ne peut pas dire** (`refusComptesDeclaration`) : deux cases sur un compte, un
  compte qui porte la paie et les retenues, le crédit cherché dans la collectée. Ce crédit-là se range au 4364, au brouillard,
  depuis la page. Un mois sans activité qui porte un crédit ne se dit pas « néant ».
- (1.390.392) **Le crédit rangé compte pour le mois où on le range**, quel que soit le jour (`creditApporte` : une ouverture, un
  rangement, son annulation, une OD au 4364), par les deux chemins du crédit reporté. **Un miroir a la nature de son
  original** ; une déclaration annulée et son miroir ne comptent ni l'un ni l'autre. Un crédit retiré après avoir servi
  laisse un manque, que le crédit suivant comble ; ce qui en resterait se dit (« le compte est créditeur de… »). Le rangement
  se date du premier mois ouvert que personne n'a déclaré, et la page d'un mois d'avant dit où et quand il est rangé
  (`KC.creditsRepris`) au lieu de le proposer encore. Tenu par un tirage (`tests/moteur/credit-range-1390-392.test.ts`) :
  l'année paie la même somme et finit sur le même crédit que rangé le 1er janvier.
- (1.390.394) **Un mois déposé ne se réécrit pas** (règle 10.14.0). Ses cases restent celles du dépôt (`depotDuMois`) ; une
  pièce arrivée après, ou corrigée, se déclare dans le **premier mois pas encore déposé**, sur une ligne à part et nommée (« Dont
  la TVA de janvier à mars, saisie après le dépôt »), et le crédit qu'on y reporte est celui qui a été déposé. La même règle
  vaut pour la TVA collectée, le timbre, la FODEC, les retenues et les taxes sur les salaires. `suiteDesMois` suit les mois un
  par un : le crédit, et ce que les dépôts n'ont pas déclaré. La déclaration garde cette part avec ses cases (« …Retard »,
  migration 0282), pour que le mois d'après ne la reprenne pas. Le mois déposé dit ce qui lui est arrivé et où cela se déclare,
  puis où cela l'a été (`apresDepot`) ; il ne demande plus de complément pour cela. Un dépôt d'avant cette règle, qui comptait
  cette TVA dans son crédit reporté, ne la compte pas deux fois. Le délai et la case d'une TVA oubliée : **À VÉRIFIER**
  (`a-decider.md`). Tenu par un tirage (`tests/moteur/depot-tardif-1390-394.test.ts`).
- (1.390.399) **Déposé, ou chiffres connus : deux questions** (`depotDuMois`). Un mois marqué déposé depuis les Échéances est déposé.
  « Néant » y écrit zéro dans toutes les cases (`KC.CASES_NEANT`) : ce qui y arrive ensuite se déclare plus loin, comme pour les
  autres. « Pièces reçues ailleurs » n'en dit que le total : ses pièces sont supposées déclarées, l'écart se voit sur la page,
  et ce qui attendait des mois d'avant le traverse jusqu'au premier mois ouvert.
- **D'un exercice à l'autre** : ce qui arrive après le dépôt de décembre se déclare en janvier, sur sa ligne (« Dont la TVA de
  décembre 2029… »), et janvier part du crédit déposé. Le livre d'une année porte `avant` (`etatEnFinDExercice` de l'année
  d'avant) et `suivant` (les déclarations de l'année d'après) ; `modules/socle/pont/cabinet.js` (`SkanExercices`) les pose. Les
  déclarations des trois années viennent en une demande (`?voisins=1`), et les écritures de l'année d'avant ne se lisent que si
  une pièce d'un compte 43 y est arrivée après un dépôt (`tardives`), ou si le cabinet a choisi des comptes.
- **Aucune phrase ne promet un mois ouvert qui n'existe pas** (`KC.moisQuiDeclarera`, `KC.phraseOuSeDeclare`) : l'année déposée en
  entier et la suivante pas ouverte, la page le dit, et le complément de décembre reste offert, pour une rectificative.
- **Un complément posé après le dépôt vaut déclaration** (`priseParComplement`), au brouillard ou validé : le mois suivant ne le
  reprend pas, la page nomme la pièce, et rien ne propose de le défaire. Si aucune rectificative n'a été déposée, il se
  contre-passe. Limite : la paie d'une rectificative (IRPP, TFP, FOPROLOS) n'est dans aucune écriture ; elle se redéclare.
- **Une case vide au dépôt** (la TFP d'un mois sans paie) n'a rien déclaré : ce qui la remplit ensuite se reprend, seule ou
  ensemble avec le FOPROLOS. « Une fois validé » se calcule avec les mois déposés. Le filet : `tests/moteur/depot-complet-1390-399.test.ts`,
  dix-huit mois au hasard, où chaque millime se déclare une fois et une seule.
- (1.390.397) **Chez l'entreprise**, la page TVA et la prévision de trésorerie suivent la même chaîne (`vatChain`) : la prévision
  lisait chaque mois seul et faisait sortir une TVA que le crédit reporté couvrait. Quand le cabinet dépose, le mois d'après
  part du crédit **de sa déclaration déposée** (`creditDuDepot`), qui porte ce que nos pièces n'ont pas : un crédit d'avant
  SkanFact, rangé au 436400. La page dit d'où il vient. Une pièce arrivée après le dépôt n'est pas dans ce crédit : un achat
  fera verser moins, une vente plus, à la déclaration suivante. Les deux écrans le disent. (1.390.399) Un mois déposé dit ce que
  le cabinet a déclaré, **à payer comme en crédit** (`tvaDuDepot`, `aDeclarerDuMois` : la même somme pour la ligne, le total, la
  phrase « tu verses » et la prévision) ; quand nos pièces diffèrent, la page le dit. Échu et pas payé, il reste dans la
  prévision même si nos pièces le mettent à zéro.
- (1.390.396) **Les achats sans justificatif se nomment** dans la déclaration (`achatsSansJustif`, lus dans le livre ouvert) : numéro,
  fournisseur, date, montant et TVA de chacun ; un clic ouvre l'écriture. « Les demander à… » écrit au client la liste, par la
  fenêtre de demande commune. Le montant et la liste viennent du même calcul. (1.390.399) La demande porte le nom du **mois**,
  pas le nombre d'achats : une seule reste ouverte. Partie, la page dit quand, et n'offre de relancer qu'une fois sa date passée.
- **Le compte d'attente** : ce qui attend est compté ligne par ligne (`KC.lignesEnAttente`), le même à la fiche, au menu et à la
  clôture ; une imputation en sort une, celle que sa pièce nomme. Un mois déposé montre ses brouillards sur la fiche.

**Un seul compte par rôle** (1.390.396)
- Un dossier au plan repris tient 425000, 432100, 453100, 541000 ; SkanFact y écrivait 425, 4321, 4531, 54. Les deux
  restaient face à face, et le bilan comptait la même somme de chaque côté. Tout ce que SkanFact écrit (la paie, l'avance, la
  déclaration, la banque, les biens, la clôture) suit **une seule règle** (`KC.compteDuDossier`, la liste `KC.ROLES_DU_DOSSIER`) :
  le compte que le cabinet a choisi ; sinon le compte du plan quand il n'y en a **qu'un** sous la racine (ou son compte général) ;
  **plusieurs, on demande** une fois et on retient (`rolesCabinet`) ; **aucun, la racine**, sans question. Un compte que son seul
  nom désigne (437100 « TFP et FOPROLOS à payer », qui n'est pas sous 4335) se propose dans la même question.
- **La question vient avant l'écriture** (`comptesPrets`), jamais après ; y renoncer n'écrit rien. Les comptes se voient et se
  changent dans ⋯ « Les comptes du dossier… » et dans le paramétrage de la paie, avec d'où vient chacun. La paie s'écrit au
  serveur, qui ne lit que les comptes retenus (`ROLES_DU_CABINET`, la même liste) : ceux que le plan dit se retiennent au
  premier geste. Chez un client relié qui fait sa paie, le paramétrage dit « à enregistrer ».
- **Lire** un rôle prend aussi ce que SkanFact avait écrit à sa racine (`KC.lecteurDuRole`) : aucun mois déclaré ne change.
  (1.390.399) **Choisir un compte dit où écrire, pas de cesser de lire ses voisins** : le 436610 retenu, un achat au 436620 reste
  dans la déclaration (`compteDuRole`, `lecteurDuRole` lisent toute la racine, moins les comptes donnés à un autre rôle). Une case
  de la fenêtre qu'on ne touche pas ne s'enregistre pas.
- (1.390.399) **Un compte ne tient qu'un rôle** (`KC.refusCompteDejaTenu`) : le second se refuse, sur la case qu'on vient de
  remplir, dans la fenêtre des comptes comme dans la reprise du plan de l'ancien logiciel. Le crédit de TVA, lui, peut rester sur
  le compte de la TVA déductible.
- (1.390.399) Un autre dossier ouvert pendant que les comptes se retiennent : le geste s'arrête et le dit, rien ne s'écrit avec le
  livre de l'autre. Hors réseau, un compte que l'écran connaît déjà ne retient pas la saisie.
- **Ce qui était déjà écrit** ne se réécrit pas. La clôture nomme les rôles tenus par deux comptes et ce que le bilan compte de
  trop ; « Les réunir… » pose **une** écriture au brouillard qui ramène chaque solde, datée du premier mois encore à déposer.
  Elle n'est ni une TVA, ni une retenue, ni un complément. Tenu par un tirage qui joue la même année sur le plan repris et sur
  celui de SkanFact (`tests/moteur/comptes-du-dossier-1390-396.test.ts`) : mêmes soldes, rôle par rôle, au millime.
  (1.390.399) Elle se reconnaît à ce qu'elle fait (`jugeDeReunion` : chaque rôle y retrouve son total), pas à son nom : la caisse
  dedans, elle n'est ni un paiement de TFP ou de CNSS (`KC.cnssVersee`, débit moins crédit), ni une ligne à imputer ; au
  brouillard, elle ne se propose pas deux fois, et l'attente s'impute depuis le compte qui la porte. Des à-nouveaux déjà validés
  gardent leur compte de résultat (13) : un exercice clos n'a rien à refaire.

**Ce qu'un geste relit** (1.390.396)
- Établir un bulletin relit **la paie seule** (`paieSeule`), l'écrit, puis relit le livre une fois : il le relisait aussi avant.
- L'année d'un dossier se lit **en une page** (2 000 écritures au plus, `LIMITE_LIVRE` ; la suite au-delà), après chaque geste du
  Cabinet : par 500, un dossier de 1 500 écritures attendait quatre allers-retours, l'un après l'autre.
- Des livres qui arrivent sous une fenêtre ouverte dessinent la page quand elle se ferme (`dessinerFenetreFermee`).

**Une écriture, une seule fois**
- Un bouton reste retenu **jusqu'à la fin du geste entier** (écrire, puis rapprocher), et un geste du clavier ne repart pas
  tant qu'il court (`unSeulGeste`). Si l'écriture est entrée et pas son rapprochement, la fenêtre se ferme et le dit.
- **La même facture sous un nom écrit autrement** (« Pneus Express », « PNEUS EXPRESS SUARL ») se reconnaît partout par une
  seule fonction (`CabCore.memeAchat`) : le même fournisseur et le même numéro, c'est elle ; le même fournisseur, le même
  total et le même jour, « peut-être ». La question se pose avant d'écrire, à la saisie, au kilomètre et avant de valider un lot.

**Le début de mission** est le même partout (`debutMissionDe` : la fiche, sinon le premier mois des livres d'un client relié).
Il se demande à l'acceptation de **tout** client, même quand ses livres sont déjà pleins, et propose le mois que le client a
écrit. Ce qui reste au brouillard et au compte d'attente **attend**, sur la fiche : elle ne dit plus « Rien n'attend ».
En janvier (1.390.480), la fenêtre commence par le mois dernier (décembre se déclare maintenant), puis par l'année finie, dont le bilan se fait :
« Ce mois-ci » venait en tête, et la déclaration de décembre s'oubliait.

**Les échéances** comptent les déclarations à faire par dossier (« 9 déclarations en retard »), et les dates passées à côté.
Un mois tenu au cabinet dont une écriture attend au brouillard n'est pas « prêt ».
- (1.390.396) **Un mois a un état, le même partout** : le tableau de bord, les Échéances, la fiche et la liste. « À réviser » tant
  qu'une écriture attend au brouillard, « prêt » une fois tout validé (`productionDuDossier`). La révision arrêtée ou non se lit
  sur la fiche du mois ; elle ne retient plus un mois au tableau de bord.
- (1.390.396) **Rien n'est « en retard » tant que les livres ne sont pas lus** : les échéances se demandent en un seul endroit
  (`echeancesConnues`), vide avant la première lecture. La page dit « Lecture des livres », jamais « Rien d'urgent ».
- (1.390.396) Au téléphone, un dossier ouvert depuis le tableau de bord arrive **sur sa fiche, en haut** (`enHaut` : la vue sur
  l'ordinateur, le document entier au téléphone).

**Le compte 28 et le tableau des biens** (1.390.396) : le cumul repris d'un autre logiciel s'arrondit une fois, le tableau année
par année. Un écart d'un millime au plus par bien repris et par exercice passé se dit, et ne se réclame plus à la clôture.

**La liasse** remise au client, en PDF comme en CSV (`tableauxLiasse`), porte les totaux de l'écran (Total actif, Total passif,
Résultat de l'exercice), puis le résultat fiscal et l'impôt au taux saisi (1.390.396).

**Les gestes de tous les jours**
- **La grille demande le tiers** : sur un compte de fournisseurs (40) ou de clients (41), la colonne de l'intitulé devient
  « Fournisseur : lequel ? ». Facultative ; elle propose les noms du livre et reprend l'écriture qu'il en a déjà.
- **Contre-passer se date** : le dernier jour du premier mois pas encore déposé (ni déclaré par le comptable d'avant ; le jour
  du geste quand le cabinet ne dépose rien pour ce dossier), à changer dans la fenêtre ; un mois déposé
  se dit. **Imputer** le compte d'attente se fait de toute écriture validée (son menu, l'alerte de la déclaration, la
  clôture, la révision du 471), par la même fenêtre que la réponse d'un client.
- **« Une écriture »** ouvre la grille même quand le mois est fini. La grille ouverte pour une pièce l'oublie dès que la
  pièce est traitée ailleurs (`oublierPieceFaiteSx`).
- **La recherche générale** (Ctrl K) trouve un montant, un numéro de pièce ou un tiers dans les livres de tous les dossiers
  de la personne (`GET /cabinets/:cabinet/recherche`, douze au plus, les plus récentes d'abord). Un montant sans décimales
  vaut pour sa partie entière. (1.390.391) Elle rend la **ligne** trouvée, son client et son montant (une balance d'ouverture
  à trois clients répondait par le premier nom et le total), sans accents, les mots dans n'importe quel ordre ; et le poste ne
  la garde pas : sa réponse mêle des clients, et serait restée après le retrait de l'un d'eux.
- **Une ligne de relevé** ne s'écrit qu'une fois à la fois, par son bouton, sa lettre ou son menu (1.390.391).
- **La Banque reconnaît ce que le livre doit** (1.390.394 ; `dettesDuLivre`, `dettesDeLigne`, compta-1.js) : la déclaration d'un
  mois avec chacun de ses comptes, la CNSS d'un trimestre ou d'un mois, le net des salaires, ce que l'ouverture doit encore.
  Les comptes ne se choisissent pas ici : ce sont ceux que la paie et l'écriture du mois ont crédités (43…, 453…, 425…), au
  millime. À deux mois du même montant, le libellé départage (« 01/2029 », « février », « T1 »), sinon la personne choisit.
  Rien ne s'écrit sans un geste ; la déclaration déposée qu'il solde se note payée du même coup, et « Annuler » défait les deux.
  Qui n'a pas le droit de la noter payée lit qui le fera (1.390.397).
- **Ce qui est sûr** (1.390.397) : une dette née avant le paiement, encore due au millime, en entier, et que le libellé ne
  contredit pas. « Rapprocher les N » ne prend que cela. Le reste se montre « à traiter », avec sa raison : le libellé nomme un
  autre mois, un autre versement du mois la paie peut-être déjà, une partie seulement de ses comptes, une facture du même
  montant. Une date d'opération (« DU 28/02/2029 ») ne nomme pas un mois.
- **Un paiement éteint la dette quelle que soit sa contrepartie** (la banque, le 471 qu'on impute, l'associé, une ligne
  partagée). Il va à la période qu'il nomme, sinon à l'ouverture et aux mois d'avant lui, jamais à ce qui est né après lui ;
  une correction de charge n'est pas un paiement. Plusieurs comptes 425 : chacun est débité de ce qu'il doit.
- **Un paiement ne s'écrit jamais deux fois** (1.390.397) : un rapprochement raté laisse l'écriture au livre, l'écran se relit et
  la propose en face ; sans réseau, elle est gardée sur le poste, et « Annuler » la retire.
- **Les salaires d'un dossier tenu** ne s'écrivent pas depuis la Banque : ils se **notent payés**, et c'est cette marque qui
  écrit leur versement (à la main, il compterait deux fois, et la Paie dirait encore « 0 sur 6 payés »). Ceux de décembre,
  payés en janvier, aussi : ils se lisent dans l'ouverture. Sans la paie, la Banque dit qui peut les noter, au lieu d'ouvrir une
  page fermée. Chez un client qui tient sa paie dans SkanFact, la Banque le lui demande, et la ligne attend sa réponse.
- **Chez un client relié**, le paiement d'une déclaration ou de la CNSS vient en double s'il le note aussi : chaque ligne le dit,
  et « Rapprocher les N » le redit avant d'écrire.
- **« Écrire l'écriture » se partage** entre plusieurs comptes (le capital et les intérêts d'un prêt) : la première contrepartie
  prend toujours le reste ; un montant négatif passe de l'autre côté (la retenue gardée sur un loyer).
- **Un acompte se règle en partie** (`reglementPartiel`) : la ligne paie moins que la facture cochée, l'écriture porte ce qu'elle
  paie, au nom de la facture, et l'écran dit ce qui reste ; la ligne suivante la retrouve. Une facture que le libellé nomme se
  coche d'elle-même. Une retenue réglée au millime passe avant ; sans taux réglé, la phrase le rappelle.
- **Une facture se paie moins son avoir** : l'avoir est une pièce à part, qui se coche avec elle et se lettre avec elle. Il ne se
  retranche plus d'office de la facture la plus ancienne ; du même montant qu'elle, il l'annule.
  La retenue à la source se compte sur le net : 2 000 moins 500, moins 1,5 %, se reconnaît (1.390.397).
  Elle se lit d'abord sans le timbre d'une vente ni les frais d'un achat, comme l'entreprise la calcule, puis avec : c'est la ligne de la
  banque qui tranche (1.390.441). Une pièce déjà payée en partie se lit sur son reste.
- **« Écrire l'écriture » au 401 ou au 411 demande lequel**, et propose le nom que la banque écrit. Un compte tenu pour un seul
  tiers porte déjà le sien. Une règle retenue vers un 401 ou un 411 passe par la même fenêtre (1.390.397).
- **« Rien dans le livre en face » n'est dit que quand c'est vrai** : plusieurs factures qui font la ligne une fois leur retenue
  ôtée, ou les factures ouvertes du fournisseur que la banque nomme, se disent et se cochent.
- **Le mois montré est le mois affiché** : le ruban, la liste de la période et les chiffres suivent le même état, relu à chaque
  dessin ; la Banque ne s'ouvre jamais d'elle-même sur un mois à venir (choisi à son ruban, ou avec son relevé, il se montre).
  *La règle est posée, la cause n'est pas trouvée* : au quatrième essai, la Saisie en avril menait la Banque en juillet, le
  2 mai. Les mêmes gestes refaits (avril au ruban, tout valider, Saisie puis Banque ; sans pièce, une pièce en juillet, une en
  avril) restent en avril. Un seul chemin connu y menait : « Au kilomètre » sur « Toute l'année », avec une pièce rangée en
  juillet. À demander à l'étape 3 de l'essai : le dernier geste dans la Saisie avant d'ouvrir la Banque (« Au kilomètre »
  avait-il servi ?), les pièces du dossier datées après le jour, et si le mois revient après avoir rechargé la page.
- **Un tableau collé** : les salariés partent en un seul envoi (102 demandes pour six salariés avant) et la colonne
  « Famille » se voit avant d'entrer ; les biens gardent leur compte d'amortissement.
- **« Confier à… »** relit l'équipe avant d'écrire : le rôle posé est celui de la base. **Qui ne valide pas n'exporte ni le
  FEC, ni la balance, ni le grand livre** (`cadrage/03` § 3.1), ni (1.390.391) le lettrage, ni le fichier de tous les clients.
  Le serveur le dit, dossier par dossier, avec le rôle du jour (`GET /entreprises/:entreprise/compta/export`) ; l'écran le lui
  demande avant chaque fichier et n'offre pas ce qu'il refuserait. Le livre-journal se sort toujours, pour le corriger.
- **« Déjà déclaré jusqu'à »** attend une réponse : rien n'est coché d'office.
- **Messages** : « Attend le client » se lit sous le nom du client, qui garde sa ligne entière.

**Une écriture par ticket de caisse** : la règle n'a pas changé. Une seule écriture par Z (`docs/caisse.md`, « l'écriture
par session ») allégerait le livre d'une boutique ; elle est à décider avec un comptable (**À VÉRIFIER** : par session ou par
jour).

**Les preuves** : V22A à V23Zc, V31A à V31ZW pour la relecture (1.390.391 et 392), et V35AA à V35CM pour la Banque (1.390.394,
1.390.397 ; `tests/preuves.sh`).

## Les constats 147 à 151 (1.390.425, le 25/12/2026)

- **Le guide des comptes** s'ouvre dans la fenêtre large (`cab-large`) ; chaque colonne a la largeur de ce qu'elle contient :
  six chiffres de compte, un taux à deux décimales, la croix dans le cadre. Au téléphone, une carte par ligne.
- **La déclaration annuelle d'employeur** est au 30 avril des deux côtés depuis la 1.390.402.
- **Une réponse sans la pièce attendue** ne se lit plus « répondue » : voir `docs/messagerie.md` (M7 ter).
- **La CNSS qu'un client a déposée** (`socialFilings`, « Marquer déposée » dans sa Paie) se dit « déposée par le client le
  12/10 » dans les Échéances et dans la Paie du Cabinet. `GET /cabinets/:cabinet/accuses-cnss` rend pour chaque trimestre
  `par` (`accuse` ou `client`) et `le` ; l'accusé rangé au classeur passe devant ; un jour illisible ne s'invente pas. La Paie
  demande encore l'accusé : lui seul prouve le dépôt.
- **La Révision sans question** nomme le bouton qui est au-dessus, au lieu de renvoyer à une ligne qu'on n'a pas.

## La revue du 23/12 (faite le 23/12/2026)

Une revue des écrans du Cabinet, au clavier et à la souris, sur une journée de travail. Ce qu'elle a corrigé :

- **Pièces reçues** : Entrée fait le geste du bouton vert (Joindre, sur une pièce « Peut-être déjà saisie »), et la rangée des
  touches dit lequel.
- **Changer de dossier** : Ctrl + chiffre se lit à la place de la touche (un clavier français répond aussi, **À VÉRIFIER** sur un
  vrai clavier AZERTY) ; chaque dossier garde son chiffre, les favoris d'abord dans l'ordre où l'étoile a été posée, puis les
  autres par nom.
- **« Au kilomètre »** s'ouvre le curseur au jour ; « lev » puis Tab écrit le fournisseur quand un seul commence ainsi.
- **« Voir les N au brouillard »** arrive aux écritures de ce mois : l'adresse porte le mois
  (`…/comptabilite/saisie/2026-09/brouillard`). Un mois vide montre d'abord la pièce déjà arrivée avant de la redemander.
- **Le travail d'une personne** (`chezQui`, `mesDossiers`) : au Tableau de bord, ses nombres, ses échéances et ses relances sont
  les siens, plus ceux du cabinet.
- **« Créer »** vise le client affiché (`clientDeCreer`) : la conversation qu'on lit, la pièce qu'on regarde.
- **Un relevé reçu en PDF** se dit à la Banque, et la demande au client réclame l'Excel ou le CSV, par e-mail : la conversation
  n'accepte que des photos et des PDF.
- **Chaque alerte à sa place** : « Il manque octobre » se dit à l'écran qu'il concerne (`lignesDeLaPeriode`) ; un mois déclaré par
  le comptable d'avant ne compte pas dans « 0/6 » (`avantTb`).
- **Un clic sur une ligne du brouillard** montre l'écriture entière.
- Le client du cabinet se vouvoie, partout.

**Le message de réussite se pose en haut** (`#toast`, `web/public/plateforme/cabinet.css`) : au milieu de la page, sur le
fil. Il ne prend aucun clic à la page : seul « Annuler » répond, le reste laisse passer (« Guide-moi », dans les Réglages, se
trouve dessous quelques secondes).

**Le tri par les titres de colonnes** (`titreTri`, `trierPar`, `brancherTri`) : Tous les dossiers et le brouillard, avec les règles
de l'entreprise. Toute la liste se trie, puis elle se coupe en pages ; au clavier, Entrée sur un titre inverse. « Le mois »
range comme « Par urgence ». Le livre-journal garde l'ordre de ses pièces.

**La page Équipe** (`#/equipe`, `pageEquipe` ; l'associé seulement) : une colonne par personne, ses dossiers le plus pressé
d'abord (la date limite passée depuis le plus longtemps), ses mois en retard, ses pièces à classer, et les écritures qui
attendent sa validation. À droite, les dossiers que personne ne suit, et « Attend ta validation ». Un dossier se confie par
« Confier à… » ou en le glissant ; ce que cela change pour chacun se lit avant (`effetEq`), par la fonction qui confie
(`droitsConfies`). Les nombres sortent de `lignesTb`, la lecture du Tableau de bord. **« À valider » se compte chez qui valide**
(`quiValideDe` : la direction posée sur le dossier, sinon qui le suit s'il en a le droit, sinon l'associé) ; « La charge de
chacun » du Tableau de bord compte pareil. Aucune note, aucun temps, aucun classement par personne. Les personnes, leurs rôles
et les invitations restent dans les Réglages, à un clic (« Les personnes et leurs rôles »).

Essais : `tests/web/gains-cabinet.test.ts`, `tests/cabinet/gains-cabinet.test.ts`, `tests/cabinet/messages-au-client.test.ts`.
Preuves : V91A à V91ZC.

## Chez l'entreprise : l'onglet « Cabinet » de la Comptabilité (1.390.459, le 28/12/2026)

Skander, le 27/12 : « il faut améliorer cet écran […] et est-ce que "question comptable" n'est pas du code mort de l'ancienne
version ». L'onglet disait qui tient le dossier et rien de ce qu'il en a fait ; ses questions y avaient un second tableau, à côté de la
conversation où elles se répondent. Dessin accepté avant de construire ; écran `compta-cabinet.js`, styles `.dc-*` (`liste.css`).

- **Qui, et depuis quand** ; un seul bouton vert, « Écrire à mon comptable ». Le mandat pas encore donné, ou proposé, garde son
  panneau (`dessinerMandat`, pont.js) ; accepté pendant qu'on regarde, l'onglet se remplit (`actif`).
- **Ce qu'il attend**, une seule fois : combien de réponses et de pièces, la question la plus pressée en toutes lettres (sa date
  « pour le », sinon la plus ancienne), et « Répondre », qui ouvre la conversation à cette question. Rien à attendre, pas d'encadré.
- **Où il en est, mois par mois** (`C.suiviDuCabinet`), du mois en cours au plus ancien des douze où il s'est passé quelque chose ;
  cinq lignes, le reste d'un clic. Chaque état vient de ses livres, jamais d'un calcul d'ici :
  - **Tes livres** (`GET compta/mois` : validées, au brouillard, le jour de la dernière validation à Tunis) : « 14 écritures à
    valider », « Validés le 18/11 », « Rien d'écrit ». Une écriture au brouillard suffit pour que le mois ne soit pas validé.
  - **Ta déclaration de TVA** (`C.declarationsDuCabinet`, la même lecture que « TVA à payer ») : à préparer, prête, déposée le…,
    en retard. Déposée, elle dit ce qu'il reste à verser, et si une pièce du mois a changé depuis. **Un cabinet n'est pas en retard
    d'un mois dont le jour limite tombait avant son mandat** (« Avant ton cabinet ») ; le jour limite lui-même n'est pas un retard.
  - Ce qui ne lui est pas confié n'a pas sa colonne. Une lecture qui n'a pas abouti le dit (« Ne se lit pas d'ici ») : jamais un zéro.
- **Ce que tu lui confies**, une ligne par chose, avec ce que ça change quand c'est non. « Changer » ne part qu'à « Enregistrer », et
  n'accepte pas de tout retirer : arrêter est un autre geste, « Ne plus travailler avec ce cabinet… », qui dit d'abord ce qui change.
  Dans les deux cas le cabinet l'apprend dans la conversation. Réservé au propriétaire ; les autres lisent.
- Le mandat et les livres se relisent au plus toutes les trente secondes, et l'onglet ne se redessine que si la réponse a changé ; une
  fenêtre ouverte garde ce qu'on y a coché, l'onglet se dessine quand elle se ferme.
- Au téléphone : un mois par bloc, chaque ligne dit son nom, et tout se touche (44 points).

Reste connu : le Calendrier fiscal compte encore en retard les mois d'avant le mandat (à reprendre avec la page Comptabilité).
Essais : `tests/web/onglet-cabinet-1390-459.test.ts`, `tests/moteur/suivi-cabinet-1390-459.test.ts`, `tests/compta/validation.test.ts`.
Preuves : V106.

## Les mots, ce qui se lit tout de suite, et janvier (1.390.481, le 29/12/2026)

La session qui filme les vidéos a relevé une centaine de constats. Ceux du Cabinet, première partie, et cinq défauts trouvés en jouant tous les essais au 4 janvier.

**Les mots**
- **« À VÉRIFIER » criait sur chaque écran.** La mention reste dans nos textes, là où une règle dépend du régime du client ou des textes en vigueur ; l'écran l'écrit
  « à vérifier », soulignée de points, et sa bulle dit pourquoi (`direLesMentions`, app-1.js du Cabinet). Dans le code elle s'écrit `À VÉRIFIER\u2060` : le signe qui
  suit ne se voit pas, et les mêmes mots tapés par une personne ne changent jamais. L'entreprise, elle, la retire (`montrer-comptable.js`). Un essai lit chaque texte.
- **Un seul nom pour un rôle** : « la supervision ». Les refus disaient « un associé », l'écran « Supervision ».
- **« Le classeur »** est le titre de sa page ; « Tout le dossier » reste le volet du menu.
- **« Elyes t'a écrit »**, plus « t'a répondu », d'un client à qui personne n'avait rien demandé. Chez un client tout neuf, la bienvenue cachait son message et ses pièces :
  ils en sont maintenant les premiers pas. La fiche suit la boîte des messages quand elle arrive.
- **« 1 tenu au cabinet · 1 relié · 1 d'exemple »** : le dossier d'exemple se compte à part, en bas comme en haut.
- **La banque dit jusqu'où** : « Janvier est rapproché jusqu'au 05/01 à l'ATB », puis « Importer la suite de janvier ». Un relevé qui finit à trois jours de la fin du mois
  rapproche le mois (la banque finit souvent sur son dernier jour ouvré).
- **Avant de déclarer**, les écritures au brouillard sans numéro de pièce se comptent aussi (`#dc-brouillard-avant`).

**Ce qui se lit tout de suite** (`livreChange`) : « Marquer déposée » aux Échéances, une pièce jointe depuis les Pièces reçues. La fiche et le classeur gardaient le livre de
leur première lecture, et disaient « 0 déposée » après le dépôt, jusqu'au rechargement. L'accusé, l'état de rapprochement et les bulletins envoyés entrent au classeur aussitôt.

**Une contre-passation** dans une période validée se propose au premier jour ouvert, dans l'exercice suivant si celui-ci est validé en entier (`dateDuMiroir`). La fenêtre
proposait le 31/12, et le message disait ensuite « contre-passée au 01/01 ».

**En janvier**
- Un client repris, en mission depuis octobre, s'ouvre sur l'année qui finit, pas sur l'année neuve et vide ; un client tout neuf n'a pas « ses livres de 2027 ».
- Au classeur, une pièce rangée « en janvier » s'y suit : la page passe à l'exercice qui commence (`moisVoulu`).
- Aux Pièces reçues, l'achat du 28 décembre se cherche dans les livres des deux années, jusqu'à fin mars (`livresDePc`).
- Saisie dans l'exercice qui finit, la pièce arrivée le 4 dit que sa date est à mettre : la date proposée est bornée à l'exercice.
- Le dossier d'exemple tient l'année qui finit jusqu'à décembre, qui reste à déclarer (`exemple-cabinet.js`).

Essais : `tests/web/cabinet-constats-1390-481.test.ts` (l'horloge du navigateur est posée : ils disent la même chose toute l'année), `tests/moteur/constats-1390-481.test.ts`,
`tests/moteur/exemple-cabinet-1390-481.test.ts`, `tests/moteur/mention-verifier.test.ts`. Preuves : V141M à V142C.

## La même réponse sur chaque page, et des fenêtres entières (1.390.493, le 30/12/2026)

La seconde partie des constats du Cabinet relevés en filmant les vidéos.

**Un client, une seule réponse**
- **Tant que le début de mission n'est pas dit, aucune page n'annonce de date limite** (constat 118) : la fiche disait « Tout est à jour », sa comptabilité « décembre à déposer
  d'ici le 28/01 », la liste « déc. à saisir ». La règle vit à un endroit (`debutEnAttente`) : un dossier relié qui attend sa réponse, ou un dossier tenu dont rien n'est écrit.
- **Le brouillard passe avant « prête »** (constat 120) : une déclaration préparée dont le mois a des écritures au brouillard est « à réviser » dans la liste, le classeur et la
  boîte des messages ; « Votre déclaration est prête » ne se propose plus au client.
- **« 14 comptes, 17 lignes »** (constat 145) : un compte réparti entre plusieurs clients est un compte. La reprise d'une balance compte les siens (`comptes`), les lignes lues
  (`lues`) et les lignes ouvertes (`lignes`), trois nombres différents.
- **Une mission qui commence en janvier** n'est pas « en cours » en décembre (constat 143).

**Ce qui se dit avant le geste**
- **Un exercice clos le dit en tête des immobilisations** (constat 122) : un bien s'ajoute au tableau, ni son entrée ni ses dotations ne s'écrivent plus. « Écrire les dotations » est éteint, avec
  sa raison ; aucun geste n'est vert ; « Voir l'exercice » mène à la réouverture et à son motif.
- **Une pièce sans libellé** ne se garde pas, même au brouillard (constat 129) : le bouton l'acceptait, puis le serveur refusait.
- **« 2 règlements à écrire, au brouillard »** à côté de « Rapprocher les 2 » (constat 123) : un par un, le règlement se valide ; en lot, il attend la validation du mois.

**Relancer un client**
- Le message nomme toujours un mois (constat 128) : un client qui déclare sa TVA au trimestre, ou qui n'y est pas assujetti, n'est dans aucune échéance du mois, et la relance se
  réduisait à « Bonjour, ». Le mois que montre la page d'où l'on relance y entre.
- **« Bonjour Hedi, »** (constat 127) : la fiche d'un client relié porte le nom de la personne qui a confié le dossier, tant qu'elle travaille dans l'entreprise ; sinon celui du
  propriétaire ; jamais quelqu'un du cabinet. Un interlocuteur écrit à la main sur la fiche l'emporte. Ce qui sort vers le cabinet est compté dans `docs/recette.md`.

**En janvier, une écriture qui revient se compte dans son année** : sur l'exercice qui finit, le loyer de janvier se disait « à générer », et « Générer ce qui manque » restait ; un clic
n'écrivait rien. La ligne dit « 1 mois à générer dans le livre de 2027 », et la fiche se relit après une génération (vu en rejouant tous les essais à la date du 5 janvier).

**Accepter un dossier se fait sur place** (constat 67) : `window.__relireLeCabinet` relit l'état et redessine ; la page ne se vide plus une seconde.

**Les fenêtres**
- **Elles prennent la hauteur de l'écran** (constat 137, `charte.css`) : sous le zoom de l'ordinateur, « 97vh » n'en valait que 90 %. Sur un écran de 810, elles s'arrêtaient 70
  points trop haut, et « Commencer le livre » coupait sa rangée de boutons.
- **« La suite est plus bas »** (constat 138, `placement.js` pose `a-suite`, `style.css` la montre) : une fenêtre qui a des cases sous son pied le dit, et se tait une fois tout en
  bas. Le mot est posé par-dessus : rien ne bouge. Les deux applications l'ont.
- **Un bouton pressé reste pressé** (`placement.js`) : appuyer sur « Enregistrer » fait quitter la case qu'on remplissait, et ce qu'elle a à dire paraît à cet instant ; la fenêtre grandit,
  le bouton glisse sous la souris, et le clic se perdait. Il va au bouton sur lequel on a appuyé, quand c'est lui qui a bougé. Les deux applications l'ont.
  **Dans toute la page, et même redessiné** (02/01/2027) : les pièces reçues se relisent toutes les trente secondes, et la fiche de la Saisie se redessine ; tombée entre l'appui et
  le relâché, la relecture remplaçait le bouton, et « Enregistrer et valider » n'écrivait rien, sans un mot (un essai rouge de GitHub, une fois ; rejoué à chaque fois depuis). Le
  clic va au même bouton : son nom et ses repères, sa ligne et ce qu'on y a tapé, le titre de sa fenêtre. Au moindre doute (deux pareils, un autre texte, une ligne partie, une
  fenêtre par-dessus, la main qui a bougé), rien ne part : on ne clique jamais à la place de quelqu'un. Essais : `tests/web/bouton-presse-1390-530.test.ts` ; preuves V256H à V256U.
  Un écran qui sait ne pas refaire son bouton garde son propre garde-fou (il sert quand le voisinage change). Son essai regarde alors le **bouton** au relâché, plus seulement le
  clic, que `placement.js` rattrape désormais : `boutonTenu` (`tests/web/outils-bouton.ts`).
- **« Retour »** ferme une fenêtre à la souris aussi : `docs/telephone.md`.

**L'exemple** : le four est acquis avant sa mise en service, et son année pleine fait 3 600 ; le tableau disait 7 190 à côté des 7 200 du livre (constat 126). Dans le tableau des
biens, les marques passent sous le nom, qui se lit en entier (constat 139).

Essais : `tests/web/cabinet-constats-1390-493.test.ts`, `tests/moteur/reprise-lignes-1390-493.test.ts`, `tests/cabinet/mandats.test.ts`. Preuves : V157A à V158G.
