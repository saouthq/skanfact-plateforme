# Le hors-ligne sur la plateforme

*30/09/2026, brique 72. Le cadrage fait foi : `docs/cadrage/04-hors-ligne-et-synchro.md` (ce qui marche pendant une coupure, ce que le poste garde, la file d'envoi). Ce document dit
ce qui en est fait, décision par décision.*

## Brique 72 : l'application installable, qui s'ouvre et se consulte sans réseau (fait le 30/09/2026)

**H1. L'application s'installe, et ses écrans se gardent sur le poste** (par délégation). Un manifeste
(`web/public/manifest.webmanifest`, ses icônes dans `web/public/icones/`) et un service des écrans
(`web/public/sw.js`) : il garde les **écrans** (pages, scripts, styles, icônes), **jamais les données**
— l'API (`/v1`) ne passe jamais par lui. Réseau d'abord : en ligne, la dernière version (gardée au
passage, pour qu'un écran périmé ne s'ouvre jamais sans réseau) ; sans réseau, celle gardée. L'entrée (« / »), la
page qui installe (l'entreprise ; jamais le Cabinet chez qui ne l'ouvre pas) et ce qu'elles chargent se gardent dès
l'installation, sans rien retélécharger (brique 118, `docs/leger.md` : les fichiers portent leur empreinte et le
navigateur les garde). La proposer, la rouvrir, ses raccourcis : `docs/telephone.md`, « Installer SkanFact » (1.390.440).

**H2. Sur « mon ordinateur », la session se garde dans le navigateur ; sur l'ordinateur d'un autre,
dans l'onglet seulement** (par délégation). Jusqu'ici la session vivait dans l'onglet : l'application
refermée demandait de se reconnecter, et ne pouvait donc pas se rouvrir sans réseau. La case « je suis
sur le poste de quelqu'un d'autre » de l'entrée décide : cochée, rien n'est gardé (03 § 6). Le serveur
ferme toujours une session inactive (12 heures, 30 minutes sur l'ordinateur d'un autre). Se
déconnecter efface ce que le poste gardait, même sans réseau ; **une autre personne** qui se connecte
aussi (H8, qui remplace « une nouvelle connexion efface tout »).

**H3. Une copie de l'entreprise, chiffrée, sur « mon ordinateur » seulement** (par délégation). Après
chaque lecture et chaque enregistrement, le point de contact garde ce que le serveur a (les objets du
dossier et leurs révisions), chiffré en AES-GCM par une clé de l'appareil que le navigateur ne laisse
jamais sortir (`extractable: false`), dans la base du navigateur (`web/public/plateforme/poste.js`).
Sans réseau, l'entreprise s'ouvre dessus, et l'entrée ouvre d'elle-même la dernière entreprise dont le
poste a une copie. **Limite honnête** (04 § 2) : le chiffrement protège un disque volé, pas un poste
allumé et ouvert ; la parade, c'est de retirer l'appareil (brique 74, H9). **À VÉRIFIER** (04 § 11.2) :
le stockage persistant, que Chromium n'accorde pas à une page non installée.

**H4. Le bandeau dit ce qu'on voit et ce qui attend** (par délégation). Sans réseau : « Hors ligne
depuis 14 h 32. Tu consultes la copie de ce poste, du 30/09/2026 à 11 h 58. » (ou « Ce que tu vois
reste à l'écran » si la page était ouverte avant la coupure), puis ce qui attend (brique 73 : « Un
changement attend le réseau : gardé sur ce poste, il partira seul à son retour. »). Le réseau revenu sur une copie : « Recharger ». Sans copie : la raison,
et « Réessayer ». Le menu des entreprises reste ouvert sans réseau (l'entreprise ouverte), pour que
« Se déconnecter » y soit toujours.

Le Cabinet a son hors-ligne depuis la 1.104.0 (en consultation : H14, en fin de document).

**Les tests** (`tests/web/hors-ligne.test.ts`, dans un vrai navigateur ; le réseau se coupe pour de
vrai — le serveur s'arrête et revient au même port, car le service des écrans passe à côté de la
coupure que le navigateur simule) : la copie est sur le poste, le nom d'un client ne s'y lit pas, la
clé n'est pas exportable, et une relecture la refait ; sans réseau, la page se recharge et l'entreprise
se consulte, le bandeau le dit ; l'application refermée se rouvre depuis l'entrée ; le réseau revenu,
« Recharger » montre ce qu'un autre a ajouté ; se déconnecter sans réseau efface la copie, sa clé et la
session ; une page mise à jour vue en ligne est celle qui s'ouvre sans réseau ; sur l'ordinateur d'un
autre, rien n'est gardé et l'écran le dit ; par l'entrée, la case décide où vit la session, et une
nouvelle connexion efface les copies de la précédente.

## Brique 73 : enregistrer sans réseau (fait le 30/09/2026)

**H5. Ce qui attend, c'est l'état enregistré, par rapport à la copie** (par délégation). Le cadrage
(04 § 4) décrit une file de GESTES. Sur la plateforme, l'écran est celui de la v10, qui enregistre
l'ÉTAT de son dossier : le point de contact envoie ce qui diffère de ce que le serveur a, objet par
objet, avec la révision qu'il en connaît (01 R15). Sans réseau, sur « mon ordinateur », c'est donc cet
état qui se garde (chiffré comme la copie), et la copie reste la base : ses révisions disent au
serveur ce que le poste avait vu. Les garanties du cadrage tiennent : **rien ne se perd** (gardé avant
que l'écran ne continue, relu si la page se recharge ou se rouvre sans réseau), **rien ne se double**
(un objet enregistré ne diffère plus de ce que le serveur a), **jamais deux versions d'un même brouillon
fusionnées en une troisième** (la version du serveur gardée, l'autre mise de côté dans le dossier et dite ; une pièce
émise et une fiche se fusionnent depuis la 1.390.384, voir H16).
Sur l'ordinateur d'un autre, rien ne se garde : un enregistrement sans réseau est refusé, et la v10 le
dit (« Rien n'a été enregistré »).

**H6. Au retour du réseau, ça part seul** (par délégation) : dès que le navigateur retrouve le réseau
(et toutes les 30 secondes tant que quelque chose attend), l'écran réenregistre ; à l'ouverture avec le
réseau, ce qui attendait part d'abord, et une pièce changée ailleurs se fusionne de même (le point de
contact fait ce que la v10 fait). Le bandeau le dit : « Le réseau est revenu : tes 2 changements faits
hors ligne sont enregistrés. Une pièce avait changé ailleurs : la version du serveur est gardée, la
tienne est mise de côté, rien n'est perdu. » Il compte ce que la personne a fait (pièces et fiches),
jamais les réglages du dossier qui changent avec elles.

**H7. Ce qui attend le réseau ne se perd pas sans qu'on le demande** (par délégation) : se déconnecter
avec des changements qui attendent pose d'abord la question (« Attendre le réseau » ou « Me déconnecter
quand même ») ; une facture ou un avoir ne s'émet jamais sans réseau (04 § 3.3 : son numéro et son sceau
viennent du serveur) — l'écran propose de l'enregistrer en brouillon.

**Les tests** (`tests/web/hors-ligne-envoi.test.ts`, à la souris, le serveur arrêté pour de vrai) : un
client créé sans réseau — aucune fenêtre « Rien n'a été enregistré », le bandeau dit « Un changement
attend le réseau », gardé chiffré, encore là après un rechargement, parti seul au retour du réseau, et
rien de doublé à la réouverture ; un client changé sans réseau et ailleurs, la page ouverte (la v10
dit « Modifications des deux côtés ») comme rouverte plus tard (le bandeau le dit) : la version du
serveur gardée, la mienne dans ce que le dossier met de côté ; se déconnecter avec des changements qui
attendent : la question, « Attendre le réseau » ne perd rien, et ça part au retour.

**Reste à faire** : la remise en quarantaine des écritures du Cabinet d'un appareil retiré (la consultation : H14 ; la saisie au brouillard : H15). (Le stockage persistant et la durée
des droits hors ligne : brique 75, H11 et H12.)

**H8. Ce que le poste garde est à une personne, pas à une session** (par délégation, 30/09/2026 ; défaut
trouvé en relisant la brique 73). Une coupure de plus de 12 heures ferme la session au serveur : à la
reconnexion, l'entrée demande de se reconnecter. Si une nouvelle connexion effaçait le poste (ce que
disait H2), les changements faits hors ligne se perdaient à ce moment précis. Désormais, l'entrée note
à qui est ce que le poste garde : la même personne, reconnectée, le retrouve et ce qui attendait part ;
une autre personne qui se connecte sur ce navigateur le trouve effacé. Test : la session finie au
serveur pendant la coupure, la personne se reconnecte par l'entrée, et son client créé sans réseau
arrive au serveur ; Amel reconnectée retrouve sa copie, Béchir connecté ensuite la trouve effacée.

## Brique 74 : tes appareils ; l'appareil retiré efface ce qu'il garde (fait le 30/09/2026)

**H9. Un appareil perdu, volé ou donné se retire, et oublie tout à sa reconnexion** (par délégation ;
04 § 7, 03 § 6). Paramètres → Données et sécurité → « Tes appareils » : chaque navigateur ou
téléphone où la personne s'est connectée, sous un nom qu'on lit (« Chrome sur Windows », donné par
l'entrée à la connexion), sa dernière activité, celui où l'on est marqué (il ne se retire pas d'ici :
on s'en déconnecte). « Retirer… » demande d'abord (« « Chrome sur Windows » ne pourra plus rien ouvrir,
et ce qu'il garde s'effacera à sa prochaine connexion. »), puis « Oui, le retirer » : ses sessions se
ferment. Quand l'appareil retiré se présente ensuite, le serveur ne dit pas seulement « connecte-toi » :
il dit **qu'il est retiré, et d'effacer** (`effacer: true`, par l'empreinte du jeton : 0043). L'appareil
efface alors, avant toute autre chose (sauf remettre ce qui attendait le réseau : H10), ce que le poste
garde (la copie, ce qui attendait, leur clé, la session) : l'écran de l'entreprise le fait, et l'entrée,
si c'est elle qui l'apprend, y passe d'abord (quel que soit l'écran qui a appelé) ; puis l'entrée le
dit : « Cet appareil a été retiré de
ton compte : ce qu'il gardait pour travailler sans réseau est effacé ; reconnecte-toi pour
continuer. » Une fois effacé, le poste ne lit ni n'écrit plus rien jusqu'au départ de la page (`poste.js`,
`efface`) : une lecture partie juste avant ROUVRAIT la base après sa suppression et la recréait, et l'entrée
disait « effacé » d'une base encore là (vu par les tests sur GitHub, 12/10/2026). Une suppression bloquée par
une lecture en cours est attendue un instant (2 secondes au plus) avant de partir. Une session simplement finie (12 heures sans rien faire) ne reçoit jamais cet ordre : ce
que le poste garde y reste, pour la même personne (H8). **Limite honnête** : un appareil qui ne se
reconnecte jamais garde sa copie, chiffrée (H3) ; le retirer ne l'atteint qu'à sa reconnexion.
Ce qui attendait le réseau n'est pas perdu : il est d'abord remis au serveur, en quarantaine (H10).

**Les tests** : par l'API (`tests/socle/appareils.test.ts`) — la liste ne montre que ses appareils,
celui-ci marqué, un retiré dit ; le jeton d'un appareil retiré reçoit l'ordre d'effacer, une session
fermée jamais ; à la souris (`tests/web/appareils.test.ts`) — le bureau voit ses trois appareils,
retire le portable après la question ; le portable, rouvert sur son entreprise, se retrouve à
l'entrée, sans copie ni session, et l'entrée le dit ; le Mac, retiré à son tour et rouvert par
l'entrée, pareil, puis se reconnecte avec le code et revient comme un appareil neuf, au nom lisible.

## Brique 74 bis : la quarantaine (fait le 30/09/2026)

**H10. Ce qu'un appareil retiré avait fait hors ligne est remis, jamais appliqué d'office ; le
propriétaire décide** (par délégation ; 04 § 7 : « reçus mais mis en quarantaine, jamais appliqués
d'office… rien n'est perdu, rien n'est cru sur parole »). Quand le serveur dit à un appareil qu'il est
retiré, l'écran de l'entreprise remet d'abord au serveur ce qui attendait le réseau (les changements,
par rapport à ce que le poste avait vu), PUIS efface ce que le poste garde. Si l'application se rouvre
sur l'entrée, l'entrée passe par l'entreprise gardée pour que cette remise ait lieu. Si la remise ne
passe pas (le réseau retombe, le serveur trébuche), **rien ne s'efface** : l'écran le dit, et
« Réessayer » recommence. Le serveur n'accepte une remise que par le jeton d'une session encore
ouverte au retrait, dans une entreprise dont la personne est membre, une seule fois par session
(0044) ; l'entrée dit ensuite à l'appareil combien de ses changements sont mis de côté.

Chez l'entreprise : à l'ouverture, le bandeau dit « Un appareil retiré a remis 2 changements faits
hors ligne : ils attendent ta décision. » ; « Voir » mène à Paramètres → Données et sécurité →
« Remis par un appareil retiré » : qui, depuis quel appareil, quand, et chaque changement en clair
(« Client « Café des Arts » ajouté »). **Accepter** applique chaque changement comme s'il arrivait
maintenant, avec la révision que l'appareil avait vue : ce qui a changé depuis (ou que le serveur
refuse, une facture émise par exemple) est **mis de côté et dit**, la version du serveur gardée —
jamais deux versions fusionnées en une troisième. **Rejeter…** demande d'abord, puis n'applique rien.
Dans les deux cas la remise reste au serveur, décidée, et ne se réécrit jamais. Décident ceux qui
enregistrent le dossier (propriétaire, administrateur).

**Limite honnête** : seule l'entreprise ouverte (ou gardée pour l'entrée) remet ce qui l'attendait ;
un poste qui aurait des changements en attente dans deux entreprises à la fois (ce que l'écran ne
permet pas sans réseau) ne remettrait que ceux de la première.

**Les tests** : par l'API (`tests/socle/quarantaine.test.ts`) — remis, jamais appliqué d'office ; renvoyé,
rien ne se double ; un jeton valable, une session fermée avant le retrait, une entreprise d'un autre :
rien ; l'entrée dit le nombre remis ; accepté, c2 et le réglage s'appliquent, c1 changé depuis est mis
de côté et dit ; décidé une fois ; jamais réécrit ; rejeté, rien ne s'applique ; une autre entreprise ne
voit rien, même dans la base. À la souris (`tests/web/quarantaine.test.ts`) — le portable perdu, rouvert
sur l'entrée : une remise qui échoue n'efface rien et le dit ; « Réessayer » remet, efface, et l'entrée
le dit ; au bureau, le bandeau, « Voir », le panneau, « Rejeter… » qui demande, « Accepter » : le client
créé arrive, le renommage (changé depuis au bureau) est mis de côté et dit, et l'écran rechargé montre le
client arrivé.


## Brique 75 : les limites du hors-ligne (fait le 30/09/2026)

**H11. On garde ce qu'on enregistre sans réseau, même si le navigateur ne promet rien** (décidé par délégation le
23/12/2026, 1.390.384 ; le contraire de la première règle, 04 § 4). Le navigateur peut vider ce qu'un site garde (Safari
après sept jours sans visite, Chromium quand le disque se remplit) : sur « mon ordinateur », le poste lui demande le
**stockage persistant**, accordé en général à l'application installée. Refusé, la première règle ne laissait que
**consulter** : dans l'essai du 23/12, un plombier au téléphone et une boutique en pleine vente perdaient à coup sûr, à la
page fermée, ce que le navigateur aurait gardé presque toujours. Désormais le poste **garde** dans les deux cas, et le bandeau
dit ce qui pourrait l'effacer d'ici le retour du réseau (« D'ici là, ne vide pas les données de ce navigateur : elles y
sont. »). La caisse sans réseau suit la même règle. **À VÉRIFIER** (04 § 11.2) : ce que chaque navigateur accorde (Chromium
ne l'accorde pas à une page non installée et peu visitée ; Safari et Firefox restent à mesurer), et ce que le cahier des
charges NACEF demande à une caisse qui vend sans réseau dans un navigateur.

**H12. Les droits gardés hors ligne valent 72 heures** (par délégation ; 04 § 7, 03 D8). Le poste
note le dernier contact avec le serveur (une réponse, pas le simple retour du réseau : un portail
d'hôtel ou un serveur en panne n'en sont pas). Plus de 72 heures après, **rien de neuf ne
s'enregistre** sans réseau, le temps que le serveur revoie les droits ; on consulte, et ce qui
attendait **partira** au retour. Le bandeau et la fenêtre le disent (« Plus de 72 heures sans contact
avec le serveur : rien de neuf ne s'enregistre sur ce poste tant qu'il n'a pas revu tes droits ; tu
consultes. »). Le serveur revenu, le compte repart. (La caisse aura 7 jours, avec la caisse.)

**Les tests** (`tests/web/hors-ligne-limites.test.ts`, à la souris, le serveur arrêté pour de vrai) :
un navigateur qui ne promet pas de garder — un client créé sans réseau se garde quand même, le bandeau
dit de ne pas vider les données, la page rechargée le montre encore, et il part au retour (1.390.384) ; l'application qui demande à garder (un premier lancement) — accordé, elle enregistre ;
à 71 heures on enregistre encore, à 72 heures et 5 minutes non, et le bandeau dit à la fois ce qui
attend et la limite ; le réseau revenu sans le serveur ne remet pas le compte à zéro ; le serveur
revenu, ce qui attendait part (avec ce qui était resté à l'écran), et le compte repart. Les parcours
hors ligne des briques 72 à 74 bis jouent l'application installée (le stockage persistant accordé).

## Brique 76 : un membre retiré (fait le 30/09/2026)

**H13. Une personne retirée de l'équipe : ses postes effacent ce qu'ils gardaient de CETTE entreprise,
après avoir remis ce qui l'attendait** (par délégation ; 03 D8 : « un membre retiré voit les données
de cette entreprise effacées de ses postes à leur reconnexion »). Quand son poste rouvre l'entreprise
avec le réseau, le serveur ne la lui montre plus : l'écran remet d'abord ce qui l'attendait (en
quarantaine, comme un appareil retiré, H10 : sa session est valable, et la base vérifie qu'elle a été
membre et ne l'est plus, 0045), puis efface la copie, ce qui attendait et le souvenir de cette
entreprise — **les autres entreprises du poste restent** —, et le bandeau le dit (« Cette entreprise ne
t'est plus ouverte (tu as été retiré de son équipe, ou elle n'existe plus) : ce que ce poste en gardait
est effacé, et ton changement fait hors ligne est remis à son propriétaire, qui décidera. »), avec
« Continuer », qui mène à l'entrée. Une remise qui échoue n'efface rien, et l'écran le dit. Le
propriétaire décide de la remise comme pour un appareil retiré.

**Les tests** : par l'API (`tests/socle/quarantaine.test.ts`) — encore membre, rien n'est reçu ; retiré,
sa session valable remet ; jamais membre, rien ; le propriétaire voit qui et depuis quel appareil. À la
souris (`tests/web/membre-retire.test.ts`) — Karim, administrateur de l'épicerie et patron de sa propre
entreprise, crée un client sans réseau ; Nadia le retire ; son portable rouvre l'épicerie : une remise
qui échoue n'efface rien, « Réessayer » remet, la copie et l'attente de l'épicerie s'effacent (celle de
son entreprise reste), l'entrée ne la rouvrira plus sans réseau, et « Continuer » ouvre son entreprise ;
Nadia voit la remise.

## Brique 108 : le compte juste des changements en attente (fait le 01/10/2026)

Sans réseau, le bandeau dit combien de changements attendent. Le parcours du jalon J2 a montré « 2 changements
attendent le réseau » pour un seul client noté hors ligne. Le second était un achat fait plus tôt, sur l'autre
poste : la v10 crée un achat sans sa devise et la lui pose au chargement suivant (`migrateData`, 10.1.0 : la
devise de la société, au taux de 1). Sur le poste qui rouvrait le dossier, ce retouchage partait avec le premier
enregistrement et se comptait comme un geste de la personne : une phrase affichée que rien ne tient.

Un achat naît maintenant avec sa devise, comme le chargement la lui aurait posée (`web/v10/compte-hors-ligne.txt`) :
rien ne change d'un millime, il n'y a plus rien à retoucher, et le bandeau dit « Un changement attend le réseau ».
Le parcours J2 l'exige mot pour mot ; sa preuve retire la devise à la naissance de l'achat, et le parcours tombe.

Un filtre plus large (ne pas compter une fiche qui n'a fait que changer de place dans sa liste) a été essayé puis
retiré : il ne faisait rien tomber, donc rien ne le justifiait. D'autres retouchages du chargement pourraient
exister sur d'autres objets anciens : chacun se corrige à la naissance de l'objet, quand un parcours le montre.

## 1.104.0 : le Cabinet se consulte sans réseau (fait le 22/10/2026)

**H14. Le Cabinet emporte tous ses dossiers, l'exercice en cours, et se consulte sans réseau ; rien ne s'y fait sans
lui** (par délégation ; 04 § 2 : « les dossiers qu'on choisit d'emporter, par défaut ses dossiers confiés, exercice en
cours »). Sur « mon ordinateur » seulement (sur l'ordinateur d'un autre, rien n'est gardé, comme pour l'entreprise) :

- chaque page du Cabinet lue avec le réseau se garde **chiffrée** sur le poste (la même clé que l'entreprise, non
  extractible, H3), page par page ; un refus du serveur (une paie que le client n'a pas confiée) se garde aussi, pour
  dire le même refus sans réseau ;
- quatre secondes après l'ouverture, le Cabinet **emporte** en arrière-plan le livre de l'année de chacun de ses
  dossiers, un dossier après l'autre, au plus toutes les six heures ; le réseau qui tombe en route l'arrête,
  l'ouverture suivante reprend. Le choix des dossiers à emporter (au lieu de tous) viendra si un cabinet en a trop ;
- sans réseau, le bandeau dit depuis quand, de quand date la copie consultée, et qu'« enregistrer demande le
  réseau » ; une page jamais lue le dit (« ouvre-la une fois avec le réseau pour la consulter ensuite sans lui ») ;
  un geste refusé dit que **rien n'a été fait**. Le Cabinet se recharge et se rouvre depuis l'entrée sans réseau ;
  le réseau revenu, « Recharger » ;
- « Se déconnecter » est au pied de la barre du Cabinet (il était caché dans les réglages) : la session se ferme,
  et ce que le poste gardait s'efface. Une session refusée par le serveur efface aussi le poste.

Défaut trouvé en route : deux lectures au même instant créaient chacune leur clé, et la copie ne se relisait plus
après un rechargement ; la clé naît maintenant une seule fois. Le bandeau, enfin, recouvrait le haut du Cabinet :
la page se pousse dessous, sans barre de défilement.

**Les tests** (`tests/web/cabinet-hors-ligne.test.ts`, à la souris) : le Cabinet emporte ses dossiers, chiffrés ;
sans réseau, le livre se consulte (« 1 écriture de l'exercice attend au brouillard »), la page se recharge, une page
jamais lue le dit, l'entrée rouvre le Cabinet ; le réseau revenu, on recharge ; « Se déconnecter » efface le poste.

**Reste à faire** : saisir au brouillard sans réseau (fait en 1.105.0 : H15).

## 1.105.0 : la saisie au brouillard du Cabinet sans réseau (fait le 22/10/2026)

**H15. Sans réseau, le Cabinet saisit au brouillard ; la pièce part seule au retour, une fois ; valider attend le
serveur** (par délégation ; 04 § 2 et § 4, vision § 4.5 : le comptable avance sa saisie pendant une coupure). Aux mêmes
conditions que l'entreprise (« mon ordinateur », un navigateur qui promet de garder, moins de 72 heures sans le serveur :
H11 et H12 ; sinon le refus dit pourquoi, et rien n'est enregistré) :

- « Enregistrer en brouillard » garde l'écriture sur le poste, **chiffrée**, avec un identifiant que le poste choisit ;
  elle se montre au brouillard, marquée « attend le réseau », se reprend dans la grille et se supprime ; elle tient au
  rechargement ; le bandeau compte les écritures qui attendent ;
- **valider demande le réseau** (le numéro naît au serveur, et ne se promet pas) : « Enregistrer et valider » le dit
  AVANT d'écrire, la pièce reste dans la grille ; au menu, « Valider cette écriture » est grisé et dit quand il
  viendra ; les lots ne la comptent pas ;
- au retour du réseau (ou à la réouverture du Cabinet avec le réseau), les écritures partent une après l'autre. Une
  réponse perdue en route la fait renvoyer : le serveur reconnaît son identifiant et ne la prend **qu'une fois**
  (`compta.saisir_une_fois`, 0163 ; un identifiant d'une autre entreprise est refusé). Les droits et les contrôles de
  la saisie valent comme en ligne ;
- **refusée** au retour (la période validée entre-temps, le mandat arrêté…), elle reste au brouillard **de ce poste**,
  avec la raison du serveur sur sa ligne : on la corrige dans la grille (elle repart) ou on la supprime. Rien ne se
  perd sans qu'on l'ait décidé ;
- « Se déconnecter » efface ce que le poste garde : s'il reste des écritures à envoyer, la fenêtre le dit, avec leur
  nombre, et le bouton dit qu'on les perd.

Limite assumée : un appareil **retiré** (H9) efface le poste sans rien envoyer ; l'entreprise remet d'abord ce qui
attendait en quarantaine (H10), le Cabinet pas encore. Le compte « à valider » du portefeuille (Dossiers) ne compte que
ce que le serveur a.

En route, deux preuves de l'entreprise (la lecture d'une photo sans pièces jointes, le bouton du justificatif absent)
sont retirées : depuis la 1.89.0, le serveur garde les pièces jointes, et la garde qu'elles protégeaient ne se joue plus.
Le test de la messagerie redevient discriminant : une pièce demandée qui arrive le fil ouvert, sans autre message à
lire, est dite lue.

**Les tests** : par l'API (`tests/compta/saisie.test.ts`) — la même écriture renvoyée n'entre qu'une fois, même modifiée
entre-temps ; l'identifiant pris par une autre entreprise est refusé ; la lecture seule ne saisit pas ; les contrôles
valent. À la souris (`tests/web/cabinet-saisie-hors-ligne.test.ts`, le serveur arrêté pour de vrai) — le parcours entier
(garder, griser, corriger, supprimer, recharger, se déconnecter qui prévient, le retour qui envoie avec l'identifiant du
poste, valider ensuite ; une écriture refusée qui garde sa raison) ; le Cabinet fermé sans réseau et rouvert avec, qui
envoie à l'ouverture ; un navigateur qui ne promet pas de garder, qui refuse et dit pourquoi.

**Reste à faire** : la remise en quarantaine des écritures d'un appareil retiré ; les autres gestes du Cabinet sans
réseau (la banque, la paie, les déclarations) restent en ligne, et le disent.

## 1.134.0 : les mots d'une page sans réseau (UX 2, fait le 23/10/2026)

Sous le bandeau « Hors ligne depuis… », une page qui demande le serveur disait « Le serveur ne répond pas : vérifie ta
connexion, puis réessaie. », ce qui fait chercher une panne chez SkanFact. Quand le poste n'a pas de réseau du tout
(`navigator.onLine` faux), la lecture dit « Pas de réseau pour lire cette page : réessaie quand la connexion revient. » et
un geste « Pas de réseau : rien n'a été fait. Refais ce geste quand la connexion revient. » (`pont.js`, `pont-cabinet.js`) ;
un serveur qui ne répond pas, le réseau présent, garde l'ancienne phrase. La messagerie et la boîte du cabinet gardent
leur titre, le disent (« Pas de réseau : la messagerie attend la connexion. ») et se relisent dès le retour du réseau
(`docs/messagerie.md`). Tenu par `tests/web/messagerie.test.ts`, preuves « ux2 134 ».

## 1.136.0 : l'ouverture qui tarde, ou que le serveur refuse (UX 2, fait le 23/10/2026)

La recette du 23/10/2026, le serveur ralenti puis mis en erreur par le navigateur : pendant une ouverture lente, le
Cabinet restait **tout blanc**, et l'entreprise montrait une barre sans menu ni contenu ; rien ne disait que ça venait.
Une erreur du serveur à l'ouverture (une 500 sur le dossier ou le portefeuille) laissait la page blanche **pour toujours**
(l'erreur ne remontait à personne). Désormais (`poste.js`, « L'ouverture », appelée par `pont.js` et `pont-cabinet.js`) :

- au-delà de 400 ms (une ouverture rapide ne clignote pas), la page dit « Ouverture de ton entreprise… » (ou « de ton
  cabinet ») ; au-delà de 10 secondes : « C'est plus long que d'habitude : la connexion est peut-être lente. Rien n'est
  perdu ; la page s'ouvre dès que le serveur répond. » La réponse venue, le message s'en va ;
- refusée par le serveur, la page dit « SkanFact n'a pas pu ouvrir ton entreprise. », la raison du serveur, que rien
  n'est perdu, et offre « Réessayer » (qui recharge) et « Voir la page d'état » (`/etat`). Ce qui attendait le
  réseau et que le serveur refuse ne ferme plus l'ouverture (H21) ;
- sans réseau, rien ne change : la copie du poste s'ouvre, ou le bandeau dit pourquoi (`sansCopie`, qui retire le
  message d'ouverture).

Vu à l'écran (ordinateur et téléphone). Tenu par `tests/web/ouverture.test.ts` (les réponses retenues, puis refusées, par
le navigateur), cinq preuves « ux2 136 ».

(1.137.0) Après l'ouverture : au Cabinet, la carte « Ce mois-ci » du Suivi d'un dossier disparaissait sans rien dire
quand le serveur refusait de la lire. Elle dit « Ce mois-ci n'a pas pu se lire. », la raison, et « Réessayer », qui la
relit ; un mandat qui ne confie pas les livres la retire, comme avant (`web/v10/ce-mois-cabinet.txt`). Tenu par
`tests/web/ouverture.test.ts`, deux preuves « ux2 137 ».

(1.138.0) La passe sur tout le Cabinet, chaque lecture du serveur mise en erreur après l'ouverture : la Comptabilité d'un
dossier et la Production disaient l'erreur sans bouton (il fallait recharger la page) ; elles disent « La comptabilité
(ou la production) n'a pas pu se lire. », la raison, et « Réessayer ». Les Échéances disaient « Aucune échéance à suivre
pour l'instant » d'une lecture qui avait échoué : elles disent « Le calendrier n'a pas pu se lire », que rien n'est
perdu, et « Réessayer » (`web/v10/etats-cabinet.txt`). L'entreprise, elle, tient : ses données sont là dès l'ouverture,
et « Mon comptable » disait déjà l'erreur avec « Réessayer ». Tenu par `tests/web/ouverture.test.ts`, trois preuves
« ux2 138 ». Dans la console, chaque écran disait déjà la panne avec « Réessayer » ; les deux listes des personnes
d'un client (Support, Nos échanges) l'ont désormais aussi.

(1.141.0) Une page déjà close par un bandeau qui dit pourquoi (un appareil retiré dont la remise n'a pas passé, une
entreprise qui n'est plus ouverte) ne reçoit plus, par-dessus, la page « SkanFact n'a pas pu ouvrir… » : son « Réessayer »
suffit (rouge de GitHub sur la 1.138.0, `tests/web/quarantaine.test.ts` ; preuve « ux2 141 »).

**1.142.0 (23/10/2026)** — deux vieilles preuves de la visite guidée ne tombaient plus : depuis « une seule proposition
par ouverture » (1.129) et l'Accueil d'une entreprise qui travaille (1.139), le défaut qu'elles réintroduisaient était
tu par une autre garde. La preuve « reposée à chaque redessin » le réintroduit en entier (reprise forcée), et la lecture
pour le support vérifie aussi que l'Accueil du dossier n'invite pas à sa visite.

**1.144.0 (24/10/2026)** — la saisie du Cabinet sans réseau tombait sur GitHub vers 23 h 30 UTC : ses données étaient
datées au jour de Tunis (déjà le 24), son navigateur d'essai tournait en UTC (encore le 23), et l'écriture de banque du
jour paraissait dans le futur. L'application lit le jour de qui travaille, ce qui est juste à Tunis ; c'est le test qui
mentait. Les sept parcours qui datent leurs données au jour de Tunis ouvrent maintenant leur navigateur à Tunis.
Reproduit avec un navigateur réglé sur un autre jour, puis vert.

## 1.266.4 : le pointage se fusionne case par case (fait le 03/11/2026)

Sur un conflit d'enregistrement (en ligne ou au retour du réseau), le pont rend avec la version du serveur ce que la page
en avait (`ancetre`, lu avant de relire). La fusion du pointage (`fusionnerPointage`, core.js) s'en sert pour distinguer
une case effacée d'une case jamais posée ; une même case changée des deux côtés garde la version du serveur, l'autre est
mise de côté et dite. Au retour du réseau, le pointage fusionné repart dans la révision du serveur (sinon il se faisait
refuser de nouveau). Détail : `docs/paie.md`, « Les corrections urgentes du Personnel ».

## 1.390.384 : la fusion part de ce que les deux avaient en commun (fait le 23/12/2026)

**H16. Ce qu'un seul poste a changé n'est pas un désaccord, et deux paiements s'ajoutent** (par délégation, essai du
23/12/2026 : Mongi au téléphone, Emna au bureau). Dès qu'un enregistrement revenait en conflit, `mergeData` (core.js)
comparait la version du poste à celle du serveur **sans regarder celle de départ** : tout ce qui différait reprenait la
version du serveur. Un paiement noté sans réseau se perdait parce qu'un autre appareil avait créé un client ; deux paiements
notés au même moment sur la même facture, même en ligne, n'en laissaient qu'un ; et la fenêtre disait « ton travail a été
conservé ». Désormais `ancetre` (ce que la page avait vraiment du serveur, 1.266.4) sert à tout le dossier :

- changé d'un seul côté : ce changement reste, rien ne s'annonce ; retiré par l'autre et intact ici : la pièce ne revient pas ;
- une fiche (client, article, fournisseur, salarié…), la fiche société, une facture émise ou un achat changés des deux côtés :
  champ par champ. Le même champ des deux côtés garde la version du serveur, l'autre est mise de côté et dite ;
- les **paiements**, les relances, les contacts sont des faits : ils s'ajoutent. Un paiement qui dépasserait ce qui reste dû
  (le même, noté par les deux) n'entre pas, et la fenêtre le **nomme** avec son montant et sa date ;
- un **brouillon** reste entier (la page fait choisir, 1.155.0), comme un bulletin, une déclaration ou une écriture ;
- les parties qui n'étaient pas dans la fusion (commandes aux fournisseurs, listes de prix, ventes d'avant, réglages de la
  paie, clôture…) se perdaient sans un mot : elles suivent la même règle ;
- un devis (ou une autre pièce sans valeur fiscale) fait sans réseau au numéro qu'un autre a pris : celui qui n'est pas parti
  prend le numéro suivant, et l'écran le dit. Déjà envoyé, son numéro ne bouge pas : le doublon se signale.

Page ouverte ou rouverte plus tard, la même règle. **Un échec retire le message de succès** : le geste disait « ✓ payée
intégralement » (il n'attend pas le serveur) à côté de « Rien n'a été enregistré ».

Tests : `tests/moteur/fusion-trois-1390-384.test.ts` ; à la souris, deux appareils, `tests/web/deux-postes-1390-384.test.ts`.

**H17. Un écran demandé à sa page se garde quand même s'il est promis sans réseau** (1.390.468, par délégation). Le Catalogue ne part plus avec la
première ouverture : il se charge quand on l'ouvre. L'aide promet pourtant qu'il se lit sans réseau ; jamais ouvert sur ce poste, il
aurait dit « n'est pas encore sur ce poste ». Il vient donc de lui-même, trois secondes après le premier dessin, dès que le service des écrans a la main
(sinon il ne se garderait pas), et sans un mot s'il ne vient pas. La règle vaut pour tout écran à la demande que l'aide promet hors ligne : les
Relances suivent le même chemin (1.390.469), et les Garanties quand l'entreprise suit un article par numéro (1.390.472) : un client appelle, la
réponse ne dépend pas du réseau. Les icônes du catalogue aussi, dès qu'un article en porte une (1.390.482), et les fenêtres des factures d'avant SkanFact
dès qu'il y en a (1.390.497 ; celles des fournisseurs depuis la 1.390.498) : on encaisse chez le client, pas au bureau. « Elle est arrivée » aussi, dès qu'une
marchandise est attendue (1.390.508) : un conteneur se décharge au dépôt, où le réseau manque souvent. Les commandes fournisseurs et leurs réceptions aussi, dès
qu'il y en a une (1.390.512) : la livraison se compte au même endroit.

**H18. Ce qu'on est en train d'écrire survit à la réunion de deux postes** (par délégation, 01/01/2027, vu en jouant deux postes à la souris). Quand le
serveur répond qu'un autre poste a changé le même objet, la page réunit les deux dossiers (H16). Elle le fait au pire moment : au retour du réseau, ou juste
après un enregistrement, quand la personne écrit déjà la suite. La réunion rendait un dossier neuf et redessinait la page : tout ce qui était tapé s'effaçait
(un achat, un devis, les réglages, le message au comptable), et une fenêtre ouverte enregistrait dans un objet que le dossier n'avait plus. Un
paiement se perdait ainsi sous « payée intégralement ». Désormais (`resolveConflict`, app-1.js ; les fonctions, core-2.js) :

- **chaque objet garde sa place** (`garderLesObjets`) : la facture, le client ou les réglages qu'une fenêtre tient reçoivent ce que la réunion a décidé, et ce
  sont eux que le dossier porte. Ce que la fenêtre enregistre y entre ;
- **une page où l'on écrit ne se redessine pas** (`saisieEnCours`) : des changements pas enregistrés, une pièce neuve, ou une case qui ne dit plus ce que la page
  y avait écrit (écrire à son comptable, ou l'inviter, n'a pas de garde-fou). Le choix du client d'une pièce neuve prend quand même la fiche que l'autre vient de
  créer, et les réglages enregistrés ne sont plus une saisie : leur page se relit ;
- **ce que l'autre a changé reste** : la saisie montre encore les valeurs d'avant, et les écrit toutes. Une valeur restée celle d'avant n'a pas été choisie : elle
  reprend celle de la réunion (`changesParLaFusion`, `reprendreLaFusion`) ; une valeur tapée reste. Un devis renuméroté garde ainsi son numéro neuf. La règle
  cesse dès que la fenêtre ou la page se ferme, et la page enregistrée se relit. Les fenêtres d'avant fermées, elle ne vaut plus que pour ce que la page tient
  (sa pièce, ou ses réglages) : une fiche rouverte depuis montre ce que l'autre a écrit, et la remettre comme avant est un choix ;
- une page où l'on n'écrit rien se met à jour, et garde sa place ; un même brouillon changé des deux côtés fait toujours choisir, en haut de sa page (1.155.0).

Tests : `tests/moteur/reunion-objets-1390-516.test.ts` ; à la souris, `tests/web/deux-postes-saisie-1390-516.test.ts` ; preuves V240A à V241G.

**H19. Ce que l'autre poste enregistre arrive tout seul** (par délégation, 01/01/2027). La page relit ce qui a changé toutes les deux minutes, et au retour sur
l'onglet (1.388.46). Elle le savait donc, et demandait de recharger : ses listes et ses totaux dataient de l'ouverture tant qu'on n'avait pas pressé « Mettre à
jour ». Désormais ces nouvelles entrent dans la page d'elles-mêmes, et le bandeau n'existe plus :

- **quand** (`suivreLAutre`, app-2.js) : au changement de page, avant de la dessiner ; sinon dès que plus rien ne bouge depuis deux secondes, ni souris, ni doigt,
  ni clavier. Jamais sous la main : tant qu'on écrit, qu'on choisit une ligne ou qu'on la coche, qu'on surligne un texte, ou qu'une fenêtre, un menu, une bulle, une
  visite ou le scanner est ouvert (la liste est celle de « Retour » : `SkanRetour.dessus`), la page attend. La caisse ne se redessine pas : elle suit d'elle-même son
  catalogue (`docs/caisse.md`), par la même fonction ;
- **sans que la page se déplace** (`redessinerSurPlace`) : sa place, les bandes qu'on a fait glisser, les plis ouverts et le clavier restent où ils étaient, au
  téléphone aussi, où les tableaux redeviennent des fiches après chaque dessin. La première ligne qu'on lit reste sous les yeux : une facture arrivée au-dessus
  d'elle ne la pousse pas. Tout en haut de la page, la nouvelle se montre. Une pièce ouverte ne se redessine que pour ce qui la regarde : elle, ce qu'elle cite
  (son client, ses articles), ce qui la cite (la facture tirée d'un devis), ou la fiche de l'entreprise. Les réglages, l'aide et les messages au comptable, que pour
  un réglage ;
- **objet par objet** (`prendreDuServeur`, `modules/socle/pont/entreprise.js`) : ce qu'une fenêtre ou une page tient reste le même objet (H18), et chaque liste prend
  l'ordre du serveur. L'enregistrement suivant n'envoie donc que ce que ce poste a changé. Ce que l'ouverture avait complété ici (un réglage neuf, sa valeur de
  départ) n'est pas un changement d'ici ;
- **changé ici aussi, et pas encore parti** : rien n'est recouvert. L'enregistrement part tout de suite, et la réunion fait le reste (H16) ;
- **jamais tant qu'un changement d'ici attend encore** (gardé sans réseau, ou refusé au retour) : ce poste en a gardé l'état, sans ce que l'autre a fait depuis.
  Prises alors, les nouvelles de l'autre entraient dans la copie du poste et pas dans cet état : la page rouverte les croyait retirées ici, et effaçait au
  serveur le client que l'autre venait de créer (vu le 01/01/2027, avant toute mise en ligne) ;
- **le scanner** : un code que rien ne porte relit le catalogue sans attendre les deux minutes, et l'article créé au bureau se lit. Par-dessus une page qu'on
  remplit, seul ce qu'elle n'a jamais eu entre : aucune saisie ne peut l'écraser ;
- **sans attendre, pour ce qu'on vient d'apprendre ou de faire changer au serveur** : la pièce d'une demande d'accord entre avec sa demande, et de même sous une
  saisie ; la référence et le code QR que la TTN vient de donner, ce qu'on accepte de la remise d'un appareil retiré (`__suivreMaintenant`) attendent seulement la
  fin d'une saisie. Ces trois endroits demandaient encore de recharger.

Tests, deux postes à la souris : `tests/web/arrive-seul-1390-516.test.ts`, `tests/web/ailleurs-1388.test.ts` ; au doigt, `tests/web/arrive-seul-telephone-1390-516.test.ts` ;
preuves V241Q à V243E, V243L à V243O, V244P et V244Q. Sans attendre : `tests/web/sans-recharger-1390-516.test.ts`, preuves V250J à V250R.

**H20. Un réseau qui est là et ne donne plus rien, c'est une coupure** (par délégation, 01/01/2027, vu en figeant le réseau d'un téléphone). Une antenne saturée,
un tunnel, le wifi d'un hôtel : le navigateur se croit en ligne et attend une minute ou plus. L'application installée attendait avec lui devant un écran vide, alors
que tout est gardé sur le poste ; et ce qu'on venait d'enregistrer ne se gardait nulle part tant que la réponse manquait. Désormais (`poste.js`, « Le réseau qui se
tait ») :

- **rien n'est coupé, on n'attend plus** (`sansSilence`). La demande continue ; passé un délai sans que le serveur ait rien donné, à elle ni à une autre, la page
  fait comme sans réseau. Chaque morceau d'une réponse est un signe (`lireTexte`) : un gros dossier sur une connexion lente n'est pas un silence. Le silence
  constaté, les demandes suivantes attendent moins, jusqu'au prochain signe ;
- **les écrans** sortent de la réserve du service des écrans au bout de cinq secondes (`web/public/sw.js`). Celui qui arrive ensuite se range pour la fois suivante,
  avec tous ses fichiers ou pas du tout. L'entrée et la lecture du dossier laissent huit secondes au réseau, puis la copie du poste s'ouvre ;
- **une page ou un geste dont l'écran n'est pas encore sur le poste** (les garanties, l'import d'une facture) le dit, au lieu de rester sur « Un instant… ». La porte
  commune (`version-ecrans.js`, `sansAttendre`) attend six secondes, puis demande au serveur s'il répond : muet, chacun a la phrase qu'il dit sans réseau ; lent, on
  attend encore. L'écran qui finit par arriver sert au geste suivant, et la page s'ouvre seule au retour ;
- **ce qu'on enregistre** se garde sur le poste au bout de trois secondes, sans un mot : la réponse peut encore venir. Au bout de douze (plus, pour un gros envoi),
  la page se dit hors ligne. La page cachée ou fermée avant la réponse a tout gardé. Reçu deux fois, un changement ne compte qu'une : ses révisions le disent ;
- **seul ce qui se reçoit deux fois sans dommage** a un délai : un ticket porte son numéro, une écriture du Cabinet son identifiant. Une émission, elle, attend ; et
  elle ne part pas dans un silence déjà connu sans avoir demandé au serveur s'il répond (`repond`) ;
- **le retour se voit tout seul** : le navigateur n'a pas vu la coupure, il ne verra pas le retour. La page demande l'adresse la plus légère du serveur toutes les
  dix secondes, et fait alors ce qu'elle fait au retour du réseau. Les pages disent la même chose que la puce (`sansReseau`), jamais `navigator.onLine` ;
- **rien à recharger** : ouverte sur la copie, la page part de la marque de cette copie et prend ce que les autres ont fait depuis (H19). « Recharger » ne reste que
  si le serveur ne sait pas compléter cette copie-là. Une fois tout enregistré, le bandeau vert s'en va de lui-même. Les modules « à venir » se gardent avec le
  poste : rouverte sans réseau, la caisse paraissait ouverte.

Tests, derrière un relais qui retient les octets (`tests/reseau-fige.ts`) : `tests/web/reseau-qui-se-tait-1390-516.test.ts`, et la caisse,
`tests/web/caisse-reseau-muet-1390-516.test.ts` ; à la seconde près, avec une horloge qu'on avance, le poste (`tests/v10/poste-reseau-1390-516.test.ts`), le point de
contact (`tests/v10/pont-reseau-1390-516.test.ts`), la porte des écrans (`tests/v10/ecrans-a-la-demande-1390-516.test.ts`) et le service des écrans
(`tests/commun/service-des-ecrans.test.ts`) ; preuves V244R à V248D, V250S à V251D. Une réponse que la page
lit morceau par morceau, Chrome ne la rend plus toujours à Playwright (`response.json()` : « No data found ») : un essai la lit au passage, par `page.route`.

**H21. Un refus au retour ne retient ni le reste, ni l'ouverture** (par délégation, 01/01/2027). Un changement fait sans réseau peut être refusé au retour : le
comptable a clos le mois où un congé a été noté, un fournisseur n'existe plus, un droit est parti. Tout repartait d'un bloc : ce seul refus retenait le reste, et
l'application ne s'ouvrait plus du tout sur cet appareil (« SkanFact n'a pas pu ouvrir ton entreprise », pour toujours). Désormais (`modules/socle/pont/refuses.js`) :

- **chaque changement est jugé** : l'envoi se coupe par moitiés jusqu'à celui que le serveur refuse (une vingtaine d'envois pour deux cents changements). Le reste
  est enregistré. Un achat jugé avant son fournisseur, créé lui aussi sans réseau, se représente une fois le reste passé. Ce qui a changé ailleurs n'est pas un
  refus : la réunion en décide (H16) ;
- **le refusé est mis à part** sur ce poste, avec sa raison, et la page montre ce que le serveur a. Le bandeau le dit à chaque ouverture tant qu'il en reste ; « Voir »
  nomme chaque changement et dit pourquoi. « Réessayer » sert quand la raison est levée (la période rouverte, le droit rendu) ; « Abandonner » l'efface du poste,
  après une question. Se déconnecter le demande aussi, et un appareil retiré le remet avec le reste (H10) ;
- **la page restée ouverte** garde ce qu'on y ajoute, et le dit une fois : la fenêtre « Rien n'a été enregistré » ne répond plus qu'à un geste, jamais aux essais
  que l'application fait d'elle-même. « Voir » la rouvre, et le tri se fait ;
- **une panne n'est pas un refus** (le serveur qui redémarre, une maintenance, un écran trop ancien) : rien ne se trie. La page s'ouvre sur ce qui attend, et il part
  tout seul ;
- **ce qui attend porte la copie qu'il suit**. La copie du poste avance de son côté : une réunion relit le serveur. Comparé à cette copie plus neuve, ce qu'un autre
  venait de créer se lisait comme retiré ici, et l'application fermée à cet instant l'effaçait au serveur à sa réouverture.

Tests : à la souris, devant le vrai serveur, `tests/web/refus-au-retour-1390-516.test.ts` ; le tri, `tests/v10/refuses-1390-516.test.ts` ; preuves
V248E à V250I.

## 1.390.389 : une photo prise sans réseau attend

« Joindre et saisir à la main », sans réseau, perdait la photo : le ticket était à photographier une seconde fois. Elle
attend maintenant dans la page (`photosEnAttente`, app-1.js) et se joint d'elle-même au retour du réseau, que l'achat soit
encore à l'écran ou déjà enregistré. Elle ne se garde **pas** sur l'appareil : SkanFact fermé avant le retour du réseau, elle
est à reprendre, et le message le dit.

(1.390.391) Un achat seulement commencé, quitté et gardé sur l'appareil, la reçoit aussi : elle se jetait sans un mot. Elle
rejoint le brouillon, et la page qui le rouvre la montre (`photosDuBrouillon`). Une photo qui attend compte comme une saisie :
un achat neuf qui n'a qu'elle se garde en partant, ou se demande. Elle ne s'abandonne que si l'on jette l'achat ; s'il a disparu
autrement, SkanFact le dit. Et sans l'écran de la lecture (jamais ouvert sur ce téléphone, `docs/leger.md`), la photo prend
le même chemin qu'une lecture manquée : « Joindre et saisir à la main », ou « Réessayer » avec la même photo.
