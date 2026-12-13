# Essai B : rapport (mis à jour après novembre 2026)

*Hatem, expert-comptable à Tunis qui garde Sage, et sa cliente Dar Jerba SARL (traiteur à Houmt Souk). Dev.skanfact.tn, données inventées, joué à l'écran. Version après novembre ; elle sera complétée mois par mois.*

## 1. Le verdict (cinq lignes)

1. **Les montants sont fiables** : tout ce qui sort (livre-journal, FEC, balance, déclaration) retombe au millime sur un calcul à la main, et ce que Hatem importe de Sage entre sans perte.
2. **Mais Hatem ne peut pas encore travailler à côté de Sage sans effort quotidien** : SkanFact écrit sur son propre plan (411, 401, 4366, 706, 532…), pas sur celui du cabinet, et les tiers de ses fichiers sortent avec des codes fabriqués : un import dans Sage créerait 9 comptes sur 13 qu'il n'a pas.
3. Il pourrait **tenir un dossier en parallèle** (saisir les pièces, valider, déclarer) et refaire un reclassement par OD chaque mois ; il ne le fera pas pour 70 dossiers.
4. Samia (la cliente) trouve vite ses repères : factures, avoir, retenue, règlements, envoi de photos à son cabinet avec un suivi clair.
5. S'il y avait **une table de correspondance des comptes**, un import de plan et de tiers, et un FEC aux codes de Sage, Hatem dirait « on peut essayer sur dix dossiers ».

## 2. Les dix choses à corriger d'abord (pour un cabinet qui garde Sage)

1. **Correspondance des comptes** : une table « compte de SkanFact → compte du plan du dossier », appliquée aux écritures automatiques (ventes, banque, achats, TVA, retenue), au lieu de 411/401/4366/4367/706/532 écrits en dur.
2. **Import du plan comptable** du cabinet (code, intitulé, nature) au même endroit que la balance d'ouverture ; **un seul plan par dossier**, sans doublon « 411 / 41100000 ».
3. **Reprise des tiers** : fiches (code Sage conservé, type client/fournisseur, matricule, collectif) et **soldes par tiers** (balance auxiliaire), côté cabinet **et** côté entreprise (créances et dettes d'avant). Aujourd'hui « Te doivent : 0,000 ».
4. **FEC et exports aux codes de Sage** : collectif + code auxiliaire d'origine, jamais `401POISSONNERIE` ; une ligne d'achat sans tiers est un défaut.
5. **Import d'écritures avec correspondance des colonnes** (comme clients et catalogue) : MONTANT/SENS, JJMMAA, titres différents.
6. **Exports Excel (.xlsx)**, ligne de total en bas de la balance, cellules vides au lieu de « 0,000 », et **dire dans le fichier et à l'écran quel filtre et quelle période** ont été exportés.
7. **Parcours « je reprends un dossier de Sage »** : demander dès la création le début de mission (aujourd'hui janvier par défaut, d'où des « retards » faux), le solde de la banque, et chaîner : plan, tiers, balance, cumul des mois d'avant.
8. **Un règlement en espèces va en caisse** : créer la caisse d'office ou avertir que l'espèce n'est pas de la banque.
9. **Garde-fou entre la photo et la saisie** (fournisseur, numéro, montant) et possibilité de « changer de justificatif » ; la lecture IA doit marcher sur dev pour être jugée.
10. **Import des clients/fournisseurs : une colonne TYPE**, et la fiche du client prérempli par la fiche du cabinet (adresse, CNSS, gérante).

## 3. Ce qui donne envie (à garder et à montrer)

- **Pièces reçues** (cabinet) : photo en grand, un bouton « Saisir l'achat », la réponse à la cliente sur la page.
- **Aperçus d'import qui disent tout avant d'écrire** (« 4 pièces nouvelles, elles entreront en brouillard, rien n'est supprimé »).
- **Messages d'erreur précis et dits en français simple** (RIB, date illisible, compte inconnu).
- **La déclaration du mois** : chaque case du portail, « d'où ça vient », « À VÉRIFIER » dit tel quel.
- **Le suivi en 5 étapes** d'une photo envoyée par la cliente à son cabinet.
- Les totaux qui tombent juste, partout, au millime.
- **Le relevé de banque** : colonnes reconnues, rapprochement d'office, et le chiffre de preuve « Écart expliqué au millime » au pied de la page.

## 4. Face à Sage (avis du personnage, pas des faits)

- **Mieux** : la cliente et le cabinet sur les mêmes données, sans fichiers à s'échanger ; les imports qui disent ce qu'ils vont faire ; la validation par mois et l'ordre des gestes.
- **Manque** : le plan du cabinet, ses codes de tiers, ses journaux (AC/VT/BQ/AN/OD fixes), un export Excel, un paramétrage fait une fois qui vaut pour tous les mois.
- **Surprend** : un expert qui n'a rien à décider doit quand même passer par le brouillard et les validations du mois ; le tutoiement chez un cabinet.

## 5. Les défauts de la semaine, regroupés par écran

*(Détail dans `jour-1.md` et `mois-2026-11.md`.)*

- **Création du dossier / fiche** : début de mission par défaut en janvier ; fiche de l'entreprise non préremplie par celle du cabinet ; fenêtre « Première fois sur cet écran » qui couvre la fiche.
- **Plan et comptes** : pas d'import de plan ; deux plans côte à côte ; écritures automatiques sur les comptes de SkanFact.
- **Tiers** : pas d'import de tiers au cabinet ; entreprise sans soldes d'avant ; import clients sans colonne type ni code.
- **Livre-journal / FEC / balance** : export qui suit un filtre silencieux ; tiers du FEC fabriqués ; zéros écrits ; pas d'Excel ; pas de total en balance CSV.
- **Imports d'écritures** : pas de correspondance de colonnes.
- **Banque / règlements** : espèces rattachées à la banque.
- **Pièces reçues / saisie** : pas de contrôle photo/saisie ; lecture IA indisponible sur dev ; timbre dans la charge (À VÉRIFIER) ; grille qui concatène un compte.
- **Déclaration** : bandeau « 4366 créditeur de 1 746,092 » inexpliqué (à vérifier).
- **Recherche** : « plan comptable », « Sage », « journaux » ne mènent à rien d'utile.

*Pas encore couvert : paie des saisonniers, grand livre, téléphone, connexion par application d'authentification, droits d'un collègue, clôture de l'exercice, décembre à mars.*

---

## Mise à jour après décembre 2026

*(Voir `mois-2026-12.md`. Limite : le serveur est au 12/12/2026, donc ni clôture, ni 2027 n'ont pu être jouées.)*

**Le verdict ne change pas, il se précise.** Les montants restent exacts partout (paie, bilan, résultat, grand livre, export multi-clients : tout recompté au millime, voir le journal). Ce qui sépare encore Hatem de SkanFact, c'est la **correspondance des comptes et des tiers** (voir les points 1 à 4 ci-dessus), pas la fiabilité. Deux nouveautés plaident pour lui : l'**export des écritures de tous les clients** (il fait ce que Hatem demande depuis le jour 1, avec un avertissement honnête) et la **double vérification** à application, bien conçue.

### À ajouter à la liste des choses à corriger

11. **Double vérification** : l'imposer (ou proposer fortement) aux comptes de cabinet ; aujourd'hui « Mot de passe seul » par défaut, y compris pour la cliente sur un nouvel appareil.
12. **Reprise des salariés par fichier** (pas seulement coller), avec les titres d'un export de paie courant (`SALAIRE_BRUT`, `DATE_EMBAUCHE`, `N_CNSS`…).
13. **Fausse alerte de numérotation** entre séries d'années (« La date précède FAC-2027-001 »).
14. **Immobilisations reprises de Sage** : un contrôle qui sache que les amortissements viennent d'un autre logiciel (« biens sans fiche ») pour ne pas pousser à doubler les dotations.

### À ajouter à ce qui donne envie

- L'**export des écritures de tous les clients** (période, avertissements, colonne État).
- La **double vérification par application**, 10 codes de secours, test d'appareil nouveau.
- Les **contrôles de clôture** qui disent ce qui manque sans bloquer.
- Le **cloisonnement de l'assistante** (rien tant qu'on ne lui confie pas, « Enregistrer en brouillard » seulement).

### Pas encore couvert

Clôture réelle de l'exercice, à-nouveaux 2027, liasse, attestations de retenue, janvier à mars 2027, cabinet de 70 dossiers (volume réel de la liste), bulletins en PDF, déclaration CNSS du trimestre, droits « validation » d'un collègue, dépense en espèces de la cliente, lecture de la pièce par l'IA (indisponible sur dev). Le relevé de banque a été joué (voir `mois-2026-11.md`, « Complément »).


---

## Mise à jour après le début de janvier 2027 (horloge au 02/01/2027)

*(Voir `mois-2027-01.md`.)* Février et mars n'ont pas été joués ; la clôture de 2026 et la reprise en 2027 l'ont été.

**Le verdict reste : les montants sont justes, les noms et les comptes ne le sont pas.** La clôture, les à-nouveaux et la déclaration de TVA retombent sur mes calculs (résultat 2026 : 4 703,806 ; amortissements reportés exacts ; TVA des deux dossiers hors SkanFact identique à la main). En revanche, **les à-nouveaux écrasent les intitulés de Hatem** et n'affectent pas le résultat. Les corrections de `dev` ont réglé le doublon 411/41100000 dans la grille, le détail par tiers de la balance d'ouverture, le début de mission et « Protège ton compte ».

### À ajouter à la liste des choses à corriger

15. **À-nouveaux : conserver les intitulés du plan du dossier** (au lieu de ceux du plan de référence), jamais le même nom pour trois comptes différents.
16. **Clôture : proposer l'affectation du résultat** (reports, réserve légale, dividendes) et citer le stock final et les charges à payer dans la liste « avant de clôturer ».
17. **Imports : dire dans quel dossier on écrit** (nom du dossier dans la fenêtre d'aperçu et dans le bouton « Importer »), pouvoir supprimer des brouillons en lot, et refuser une balance au 31/12/2025 pour un livre 2027.
18. **Rapprochement d'un dossier sans pièces SkanFact** : proposer la facture par montant (et par montant moins retenue), lettrer, accepter plus de deux lignes.
19. **Côté cliente** : afficher les dettes fournisseurs saisies par le cabinet (« Tu dois 0,000 » est faux).

### À ajouter à ce qui donne envie

- La **preuve de complétude du relevé** (« Début + mouvements ne donne pas la fin ») : elle a attrapé une vraie ligne manquante.
- La **fenêtre de clôture** (réouvrable avec motif) et les **à-nouveaux en brouillard** à relire.
- Créer un dossier tenu pour un client sans SkanFact : 39 secondes, aucun e-mail.

### Pas encore couvert

Février et mars 2027 ; fin de l'essai de 30 jours ; paie et stock des deux dossiers hors SkanFact ; exports comparés de ces deux dossiers.

### Ajouts du 31/01/2027

- **Mieux que prévu** : la **fin d'essai** (lecture seule, tout s'exporte, offre à choisir) ; la **réouverture d'un exercice avec motif** et les **à-nouveaux complémentaires** quand l'exercice change après coup (tout a été joué : rouvrir → écriture d'affectation du résultat → reclôturer → deux comptes listés → pièce AN-2027-C2) ; **les attestations de retenue** à recevoir, côté cliente.
- **À corriger en plus** : 20. **L'accueil de la cliente doit refléter ce que fait le cabinet** (CNSS déjà préparée, mois déjà déclarés et clos, dettes fournisseurs saisies) ; 21. **La CNSS du trimestre doit signaler les mois sans bulletin** (octobre, novembre) ; 22. **Le cabinet qui continue de saisir pour une cliente dont l'essai est fini** : à trancher côté offre.
- **Question ouverte pour le modèle économique** : le cabinet écrit sans limite dans un dossier dont la cliente est en lecture seule.

### Ajouts du 02/02/2027 (voir `mois-2027-02.md`)

- **Les montants tiennent à chaque aller-retour** : FEC de 2026 recomposé ligne par ligne (413 856,063), 300 pièces importées et recomptées (1 150 371,857), aucune perte après rouvrir, reclôturer et ajuster.
- **À montrer à un cabinet** : les **touches de la grille redéfinissables** pour tout le cabinet (Entrée, Tab, F2, F4, Ctrl+Entrée), les cycles de révision par préfixes de comptes, le volume qui ne ralentit pas.
- **À corriger en plus** : 23. **Les champs « Compte » du guide d'écritures sont trop étroits** pour un plan à 8 chiffres.
- **Verdict mis à jour** : *un cabinet qui garde Sage peut tenir des dossiers dans SkanFact et en sortir des fichiers sûrs, mais il paie chaque mois (reclassement par OD, renommage, tiers sans codes) tant que SkanFact n'a pas une table de correspondance de comptes et de tiers.* Cette table est la chose à construire avant de vendre à ce cabinet.


---

## Mise à jour après avril à décembre 2027 (reprise par un nouvel agent, rattrapage de deux dossiers)

*(Voir `mois-2027-03.md` et `mois-2027-04.md`. L'horloge commune est allée de mars 2027 à juin 2028 pendant ce travail ; B a joué le rattrapage de 2027 et clos deux exercices, ce qui n'est pas « un mois plein par heure » : janvier 2028 reste à jouer en entier.)*

**Le verdict ne bouge pas, et se durcit sur un point.** Tout ce qui est compté retombe au millime, sur dix mois de TVA, une paie de quatre salariés, deux clôtures et deux FEC (205 046,864 et 793 497,948) que j'ai recomposés compte par compte. Ce qui empêche Hatem de travailler à côté de Sage n'est toujours pas la justesse mais **les comptes écrits par SkanFact à la place des siens**, avec une conséquence nouvelle et plus grave que dans les mois précédents : **les salaires payés partent sur `532` et non sur la banque du dossier** (un « concours bancaire » de 32 179,310 apparaît au bilan d'un dossier dont la banque est positive).

### À ajouter à la liste des choses à corriger

24. **« Noter les salaires payés » doit écrire sur la banque du dossier** (le compte du relevé), pas sur `532` ; plus généralement toute écriture automatique doit passer par la table de correspondance (points 1 et 4), faute de quoi le rapprochement bancaire ne retrouve pas les virements de paie.
25. **Récupération d'un compte de cabinet dont le téléphone est perdu** : un lien « je n'ai plus mon téléphone » sur la page de réinitialisation, ce que le support demande, et un second associé qui peut lever la protection. Aujourd'hui l'écran dit seulement qu'un code est faux.
26. **Contre-passer en choisissant la date** quand le mois n'est pas déclaré ; sinon janvier garde l'erreur et mars le miroir. (En exercice clos, la date au 01/01 suivant est bonne : le dire dans la fenêtre.)
27. **Un double clic sur « Valider les N » du rapprochement bancaire a créé jusqu'à quatre règlements pour une même facture** : un garde-fou « ce règlement existe déjà » et une suppression en lot des brouillons (point 17, toujours là).
28. **Les règlements bancaires d'un mois déjà déclaré « restent au brouillard »** sans qu'on dise quoi en faire (annuler le dépôt, le temps de valider, puis redéposer : c'est ce que j'ai fait, ce n'est écrit nulle part).
29. **Nommer les pièces de correction automatiques** (le miroir et la nouvelle écriture de paie d'un mois dont les bulletins ont changé) : elles arrivent au brouillard sans titre, et j'ai refait la correction à la main (doublon).
30. **La liste « janvier, février… en retard » de l'en-tête d'un dossier sans l'année** devient ambiguë dès la deuxième année (« …décembre, juin, juillet… »).
31. **Le dossier affiche « mars validé », « mai validé », « janvier validé »** d'après n'importe quelle écriture datée de ce mois (une correction, un règlement de salaires) : l'état doit se déduire des mois réellement clos.

### À ajouter à ce qui donne envie

- **Les contrôles disent ce qui a changé** : « Déposée le 02/03/2027 avec d'autres chiffres (IRPP retenu sur salaires : 0,000 → 1 241,338 ; TFP : — → 170,000 …) : une pièce a été saisie ou corrigée après le dépôt. À VÉRIFIER : une déclaration rectificative » ; « Les bulletins et l'écriture ne disent pas le même chiffre » ; « Préparer » refusé tant que des pièces du mois attendent au brouillard.
- **Le rapprochement bancaire d'un dossier tenu** propose les factures par montant (point 18 : corrigé pour le cas simple) et prouve « Écart expliqué au millime ».
- **Un nouveau cabinet reprend un dossier avec tout son historique** quand la cliente arrête le mandat puis redonne le sien (aucun livre perdu), et l'ancien cabinet reste lisible côté cliente.
- **La fenêtre de contre-passation** (« corriger aujourd'hui une écriture d'un mois déjà déclaré changerait ce mois-là sans que personne le voie »).
- **Les droits d'une collègue** : aucun dossier tant qu'on ne le lui confie pas, puis seulement celui-là ; la case « demander un code à chaque comptable du cabinet » existe.

### Corrigé, vérifié / toujours là (rejoué cette fois)

| Point | État |
|---|---|
| 18, rapprochement par montant sans pièces SkanFact | **Corrigé, vérifié** pour le cas simple (règlement égal à la facture) ; non rejoué : acompte + solde, facture moins retenue |
| 11, double vérification imposée | **Option cabinet présente** (« Demander un code de connexion à chaque comptable ») : à cocher par défaut |
| 12, reprise des salariés par fichier | **Toujours là** (coller seulement, titres `NOM_PRENOM`/`SALAIRE_BRUT` refusés) ; ajout une personne à la fois |
| 17, nom du dossier dans l'aperçu d'import, suppression en lot | **Toujours là** |
| 1, 2, 4, 15, 19, 20 | **Toujours là** (comptes de SkanFact, bilan à deux comptes pour une même TVA, accueil de la cliente : « Tu dois 0,000 », « 5 mois à clôturer » alors que le cabinet les a clos) |

### Pas encore couvert

Janvier 2028 et la suite (un mois plein, une heure, le volume d'un vrai mois) ; la déclaration annuelle de l'employeur et les attestations de 2027 ; les tiers dans le FEC de Kallel ; le téléphone de Hatem ; la lecture de pièces par l'IA ; mars, juin à octobre vides de Dar Jerba.


---

## Mise à jour après janvier 2028 (voir `mois-2028-01.md`)

*Un mois plein de B (trois dossiers, une cliente au téléphone, la banque) : le volume ne ralentit toujours rien (import de 22 à 32 pièces et validation du mois en 49 s ; relevé Excel de 26 lignes lu en 6 s ; export des écritures de tous les clients en 1,9 s).*

**Le verdict reste : tout se compte au millime, la comptabilité de SkanFact n'est pas celle de Hatem.** Quatre dossiers de TVA recalculés à la main (14 242,970 ; 3 744,009 ; un crédit de 1 568,920 à reporter ; paie à l'identique), un export multi-clients de 380 lignes recomposé, **aucun écart**. Ce qui ralentit un cabinet qui garde Sage est ailleurs : la banque d'un dossier tenu, et ce qui change au 1er janvier.

### À ajouter à la liste des choses à corriger

32. **Les factures ouvertes de l'année d'avant doivent suivre au rapprochement** : le à-nouveau des clients est une seule ligne, donc 22 virements sur 24 disent « Rien dans le livre au même montant » le 3 janvier. Il faut porter les pièces ouvertes (et leurs tiers) dans le livre de l'année, comme le fait « Détailler par tiers… » à la reprise d'une balance.
33. **Le verrou « mois déjà déclaré » doit ne viser que les comptes qui changent la déclaration** (TVA, retenues, timbre, paie) : un versement d'espèces ou un règlement de facture n'en changent aucun, et obligent à annuler le dépôt, valider, redéposer.
34. **Montrer la photo à côté de la grille quand on « Saisit l'achat »** ; et une colonne ou un champ **Tiers** à la saisie (code auxiliaire du fournisseur).
35. **Règle de banque par préfixe** (« commence par VIR RECU CLIENT ») à défaut d'un mot propre au tiers ; et lire une référence de facture dans le libellé pour proposer la facture même d'une autre année.
36. **Dire l'ordre des choses** : un dossier relié n'a pas de livre de 2028 tant que 2027 n'est pas clos ; un cabinet qui reçoit une photo le 3 janvier doit le savoir avant de se heurter au mur.
37. **Téléphone de la cliente** : bouton d'envoi du message sous la barre du bas, libellés collés à leur étiquette (« DevisAu quotidien »), « Choisir mon offre » qui déborde, et un prix qui reste « précisé sur la facture ».

### À ajouter à ce qui donne envie

- **« Le premier relevé ne part pas du solde du livre… Chercher 3 597,152 »** : la phrase d'un bon comptable, avant même de commencer.
- **Le relevé de banque lit ses deux soldes** (début et fin) dans le fichier de la banque : « ça tombe juste ».
- **« L'année »** de la paie : le coût mois par mois, les congés non pris (36 jours), la déclaration annuelle de l'employeur, les attestations, tout en « À VÉRIFIER » quand ce n'est pas sûr.
- **Le crédit de TVA** qui se reporte sans fausse alerte, et **l'export de tous les clients en un fichier** (client, matricule, mois, état).

### Pas encore couvert

Février 2028 et la suite : un impayé, une facture en devise, le règlement des 22 virements de Kallel, un client qui change de forme juridique, la déclaration annuelle de l'employeur de 2027 et les attestations de retenue, la lecture IA d'une photo, le téléphone de Hatem, l'enregistrement d'un second associé.


---

## Mise à jour après les premiers jours de juillet 2028 (voir `mois-2028-07.md`)

*Depuis 1.390.230 l'essai se joue jour après jour et les abonnements des entreprises d'essai sont offerts à vie : la lecture seule de Dar Jerba a disparu ; la gérante a de nouveau vendu (facture de mariage, devis converti, paiements par chèque et en espèces, tickets du marché envoyés du téléphone), le cabinet a validé au fil de l'eau.*

### À ajouter à la liste des choses à corriger

38. **Un crédit de TVA créé par un mois d'achats sans vente ne passe pas au mois suivant** (Dar Jerba : crédit à reporter 1 568,920 en janvier 2028, « Crédit du mois précédent 0,000 » en février). Le lot 1.390.229 ne couvre que les mois d'avoirs. **De l'argent.**
39. **« Envoyer l'état des impayés à mon comptable » n'arrive nulle part côté cabinet** (ni Messages, ni fiche, ni Révision) : la cliente reçoit « Il en tient compte à la clôture » sans que le cabinet voie les 5 095,550 DT en retard de 500 à 570 jours.
40. **Joindre plusieurs photos d'un coup** depuis le téléphone (aujourd'hui un fichier par message) : une restauratrice rapporte six tickets du marché chaque matin.
41. **Les espèces d'une facture de client vont au journal de banque, compte 532** (point 8, toujours là, vérifié sur l'écriture n° 61 de Dar Jerba).

### À ajouter à ce qui donne envie

- **Les tickets de caisse sont reconnus pour ce qu'ils sont** : « Saisir la dépense », « *un ticket n'est pas une facture à son nom : sa TVA ne se récupère sans doute pas (À VÉRIFIER)* », saisi au total en 6 s, jointe à son écriture.
- **« Classer sans saisir »** avec ses cinq mots justes (Rien à saisir / Déjà saisie / En double / Illisible : la redemander) et « Où est-elle déjà saisie ? ».
- **Le devis qui se transforme en facture** : « *si le devis devient une facture : timbre + 1,000 · le client paiera 1 199,400* », un client créé sans quitter le devis (7,7 s), unités « personne, plat, plateau » pour un traiteur.
- **L'écran « Échéances » du cabinet** : « 7 échéances en retard ou dans les 7 jours, pour 3 dossiers sur 3 », jours de dépôt réglables, « des pense-bêtes : SkanFact ne dépose rien à ta place ».

---

## Mise à jour après le 19/07/2028 (voir `mois-2028-07.md`, du 07 au 19 juillet)

*Cette semaine, l'équipe a corrigé quatre de mes constats en quelques heures (lots 1.390.233 à 1.390.235) : je les ai tous rejoués à l'écran, ci-dessous « corrigé, vérifié ». Ce qui suit est ce qui reste, plus ce que de nouveaux gestes ont montré (demande de pièce, acompte, clôture par la cliente, paie de l'année d'avant, CNSS, banque de Kallel).*

### Corrigé, vérifié

- **« 3 379,646 de salaires à payer » sans geste** (1.390.233) : l'accueil dit « de décembre 2026 », mène à la Paie, un bandeau dit le plus ancien mois impayé et « Voir décembre 2026 » ; rejoué sur douze mois de 2027 (40 747,800 → 0,000 en ~1 min 30).
- **Les achats saisis par le cabinet n'apparaissaient pas chez la gérante** (1.390.234) : « Saisis par ton cabinet · 33 pièces · 15 322,389 pas encore réglés au livre » ; une photo « rien à saisir » se dit « rangée par ton cabinet, sans saisie ».
- **Devis caché du menu « Créer » / voyant « matricule obligatoire » pour une famille** (1.390.235) : corrigés, mais voir le point 54.

### À ajouter à la liste des choses à corriger

42. **Un crédit de TVA ne passe jamais au mois suivant, même après une rectification propre** : janvier 1 568,920 + mars 22,496 + avril 18,288 + mai 19,912 = **1 629,616 DT perdus** d'un mois à l'autre dans Dar Jerba (« Crédit du mois précédent 0,000 » à chaque fois ; « Aucune écriture à passer » pour un mois à crédit). SkanFact le soupçonne lui-même (« le compte 4366 est créditeur de 576,692 : une déclaration a imputé plus de crédit qu'il n'y en avait ») mais ne dit ni laquelle ni comment corriger. (Reprend le point 38 : toujours là, plus grave.)
43. **À la clôture, les factures ouvertes de 2027 deviennent une seule ligne « AN-2028 · déjà payée en partie · 304 776,827 »** : plus de détail par facture, donc impossible de rapprocher un virement de 3 224,397 (K-2704-001) avec sa facture de 2027. Cause racine du point 32. Un cabinet qui lettre ses clients perd sa balance âgée à la clôture.
44. **Une écriture de paie « par le client » attend au brouillard sans que la paie le dise** (janvier 2027 de Dar Jerba : l'étape « Écriture de paie » orange, sans bouton ni phrase ; seul « 1 à traiter » du menu en parlait ; « Valider tout » annonçait « rien à valider »). Conséquences vues : (a) **aucun contrôle de doublon** à la saisie ni à la validation (même journal, même numéro de pièce : deux PAIE-2027-01 validées, n° 87 et 106) ; (b) **l'écriture « par le client » ne se supprime pas** côté cabinet (menu : Voir, Valider, Joindre, Poser une question) et bloque la clôture tant qu'elle n'est pas validée ; (c) **le miroir d'une contre-passation est daté de la fin de l'exercice (31/12/2027) même pour une écriture du 31/01/2027 et un exercice rouvert**, ce qui déplace l'IRPP de janvier vers décembre (point 26). Le contrôle « Avant de clôturer » voit tout (« décembre 2027 : 244,246 → 0,000 ; janvier 2027 périmée ») mais ne laisse aucun moyen de défaire proprement.
45. **Le pas « Pointage » de la paie ne sait pas que la cliente a répondu à la demande de pièce** (carte « Reçue » dans la conversation, pièce « Rien à saisir » classée : le pas dit toujours « pas reçu de Samia »). La demande formelle elle-même est très bien (5,6 s côté cabinet, 20 s côté cliente).
46. **Le matricule CNSS de l'employeur existe en deux endroits qui ne se parlent pas** (fiche de l'entreprise côté cliente, qui sort sur le bulletin ; fiche du dossier côté cabinet, qui bloque le fichier CNSS) : après saisie, le bulletin porte un numéro et le fichier un autre.
47. **Un mois déclaré à vide (fermeture du restaurant) reste « Il manque mars 2028 : ces livres sont incomplets »** pour toujours : il n'existe pas de « mois sans activité, c'est normal ».
48. **Le tableau de bord dit « 12 mois sans écriture » d'un dossier qui a une année d'écritures** (il mesure les pièces reçues) ; et **compte un dossier sans salarié (El Amen) parmi les « CNSS du 2ᵉ trimestre à faire »**.
49. **Une facture d'acompte passe en vente (706) le jour de l'émission** : le chiffre d'affaires de juillet contient une prestation d'août. Le cabinet n'a aucun réglage « mes acomptes vont en avances de clients » (À VÉRIFIER, règle fiscale de l'acompte).
50. **La proposition de rapprochement ignore la référence écrite sur le relevé** : « VIR RECU CLIENT K-2703-014 » est proposé contre la facture K-2801-003 « même montant · même jour · client » ; une référence citée devrait peser plus que le montant.
51. **Choisir son activité change le menu sans le dire** : « Au quotidien » perd Devis, Clients, Relances (4 145,150 DT de retard) et Piloter disparaît ; la « Caisse » est « À venir » pour un restaurant ; l'écran propose « Saisir un achat » à qui a confié ses achats au cabinet ; le champ « Capital social » arrive prérempli avec une valeur (« 20 000 DT ») que l'écran refuse.
52. **« Créer » n'a que quatre places : le devis a pris celle de la facture** (1.390.235) : le geste le plus courant n'a plus de raccourci.
53. **L'accueil de la gérante dit « Tu dois 0,000 · rien à payer »** alors que sa page Achats dit « 15 322,389 pas encore réglés au livre » : deux sources.
54. **Pour un dossier tenu par le cabinet, la gérante ne peut pas dire à son cabinet « ce mois, il n'y a rien »** autrement que par un message libre ; et un devis marqué « accepté » le devient sans que le client l'ait accepté (l'acompte l'accepte tout seul).

### À ajouter à ce qui donne envie

- **« Période clôturée »** (fenêtre de la cliente qui date un paiement dans une année déjà validée par son cabinet) : « *Sans toucher au passé — date-le d'un jour encore ouvert. En rouvrant la période — Comptabilité › Clôtures, avec un motif. Préviens ton comptable* ». Le refus dit avant le geste, avec ses deux sorties.
- **« Avant de clôturer »** côté cabinet : « 5 déclarations déposées ne correspondent plus au livre : janvier 2027 (IRPP retenu : 0,000 → —)… Une déclaration rectificative est à déposer — À VÉRIFIER avec le client », « 6 mois sans déclaration préparée », « 3 lignes d'immobilisation sans fiche ».
- **La clôture par la cliente** (« Clôturer jusqu'au 31/12/2027 », avec les points à regarder : « 48 bulletins de paie à établir ») et le contrôle de la paie de l'année qui retrouve tout seul une écriture passée hors de la paie (« écart de 2 900 »).
- **La facture d'acompte** (« deux factures, donc deux timbres : 5 780,000 en tout, 1,000 de plus ») et ses chiffres justes au millime ; **le bulletin de paie** relu au millime (CNSS 9,68 % / 17,07 %, TFP, FOPROLOS, net) ; **le fichier CNSS** qui ne sort pas tant que le matricule manque, et dont le total tombe au millime sur le 4531 du livre.
- **Le tableau de bord du cabinet** (grille dossier × mois, taux de la période, « quand les pièces arrivent ») et **l'échéancier** (9 échéances, chaque dossier dit pourquoi il n'est pas prêt).

### Ajouts du 20 au 25/07/2028

55. **L'écart d'ouverture de la banque (Kallel : 3 597,152) se diagnostique à merveille et ne se résorbe par aucun geste** : « Le premier relevé ne part pas du solde du livre… Chercher 3 597,152 » ne propose ni « passer l'écart au compte d'attente » ni « l'imputer à la reprise des soldes » ; le même écart se recopie de mois en mois.
56. **« Attestation de salaires et de retenues » n'a pas de choix d'année** : elle sort « Année 2028 · 1 bulletin » (la date du jour), alors que le bandeau de la paie annonce « Attestations de salaires 2027 · janvier ». Et son en-tête porte un autre numéro d'employeur que celui du bulletin (point 46).
57. **Deux factures de même montant : aucune proposition de rapprochement**, même quand la banque écrit le numéro de chacune (K-2801-002 / K-2801-008 : « Rien dans le livre en face ») ; la seconde ne devient proposition qu'une fois la première rapprochée à la main. Le numéro cité devrait départager.
58. **« Valider les N » met ~5 s à se refléter à l'écran** (le compteur reste à N puis descend par paliers) : de quoi recliquer, et c'est ainsi que naissent les doublons de règlement de 2027.
59. **L'en-tête d'un dossier tenu par le cabinet garde une liste de « mois en retard » sans année (23 mois)** même après que le cabinet a mis la TVA, les ventes, les achats et la paie à jour jusqu'en juin (Kallel) ; le lot 1.390.235 (mois par plages) ne touche pas cet en-tête.

### À ajouter à ce qui donne envie (suite)

- **La paie d'une année rattrapée en une heure** (12 mois × 4 bulletins) avec, à chaque pas, un contrôle qui retombe au millime (brut, net, CNSS 9,68 %, IRPP par salarié, masse du livre), **la déclaration annuelle d'employeur** par salarié (CIN, brut, CNSS, IRPP, net) et **les 12 paiements de la cliente** (bandeau « les salaires de janvier 2027 ne sont pas payés… et 11 autres mois »).
- **Le rattrapage d'un mois de quincaillerie** en ~50 s (tableur de ventes du jour, TVA au millime) et **le relevé de banque qui s'enchaîne** sur le précédent (« le solde de début est la fin du relevé du 27/01 »).
- **Les documents des salariés** (contrat, avenant, attestation, certificat, solde de tout compte) qui **disent ce qui manque avant d'imprimer** (gérant, civilité, date de sortie).

### Ajouts du 26 au 31/07/2028 (fin de juillet)

60. **Un salarié saisonnier dont le contrat est suspendu ne peut pas être mis « sans salaire » un mois** : un bulletin à zéro est refusé (et c'est sensé), mais il n'existe pas de « contrat suspendu / chômage technique » ; le mois reste bloqué à « 2 salariés sans bulletin — 2 à faire » tant qu'on ne ment pas sur une date de sortie. Un traiteur de Djerba est un employeur saisonnier par nature.
61. **La cliente est invitée à payer des bulletins que le cabinet n'a pas validés** (bandeau « Les salaires de mars 2028 ne sont pas payés : 999,610 DT » alors que les bulletins sont seulement « préparés » et signalés « écart de plus de 5 % sans raison »).
62. **« Modifier le bulletin » (base à moitié) n'a pas de champ « motif »** : le contrôle « écart de plus de 5 % sans raison » reste rouge sans qu'on puisse lui donner la raison.
63. **La maladie validée au pointage (2 jours) n'a aucune trace sur le bulletin** (ni retenue ni mention) alors que le contrôle dit « Pointage repris sur chaque bulletin » ; son traitement est À VÉRIFIER (maintien de salaire ou indemnités), mais l'écran ne le dit pas.
64. **Un paiement de salaire net (425 / 532) est bloqué au brouillard par « mois déjà déclaré »** (quatrième cas du point 33) ; et **une pièce d'à-nouveaux** aussi (« Valider la seule écriture d'AN » refusé alors qu'elle ne touche ni la TVA ni les retenues).
65. **Au téléphone, « Créer » n'a plus Facture ni Client**, la barre du bas n'a plus Factures, et l'accueil ouvre sur « Tes premiers pas » avant l'argent (point 52 côté téléphone).

### Ce que juillet 2028 a montré, en une phrase

Les calculs sont justes au millime ; ce qui reste, ce sont des verrous trop larges, des reports qui se perdent, des écrans qui ne disent pas ce qui existe déjà (écriture « par le client » au brouillard, deux numéros d'employeur, un bulletin invisible) et des gestes impossibles (défaire une écriture à sa date, suspendre un salarié). Voir le bilan en bas de `mois-2028-07.md`.

### Ajouts du 03/08/2028 (le FEC relu avec un script)

66. **Le FEC n'est jamais lettré** (`EcritureLet` / `DateLet` vides sur 247 lignes de Dar Jerba, alors que l'interface lettre les règlements) : un cabinet qui importe dans Sage perd la balance âgée.
67. **Le FEC ne porte pas la devise** (`Montantdevise` / `Idevise` vides pour la facture de 2 054,70 € soldée par deux virements) : seule la contre-valeur en dinars sort.

### Ajouts du 04 au 10/08/2028 (le client qui vit de caisse)

68. **Un client de caisse (café, boulangerie) n'a pas de chemin pour son Z du soir** : la pièce reçue ne propose que « Saisir l'achat » ou « Classer sans saisir » (rien à saisir / déjà saisie / en double / illisible) ; sous la photo du client la phrase reste « *Ton cabinet la saisit : elle arrivera dans tes achats* ». Et la saisie qui s'ouvre propose le journal AC — Achats. Il faudrait « C'est une fermeture de caisse » (journal CA/VT, ventes par taux de TVA) et un modèle d'écriture « Z du jour » : 12 minutes la première fois, quatre lignes à retaper chaque soir.
69. **Le geste « Saisir l'achat » sur un dossier sans livre est perdu** : on atterrit sur « 2028 n'a pas encore de livre », il faut ouvrir le livre puis retourner chercher la pièce. Et le bandeau de la Saisie dit « Aucune pièce à saisir » (coche verte) alors que deux pièces attendent dans « Pièces du dossier ».
70. **Un compte créé à la volée ne reçoit pas son nom** : « Créer ces comptes ? » (très bonne fenêtre, elle prévient d'une faute de frappe) mais 53100000 devient « Banques et établissements financiers » (le nom de la classe) ; le libellé de la ligne ne sert pas de nom. Un cabinet qui veut ses codes à lui doit repasser dans le plan pour les nommer.
71. **Une déclaration se dépose sans que la paie du mois existe** : Kallel, juillet, retenue 0,000, TFP et FOPROLOS « — » ; la phrase « leurs montants ne se savent pas ici » est pâle et le mois est étiqueté « à déposer ». Un décompte « paie du mois : non faite » au-dessus de « Marquer déposée » éviterait de déposer 17 885,448 au lieu de 19 381,786.
72. **L'exercice 2027 de Kallel est « clos » mais affiche encore « janvier » et « novembre » en retard**, et décembre 2027 propose « Préparer la déclaration » (« Aucune écriture… ce mois reste à saisir »). Un exercice fermé ne devrait plus rien réclamer. Le bandeau « 4366 créditeur de 1 480,700 DT » se répète sur tous les mois sans dire de quel mois il parle. (À vérifier de mon côté : ces trois mois étaient peut-être vides.)
73. **Un accusé de dépôt se range à la date du jour, pas à la date du dépôt** (« rangé le 12/12/2026 », date de la machine pendant l'essai) : le portail CNSS ou e-jibaya donne sa propre date, parfois en retard ; sur une pièce qui prouve un dépôt, c'est la seule date qui compte, et elle ne se saisit pas.
74. **La banque ne se met à jour qu'après 15 à 25 s** (« Valider les 11 » : les compteurs restent à 11 puis le bouton dit « Valider les 6 ») : confirmation du point 58, relevé à nouveau sur le relevé de mars de Kallel.

### Ce que ces jours d'août ont ajouté à « ce qui donne envie »

- **« Écart non expliqué 3 597,152 : le relevé du 03/01 commence à 54 207,960, le livre disait 57 805,112 la veille »** — la cause écrite en clair, que Sage ne donne pas.
- **« Créer ces comptes ? »** : la fonction répond à « je veux mes codes à moi », et prévient de la faute de frappe.
- **L'ouverture du livre d'un client qui démarre** : janvier à juillet « avant la mission », le journal de caisse déjà là ; deux secondes.
- **Le trimestre de la CNSS qui dit « égaux au millime »** entre la déclaration et le compte 4531.

### Ajouts du 15/08/2028 (le tableau de bord du matin)

75. **L'échéance « CNSS du trimestre » ignore l'accusé rangé** : Kallel et Dar Jerba ont leur accusé du 2ᵉ trimestre dans le classeur, l'écran de paie dit « Déposée », mais le tableau de bord de Nour comme celui de Hatem affichent « **Urgent · CNSS du 2ᵉ trimestre — en retard de 31 jours · 0 sur N à faire** ». Une alerte rouge fausse chaque matin.
76. **« 19 mois échus pas encore déclarés » ne dit pas lesquels** : le tableau ne montre que six mois (tous « déclarés ») ; l'exercice 2026 de Kallel (« à ouvrir ») et deux mois de 2027 en sont peut-être la cause, mais on ne peut pas le lire.
77. **Une déclaration « prête » depuis cinq mois passe inaperçue** : Dar Jerba février 2028 (« févr. prêt », date limite 28/03 dépassée), retrouvée le 11/08 seulement en lisant la ligne des mois ; ni « Échéances » ni le tableau de bord du cabinet ne l'avaient remontée (la CNSS en retard, elle, remontait même déposée : point 75).

### Ajout du 16/08/2028 (l'accueil de la cliente contre les livres du cabinet)

78. **L'accueil de la cliente ne lit pas ce que le cabinet a déposé** : « 7 mois à clôturer — de janvier à juillet 2028 : tant qu'un mois n'est pas clôturé, une saisie peut en changer la TVA » alors que ces sept mois sont « déposés » côté cabinet ; et « 9 déclarations sociales à déposer (CNSS 4ᵉ trimestre 2026…) » alors que le cabinet les a produites (faute d'avoir « marqué déposé »). Les chiffres de facturation, eux, sont justes au millime (10 212,000 HT / 10 928,845 TTC en août).

### Précision du 17/08/2028 sur le point 68

68 bis. **Le « modèle d'écriture » existe : les guides d'écritures** (Réglages de la grille de saisie, pour tous les dossiers du cabinet ; « Partir d'un guide… » + « Montant » dans la saisie : trois lignes en 2,8 s). Mais (a) personne ne dit qu'il existe avant d'avoir cherché au bon endroit ; (b) un guide n'a qu'un montant (pas de répartition espèces/carte, pas de deux taux de TVA) ; (c) le taux se tape sans précision annoncée : 93,458 % au lieu de 1/1,07 donne un millime d'écart sur la TVA d'un Z de 388,000 ; (d) la saisie d'une pièce datée d'un mois « avant la mission » est acceptée sans un mot (point 79).
79. **Une écriture datée d'avant la mission est validée sans avertissement** (Café Médina, pièce du 20/07/2028, mission depuis août, mois marqués « avant la mission »).

### Ajout du 18/08/2028 (le droit de la collaboratrice)

80. **Un contrôle d'avant clôture conclut à tort quand le droit de lire lui manque** : Kallel, « Les déclarations et le livre d'aujourd'hui », pour Nour (saisie et validation) : « *7 déclarations déposées ne correspondent plus au livre (TFP : 170,000 DT → —)… une déclaration rectificative est à déposer* » ; pour Hatem (supervision), au même instant : « rien à signaler ». Une collaboratrice peut ainsi être poussée à refaire des déclarations justes.

### Ajouts du 21 et 22/08/2028

81. **Une écriture peut mettre une somme sur un compte de tiers (401) sans nommer le tiers**, sans avertissement à la saisie, et le FEC sort la ligne sans `CompAuxNum` ; un import Sage demandera le tiers.
82. **Un client ne peut joindre qu'une photo par message** dans « Mon comptable » (le sélecteur refuse plusieurs fichiers) : un café qui envoie le week-end d'un coup fait trois messages. Et sur son téléphone « Mon comptable » est dans « Plus », loin du pouce, alors que c'est la seule chose qu'il fait chaque soir ; l'accueil, deux semaines après l'inscription, parle toujours d'« Essai : 26064 jours » et de « Prends ta gestion en main ».
83. **Le menu client propose « Caisse — À venir : pas encore ouverte »** alors que le client de caisse (café) n'a que la photo du Z à envoyer à son comptable.

### Ce qu'août ajoute à « ce qui donne envie » (suite)

- **La facture de solde d'un devis à acompte** (ligne négative à son taux de TVA, timbre bien compté, « le client paiera 4 045,600 » annoncé avant le clic).
- **Le guide d'écritures** : un Z de caisse en 2,8 s au lieu de 12 minutes (il lui manque un second montant et un second taux).
- **La page « Comptabilité » de la cliente** : chiffre d'affaires, TVA par taux, encaissé et retenues à recevoir, justes au millime, avec la phrase « ton cabinet lit ces ventes en direct : il n'y a rien à lui envoyer ».

### Ajouts du 24/08/2028 (l'export du portefeuille)

84. **L'export « de tous les clients en un fichier » existe (menu « Le cabinet › Export des écritures »), mais l'aide affirme qu'il n'est pas dans la version en ligne** (« Échéances et relances ») ; la recherche (Ctrl K) ne le trouve pas. Pour un cabinet qui garde Sage c'est la page la plus utile, et on ne la trouve que par le menu de gauche.
85. **Cet export mélange les longueurs de comptes (3, 4 et 8 chiffres dans le même mois), laisse `Tiers` quasi vide (2 lignes sur 303) et `Lettrage` toujours vide** : ni la correspondance de comptes (point 1 du bilan de juillet) ni la balance âgée ne passent dans Sage. Équilibre par client : au millime.

### Ajout du 25/08/2028

86. **Un mois « avant la mission » devient « à déposer, en retard » dès qu'on y saisit une écriture** (Café : pièce du 20/07, le mois est gris « avant la mission » et, dans la déclaration, « *à déposer — date limite dépassée* ») : le même mois dit deux choses ; saisir ne devrait pas créer une obligation du cabinet sur une période qu'il n'a pas reprise (voir le point 79).

### Ajout du 29/08/2028

87. **« Jointe à ton achat Z-2408 » : le client lit que sa fermeture de caisse est un achat** (colonne « Ce que ton cabinet a rangé » de « Mon comptable ») ; même défaut de fond que le point 68. En revanche le parcours « pièce illisible → demande → réponse » (carte « Pièce demandée », fenêtre dédiée, « Reçue », « En réponse à ») est le meilleur de l'essai.

### Ce que le mois d'août 2028 a montré, en une phrase

Plus aucune erreur de calcul (tout tombe au millime, y compris la TVA du café et l'export du portefeuille) ; ce qui reste, ce sont des **fausses alarmes** (une CNSS déposée affichée « urgente », un contrôle qui conclut à tort pour qui n'a pas le droit de lire), des **vocabulaires figés sur l'achat** pour un client de caisse, des **verrous qui obligent à trois pages** pour une écriture de banque, et une **fonction importante cachée** (l'export du portefeuille que l'aide dit absent, les guides d'écritures). Voir le bilan en bas de `mois-2028-08.md`.

### Correction et ajout du 04/09/2028 (la banque, relue)

88. **« Valider les N » ne valide que cinq lignes par clic** (« Valider les 16 » → 5 rapprochées, « Valider les 11 » → 10, « Valider les 6 » → 15) : le bouton n'annonce ni le plafond ni le reste, et le dernier s'appelle « Valider la proposée ». **Cela corrige les points 58 et 74** (je les avais pris pour un retard d'affichage). Un cabinet qui clique une fois et passe à la suite laisse onze virements en « proposé ».
89. **La fenêtre « Écrire l'écriture… » d'une ligne de banque n'a qu'une contrepartie** : le paiement groupé d'une déclaration (TVA + retenues + TFP + FOPROLOS) doit être posé sur un seul compte puis ventilé à la main dans la grille. En revanche, **le verrou « mois déjà déclaré » est désormais annoncé avant le geste** (bandeau orange dans la fenêtre) : mieux qu'en juillet.

### Ajout du 07/09/2028 (le report du crédit de TVA, vu en marche)

90. **Point 42 en partie corrigé, vérifié sur une chaîne neuve** (Café : juillet « crédit à reporter 9,500 », août « crédit du mois précédent 9,500 », TVA due 211,929 au millime) ; **non rattrapé** pour les mois déjà déclarés de Dar Jerba (le crédit perdu de janvier à avril 2028 n'est pas recalculé, et le bandeau « le compte 4366 est créditeur de 511,046 DT » reste sur chaque mois).

### Ajout du 14/09/2028 (le lot 1.390.237, suite)

91. **Lot 1.390.237, partie « exercice clos » : corrigé, vérifié** (Kallel, décembre 2027 : « l'exercice 2027 est clos : à rouvrir pour l'écrire » + bouton « Rouvre l'exercice 2027… »). Reste un défaut de mot : le toast de validation dit encore « l'écriture de paie de décembre reste au brouillard ». (La partie « janvier se compare à décembre » reste à rejouer en janvier 2029.)

### Ajout du 18/09/2028 (le lot 1.390.238)

92. **Lot 1.390.238 : trois corrections, rejouées et vérifiées** (le toast de paie d'un exercice clos, la prévision de trésorerie qui ne compte plus une déclaration déposée et payée, les espèces sans caisse dites avant le geste). *Quatre jours entre le constat (14/09) et la correction en ligne.*

### Ajout du 20/09/2028 (une écriture automatique dangereuse)

93. **Après la création d'un second compte de trésorerie (la caisse, solde 0), une écriture « Contre-passation de BQ-2026-000001 » de 48 215,640 DT, de l'ouverture de la banque, est apparue au brouillard**, au compte d'attente 471, « par le client », datée du 01/01/2028 : la valider viderait la banque de son solde d'ouverture. Elle est derrière « Valider la seule écriture de BQ » / « Tout le brouillard » sans avertissement. À rejouer sur un autre dossier pour établir la cause (création du second compte ? recalcul de la trésorerie ? lot 238 ?).

### Ajout du 21/09/2028

94. **Contradiction du lot 237/238 : pour un exercice clos, l'écran dit « l'écriture de paie ne s'écrit pas tant qu'il n'est pas rouvert », mais une écriture « PAIE-2027-12 / Salaires 12/2027 » (10 239,950) existe au brouillard, datée du 01/01/2028**, proposée au bouton « Valider les 2 écritures de PAIE » : validée, elle mettrait des salaires de 2027 dans l'exercice 2028.

### Ce que le mois de septembre 2028 a montré, en une phrase

Plus aucune erreur de calcul, et trois lots corrigés en quatre jours ; ce qui reste est **ce que l'outil écrit seul sans qu'on le lui demande** (une contre-passation d'ouverture de 48 215,640 vers le compte d'attente, des salaires de 2027 au brouillard de 2028), un verrou de mois qui coûte cinq minutes pour rien, un bouton qui valide cinq lignes quand il en annonce seize, et une alerte CNSS qui ne s'éteint pas. Voir le bilan en bas de `mois-2028-09.md`.

### Correction et ajout du 02/10/2028

93 bis. **La contre-passation de 48 215,640 (Dar Jerba) ne vient pas de la création d'un second compte** (essai sur le Café : banque avec solde de départ puis caisse, aucune contre-passation) ; cause non établie, danger inchangé.
95. **L'ouverture d'un compte de trésorerie par le client (banque avec solde de départ) crée au brouillard du cabinet une écriture « Solde de départ — … (à affecter : apport, retrait de la banque ou solde déjà repris) » au compte d'attente, sans geste « Affecter à… »** : le menu de l'écriture ne propose que « Valider », « Joindre », « Poser une question » ; le compte d'attente du dossier reste ouvert, et le contrôle de clôture le nommera.

### Ajout du 10/10/2028

96. **Le modèle de relance suppose un client qui tient seul ses livres** (« *Il vous suffit d'enregistrer vos ventes et vos achats dans SkanFact… seuls vos relevés bancaires sont à joindre* ») et coche par défaut « *Vos relevés bancaires de septembre* » : faux pour un client de caisse qui envoie des photos de Z et n'a aucun relevé suivi. La mécanique de la relance (jour fixé, alerte du tableau de bord, « relancé aujourd'hui », demandes datées) est, elle, excellente.

### Corrections et ajout du 13/10/2028 (la révision de Dar Jerba)

70 (retiré). **Le point 70 (« un compte créé à la volée ne reçoit pas son vrai nom ») est faux** : le plan tunisien met les banques au 53 et la caisse au 54 ; c'est ma saisie du Café (531 « caisse », 512 « banque », habitudes du plan français) qui était erronée, et l'outil nommait correctement le 53100000. Les Z du Café sont à reclasser au 54.
97. **La banque et la caisse d'un même dossier vivent sur deux comptes : l'à-nouveau est posé sur l'ancien compte à huit chiffres, les mouvements de l'année sur le compte court** (Dar Jerba : 532 créditeur de 43 094,880, 53200000 débiteur de 48 215,640 ; 54 « Caisse » créditeur de 19,000, 54000000 débiteur de 843,470). La feuille maîtresse de la Révision ne peut donc rien « signer ». C'est la correspondance de comptes (point 1) rendue visible, et probablement l'origine de la contre-passation de 48 215,640 (point 93).

### Ajout du 20/10/2028

98. **Une écriture au brouillard que le client refuse ne peut pas être écartée par le cabinet** : « ⋯ » et « Actions » proposent « Valider », « Voir », « Joindre », « Poser une question » et même « Contre-passer » (sur une écriture sans numéro), jamais « Supprimer ». La contre-passation de 48 215,640 de Dar Jerba (point 93), refusée par la gérante, reste donc au brouillard à vie, comptée dans les badges « à traiter », et part avec le premier « Tout le brouillard ». Il manque un geste « Écarter » (avec motif, tracé).
99. **Une écriture de paie payée par le client depuis son téléphone attend la validation du cabinet sans alerte propre** : le tableau de bord dit « À réviser » et l'échéance de la CNSS « 1 écriture de 3ᵉ trimestre au brouillard », mais ni l'une ni l'autre ne nomme l'écriture (« Salaires versés — 09/2028 », 3 395,650) ; elle se trouve au bas de la page Saisie. Elle a retenu la déclaration de septembre de Dar Jerba vingt jours.
100. **Le guide « Z du soir, ventes à 7 % » débite tout le TTC sur 53100000 (Banques)** : il n'a qu'un montant, alors qu'un ticket Z sépare espèces (caisse, 54) et carte (banque/cartes à encaisser). Le café doit reclasser les espèces à la main (une OD par période). Rectifie l'interprétation du point 70 retiré : l'intitulé du 53100000 était juste, mais le compte proposé par le guide pour des espèces ne l'est pas.
101. **Rapprochement : deux factures de même montant rendent le panneau muet** (« Rien dans le livre au même montant » alors que la facture au même montant, de même référence que le libellé du relevé, est listée juste à côté) ; l'écran devrait dire « 2 factures au même montant » et laisser choisir. Le rapprochement manuel (case + « Rapprocher et lettrer ») marche, ≈ 25 s par ligne. À CONFIRMER : je n'ai pas pu relire le détail des deux factures de même montant dans la liste complète.
102. **Le plan du Café (dossier créé en cours de mission) n'a pas de compte de caisse (54)** : le compte 54000000 « Caisse » n'y existe pas (l'écran le dit à l'enregistrement et propose de le créer), et le guide « Z du soir » tombe sur le 53100000 Banques. À CONFIRMER : le plan par défaut d'un dossier créé par le cabinet ne devrait-il pas porter la caisse ? (Correction de mes notes du 19 et du 23/10 : les OD de reclassement annoncées validées ne l'étaient pas ; le défaut était dans mon script, l'écriture est passée le 28/10 sous le n° 22.)

### Ce que le mois d'octobre 2028 a montré, en une phrase

**Les chiffres sont justes (zéro erreur de calcul en trois mois), mais ce qui manque à un cabinet qui garde Sage est la prise sur ce que l'outil écrit seul : on ne peut ni écarter une écriture refusée par la cliente (98), ni garder un plan de caisse que le guide connaisse (100, 102), ni éteindre l'alerte CNSS d'une déclaration rangée (75).** Les erreurs d'octobre sont les miennes (le 53/54, deux « validées » annoncées à tort le 19 et le 23/10, corrigées le 28/10).

### Corrigés par les lots 1.390.240 et 1.390.241, vérifiés le 31/10/2028

75 (**corrigé, vérifié**) : l'accusé CNSS rangé éteint l'échéance (« Tout est déposé jusqu'à septembre »). 88 (**corrigé, vérifié**) : « Valider les 12 » d'un clic dans la banque. 84 (**corrigé, vérifié**) : « Export des écritures » se trouve par Ctrl K. 93 (**à rejouer**) : le lot dit qu'une ouverture validée ne se contre-passe plus ; l'écriture déjà au brouillard de Dar Jerba est toujours là, et le cabinet ne peut toujours pas l'écarter (98).

### Ajout du 01/11/2028

103. **La trésorerie d'un client relié ignore ce que le cabinet saisit pour lui** : au Café, après dix-sept Z posés par le cabinet (espèces 6 510,500 au 54), la page Trésorerie dit « Caisse du café : 0,000 — pas encore comptée » et « Banque du café : 12 000,000 », chiffre qui est l'ouverture non validée (compte d'attente, point 95). À CONFIRMER : le comportement est peut-être voulu ; il faudrait alors le dire sur la page (« cette trésorerie ne compte que tes gestes dans l'application »).

### Corrigé par le lot 1.390.242, vérifié le 02/11/2028

101 (**corrigé, vérifié**) : deux factures de même montant sont départagées par la référence du libellé (« réf. K-2805-007 au libellé »), les deux virements passent en « Proposées » et se valident d'un clic.

### Ajout du 03/11/2028

102 (retiré). **Le point 102 (« le plan du Café n'a pas de caisse, donc le guide tombe sur le 53100000 ») est faux** : le 54000000 existe maintenant dans le plan du Café (créé par l'OD n° 22 du 28/10), et le guide « Z du soir » propose encore, trois fois sur trois, le 53100000 pour le TTC entier. C'est le guide qui est en dur sur le compte de banque (point 100 inchangé).

### Ajout du 06/11/2028

99 (mis à jour). **Deuxième occurrence (octobre) :** la page « Déclaration » dit maintenant, au bon endroit, « 1 pièce d'octobre 2028 attend encore au brouillard… valide-la d'abord, puis prépare » avec un bouton « Voir le brouillard » ; mais le bouton « Marquer déposée » a l'air actif et un clic ne produit ni dépôt ni message (la page reste « à réviser »). À désactiver avec la raison, ou à faire parler au clic. **Lot 1.390.243 (TFP et FOPROLOS dans le total) : corrigé, vérifié** (Dar Jerba, septembre : 365,146).

### Ajout du 08/11/2028

104. **Les brouillons de doublon restent comptés dans « en attente d'émission »** (Dar Jerba : « 3 736,300 DT en attente d'émission » = un brouillon qui double FAC-2028-001, plus un brouillon de 1,000 DT, datés du 03/07) ; la fenêtre d'émission détecte parfaitement le doublon (« FAC-2028-001 porte déjà ce montant… ») mais la bannière des brouillons ne propose pas « Supprimer ce brouillon : il double la FAC-2028-001 ». Et la case « L'envoyer par e-mail » de la fenêtre d'émission est cochée d'office.

### Ajout du 13/11/2028

105. **Rien ne dit qu'un client de caisse a envoyé dix jours de Z sur trente et un** : la déclaration d'octobre du Café se dépose exacte sur ce qui a été envoyé (TVA 320,693), le tableau de bord affiche « pièces manquantes 0 », et la relance ne sait pas combien de fermetures un café doit envoyer. Il faudrait une attente par client de caisse (« un Z par jour d'ouverture ») ou, à défaut, une alerte « seulement 10 jours de caisse sur 31 ce mois-ci » au moment de préparer.

### Ajout du 14/11/2028

106. **Une demande de pièce « Payer les salaires d'octobre » ne se ferme pas quand la cliente paie par la page Paie** : Samia a marqué les quatre salaires payés le 31/10 ; le 14/11 la demande est toujours « En attente de toi », « Relancée 14/11 » (relance envoyée), et l'accueil de la gérante dit « Ton cabinet attend 1 pièce — attendue pour le 31/10 ». Le geste « Lui rappeler, pour le 31/10 » est excellent ; il doit se solder quand la paie est marquée payée.

### Ajout du 15/11/2028

107. **Le verrou « mois déjà déclaré » est appliqué selon le geste** : « Valider les N écritures de BQ » refuse (« Juin est déjà déclaré : elle reste au brouillard »), alors que le rapprochement manuel (case + « Rapprocher et lettrer ») écrit sa pièce validée dans le même mois déclaré (K-2805-016, n° 461). Un règlement de facture ne change pas la TVA : le verrou n'a pas à s'y appliquer ; le laisser incohérent est pire que de le lever pour la banque.
108. **Annuler un dépôt puis le refaire (contournement du verrou) efface la date du dépôt d'origine** : juin et juillet de Kallel (dont la date d'origine n'est plus lisible) affichent maintenant « Déposée le 15/11/2028 — la date limite était le 28/07/2028 ». Garder l'historique (« déposée le 11/08, rouverte le 15/11, redéposée le 15/11 ») ou ne pas rouvrir pour une écriture sans effet sur la déclaration.
109. **« Valider les N » du rapprochement bancaire écrit au brouillard** : un cabinet qui lit « Valider les 12 » croit ses règlements validés ; ils attendent une seconde validation dans Saisie (les 23 règlements de juin/juillet y sont restés quinze jours sans qu'aucun écran ne le dise au moment du rapprochement). Le bouton devrait dire « Rapprocher les 12 » ou valider pour de bon. (Voir aussi 88, corrigé : la rapidité du geste.)
110. **Le contrôle de clôture compare les déclarations déposées au livre d'aujourd'hui** (« 4 déclarations déposées ne correspondent plus au livre : janvier 2028 (IRPP 952,000 → —), août et septembre (TFP — → 170,000) ») : après le lot 1.390.243, la TFP entre dans les déclarations, et celles déposées avant semblent donc fausses ; **à vérifier mois par mois** (À VÉRIFIER avec le client) ; le contrôle est précieux, mais l'écran devrait dire que l'écart vient d'une règle nouvelle et non d'une saisie modifiée.

### Ajout du 21/11/2028

111. **Une vente saisie après la déclaration de son mois n'est dans aucune déclaration** : le Café a déposé octobre le 13/11 (TVA 320,693) ; trois Z d'octobre arrivés ensuite portent la TVA du livre à 420,197 (+99,504) et novembre reste à 0,000. L'écran d'écriture prévient bien (« Octobre est déjà déclaré… ils ne diront plus ce qui a été déposé »), mais le texte ne parle que de « sa TVA se récupère » (vrai pour un achat) et pas de la TVA à payer d'une vente tardive ; le seul filet est le contrôle de clôture de fin d'année (« déclarations déposées qui ne correspondent plus au livre »). Proposer à l'enregistrement : « Rectificative à préparer » ou « ajouter à novembre ».
107 (précisé). Mois déclaré : « Valider les N » en banque **refuse** ; « Enregistrer et valider » **avertit puis laisse passer** ; le rapprochement manuel **passe, sans message que j'aie relevé**. Trois comportements pour une même règle.
Promesse de Rached (notée le 20/11) : **fermée seule à la première pièce reçue, vérifié** (la conversation repasse en « À traiter »).

### Ajout du 29/11/2028

78 (réinterprété). **Le carton « 10 mois à clôturer » de la gérante n'est pas faux : c'est SA clôture mensuelle** (Comptabilité › Clôtures : « promesse que ce mois ne bougera plus »), distincte du « déposé » du cabinet. L'écran de clôture est excellent (« 4 points à regarder… 2 factures en brouillon, 1 achat sans justificatif, 93 mouvements non pointés, 6 bulletins de paie à établir »). Reste que **deux verrous coexistent sans lien** (mois déposé au cabinet / mois clôturé chez la gérante) et que la phrase du carton (« une saisie d'aujourd'hui peut en changer la TVA sans que personne ne le voie ») est fausse d'un mois que le cabinet a déposé.
112. **Le contrôle de clôture de la gérante ne regarde pas les écritures au brouillard du cabinet** : « janvier 2028 : rien à signaler » alors que la contre-passation de 48 215,640 (point 98) dort au brouillard au 01/01. Il compte les factures en brouillon, pas les écritures.

### Ce que le mois de novembre 2028 a montré, en une phrase

**Quatre mois de suite, quatre déclarations sur quatre à date et aucune erreur de calcul ; l'équipe corrige en quelques jours ce qu'on lui montre (75, 88, 84, 101, TFP) ; ce qui sépare encore un cabinet qui garde Sage d'un dossier tenu ici est la reprise en main (écarter une écriture refusée, un seul verrou des mois déclarés, l'export tiers/lettrage) — pas le calcul.**

### Ajout du 01/12/2028

99 (**corrigé, vérifié** en 1.390.246) : « Marquer déposée » est grisé avec sa raison (« attend les 2 écritures de novembre 2028 au brouillard… Valide d'abord »).
98 (précisé). **« Supprimer ce brouillard » existe pour les écritures que le cabinet a saisies ou importées, pas pour celles qu'un module écrit seul** (salaires 2027 au brouillard de 2028 de Kallel, point 94 ; « Salaires versés » de la paie ; contre-passation de Dar Jerba). La règle « une écriture sans numéro ne laisse rien derrière elle » devrait valoir pour toutes.
