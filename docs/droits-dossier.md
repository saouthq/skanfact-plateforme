# Les droits geste par geste dans le dossier

*30/09/2026, brique 99. Le cadrage fait foi : `docs/cadrage/03-droits.md` § 2.1 (les gestes, module par module). Décisions prises par délégation, le 30/09/2026.*

## Ce qui ne marchait pas

Le dossier que l'interface de la v10 tient se lisait et s'écrivait **en entier**, par le propriétaire et
l'administrateur seulement. Un commercial, une comptable interne, une personne de la paie ne pouvaient pas
utiliser l'application. Et la première facture d'une entreprise (qui crée sa série de numéros) ne s'émettait que
par le propriétaire.

## Ce que fait la brique 99

**D1. Le dossier se découpe en parties** (`serveur/v10/droits.ts`) : chaque liste (les pièces, les clients, le
catalogue, les salariés…) et chaque champ de la racine (la fiche société, les compteurs…) a un geste pour la lire
et un pour l'écrire, pris dans les gestes des modules (03 § 2.1). Une partie sans règle n'est lue et écrite que
par le propriétaire et l'administrateur (la valeur qui ne donne rien de plus). Une liste vide, que l'écran écrit
comme un champ de la racine, garde la règle de sa liste. Les règles ont une empreinte, dans le profil de la relecture
par différence : une copie gardée sous d'autres règles repart en entier (1.266.6 ; sans elle, une partie ouverte à un
rôle ne lui arrivait qu'au prochain changement de chaque objet).

| Partie | Qui la lit | Qui l'écrit |
|---|---|---|
| Pièces de vente, contrats récurrents, modèles, textes, affaires | ventes (P, A, C ; I et L voient) | P, A, C |
| Heures notées sur les affaires (depuis 1.266.6) | ventes (P, A, C ; I et L voient) | P, A, C |
| Clients | ventes | P, A, C |
| Catalogue, listes de prix | P, A, M ; C, K, I, L voient | P, A (les prix) |
| Fournisseurs, achats, commandes fournisseurs, réceptions | P, A, I ; L voit | P, A, I |
| Comptes de trésorerie / leurs mouvements | P, A, I ; L voit | P, A / P, A, I |
| Mouvements de stock, numéros de série, dépôts | stock | P, A, M ; C choisit les numéros de ses ventes (depuis 1.390.399) |
| Salariés, bulletins, congés, avances, déclarations sociales, barèmes | P, A, Pa | P, A, Pa |
| Pointage validé : journées validées, versions du mois, mois rouverts, imports de la pointeuse (depuis 1.266.6) | P, A, Pa | P, A, Pa |
| Immobilisations, opérations diverses, échéances fiscales, clôtures | comptabilité | P, A, I |
| Fiche de la société | tous | P, A |
| Compteurs, pièces supprimées, versions écartées | tous | quiconque écrit |
| Clôture des périodes | tous | qui clôture |

**D2. Chacun ne lit que sa part.** Le serveur ne renvoie que les parties visibles, et dit à l'écran ce qu'il ne
doit ni montrer ni renvoyer (`cachees`), ce qu'il lit sans pouvoir l'écrire (`lectureSeule`), et la liste blanche
de ce qui peut repartir (`ecrivables` ; `tout` pour le propriétaire et l'administrateur).

**D2 bis (1.266.7 ; 16 § 10.1, point 4). « Sans la paie ».** Qui a droit à la masse salariale sans lire la paie (la
comptabilité interne, la lecture) reçoit `paieCachee: true` dans ses droits dès que l'entreprise a une paie (un salarié, un
bulletin, une avance ou une déclaration sociale) : un oui ou un non, jamais un nom ni un montant. Le point de contact le
garde dans la copie du poste ; l'écran le dit sur la trésorerie, la comptabilité et les marges.

**D2 ter (1.266.7 ; 16 § 10.1, point 13, lot A). La CIN et le RIB.** Le cabinet lit la CIN d'un salarié et son RIB
masqué (`•••• 9012`, `ribMasque`, `serveur/paie/identite.ts`) ; ce qu'il renvoie garde le RIB du serveur (`ribGarde`, dans
`appliquer`). Une version écartée d'une fiche de salarié (`conflictArchive`, une partie technique que tout le monde reçoit)
s'écrit et se lit sans CIN ni RIB (`archiveSansIdentite`, à l'écriture et dans `filtrer`). Une réponse qui rend une CIN ou un
RIB en clair se trace (`socle.audit`, `paie.dossier.voir`, lecture), une fois ; rien pour qui ne les reçoit pas, rien à la
relecture par différence sans salarié changé. Le nom des salariés et les bulletins restent dans ces archives (À DÉCIDER).

**D3. Chacun n'écrit que sa part.** Un envoi qui touche une partie interdite n'écrit **rien**, et le refus la nomme
en français (« Ton rôle ne permet pas d'enregistrer le catalogue dans le dossier de l'entreprise… »).

**D4. L'écran ne renvoie jamais ce que la personne ne peut pas écrire** (`pont.js`) : il retouche à son ouverture
la fiche société ou le catalogue (il complète une fiche d'avant) — ce n'est pas la personne qui les change, et
rien ne part (ni une modification, ni une suppression). Quand elle essaie vraiment (le prix d'un article, les
Paramètres), l'écran le lui refuse **avant le geste**, en disant qui peut le faire (`web/v10/droits.txt`).

**D5. La série de numéros naît avec la première facture**, même émise par un commercial (`ventes.serie_v10`, 0053) ;
créer une autre série reste au propriétaire et à l'administrateur.

## Les tests

- `tests/v10/droits-dossier.test.ts` : ce que lisent le commercial, la paie, la comptabilité interne ; ce qu'ils
  écrivent ; le refus qui nomme la partie et n'écrit rien ; la première facture du commercial.
- `tests/web/droits-dossier.test.ts` : Karim, commercial, facture son client (la première facture de
  l'entreprise), ne voit pas la paie ; le prix d'un article et les Paramètres lui sont refusés avant le geste, et
  rien ne part. Deux écrans regardés.
- `tests/v10/dossier.test.ts` et `tests/socle/porte.test.ts` retournés vers la nouvelle règle.
- 13 preuves (`tests/preuves.sh`, brique 99).

## Le menu selon le rôle (brique 101, 30/09/2026)

Une page qui lit une partie cachée à la personne (la Paie pour un commercial, les Factures pour la personne chargée
de la paie) se lisait comme une page vide : « aucun salarié », une phrase rassurante sur un univers qu'on ne voit
pas. Désormais (`web/v10/menu-role.txt`, par délégation) :

- chaque page déclare les parties du dossier qu'elle lit (`PARTIES_DES_PAGES` : Marges lit les ventes **et** les
  achats) ; le menu ne propose que celles dont aucune partie n'est cachée ;
- l'adresse d'une page cachée, ouverte quand même (un lien, la recherche), dit « Ton rôle ne te montre pas cette
  page », pourquoi, et « Revenir à l'accueil » ; elle ne propose pas sa visite guidée.

Test : `tests/web/menu-role.test.ts` (Karim, commercial ; Leila, la paie). 5 preuves.

## Les pages en lecture seule (brique 102, 01/10/2026)

Une personne qui lit une partie sans pouvoir l'écrire (la comptabilité interne lit les factures et les clients ; la
lecture lit tout) voyait « Brouillon enregistré », « Paiement enregistré » : le point de contact ne renvoyait rien,
et rien n'arrivait au serveur. Désormais (`web/v10/lecture-seule.txt`, par délégation) :

- la page dont la partie principale se lit seulement le dit avant le premier geste (bandeau « Lecture seule ») ;
- les gestes qui modifieraient refusent en le disant, rien n'étant enregistré : enregistrer ou émettre une pièce de
  vente, un paiement sur une facture, une fiche client, fournisseur ou salarié, un mouvement de stock.

Test : `tests/web/lecture-seule.test.ts` (Samia, comptabilité interne ; Omar, lecture). 5 preuves.

## L'accueil selon le rôle (brique 111, 01/10/2026)

L'accueil de la v10 s'adresse à qui tient l'entreprise. Leila (paie) y voyait « + Nouveau devis », « + Nouvelle
facture », la bienvenue et « Tes premiers pas » (compléter la fiche société, créer un client) : des boutons que rien
ne tient pour elle. Maintenant (`web/v10/accueil-role.txt`) :
- les deux boutons de pièce ne paraissent qu'à qui peut écrire les pièces de vente ;
- la bienvenue et les premiers pas (mettre l'entreprise en place) sont pour le propriétaire et les administrateurs, les mêmes pour les deux
  (`docs/equipe.md` E11) ;
- les autres membres trouvent « Ton accès à … » : les pages de leur menu, chacune d'un clic (la première en vert
  quand l'en-tête n'a pas de bouton principal) ;
- une ligne « À faire » qui mènerait à une page que le rôle ne montre pas reste dite, sans bouton (l'échéance de
  la CNSS, dont le calendrier vit dans la Comptabilité, pour la paie).
Test : `tests/web/menu-role.test.ts` (Karim, commercial ; Leila, paie), 4 preuves.

## Reste connu

- Faits ensuite (brique 102 bis) : supprimer une pièce de vente, une fiche client, fournisseur ou salarié, un achat ;
  enregistrer un achat. Restent les gestes plus rares (un contrat récurrent, un modèle, une affaire…) : même garde à
  poser (`enLecture`, `refusLecture`).
- **TEJ** (attestations de retenue, `05` § 3.3) : fait côté serveur (1.390.416). Le cahier des charges officiel et ses schémas ont été lus le
  24/12/2026 ; le fichier du mois se prépare et se note déposé (`docs/achats.md`, « Les retenues sur TEJ »). Restent les écrans.
- **Une page neuve de la v10** doit déclarer ses parties dans `PARTIES_DES_PAGES`, sinon elle s'ouvre pour tous.
- L'accueil d'une personne qui ne voit pas les ventes : fait (brique 111, l'accueil selon le rôle).
- **Les autres éditeurs** : l'écran refuse avant le geste pour le catalogue et les Paramètres ; pour les autres
  parties en lecture seule (une personne de la comptabilité interne qui ouvre une facture en brouillon), le serveur
  n'en reçoit rien, mais l'éditeur ne le dit pas encore : à faire avec le menu par rôle.
- **Au champ près** : le magasinier devrait écrire un article sans ses prix, la comptabilité interne encaisser un
  règlement sur une facture (03 § 2.1). Le magasinier LIT déjà le stock sans ce que coûte la marchandise (1.390.222,
  plus bas). Le commercial qui ne supprime que ses brouillons : fait (brique 117, plus bas).
- Le caissier et le magasinier : leurs gestes viendront avec la caisse et le stock complet (étape 4).
- Les écrans de l'accord d'un responsable : faits (brique 100, `docs/accords.md`).

## Le stock sans ses valeurs (1.390.222, 13/12/2026)

Un grossiste (essai de décembre) : son magasinier compte, range, transfère ; il n'a pas à lire les prix d'achat ni les
marges. Le geste `stock.couts.voir` (propriétaire, administrateur, comptabilité interne ; en lecture : commercial,
caissier, lecture seule) dit qui voit ce que coûte la marchandise.
- **Ce que le serveur envoie** (`droits.ts`, `sansCouts`) à qui ne l'a pas : le catalogue sans `unitCost` ni
  `initialCost`, les mouvements de stock sans `unitCost` ni `valeurInventaire`, les versions écartées de ces objets
  pareil. `droits.couts` le dit à l'écran.
- **Ce qu'il renvoie** (`coutsGardes`, `dossier.ts`) : un objet qui existait garde les coûts du serveur ; un objet neuf
  part sans coût (un mouvement sans coût prend le coût moyen, une casse comme avant).
- **L'état du stock envoyé au comptable** porte la valeur : il ne se lit qu'avec `stock.couts.voir` et ne s'écrit
  qu'avec `stock.etat.envoyer` (propriétaire, administrateur, comptabilité interne).
- **L'écran** (`voitCouts()`) ne montre alors ni les colonnes Coût et Marge du catalogue, ni la valeur et le coût moyen
  du stock, de la fiche d'un article, des mouvements et des exports, ni la valeur des écarts d'inventaire. Le prix de
  vente reste.
- **L'inventaire qu'il compte** arrive sans valeur : chez qui le valide, l'écart vaut sa quantité au coût moyen du jour.
Tests : `tests/v10/couts-par-role-1390-222.test.ts`, `tests/web/couts-par-role-1390-222.test.ts` ; preuves V10EL1 à 3.

## Le numéro de série d'une vente (1.390.399, 23/12/2026, décidé par Skander)

Qui vend un article suivi par numéro choisit l'unité qui part : le commercial attendait le propriétaire ou le magasinier. Le geste
`stock.series.vendre` (propriétaire, administrateur, magasinier, commercial) n'ouvre que ça ; `stock.modifier` ne change pas. La règle
vit au serveur (`serveur/v10/series.ts`).

**Ce que change qui vend sans tenir le stock** (`jugerLesUnites`) : la pièce qui fait sortir l'unité, ou plus aucune.
- La pièce est une facture ou un bon de livraison qui existe, pas annulé, et qui vend cet article. Le client est celui de la pièce, la
  garantie celle de l'article : le serveur les pose. La date aussi, sauf un appareil livré avant sa facture : la garantie court du bon.
- Une facture émise garde ses numéros, ceux de son bon de livraison compris ; elle reçoit celui qui manque, pas un de plus.
- Créer, renommer ou supprimer une unité se refuse, et rien n'est écrit.
- **Ce qui ne va plus quand l'envoi arrive ne bloque rien** (la facture émise entre-temps, le brouillon supprimé, l'unité mise hors
  service) : l'unité reste comme le serveur l'a, le reste s'enregistre, et la page reprend la version du serveur avec la raison
  (`remis`, dans la réponse ; `skanfact-remis`, à l'écran). Un refus entier bloquait tous les enregistrements suivants, et après un
  travail hors ligne l'entreprise ne s'ouvrait plus sur le poste.
- Ce qu'un poste retiré a remis se juge pareil quand un propriétaire l'accepte : mis de côté, avec sa raison.

**L'unité suit sa pièce, quel que soit l'auteur** (`suivreLesUnites`) : une pièce supprimée rend ses unités (un bon facturé les laisse à
sa facture), une ligne retirée rend les siennes, un client ou une date changés deviennent les leurs. L'écran le faisait pour les unités
qu'il connaissait ; une unité choisie depuis une autre page restait à une pièce qui n'existe plus.

**L'écran** (`peutChoisirSeries`) n'envoie d'une unité que cette sortie, posée sur la version du serveur (`C.serieVendue`). La fiche d'une
unité, ouverte depuis le Stock ou les Garanties, dit qui la corrige. À la fusion, la sortie d'une unité est d'un bloc : l'état de l'un
avec la pièce de l'autre faisait un appareil « hors service » vendu par une facture.

Tests : `tests/v10/series-commercial-1390-399.test.ts`, `tests/moteur/serie-vendue-1390-399.test.ts`,
`tests/web/series-facture-neuve-1390-397.test.ts` ; preuves V50A à V50ZI.

## Supprimer un brouillon : les siens (brique 117, 01/10/2026)

03 § 1 : « Supprimer un brouillon (jamais une pièce émise) : P, A ; C, M, I, Pa : les siens ».

- **Chaque objet du dossier retient qui l'a créé** (`0058`, `socle.dossier_v10.cree_par`), aux trois endroits où le
  serveur en crée un (l'amorce, `appliquer`, `emettreDepuisV10`).
- **Une pièce de vente, une commande fournisseur ou une réception** ne se supprime que par **son auteur**, le
  **propriétaire** ou un **administrateur**. Le refus nomme l'auteur : « Ce brouillon a été fait par Karim : seul son
  auteur, le propriétaire ou un administrateur le supprime. Rien n'a été supprimé. » (`v10.supprimer_le_sien`).
- **Une pièce d'avant la règle** (sans auteur connu) : seul un responsable la supprime (la valeur par défaut qui ne
  donne rien de plus ; `v10.supprimer_sans_auteur`).
- **La base refuse aussi** (le déclencheur `socle.dossier_v10_supprimer_le_sien`), même en écrivant par-dessus les
  routes ; sans personne connectée (une restauration), la règle ne s'applique pas.
- **L'écran le dit avant le geste** : la lecture du dossier porte `autrui` (« collection/clé » → le nom de l'auteur des
  pièces qu'un AUTRE a faites, vide pour un responsable) ; « Supprimer » d'un devis, d'une facture en brouillon, d'une
  commande fournisseur ou d'une réception se refuse alors avant la question, avec la même phrase (`auteurAutre`,
  `refusAuteur`, `web/v10/lecture-seule.txt`, `web/v10/commandes-fournisseurs.txt`).
- Ce qui part au serveur : rien de plus. Ce qui en revient : pour chaque pièce faite par un autre, le nom de son
  auteur, un membre de la même entreprise.

Tests : `tests/v10/brouillon-auteur.test.ts` (Karim et Lina, commerciaux ; Nadia, propriétaire ; la pièce sans
auteur ; le refus de la base), `tests/web/brouillon-auteur.test.ts` (Lina refusée avant la question, nommant Karim ;
son propre devis supprimé). 7 preuves.
